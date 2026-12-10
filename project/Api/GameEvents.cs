using System.Diagnostics;

namespace Academy.Api;

// >>> Game dashboard telemetry.
// Extra spans and tags on the supplied Academy.Game source, so they reach the same collector -> Loki ->
// Grafana path as the W5.07 game.action records. Additive only: game.action keeps every tag the action
// middleware sets (requestId, status, outcome, traceId, durationMs); handlers add game context to it.
// Records carry codes, counts and IDs only: never request bodies, player names or database content.

public static class GameEvents
{
    /// <summary>Adds tags to the current game.action span (started by the action middleware in Program.cs).</summary>
    public static void TagAction(params (string Key, object? Value)[] tags)
    {
        var current = Activity.Current;
        if (current is null || current.Source != Telemetry.Actions || current.DisplayName != "game.action") return;
        foreach (var (key, value) in tags) current.SetTag(key, value);
    }

    /// <summary>One short span for a notable event (game.session, game.hint, game.score).</summary>
    public static void Record(string name, HttpContext context, params (string Key, object? Value)[] tags)
    {
        using var span = Telemetry.Actions.StartActivity(name);
        if (span is null) return; // no collector configured: nothing listens, nothing is built
        span.SetTag("requestId", context.TraceIdentifier);
        foreach (var (key, value) in tags) span.SetTag(key, value);
    }
}
// <<< Game dashboard telemetry
