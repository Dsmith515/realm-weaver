using System.Net;

using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;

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

        // Every test client comes from the same (missing) socket address, so without this they'd share one visitor cap.
        builder.UseSetting("DemoMode:NewVisitorsPerIpPerHour", "100000");
        builder.UseSetting("DemoMode:MaxPlayers", "100000");
    }

    /// <summary>The demo with other settings, on the same database: a host of its own, with its own limiters.</summary>
    public WebApplicationFactory<Program> With(params (string Key, string Value)[] settings) =>
        WithWebHostBuilder(builder =>
        {
            foreach (var (key, value) in settings)
            {
                builder.UseSetting(key, value);
            }

            builder.ConfigureServices(services => services.AddSingleton<IStartupFilter, SocketAddressFilter>());
        });

    /// <summary>A visitor of <paramref name="app"/>, over https like <see cref="CreateVisitor()"/>.</summary>
    public static HttpClient CreateVisitor(WebApplicationFactory<Program> app) =>
        app.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });

    /// <summary>
    /// The test server has no sockets. This gives each request the address in <see cref="SocketHeader"/>, or
    /// <see cref="WebContainer"/>, as if it came over the network, before any of the app's middleware runs.
    /// </summary>
    public const string SocketHeader = "X-Test-Socket-Address";

    public static readonly IPAddress WebContainer = IPAddress.Parse("172.30.0.5");

    private sealed class SocketAddressFilter : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            app.Use((http, nextMiddleware) =>
            {
                http.Connection.RemoteIpAddress = http.Request.Headers.TryGetValue(SocketHeader, out var address)
                    ? IPAddress.Parse(address.ToString())
                    : WebContainer;
                return nextMiddleware(http);
            });
            next(app);
        };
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
