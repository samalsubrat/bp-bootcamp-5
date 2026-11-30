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

Console.WriteLine($"PASS HTTP integration tests (session {id})");
return 0;
