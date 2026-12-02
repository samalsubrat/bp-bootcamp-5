using System.Net.Http.Json;
using System.Text;
using System.Text.Json.Nodes;
using static FixtureSupport;

// HTTP integration tests: routing, JSON parsing, dependency injection, the real rule library and the
// SQLite store, through a real local Kestrel process. Run with run.py (it supplies BASE_URL).

var client = CreateClient();

// --- Supplied accepted flow ---------------------------------------------------------------------
var created = await client.PostAsJsonAsync("/api/sessions", new { boardId = "reference" });
Check((int)created.StatusCode == 201, "create returns 201");
var session = await ReadJsonAsync(created);
var id = session["sessionId"]!.GetValue<string>();
Check(JsonNode.DeepEquals(session["state"], FixtureState("F01")), "created state equals F01");

var east = await MoveAsync(client, id, "east");
Check((int)east.StatusCode == 200, "legal East returns 200");
var confirmed = await ReadJsonAsync(east);
Check(confirmed["state"]!["position"]!["x"]!.GetValue<int>() == 1, "East moves to x=1");
Check(confirmed["state"]!["movesRemaining"]!.GetValue<int>() == 5, "East leaves five moves");
Check(JsonNode.DeepEquals(confirmed, await GetSessionAsync(client, id)), "subsequent GET equals the confirmed envelope");

// --- Rejected flow ------------------------------------------------------------------------------
// >>> W5.06 owned: domain rejection and malformed JSON assertions
// South after East hits the centre wall: 409 ILLEGAL_ACTION and nothing stored changes.
var south = await MoveAsync(client, id, "south");
Check((int)south.StatusCode == 409, "South into the wall returns 409");
CheckError(await ReadJsonAsync(south), "ILLEGAL_ACTION", "South into the wall");
Check(JsonNode.DeepEquals(confirmed, await GetSessionAsync(client, id)), "GET after the wall equals the confirmed envelope");

// Raw "{" cannot be produced by serialising an object, so StringContent is used.
var malformed = await client.PostAsync($"/api/sessions/{id}/actions",
    new StringContent("{", Encoding.UTF8, "application/json"));
Check((int)malformed.StatusCode == 400, "malformed JSON returns 400");
CheckError(await ReadJsonAsync(malformed), "INVALID_REQUEST", "malformed JSON");
Check(JsonNode.DeepEquals(confirmed, await GetSessionAsync(client, id)), "GET after malformed JSON equals the confirmed envelope");

// Independently chosen case: a well-formed body with an unknown direction is input, not a rule: 400.
var unknown = await MoveAsync(client, id, "up");
Check((int)unknown.StatusCode == 400, "unknown direction 'up' returns 400");
CheckError(await ReadJsonAsync(unknown), "INVALID_REQUEST", "unknown direction");
Check(JsonNode.DeepEquals(confirmed, await GetSessionAsync(client, id)), "GET after the unknown direction is unchanged");
// <<< W5.06 owned

// --- Supplied atomic save check (only when the host runs with TRAINING_FAILURES=1) ---------------
if (Environment.GetEnvironmentVariable("TRAINING_FAILURES") == "1")
{
    var request = new HttpRequestMessage(HttpMethod.Post, $"/api/sessions/{id}/actions")
    {
        Content = JsonContent.Create(new { type = "move", direction = "east" }),
    };
    request.Headers.Add("X-Training-Failure", "after-write");
    var failed = await client.SendAsync(request);
    Check((int)failed.StatusCode == 500, "after-write failure returns 500");
    CheckError(await ReadJsonAsync(failed), "SAVE_FAILED", "after-write failure");
    Check(JsonNode.DeepEquals(confirmed, await GetSessionAsync(client, id)), "GET after SAVE_FAILED keeps every confirmed field");
}

// --- Completed sessions and missing sessions ----------------------------------------------------
// >>> P5 owned (learner-01): a completed session cannot change; a missing session is a clear 404
// Win through the real rules: East, East, South, South from F01 ends in the F06 expected state.
var winCreated = await client.PostAsJsonAsync("/api/sessions", new { boardId = "reference" });
Check((int)winCreated.StatusCode == 201, "second session: create returns 201");
var winId = (await ReadJsonAsync(winCreated))["sessionId"]!.GetValue<string>();
JsonNode won = null!;
foreach (var direction in new[] { "east", "east", "south", "south" })
{
    var step = await MoveAsync(client, winId, direction);
    Check((int)step.StatusCode == 200, $"win path: {direction} returns 200");
    won = await ReadJsonAsync(step);
}
Check(JsonNode.DeepEquals(won["state"], FixtureState("F06")), "East/East/South/South: won at (2,2), score 10, two moves, t1 (F06)");
Check(JsonNode.DeepEquals(won, await GetSessionAsync(client, winId)), "GET after the win equals the won envelope");

// After completion a well-formed move is a rule rejection (F09A): 409 GAME_COMPLETE, correlated, unchanged.
var afterWin = await SendWithRequestIdAsync(client, $"/api/sessions/{winId}/actions", """{"type":"move","direction":"west"}""", "p5-http-after-win");
Check((int)afterWin.StatusCode == 409, "move after the win returns 409");
var afterWinBody = await ReadJsonAsync(afterWin);
CheckError(afterWinBody, "GAME_COMPLETE", "move after the win");
Check(afterWinBody["requestId"]!.GetValue<string>() == "p5-http-after-win", "move after the win: body requestId is the sent X-Request-Id");
Check(afterWin.Headers.GetValues("X-Request-Id").Single() == "p5-http-after-win", "move after the win: X-Request-Id header matches the body");
Check(JsonNode.DeepEquals(won, await GetSessionAsync(client, winId)), "GET after the rejected move equals the won envelope (every field)");

// Input shape is validated before the session is loaded: malformed JSON on a completed session is still 400.
var malformedAfterWin = await SendWithRequestIdAsync(client, $"/api/sessions/{winId}/actions", "{", "p5-http-malformed-after-win");
Check((int)malformedAfterWin.StatusCode == 400, "malformed JSON on a completed session returns 400");
CheckError(await ReadJsonAsync(malformedAfterWin), "INVALID_REQUEST", "malformed JSON on a completed session");
Check(JsonNode.DeepEquals(won, await GetSessionAsync(client, winId)), "GET after malformed JSON on a completed session is unchanged");

// Lose by spending all six moves without the treasure, then the same rejection applies (F09B).
var lossCreated = await client.PostAsJsonAsync("/api/sessions", new { boardId = "reference" });
Check((int)lossCreated.StatusCode == 201, "third session: create returns 201");
var lossId = (await ReadJsonAsync(lossCreated))["sessionId"]!.GetValue<string>();
JsonNode lost = null!;
foreach (var direction in new[] { "east", "west", "east", "west", "east", "west" })
{
    var step = await MoveAsync(client, lossId, direction);
    Check((int)step.StatusCode == 200, $"loss path: {direction} returns 200");
    lost = await ReadJsonAsync(step);
}
Check(lost["state"]!["status"]!.GetValue<string>() == "lost" && lost["state"]!["movesRemaining"]!.GetValue<int>() == 0
      && lost["state"]!["score"]!.GetValue<int>() == 0, "six moves without the treasure: lost, zero moves, score 0");
var afterLoss = await MoveAsync(client, lossId, "east");
Check((int)afterLoss.StatusCode == 409, "move after the loss returns 409");
CheckError(await ReadJsonAsync(afterLoss), "GAME_COMPLETE", "move after the loss");
Check(JsonNode.DeepEquals(lost, await GetSessionAsync(client, lossId)), "GET after the rejected move equals the lost envelope");

// The browser's reload path asks for a stored ID; an unknown one must be a clear 404, never a new game.
var missing = await client.GetAsync($"/api/sessions/{new string('0', 32)}");
Check((int)missing.StatusCode == 404, "GET of an unknown session returns 404");
CheckError(await ReadJsonAsync(missing), "NOT_FOUND", "unknown session");

static Task<HttpResponseMessage> SendWithRequestIdAsync(HttpClient http, string path, string rawJson, string requestId)
{
    var message = new HttpRequestMessage(HttpMethod.Post, path) { Content = new StringContent(rawJson, Encoding.UTF8, "application/json") };
    message.Headers.Add("X-Request-Id", requestId);
    return http.SendAsync(message);
}
// <<< P5 owned

// --- Daily challenge: generated board, par, verified leaderboard ----------------------------------
// >>> Daily challenge
var daily = await ReadJsonAsync(await client.GetAsync("/api/daily"));
var dailyInfo = daily["info"]!;
var dailyBoard = daily["board"]!;
var dailyId = dailyInfo["boardId"]!.GetValue<string>();
Check(dailyInfo["kind"]!.GetValue<string>() == "daily" && dailyId.StartsWith("daily-"), $"GET /api/daily names today's board ({dailyId})");
Check(JsonNode.DeepEquals(dailyBoard, await ReadJsonAsync(await client.GetAsync($"/api/boards/{dailyId}"))),
    "the daily board is deterministic: /api/daily and /api/boards/{id} agree");
var futureBoard = await client.GetAsync("/api/boards/daily-2099-01-01");
Check((int)futureBoard.StatusCode == 404, "a future daily board is not released (404)");

// The test solves the board itself (independent BFS), so the server's par is checked, not trusted.
var path = SolveBoard(dailyBoard);
var par = dailyInfo["par"]!.GetValue<int>();
Check(path is not null && path.Count == par, $"independent solver agrees with the server's par ({path?.Count} vs {par})");
Check(dailyBoard["initialMoves"]!.GetValue<int>() > par, "the move budget leaves slack above par");

var dailyCreated = await client.PostAsJsonAsync("/api/sessions", new { boardId = dailyId });
Check((int)dailyCreated.StatusCode == 201, "create a daily session returns 201");
var dailySession = (await ReadJsonAsync(dailyCreated))["sessionId"]!.GetValue<string>();

var earlyScore = await client.PostAsJsonAsync($"/api/sessions/{dailySession}/score", new { name = "Early" });
Check((int)earlyScore.StatusCode == 409, "score before winning returns 409");
CheckError(await ReadJsonAsync(earlyScore), "NOT_WON", "score before winning");
var earlySolution = await client.GetAsync($"/api/sessions/{dailySession}/solution");
Check((int)earlySolution.StatusCode == 409, "the par route stays secret while playing (409)");
CheckError(await ReadJsonAsync(earlySolution), "GAME_IN_PROGRESS", "solution while playing");

JsonNode dailyWon = null!;
foreach (var direction in path!)
{
    var step = await MoveAsync(client, dailySession, direction);
    Check((int)step.StatusCode == 200, $"daily route: {direction} returns 200");
    dailyWon = await ReadJsonAsync(step);
}
Check(dailyWon["state"]!["status"]!.GetValue<string>() == "won", "the par route wins the daily board");

var solution = await ReadJsonAsync(await client.GetAsync($"/api/sessions/{dailySession}/solution"));
Check(solution["route"]!.AsArray().Count == par, "after the game the par route is revealed with par steps");

// The body may claim anything; the server records moves and score from the stored session.
var submitted = await client.PostAsJsonAsync($"/api/sessions/{dailySession}/score", new { name = "Tester", movesUsed = 1, score = 9999 });
Check((int)submitted.StatusCode == 201, "score for a won daily game returns 201");
var entry = (await ReadJsonAsync(submitted))["entry"]!;
Check(entry["movesUsed"]!.GetValue<int>() == par && entry["score"]!.GetValue<int>() == dailyWon["state"]!["score"]!.GetValue<int>(),
    "the recorded moves and score come from the stored session, not the request body");
var again = await client.PostAsJsonAsync($"/api/sessions/{dailySession}/score", new { name = "Tester" });
Check((int)again.StatusCode == 409, "a second submission for the same game returns 409");
CheckError(await ReadJsonAsync(again), "ALREADY_SUBMITTED", "second submission");

var unranked = await client.PostAsJsonAsync($"/api/sessions/{winId}/score", new { name = "Classic" });
Check((int)unranked.StatusCode == 409, "a won classic game is not ranked (409)");
CheckError(await ReadJsonAsync(unranked), "NOT_RANKED", "classic score");
var badName = await client.PostAsJsonAsync($"/api/sessions/{dailySession}/score", new { name = "<script>" });
Check((int)badName.StatusCode == 400, "an unsafe name returns 400");

var board = await ReadJsonAsync(await client.GetAsync($"/api/leaderboard/{dailyId}"));
Check(board["entries"]!.AsArray().Any(e => e!["sessionId"]!.GetValue<string>() == dailySession && e["name"]!.GetValue<string>() == "Tester"),
    "the leaderboard lists the verified entry");
// <<< Daily challenge

Console.WriteLine($"PASS HTTP integration tests (session {id})");
return 0;

// Independent breadth-first search over (position, treasures collected): the shortest winning route.
static List<string>? SolveBoard(JsonNode b)
{
    int w = b["width"]!.GetValue<int>(), h = b["height"]!.GetValue<int>();
    var walls = b["walls"]!.AsArray().Select(p => (p!["x"]!.GetValue<int>(), p["y"]!.GetValue<int>())).ToHashSet();
    var treasures = b["treasures"]!.AsArray().Select(t => (t!["x"]!.GetValue<int>(), t["y"]!.GetValue<int>())).ToList();
    var start = (b["start"]!["x"]!.GetValue<int>(), b["start"]!["y"]!.GetValue<int>());
    var exit = (b["exit"]!["x"]!.GetValue<int>(), b["exit"]!["y"]!.GetValue<int>());
    var all = (1 << treasures.Count) - 1;
    var steps = new (string Name, int Dx, int Dy)[] { ("north", 0, -1), ("east", 1, 0), ("south", 0, 1), ("west", -1, 0) };
    var seen = new Dictionary<(int, int, int), ((int, int, int)?, string?)> { [(start.Item1, start.Item2, 0)] = (null, null) };
    var queue = new Queue<(int X, int Y, int Mask)>([(start.Item1, start.Item2, 0)]);
    while (queue.Count > 0)
    {
        var cur = queue.Dequeue();
        foreach (var (name, dx, dy) in steps)
        {
            int x = cur.X + dx, y = cur.Y + dy;
            if (x < 0 || y < 0 || x >= w || y >= h || walls.Contains((x, y))) continue;
            var i = treasures.IndexOf((x, y));
            var mask = i >= 0 ? cur.Mask | (1 << i) : cur.Mask;
            var next = (x, y, mask);
            if (seen.ContainsKey(next)) continue;
            seen[next] = (cur, name);
            if ((x, y) == exit && mask == all)
            {
                var route = new List<string>();
                for (var at = ((int, int, int)?)next; seen[at.Value].Item2 is { } move; at = seen[at.Value].Item1) route.Add(move);
                route.Reverse();
                return route;
            }
            queue.Enqueue(next);
        }
    }
    return null;
}
