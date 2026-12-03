using System.Diagnostics;

using RealmWeaver.Api.IntegrationTests.Infrastructure;

namespace RealmWeaver.Api.IntegrationTests;

/// <summary>What the API traces, read back from an in-memory exporter in place of the dashboard.</summary>
[Collection(PostgresApiTests.Name)]
public class TelemetryTests(RealmWeaverApiFactory factory)
{
    [Fact]
    public async Task A_request_is_traced_with_its_sql_as_child_spans()
    {
        using var client = factory.CreateClient();
        factory.ExportedSpans.Clear();

        var response = await client.GetAsync(new Uri("/api/players", UriKind.Relative));
        response.EnsureSuccessStatusCode();

        var request = await WaitForSpanAsync(span => span.Kind == ActivityKind.Server);
        Assert.Equal("GET /api/players/", request.DisplayName);

        var sql = factory.ExportedSpans.Where(span => span.Source.Name == "Npgsql").ToArray();
        Assert.NotEmpty(sql);
        Assert.All(sql, span => Assert.Equal(request.TraceId, span.TraceId));
    }

    [Fact]
    public async Task Health_probes_leave_no_traces()
    {
        using var client = factory.CreateClient();
        factory.ExportedSpans.Clear();

        foreach (var path in new[] { "/health", "/health/live", "/health/ready" })
        {
            var probe = await client.GetAsync(new Uri(path, UriKind.Relative));
            probe.EnsureSuccessStatusCode();
        }

        // A traced request afterwards proves the exporter was listening the whole time.
        var marker = await client.GetAsync(new Uri("/api/info", UriKind.Relative));
        marker.EnsureSuccessStatusCode();
        var traced = await WaitForSpanAsync(span => span.Kind == ActivityKind.Server);

        Assert.Equal("GET /api/info", traced.DisplayName);
        Assert.Single(factory.ExportedSpans);
    }

    // The server span ends just after the response is sent, so it can land a moment after the client returns.
    private async Task<Activity> WaitForSpanAsync(Func<Activity, bool> match)
    {
        for (var attempt = 0; attempt < 50; attempt++)
        {
            var span = factory.ExportedSpans.ToArray().FirstOrDefault(match);
            if (span is not null)
            {
                return span;
            }

            await Task.Delay(20);
        }

        throw new TimeoutException("No matching span was exported.");
    }
}
