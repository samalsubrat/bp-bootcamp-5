using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;

namespace Academy.Api;

// >>> Daily challenge: verified leaderboard.
// A score is never sent by the browser. The server reads the stored, server-decided session and records
// its moves used and score, so the only way onto the board is to actually win through the rules.

/// <summary>One row of the Scores table: at most one entry per won session.</summary>
public sealed class ScoreRow
{
    public string SessionId { get; set; } = "";
    public string BoardId { get; set; } = "";
    public string Name { get; set; } = "";
    public int MovesUsed { get; set; }
    public int Score { get; set; }
    /// <summary>Unix milliseconds (SQLite cannot order DateTimeOffset columns).</summary>
    public long SubmittedAtMs { get; set; }
}

public sealed record LeaderboardEntry(int Rank, string Name, int MovesUsed, int Score, long SubmittedAtMs, string SessionId);

public sealed record LeaderboardPage(string BoardId, int Total, IReadOnlyList<LeaderboardEntry> Entries);

public interface ILeaderboard
{
    /// <summary>False when the session already has an entry.</summary>
    Task<bool> TryAddAsync(ScoreRow row);
    Task<LeaderboardPage> TopAsync(string boardId, int count);
    /// <summary>1-based rank of a session on its board, or null when it has no entry.</summary>
    Task<int?> RankOfAsync(string sessionId);
}

/// <summary>Order: fewest moves, then earliest submission.</summary>
internal static class Ranking
{
    public static IOrderedEnumerable<ScoreRow> Order(IEnumerable<ScoreRow> rows) =>
        rows.OrderBy(r => r.MovesUsed).ThenBy(r => r.SubmittedAtMs).ThenBy(r => r.SessionId, StringComparer.Ordinal);

    public static bool Ahead(ScoreRow other, ScoreRow mine) =>
        other.MovesUsed < mine.MovesUsed
        || (other.MovesUsed == mine.MovesUsed && other.SubmittedAtMs < mine.SubmittedAtMs)
        || (other.MovesUsed == mine.MovesUsed && other.SubmittedAtMs == mine.SubmittedAtMs
            && string.CompareOrdinal(other.SessionId, mine.SessionId) < 0);

    public static LeaderboardEntry Entry(int rank, ScoreRow r) =>
        new(rank, r.Name, r.MovesUsed, r.Score, r.SubmittedAtMs, r.SessionId);
}

public sealed class MemoryLeaderboard : ILeaderboard
{
    private readonly ConcurrentDictionary<string, ScoreRow> rows = new();

    public Task<bool> TryAddAsync(ScoreRow row) => Task.FromResult(rows.TryAdd(row.SessionId, row));

    public Task<LeaderboardPage> TopAsync(string boardId, int count)
    {
        var board = rows.Values.Where(r => r.BoardId == boardId).ToList();
        var top = Ranking.Order(board).Take(count).Select((r, i) => Ranking.Entry(i + 1, r)).ToList();
        return Task.FromResult(new LeaderboardPage(boardId, board.Count, top));
    }

    public Task<int?> RankOfAsync(string sessionId)
    {
        if (!rows.TryGetValue(sessionId, out var mine)) return Task.FromResult<int?>(null);
        var ahead = rows.Values.Count(r => r.BoardId == mine.BoardId && Ranking.Ahead(r, mine));
        return Task.FromResult<int?>(ahead + 1);
    }
}

/// <summary>Scores in the same SQLite database as sessions (scoped, like SqliteStore).</summary>
public sealed class SqliteLeaderboard(GameDb db) : ILeaderboard
{
    public async Task<bool> TryAddAsync(ScoreRow row)
    {
        if (await db.Scores.AnyAsync(s => s.SessionId == row.SessionId)) return false;
        db.Scores.Add(row);
        try
        {
            await db.SaveChangesAsync();
            return true;
        }
        catch (DbUpdateException)
        {
            return false; // a concurrent submit for the same session won the primary key
        }
    }

    public async Task<LeaderboardPage> TopAsync(string boardId, int count)
    {
        var query = db.Scores.AsNoTracking().Where(s => s.BoardId == boardId);
        var total = await query.CountAsync();
        var top = await query.OrderBy(s => s.MovesUsed).ThenBy(s => s.SubmittedAtMs).ThenBy(s => s.SessionId)
            .Take(count).ToListAsync();
        return new LeaderboardPage(boardId, total, top.Select((r, i) => Ranking.Entry(i + 1, r)).ToList());
    }

    public async Task<int?> RankOfAsync(string sessionId)
    {
        var mine = await db.Scores.AsNoTracking().SingleOrDefaultAsync(s => s.SessionId == sessionId);
        if (mine is null) return null;
        var ahead = await db.Scores.AsNoTracking().CountAsync(s => s.BoardId == mine.BoardId
            && (s.MovesUsed < mine.MovesUsed
                || (s.MovesUsed == mine.MovesUsed && s.SubmittedAtMs < mine.SubmittedAtMs)
                || (s.MovesUsed == mine.MovesUsed && s.SubmittedAtMs == mine.SubmittedAtMs
                    && string.Compare(s.SessionId, mine.SessionId) < 0)));
        return ahead + 1;
    }
}
// <<< Daily challenge
