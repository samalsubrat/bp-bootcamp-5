using System.Text.Json;
using System.Text.RegularExpressions;
using Academy.Rules;

namespace Academy.Api;

/// <summary>HTTP handlers. Routes parse bodies and choose responses; rules and storage are injected.</summary>
public static partial class Routes
{
    public static void Map(WebApplication app)
    {
        app.MapGet("/api/boards/{id}", GetBoard);
        app.MapPost("/api/sessions", Create);
        app.MapGet("/api/sessions/{id}", Get);
        app.MapPost("/api/sessions/{id}/actions", Act);
        app.MapPost("/api/sessions/{id}/hint", Hint);

        // >>> Daily challenge routes
        app.MapGet("/api/daily", Daily);
        app.MapGet("/api/boards/{id}/info", GetBoardInfo);
        app.MapGet("/api/sessions/{id}/solution", Solution);
        app.MapPost("/api/sessions/{id}/score", SubmitScore);
        app.MapGet("/api/leaderboard/{boardId}", Leaderboard);
        // <<< Daily challenge routes
    }

    /// <summary>The reference board is returned exactly as before; generated boards use the same shape.</summary>
    public static IResult GetBoard(string id, HttpContext context, BoardCatalog boards) =>
        boards.Resolve(id) is { } entry
            ? Results.Json(entry.Board, SessionMapping.Json)
            : Error(context, 404, "NOT_FOUND", "Board not found");

    /// <summary>POST /api/sessions { "boardId": "reference" } -> 201 + Location + envelope.</summary>
    public static async Task<IResult> Create(HttpContext context, IGameRules rules, ISessionStore store, BoardCatalog boards)
    {
        // Supplied board validation.
        var body = await RequestParser.ReadObjectAsync(context);
        if (body is null) return Error(context, 400, "INVALID_REQUEST", "Body must be a JSON object.");
        if (!RequestParser.TryGetString(body.Value, "boardId", out var boardId))
            return Error(context, 400, "INVALID_REQUEST", "boardId must be a string.");
        if (boards.Resolve(boardId) is not { } entry) return Error(context, 404, "NOT_FOUND", "Board not found");

        var session = new Session(Guid.NewGuid().ToString("N"), boardId,
            rules.Start(entry.Board));

        await store.SaveAsync(session);
        GameEvents.Record("game.session", context, ("boardKind", entry.Info.Kind), ("boardId", boardId));
        return Results.Created($"/api/sessions/{session.SessionId}", session);
    }

    /// <summary>GET /api/sessions/{id} -> 200 envelope or 404 NOT_FOUND.</summary>
    public static async Task<IResult> Get(string id, HttpContext context, ISessionStore store)
    {
        var session = await store.LoadAsync(id);
        return session is null
            ? Error(context, 404, "NOT_FOUND", "Session not found")
            : Results.Ok(session);
    }

    /// <summary>POST /api/sessions/{id}/actions { "type": "move", "direction": "east" }.</summary>
    public static async Task<IResult> Act(
        string id, HttpContext context, IGameRules rules, ISessionStore store, TrainingFailures failures,
        BoardCatalog boards)
    {
        // Supplied input-shape validation: string type "move" and a known direction.
        var body = await RequestParser.ReadObjectAsync(context);
        if (body is null
            || !RequestParser.TryGetString(body.Value, "type", out var type) || type != "move"
            || !RequestParser.TryGetString(body.Value, "direction", out var direction)
            || !Academy.Rules.Rules.Directions.ContainsKey(direction))
        {
            return Error(context, 400, "INVALID_REQUEST", "Expected { \"type\": \"move\", \"direction\": \"north|east|south|west\" }.");
        }

        // Supplied load of the authoritative session.
        var session = await store.LoadAsync(id);
        if (session is null) return Error(context, 404, "NOT_FOUND", "Session not found");
        if (boards.Resolve(session.BoardId) is not { } entry) return Error(context, 404, "NOT_FOUND", "Board not found");

        // Supplied training-failure flag (TRAINING_FAILURES=1 and X-Training-Failure: after-write).
        var failAfterWrite = failures.Requested(context);

        var result = rules.Apply(entry.Board, session.State, new MoveAction(type, direction));
        GameEvents.TagAction(("boardKind", entry.Info.Kind), ("direction", direction));

        if (!result.Accepted)
        {
            GameEvents.TagAction(("code", result.Reason));
            return Error(context, 409, result.Reason!, "Move rejected; confirmed state is unchanged.");
        }

        var updated = session with { State = result.State };
        await store.SaveAsync(updated, failAfterWrite);
        // Tagged only after the save committed, so a SAVE_FAILED move never counts as a win.
        GameEvents.TagAction(("gameStatus", result.State.Status),
            ("movesUsed", entry.Board.InitialMoves - result.State.MovesRemaining), ("par", entry.Info.Par));
        return Results.Ok(updated);
    }

    /// <summary>
    /// POST /api/sessions/{id}/hint: loads the authoritative session and forwards only that board and
    /// state to the Week 3 hint server. Any client-supplied state in the body is ignored. Advice never
    /// applies an action, so nothing is saved here.
    /// </summary>
    public static async Task<IResult> Hint(
        string id, HttpContext context, ISessionStore store, HintClient hints, BoardCatalog boards)
    {
        var session = await store.LoadAsync(id);
        if (session is null) return Error(context, 404, "NOT_FOUND", "Session not found");
        if (boards.Resolve(session.BoardId) is not { } entry) return Error(context, 404, "NOT_FOUND", "Board not found");

        var stateVersion = entry.Board.InitialMoves - session.State.MovesRemaining;
        var timer = System.Diagnostics.Stopwatch.StartNew();
        var reply = await hints.AskAsync(entry.Board, session.State, stateVersion, context.TraceIdentifier);
        GameEvents.Record("game.hint", context, ("boardKind", entry.Info.Kind),
            ("source", reply?["source"]?.ToString() ?? "unavailable"), ("hintMs", timer.ElapsedMilliseconds));
        if (reply is null)
            return Error(context, 503, "HINT_UNAVAILABLE", "The hint service is unavailable; game state is unchanged.");

        reply["requestId"] = context.TraceIdentifier;
        return Results.Json(reply);
    }

    // >>> Daily challenge routes

    /// <summary>GET /api/daily -> today's (UTC) shared board and its metadata (par, number, date).</summary>
    public static IResult Daily(BoardCatalog boards)
    {
        var entry = boards.TodayDaily();
        return Results.Json(new { info = entry.Info, board = entry.Board }, SessionMapping.Json);
    }

    /// <summary>GET /api/boards/{id}/info -> kind, name, par, budget. The route itself stays secret.</summary>
    public static IResult GetBoardInfo(string id, HttpContext context, BoardCatalog boards) =>
        boards.Resolve(id) is { } entry
            ? Results.Json(entry.Info, SessionMapping.Json)
            : Error(context, 404, "NOT_FOUND", "Board not found");

    /// <summary>
    /// GET /api/sessions/{id}/solution -> the par route, only once that session is complete, so the
    /// answer can never be fetched mid-game.
    /// </summary>
    public static async Task<IResult> Solution(string id, HttpContext context, ISessionStore store, BoardCatalog boards)
    {
        var session = await store.LoadAsync(id);
        if (session is null) return Error(context, 404, "NOT_FOUND", "Session not found");
        if (session.State.Status == "playing")
            return Error(context, 409, "GAME_IN_PROGRESS", "The par route is revealed when the game is complete.");
        if (boards.Resolve(session.BoardId) is not { } entry) return Error(context, 404, "NOT_FOUND", "Board not found");
        return Results.Json(new { boardId = entry.Info.BoardId, par = entry.Info.Par, route = entry.Route }, SessionMapping.Json);
    }

    [GeneratedRegex(@"^[\p{L}\p{N} _.\-]{1,16}$")]
    private static partial Regex PlayerName();

    /// <summary>
    /// POST /api/sessions/{id}/score { "name": "Ada" } -> 201 { entry, rank, total, par }.
    /// The body carries only a display name: moves and score are read from the stored session, which only
    /// the rules can have written, so a score cannot be forged from the browser.
    /// </summary>
    public static async Task<IResult> SubmitScore(
        string id, HttpContext context, ISessionStore store, ILeaderboard leaderboard, BoardCatalog boards, TimeProvider clock)
    {
        var body = await RequestParser.ReadObjectAsync(context);
        if (body is null || !RequestParser.TryGetString(body.Value, "name", out var rawName))
            return Error(context, 400, "INVALID_REQUEST", "Expected { \"name\": \"...\" }.");
        var name = rawName.Trim();
        if (!PlayerName().IsMatch(name))
            return Error(context, 400, "INVALID_REQUEST", "Name must be 1-16 letters, digits, spaces, dots, dashes or underscores.");

        var session = await store.LoadAsync(id);
        if (session is null) return Error(context, 404, "NOT_FOUND", "Session not found");
        if (boards.Resolve(session.BoardId) is not { } entry) return Error(context, 404, "NOT_FOUND", "Board not found");
        if (entry.Info.Kind != "daily")
            return Error(context, 409, "NOT_RANKED", "Only daily challenge games go on the leaderboard.");
        if (session.State.Status != "won")
            return Error(context, 409, "NOT_WON", "Only a won game can be submitted.");

        var row = new ScoreRow
        {
            SessionId = session.SessionId,
            BoardId = session.BoardId,
            Name = name,
            MovesUsed = entry.Board.InitialMoves - session.State.MovesRemaining,
            Score = session.State.Score,
            SubmittedAtMs = clock.GetUtcNow().ToUnixTimeMilliseconds(),
        };
        try
        {
            if (!await leaderboard.TryAddAsync(row))
                return Error(context, 409, "ALREADY_SUBMITTED", "This game is already on the leaderboard.");

            var rank = await leaderboard.RankOfAsync(row.SessionId) ?? 0;
            var total = (await leaderboard.TopAsync(row.BoardId, 0)).Total;
            GameEvents.Record("game.score", context, ("boardId", row.BoardId), ("rank", rank),
                ("movesUsed", row.MovesUsed), ("par", entry.Info.Par));
            return Results.Json(new { entry = Ranking.Entry(rank, row), rank, total, par = entry.Info.Par },
                SessionMapping.Json, statusCode: 201);
        }
        catch (LeaderboardUnavailable)
        {
            return LeaderboardDown(context); // P5 gap 3: the session row was only read, never written
        }
    }

    /// <summary>GET /api/leaderboard/{boardId}?top=10 -> ranked entries (fewest moves first).</summary>
    public static async Task<IResult> Leaderboard(string boardId, HttpContext context, ILeaderboard leaderboard, BoardCatalog boards)
    {
        if (boards.Resolve(boardId) is not { Info.Kind: "daily" })
            return Error(context, 404, "NOT_FOUND", "No leaderboard for this board");
        var top = int.TryParse(context.Request.Query["top"], out var n) ? Math.Clamp(n, 1, 50) : 10;
        try
        {
            return Results.Json(await leaderboard.TopAsync(boardId, top), SessionMapping.Json);
        }
        catch (LeaderboardUnavailable)
        {
            return LeaderboardDown(context);
        }
    }

    /// <summary>P5 gap 3 (learner-01): a clear, traceable 503 instead of 500 INTERNAL_ERROR when Scores is missing.</summary>
    private static IResult LeaderboardDown(HttpContext context)
    {
        context.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("Academy.Api.Leaderboard")
            .LogWarning("Leaderboard unavailable for {RequestId}: Scores table missing (migration AddDailyScores not applied)",
                context.TraceIdentifier);
        return Error(context, 503, "LEADERBOARD_UNAVAILABLE",
            "The leaderboard is unavailable on this server; games are saved and unchanged.");
    }
    // <<< Daily challenge routes

    /// <summary>Every error carries code, message and the request's correlation ID.</summary>
    public static IResult Error(HttpContext context, int status, string code, string message) =>
        Results.Json(new ErrorBody(code, message, context.TraceIdentifier), SessionMapping.Json, statusCode: status);
}

/// <summary>Supplied parser: reads a JSON object body and checks field kinds.</summary>
public static class RequestParser
{
    public static async Task<JsonElement?> ReadObjectAsync(HttpContext context)
    {
        try
        {
            using var doc = await JsonDocument.ParseAsync(context.Request.Body);
            return doc.RootElement.ValueKind == JsonValueKind.Object ? doc.RootElement.Clone() : null;
        }
        catch (JsonException)
        {
            return null; // broken JSON (for example a lone "{") is a 400, not a 500
        }
    }

    public static bool TryGetString(JsonElement body, string name, out string value)
    {
        value = "";
        if (!body.TryGetProperty(name, out var prop) || prop.ValueKind != JsonValueKind.String) return false;
        value = prop.GetString()!;
        return true;
    }
}
