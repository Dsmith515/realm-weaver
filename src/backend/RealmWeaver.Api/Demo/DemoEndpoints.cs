using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.Extensions.Options;

using RealmWeaver.Modules.Inventory.Contracts;

namespace RealmWeaver.Api.Demo;

/// <summary>
/// What the frontend needs to know about the demo. With demo mode off it says <c>enabled: false</c> and nothing else,
/// so the app can always ask. <see cref="FeedbackUrl"/> is absolute. <see cref="MaxRealmSize"/> and
/// <see cref="MaxEventCount"/> are the demo's caps on what a visitor may ask for, below the generator's own limits.
/// </summary>
public sealed record DemoStatus(
    bool Enabled, bool Paused, Guid? PlayerId, string? PlayerName, DateTimeOffset? NextResetUtc, string? FeedbackUrl, int? MaxRealmSize, int? MaxEventCount)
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
                + "visitor shares an existing player instead. While the demo is paused no new player is created.");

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
        if (player is null && !demo.Paused)
        {
            player = await visitors.PlayerForNewVisitorAsync(DemoLimits.ClientIp(http), inventory, cancellationToken);
            sessions.Start(http, player.Id, nextReset);
        }

        return TypedResults.Ok(new DemoStatus(
            true, demo.Paused, player?.Id, player?.Name, nextReset, demo.FeedbackUrl?.AbsoluteUri, demo.MaxRealmSize, demo.MaxEventCount));
    }
}
