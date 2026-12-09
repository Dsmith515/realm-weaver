using System.Globalization;
using System.Threading.RateLimiting;

using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Server.Kestrel.Core;

namespace RealmWeaver.Api.Demo;

/// <summary>
/// The demo's limits (ADR 0015): who a request comes from, the write rate limits, the generation concurrency limit,
/// the request body cap and the pause switch. Registered only in demo mode.
/// </summary>
public static class DemoLimits
{
    /// <summary>Cloudflare's header for the visitor's IP. Cloudflare sets it at the edge, replacing any the visitor sent.</summary>
    public const string ClientIpHeader = "CF-Connecting-IP";

    /// <summary>What a rejected generation is told to wait, in seconds: a concurrency limit has no window to report.</summary>
    public const int GenerationRetryAfterSeconds = 2;

    /// <summary>The endpoints that run the generator or resolve a ritual. At most <c>GenerationConcurrency</c> run at once.</summary>
    public static IReadOnlySet<string> GenerationEndpoints { get; } = new HashSet<string>(StringComparer.Ordinal)
    {
        "QuickWeave", "PreviewQuickWeave", "PerformRitual", "PreviewRitual",
    };

    /// <summary>
    /// The endpoints that render a whole realm in memory. They're reads, but each one costs CPU and the full output's
    /// memory, so at most <c>ExportConcurrency</c> run at once, in a pool of their own so viewing maps can't hold up weaving.
    /// </summary>
    public static IReadOnlySet<string> ExportEndpoints { get; } = new HashSet<string>(StringComparer.Ordinal) { "ExportRealm" };

    public const string PausedTitle = "The demo is paused for maintenance.";
    public const string PausedDetail = "You can still look around. Changes are turned off for a few minutes; try again shortly.";
    public const string TooManyTitle = "Too many requests.";

    public static void AddDemoLimits(this IServiceCollection services, DemoModeOptions demo)
    {
        services.Configure<KestrelServerOptions>(kestrel => kestrel.Limits.MaxRequestBodySize = demo.MaxRequestBodyBytes);

        services.Configure<ForwardedHeadersOptions>(forwarded =>
        {
            forwarded.ForwardedHeaders = ForwardedHeaders.XForwardedFor;
            forwarded.ForwardedForHeaderName = ClientIpHeader;
            forwarded.ForwardLimit = 1;

            // Only the networks listed. (Clearing both lists and adding none would trust everyone: UseDemoLimits then
            // skips the middleware instead.)
            forwarded.KnownProxies.Clear();
            forwarded.KnownIPNetworks.Clear();
            foreach (var network in demo.ParsedTrustedProxyNetworks)
            {
                forwarded.KnownIPNetworks.Add(network);
            }
        });

        services.AddRateLimiter(limiter =>
        {
            limiter.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            limiter.OnRejected = OnRejectedAsync;
        });
        services.AddOptions<RateLimiterOptions>()
            .Configure<DemoSessions>((limiter, sessions) => limiter.GlobalLimiter = CreateLimiter(demo, sessions));
    }

    /// <summary>
    /// In demo mode, in order: the visitor's real IP (when the request comes through a trusted proxy), the pause switch,
    /// then the rate limits. Otherwise nothing. Runs after routing (implicit in a minimal app), so the limiter knows the
    /// endpoint.
    /// </summary>
    public static void UseDemoLimits(this WebApplication app, DemoModeOptions demo)
    {
        if (!demo.LimitsApply)
        {
            return;
        }

        if (demo.TrustedProxyNetworks.Count > 0)
        {
            app.UseForwardedHeaders();
        }

        if (demo.Paused)
        {
            app.Use(RefuseWritesWhilePaused);
        }

        app.UseRateLimiter();
    }

    /// <summary>
    /// The demo's limiter, chained: writes per visitor, writes in total, then generation and export concurrency. Other
    /// reads pass all three. Public for tests.
    /// </summary>
    public static PartitionedRateLimiter<HttpContext> CreateLimiter(DemoModeOptions demo, DemoSessions sessions)
    {
        var perVisitor = PartitionedRateLimiter.Create<HttpContext, string>(http =>
            IsWrite(http)
                ? RateLimitPartition.GetFixedWindowLimiter(VisitorKey(http, sessions), _ => PerMinute(demo.WritesPerVisitorPerMinute))
                : RateLimitPartition.GetNoLimiter(string.Empty));

        var allWrites = PartitionedRateLimiter.Create<HttpContext, string>(http =>
            IsWrite(http)
                ? RateLimitPartition.GetFixedWindowLimiter("writes", _ => PerMinute(demo.WritesPerMinute))
                : RateLimitPartition.GetNoLimiter(string.Empty));

        var generation = PartitionedRateLimiter.Create<HttpContext, string>(http => EndpointName(http) switch
        {
            { } name when GenerationEndpoints.Contains(name) => Concurrency("generation", demo.GenerationConcurrency, demo.GenerationQueue),
            { } name when ExportEndpoints.Contains(name) => Concurrency("export", demo.ExportConcurrency, demo.ExportQueue),
            _ => RateLimitPartition.GetNoLimiter(string.Empty),
        });

        // Visitor first, so one visitor's flood is turned away before it can fill the generation queue. The middleware
        // tries the chain without waiting and then again with a wait, so a generation that has to queue counts twice
        // against the write limits; that's the price of the order, and generous limits absorb it.
        return PartitionedRateLimiter.CreateChained(perVisitor, allWrites, generation);
    }

    /// <summary>The visitor a write counts against: their session, or their IP when they have none.</summary>
    public static string VisitorKey(HttpContext http, DemoSessions sessions) =>
        sessions.PlayerId(http) is { } playerId ? $"session:{playerId:N}" : $"ip:{ClientIp(http)}";

    /// <summary>The visitor's IP: the socket's, which the forwarded-headers middleware replaces for a trusted proxy.</summary>
    public static string ClientIp(HttpContext http) => http.Connection.RemoteIpAddress?.ToString() ?? "unknown";

    private static RateLimitPartition<string> Concurrency(string key, int permits, int queue) =>
        RateLimitPartition.GetConcurrencyLimiter(key, _ => new ConcurrencyLimiterOptions
        {
            PermitLimit = permits,
            QueueLimit = queue,
            QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
        });

    private static FixedWindowRateLimiterOptions PerMinute(int permits) => new()
    {
        PermitLimit = permits,
        Window = TimeSpan.FromMinutes(1),
        QueueLimit = 0,
        AutoReplenishment = true,
    };

    private static bool IsWrite(HttpContext http) =>
        !(HttpMethods.IsGet(http.Request.Method) || HttpMethods.IsHead(http.Request.Method) || HttpMethods.IsOptions(http.Request.Method));

    private static string? EndpointName(HttpContext http) =>
        http.GetEndpoint()?.Metadata.GetMetadata<IEndpointNameMetadata>()?.EndpointName;

    private static async ValueTask OnRejectedAsync(OnRejectedContext context, CancellationToken cancellationToken)
    {
        var http = context.HttpContext;
        var seconds = context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter)
            ? (long)Math.Ceiling(retryAfter.TotalSeconds)
            : GenerationRetryAfterSeconds;
        http.Response.Headers.RetryAfter = seconds.ToString(CultureInfo.InvariantCulture);

        await WriteProblemAsync(http, StatusCodes.Status429TooManyRequests, TooManyTitle,
            $"The demo limits how fast it changes, so everyone gets a turn. Try again in {seconds} seconds.");
    }

    private static async Task RefuseWritesWhilePaused(HttpContext http, RequestDelegate next)
    {
        // Ignoring case like routing does: /API/gm/weave reaches Quick Weave too, so it must be paused too.
        if (IsWrite(http) && http.Request.Path.StartsWithSegments("/api", StringComparison.OrdinalIgnoreCase))
        {
            http.Response.Headers.RetryAfter = "300";
            await WriteProblemAsync(http, StatusCodes.Status503ServiceUnavailable, PausedTitle, PausedDetail);
            return;
        }

        await next(http);
    }

    private static async Task WriteProblemAsync(HttpContext http, int status, string title, string detail)
    {
        // Always JSON ProblemDetails, whatever the Accept header asks for: the same shape as the API's other errors.
        await TypedResults.Problem(statusCode: status, title: title, detail: detail).ExecuteAsync(http);
    }
}
