using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

using Testcontainers.PostgreSql;

namespace RealmWeaver.Api.IntegrationTests.Infrastructure;

/// <summary>
/// The API in demo mode (ADR 0015), against a Postgres of its own so demo visitors and the other tests' players never
/// meet. Each client it makes is a separate visitor with its own cookies.
/// </summary>
public sealed class DemoApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    public static readonly Uri FeedbackUrl = new("https://example.com/demo-feedback");

    private readonly PostgreSqlContainer database = new PostgreSqlBuilder("postgres:17-alpine").Build();

    public async Task InitializeAsync() => await database.StartAsync();

    async Task IAsyncLifetime.DisposeAsync()
    {
        await DisposeAsync();
        await database.DisposeAsync();
    }

    /// <summary>A new visitor. Over https, because the session cookie is Secure and is only sent back over https.</summary>
    public HttpClient CreateVisitor() =>
        CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("ConnectionStrings:RealmWeaver", database.GetConnectionString());
        builder.UseSetting("DemoMode:Enabled", "true");
        builder.UseSetting("DemoMode:FeedbackUrl", FeedbackUrl.AbsoluteUri);
    }
}

/// <summary>
/// Not in parallel with the other collection: activity listeners are process-wide, so the demo app's spans would reach
/// the telemetry tests' exporter.
/// </summary>
[CollectionDefinition(Name, DisableParallelization = true)]
public sealed class DemoApiTests : ICollectionFixture<DemoApiFactory>
{
    public const string Name = "API in demo mode";
}
