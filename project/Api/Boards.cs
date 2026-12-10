using System.Collections.Concurrent;
using System.Globalization;
using System.Text.RegularExpressions;
using Academy.Rules;

namespace Academy.Api;

// >>> Daily challenge: generated boards, solver and catalog.
// The rules library is unchanged: generated boards are ordinary Board records, so every move on them is
// decided by the same Rules.EvaluateMove that fixtures F01-F11 pin down.

/// <summary>What the browser needs to know about a board beyond its layout.</summary>
public sealed record BoardInfo(
    string BoardId,
    string Kind,
    string Name,
    int Par,
    int InitialMoves,
    int TreasureCount,
    int TotalValue,
    string? Date,
    int? Number);

/// <summary>A resolved board: the rule-level layout plus its metadata and the optimal route.</summary>
public sealed record BoardEntry(Board Board, BoardInfo Info, IReadOnlyList<string> Route);

/// <summary>
/// Resolves board IDs: "reference" (the fixed 3x3 contract board), "daily-YYYY-MM-DD" (one shared board
/// per UTC day) and "practice-N" (seeded random boards). Generated boards are deterministic: the same ID
/// always gives the same board, on any server instance, so nothing about them needs to be stored.
/// </summary>
public sealed partial class BoardCatalog(TimeProvider clock)
{
    /// <summary>Daily #1 is this date (UTC).</summary>
    public static readonly DateOnly Launch = new(2026, 12, 1);

    private readonly ConcurrentDictionary<string, BoardEntry> cache = new();

    [GeneratedRegex(@"^daily-(\d{4}-\d{2}-\d{2})$")]
    private static partial Regex DailyId();

    [GeneratedRegex(@"^practice-(\d{1,9})$")]
    private static partial Regex PracticeId();

    public DateOnly Today => DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime);

    public static string DailyIdFor(DateOnly date) => "daily-" + date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    public BoardEntry TodayDaily() => Resolve(DailyIdFor(Today))!;

    /// <summary>Null for an unknown ID, a malformed ID or a daily board that is not released yet.</summary>
    public BoardEntry? Resolve(string id)
    {
        if (id == ReferenceBoard.Id) return cache.GetOrAdd(id, _ => Reference());

        var daily = DailyId().Match(id);
        if (daily.Success)
        {
            if (!DateOnly.TryParseExact(daily.Groups[1].Value, "yyyy-MM-dd", CultureInfo.InvariantCulture,
                    DateTimeStyles.None, out var date)) return null;
            // Tomorrow's board stays hidden until it is tomorrow somewhere: allow one day for time zones.
            if (date < Launch || date > Today.AddDays(1)) return null;
            return cache.GetOrAdd(id, _ => Daily(date));
        }

        var practice = PracticeId().Match(id);
        if (practice.Success)
        {
            var seed = int.Parse(practice.Groups[1].Value, CultureInfo.InvariantCulture);
            return cache.GetOrAdd(id, _ => Practice(seed));
        }

        return null;
    }

    private static BoardEntry Reference()
    {
        var board = ReferenceBoard.Value;
        var route = Solver.Solve(board) ?? [];
        return new BoardEntry(board, InfoFor(board, "classic", route.Count, null, null), route);
    }

    private static BoardEntry Daily(DateOnly date)
    {
        var id = DailyIdFor(date);
        var number = date.DayNumber - Launch.DayNumber + 1;
        var spec = new GeneratorSpec(Width: 9, Height: 9, Treasures: 4, WallDensity: 0.24, MinPar: 22, MaxPar: 38);
        var (board, route) = BoardGenerator.Generate(id, $"Daily Delve #{number}", Seeds.FromString(id), spec);
        return new BoardEntry(board, InfoFor(board, "daily", route.Count, date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), number), route);
    }

    private static BoardEntry Practice(int seed)
    {
        var id = $"practice-{seed}";
        var spec = new GeneratorSpec(Width: 7, Height: 7, Treasures: 3, WallDensity: 0.22, MinPar: 12, MaxPar: 26);
        var (board, route) = BoardGenerator.Generate(id, $"Practice cave {seed}", Seeds.FromString(id), spec);
        return new BoardEntry(board, InfoFor(board, "practice", route.Count, null, null), route);
    }

    private static BoardInfo InfoFor(Board board, string kind, int par, string? date, int? number) =>
        new(board.Id, kind, board.Name, par, board.InitialMoves, board.Treasures.Count,
            board.Treasures.Sum(t => t.Value), date, number);
}

public sealed record GeneratorSpec(int Width, int Height, int Treasures, double WallDensity, int MinPar, int MaxPar);

/// <summary>
/// Seeded board generator. Each attempt draws walls as short segments (so the map reads like corridors
/// rather than noise), places the start and exit in opposite corners and scatters treasures, then asks
/// the solver for the shortest winning route. Attempts that are unsolvable or outside the par range are
/// discarded; the first good one wins, so the result is a pure function of the seed.
/// </summary>
public static class BoardGenerator
{
    private static readonly int[] Values = [10, 20, 30, 50];

    public static (Board Board, IReadOnlyList<string> Route) Generate(string id, string name, ulong seed, GeneratorSpec spec)
    {
        for (var attempt = 0; attempt < 500; attempt += 1)
        {
            var rng = new Prng(seed ^ (0x9E3779B97F4A7C15UL * (ulong)(attempt + 1)));
            var board = Draw(id, name, rng, spec);
            if (board is null) continue;
            var route = Solver.Solve(board);
            if (route is null || route.Count < spec.MinPar || route.Count > spec.MaxPar) continue;

            // Moves budget: par plus a little slack, so matching par is hard but finishing is fair.
            var slack = Math.Max(4, (int)Math.Ceiling(route.Count * 0.25));
            return (board with { InitialMoves = route.Count + slack }, route);
        }

        throw new InvalidOperationException($"Could not generate a solvable board for {id}.");
    }

    private static Board? Draw(string id, string name, Prng rng, GeneratorSpec spec)
    {
        int w = spec.Width, h = spec.Height;
        // Start in one corner region, exit in the opposite one.
        var corner = rng.Next(4);
        Position InCorner(int c) => new(
            (c & 1) == 0 ? rng.Next(2) : w - 1 - rng.Next(2),
            (c & 2) == 0 ? rng.Next(2) : h - 1 - rng.Next(2));
        var start = InCorner(corner);
        var exit = InCorner(3 - corner);

        var reserved = new HashSet<(int, int)> { (start.X, start.Y), (exit.X, exit.Y) };
        var walls = new HashSet<(int, int)>();
        var target = (int)(w * h * spec.WallDensity);
        var guard = 0;
        while (walls.Count < target && guard++ < 400)
        {
            var horizontal = rng.Next(2) == 0;
            var length = 1 + rng.Next(3);
            int x = rng.Next(w), y = rng.Next(h);
            for (var i = 0; i < length && walls.Count < target; i += 1)
            {
                var cell = horizontal ? (x + i, y) : (x, y + i);
                if (cell.Item1 >= w || cell.Item2 >= h || reserved.Contains(cell)) break;
                walls.Add(cell);
            }
        }

        var open = Enumerable.Range(0, w * h).Select(i => (i % w, i / w))
            .Where(c => !walls.Contains(c) && !reserved.Contains(c)).ToList();
        var treasures = new List<Treasure>();
        var values = Values.OrderBy(_ => rng.Next(1000)).ToArray();
        for (var t = 0; t < spec.Treasures; t += 1)
        {
            // Spread treasures out: keep them at least 3 steps from the start and from each other.
            var candidates = open.Where(c =>
                Math.Abs(c.Item1 - start.X) + Math.Abs(c.Item2 - start.Y) >= 3
                && treasures.All(o => Math.Abs(c.Item1 - o.X) + Math.Abs(c.Item2 - o.Y) >= 3)).ToList();
            if (candidates.Count == 0) return null;
            var pick = candidates[rng.Next(candidates.Count)];
            open.Remove(pick);
            treasures.Add(new Treasure($"t{t + 1}", pick.Item1, pick.Item2, values[t % values.Length]));
        }

        return new Board(id, name, w, h, start,
            walls.OrderBy(c => c.Item2).ThenBy(c => c.Item1).Select(c => new Position(c.Item1, c.Item2)).ToArray(),
            treasures, exit, InitialMoves: 1000);
    }
}

/// <summary>
/// Shortest winning route by breadth-first search over (position, treasures collected). The search uses
/// Rules.EvaluateMove itself, so "par" is measured with exactly the rules the server enforces.
/// </summary>
public static class Solver
{
    private static readonly string[] Order = ["north", "east", "south", "west"];

    public static IReadOnlyList<string>? Solve(Board board)
    {
        // A large budget so the zero-moves loss never cuts the search short.
        var unlimited = board with { InitialMoves = int.MaxValue };
        var startState = Academy.Rules.Rules.InitialState(unlimited);
        string Key(GameState s) => $"{s.Position.X},{s.Position.Y}|{string.Join(',', s.Collected.Order())}";

        var previous = new Dictionary<string, (string? From, string? Move)> { [Key(startState)] = (null, null) };
        var queue = new Queue<GameState>();
        queue.Enqueue(startState);
        while (queue.Count > 0)
        {
            var state = queue.Dequeue();
            var key = Key(state);
            foreach (var direction in Order)
            {
                var result = Academy.Rules.Rules.EvaluateMove(unlimited, state, new MoveAction("move", direction));
                if (!result.Accepted) continue;
                var nextKey = Key(result.State);
                if (result.State.Status == "won")
                {
                    var route = new List<string> { direction };
                    for (var at = key; previous[at].Move is { } move; at = previous[at].From!) route.Add(move);
                    route.Reverse();
                    return route;
                }
                if (previous.ContainsKey(nextKey)) continue;
                previous[nextKey] = (key, direction);
                queue.Enqueue(result.State);
            }
        }
        return null;
    }
}

/// <summary>Stable seeds: FNV-1a over the ID, so the same ID is the same board on every machine and .NET version.</summary>
public static class Seeds
{
    public static ulong FromString(string text)
    {
        var hash = 0xcbf29ce484222325UL;
        foreach (var ch in text)
        {
            hash ^= ch;
            hash *= 0x100000001b3UL;
        }
        return hash;
    }
}

/// <summary>SplitMix64: tiny, fast and fully specified (System.Random's sequence is not a stability promise).</summary>
public sealed class Prng(ulong seed)
{
    private ulong state = seed;

    public ulong NextUInt64()
    {
        var z = state += 0x9E3779B97F4A7C15UL;
        z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9UL;
        z = (z ^ (z >> 27)) * 0x94D049BB133111EBUL;
        return z ^ (z >> 31);
    }

    public int Next(int exclusiveMax) => (int)(NextUInt64() % (ulong)exclusiveMax);
}
// <<< Daily challenge
