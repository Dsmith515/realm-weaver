using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

using OpenTelemetry;
using OpenTelemetry.Metrics;
using OpenTelemetry.Trace;

namespace RealmWeaver.ServiceDefaults;

/// <summary>
/// Cross-cutting defaults for every Realm Weaver host: call <see cref="AddServiceDefaults{TBuilder}"/> on the builder
/// and <see cref="MapDefaultEndpoints"/> on the app. See docs/learning/opentelemetry.md.
/// </summary>
public static class ServiceDefaultsExtensions
{
    /// <summary>
    /// Our own spans and meters are named under this prefix (for example <c>RealmWeaver.Rituals</c>), so a new
    /// <see cref="System.Diagnostics.ActivitySource"/> or <see cref="System.Diagnostics.Metrics.Meter"/> is exported
    /// without touching this file.
    /// </summary>
    public const string SourcePrefix = "RealmWeaver";

    /// <summary>The tag on a health check that must pass before the host takes traffic (a dependency such as Postgres).</summary>
    public const string ReadyTag = "ready";

    /// <summary>The tag on a health check that only says the process is up.</summary>
    public const string LiveTag = "live";

    public static TBuilder AddServiceDefaults<TBuilder>(this TBuilder builder)
        where TBuilder : IHostApplicationBuilder
    {
        ArgumentNullException.ThrowIfNull(builder);

        builder.ConfigureOpenTelemetry();

        // "Self" is the only liveness check: the process answers. Dependencies are readiness checks, so a
        // database outage takes the host out of rotation instead of getting it restarted.
        builder.Services.AddHealthChecks().AddCheck("self", () => HealthCheckResult.Healthy(), [LiveTag]);

        // Every HttpClient gets a timeout, retries with backoff and a circuit breaker. Nothing calls out yet;
        // the typed clients between services (9g onwards) inherit this.
        builder.Services.ConfigureHttpClientDefaults(http => http.AddStandardResilienceHandler());

        return builder;
    }

    public static TBuilder ConfigureOpenTelemetry<TBuilder>(this TBuilder builder)
        where TBuilder : IHostApplicationBuilder
    {
        ArgumentNullException.ThrowIfNull(builder);

        // Logs go through OpenTelemetry too, so each log record carries the trace and span it happened in.
        builder.Logging.AddOpenTelemetry(logging =>
        {
            logging.IncludeFormattedMessage = true;
            logging.IncludeScopes = true;
        });

        builder.Services.AddOpenTelemetry()
            .WithMetrics(metrics => metrics
                .AddAspNetCoreInstrumentation()
                .AddHttpClientInstrumentation()
                .AddRuntimeInstrumentation()
                .AddMeter("Npgsql")
                .AddMeter($"{SourcePrefix}.*"))
            .WithTracing(tracing => tracing
                .AddSource($"{SourcePrefix}.*")
                .AddAspNetCoreInstrumentation(options => options.Filter = context => !IsHealthProbe(context))
                .AddHttpClientInstrumentation()
                // Npgsql publishes a span per SQL command, and EF Core runs through it, so no extra package is needed.
                .AddSource("Npgsql"));

        // Export only when an endpoint is configured: the AppHost and compose set one; tests and plain runs don't.
        if (!string.IsNullOrWhiteSpace(builder.Configuration["OTEL_EXPORTER_OTLP_ENDPOINT"]))
        {
            builder.Services.AddOpenTelemetry().UseOtlpExporter();
        }

        return builder;
    }

    /// <summary>
    /// The health endpoints. They're mapped in every environment, because nginx, the compose health check and the
    /// AppHost probe them, and they answer only Healthy or Unhealthy, never the check details.
    /// </summary>
    public static WebApplication MapDefaultEndpoints(this WebApplication app)
    {
        ArgumentNullException.ThrowIfNull(app);

        // The request span is filtered above, but the readiness check still queries Postgres, and that SQL span
        // would turn up as a stray trace every few seconds. Suppressing instrumentation for the whole probe drops it.
        app.UseWhen(IsHealthProbe, probe => probe.Use(async (context, next) =>
        {
            using var suppressed = SuppressInstrumentationScope.Begin();
            await next(context).ConfigureAwait(false);
        }));

        // Liveness: is the process up?
        app.MapHealthChecks("/health/live", new HealthCheckOptions { Predicate = check => check.Tags.Contains(LiveTag) });

        // Readiness: can it serve traffic?
        var readiness = new HealthCheckOptions { Predicate = check => check.Tags.Contains(ReadyTag) };
        app.MapHealthChecks("/health/ready", readiness);

        // Kept for nginx, the compose health check and the Vite proxy, which already call /health.
        app.MapHealthChecks("/health", readiness);

        return app;
    }

    // Probes arrive every few seconds and would bury the real requests in the trace list.
    private static bool IsHealthProbe(HttpContext context) =>
        context.Request.Path.StartsWithSegments("/health", StringComparison.OrdinalIgnoreCase);
}
