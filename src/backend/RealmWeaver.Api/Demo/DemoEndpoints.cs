using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.Extensions.Options;

using RealmWeaver.Modules.Inventory.Contracts;

namespace RealmWeaver.Api.Demo;

/// <summary>
/// What the frontend needs to know about the demo. With demo mode off it says <c>enabled: false</c> and nothing else,
/// so the app can always ask. <see cref="FeedbackUrl"/> is absolute. <see cref="MaxRealmSize"/> and
/// <see cref="MaxEventCount"/> are the demo's caps on what a visitor may ask for, below the generator's own limits.
/// <see cref="Full"/> means a cap on new players was reached, so this visitor has no player (and no session) for now.
/// </summary>
public sealed record DemoStatus(
    bool Enabled,
    bool Paused,
    Guid? PlayerId,
    string? PlayerName,
    DateTimeOffset? NextResetUtc,
    string? FeedbackUrl,
    int? MaxRealmSize,
    int? MaxEventCount,
    bool Full = false)
{
    public static readonly DemoStatus Off = new(false, false, null, null, null, null, null, null);
}

internal static class DemoEndpoints
{
    public static void MapDemoStatus(this IEndpointRouteBuilder app) =>
        app.MapGet("/api/demo", GetAsync).WithTags("Demo").WithName("GetDemoStatus")
            .WithDescription(
                "Whether this is the public demo and, if it is, the visitor's player and when the demo next resets. The first call "
                + "starts the visitor's session (an HttpOnly cookie) and creates their player, with a generated name and the starter kit; "
                + "later calls return the same player until the reset. Past the caps on new players (per IP an hour, and in total) a new "
                + "visitor gets no player and `full: true`; ask again later. While the demo is paused no new player is created.");

    private static async Task<Ok<DemoStatus>> GetAsync(
        HttpContext http,
        IOptions<DemoModeOptions> options,
        DemoSessions sessions,
        DemoVisitors visitors,
        IInventoryModule inventory,
        TimeProvider clock,
        CancellationToken cancellationToken)
    {
        // The answer depends on the cookie, and the first one creates a player: never from a cache.
        http.Response.Headers.CacheControl = "no-store";

        var demo = options.Value;
        if (!demo.Enabled)
        {
            return TypedResults.Ok(DemoStatus.Off);
        }

        var nextReset = demo.NextResetAfter(clock.GetUtcNow());

        // The player is gone after a reset (or the cookie is from another database): start again.
        var player = sessions.PlayerId(http) is { } id ? await inventory.GetPlayerAsync(id, cancellationToken) : null;
        var full = false;
        if (player is null && !demo.Paused)
        {
            // Past a cap there's no player to give: never someone else's, whose notes and items the session would open.
            player = await visitors.PlayerForNewVisitorAsync(DemoLimits.ClientIp(http), inventory, cancellationToken);
            if (player is null)
            {
                full = true;
            }
            else
            {
                sessions.Start(http, player.Id, nextReset);
            }
        }

        return TypedResults.Ok(new DemoStatus(
            true, demo.Paused, player?.Id, player?.Name, nextReset, demo.FeedbackUrl?.AbsoluteUri, demo.MaxRealmSize, demo.MaxEventCount, full));
    }
}
