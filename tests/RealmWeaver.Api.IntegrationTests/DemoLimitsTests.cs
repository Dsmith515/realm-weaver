using System.Net;
using System.Threading.RateLimiting;

using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.Server.Kestrel.Core;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

using RealmWeaver.Api.Demo;
using RealmWeaver.Api.IntegrationTests.Infrastructure;
using RealmWeaver.Modules.Inventory.Contracts;
using RealmWeaver.Modules.Rituals.Contracts;

using static RealmWeaver.Api.IntegrationTests.Infrastructure.RitualTestKit;

namespace RealmWeaver.Api.IntegrationTests;

/// <summary>The demo's limits (ADR 0015): rate limits, size caps, visitor caps, the real client IP and the pause switch.</summary>
[Collection(DemoApiTests.Name)]
public class DemoLimitsTests(DemoApiFactory factory)
{
    private const string TrustedNetwork = "172.30.0.0/24";

    private static async Task<DemoStatus> StatusAsync(HttpClient visitor) => await visitor.GetJsonAsync<DemoStatus>("/api/demo");

    [Fact]
    public async Task Writes_past_a_visitors_limit_get_429_with_Retry_After_and_other_visitors_carry_on()
    {
        using var app = factory.With(("DemoMode:WritesPerVisitorPerMinute", "2"));
        using var visitor = DemoApiFactory.CreateVisitor(app);
        using var other = DemoApiFactory.CreateVisitor(app);
        var mine = (await StatusAsync(visitor)).PlayerId;
        var theirs = (await StatusAsync(other)).PlayerId;

        var attune = new AttuneNeedleInput(BeginnerNeedle);
        var first = await visitor.PutJsonAsync($"/api/players/{mine}/attunement", attune);
        var second = await visitor.PutJsonAsync($"/api/players/{mine}/attunement", attune);
        var third = await visitor.PutJsonAsync($"/api/players/{mine}/attunement", attune);

        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, third.StatusCode);
        Assert.InRange(third.Headers.RetryAfter?.Delta?.TotalSeconds ?? 0, 1, 60);
        Assert.Equal(DemoLimits.TooManyTitle, (await third.ReadJsonAsync<Problem>()).Title);

        // Reads aren't limited, and the limit is the visitor's own.
        Assert.Equal(HttpStatusCode.OK, (await visitor.GetAsync(new Uri($"/api/players/{mine}/inventory", UriKind.Relative))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await other.PutJsonAsync($"/api/players/{theirs}/attunement", attune)).StatusCode);
    }

    [Fact]
    public async Task Writes_from_every_visitor_share_a_total_limit()
    {
        using var app = factory.With(("DemoMode:WritesPerMinute", "1"));
        using var visitor = DemoApiFactory.CreateVisitor(app);
        using var other = DemoApiFactory.CreateVisitor(app);
        var mine = (await StatusAsync(visitor)).PlayerId;
        var theirs = (await StatusAsync(other)).PlayerId;

        var attune = new AttuneNeedleInput(BeginnerNeedle);
        Assert.Equal(HttpStatusCode.OK, (await visitor.PutJsonAsync($"/api/players/{mine}/attunement", attune)).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await other.PutJsonAsync($"/api/players/{theirs}/attunement", attune)).StatusCode);
    }

    [Fact]
    public void Generation_runs_a_few_at_a_time_and_leaves_reads_alone()
    {
        var demo = new DemoModeOptions { Enabled = true, GenerationConcurrency = 1, GenerationQueue = 0 };
        using var limiter = DemoLimits.CreateLimiter(demo, new DemoSessions(new EphemeralDataProtectionProvider()));

        using var running = limiter.AttemptAcquire(Request("POST", "QuickWeave"));
        using var waiting = limiter.AttemptAcquire(Request("POST", "PreviewRitual"));
        using var read = limiter.AttemptAcquire(Request("GET", "ListRealms"));
        using var otherWrite = limiter.AttemptAcquire(Request("PUT", "PinObjective"));

        Assert.True(running.IsAcquired);
        Assert.False(waiting.IsAcquired);
        Assert.True(read.IsAcquired);
        Assert.True(otherWrite.IsAcquired);
        Assert.Equal(
            DemoLimits.GenerationEndpoints.Order(StringComparer.Ordinal),
            ["PerformRitual", "PreviewQuickWeave", "PreviewRitual", "QuickWeave"]);
        Assert.Empty(DemoLimits.GenerationEndpoints.Except(DemoRules.ByEndpointName.Keys));
    }

    [Fact]
    public void Exports_run_a_few_at_a_time_in_a_pool_of_their_own()
    {
        var demo = new DemoModeOptions { Enabled = true, GenerationConcurrency = 1, GenerationQueue = 0, ExportConcurrency = 1, ExportQueue = 0 };
        using var limiter = DemoLimits.CreateLimiter(demo, new DemoSessions(new EphemeralDataProtectionProvider()));

        using var rendering = limiter.AttemptAcquire(Request("GET", "ExportRealm"));
        using var waiting = limiter.AttemptAcquire(Request("GET", "ExportRealm"));
        using var weave = limiter.AttemptAcquire(Request("POST", "QuickWeave"));
        using var read = limiter.AttemptAcquire(Request("GET", "GetRealm"));

        Assert.True(rendering.IsAcquired);
        Assert.False(waiting.IsAcquired);
        Assert.True(weave.IsAcquired);
        Assert.True(read.IsAcquired);
        Assert.Empty(DemoLimits.ExportEndpoints.Except(DemoRules.ByEndpointName.Keys));
    }

    private static DefaultHttpContext Request(string method, string endpointName)
    {
        var http = new DefaultHttpContext();
        http.Request.Method = method;
        http.SetEndpoint(new Endpoint(null, new EndpointMetadataCollection(new EndpointNameMetadata(endpointName)), endpointName));
        return http;
    }

    [Fact]
    public async Task Sizes_past_the_demo_caps_are_refused_in_validation()
    {
        using var visitor = factory.CreateVisitor();
        var status = await StatusAsync(visitor);
        var player = status.PlayerId!.Value;
        var max = status.MaxRealmSize!.Value;
        var threadId = (await visitor.GetJsonAsync<List<InventoryItemDto>>($"/api/players/{player}/inventory"))
            .First(i => i.Component.Type == Modules.Catalog.Contracts.ComponentType.Thread).Component.Id;

        var atCap = await visitor.PostJsonAsync("/api/gm/weave/preview", new QuickWeaveRequest(BeginnerNeedle, Width: max, Height: max));
        var tooWide = await visitor.PostJsonAsync("/api/gm/weave/preview", new QuickWeaveRequest(BeginnerNeedle, Width: max + 1));
        var tooMany = await visitor.PostJsonAsync("/api/rituals/preview", new RitualPreviewRequest(player, EventCount: status.MaxEventCount + 1));
        var longNotes = await visitor.PutJsonAsync(
            $"/api/players/{player}/inventory/{threadId}/notes", new InventoryNotesInput(new string('x', new DemoModeOptions().MaxNotesLength + 1)));

        Assert.Equal(HttpStatusCode.OK, atCap.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, tooWide.StatusCode);
        Assert.Contains("width", (await tooWide.ReadJsonAsync<Problem>()).Errors!.Keys);
        Assert.Equal(HttpStatusCode.BadRequest, tooMany.StatusCode);
        Assert.Contains("eventCount", (await tooMany.ReadJsonAsync<Problem>()).Errors!.Keys);
        Assert.Equal(HttpStatusCode.BadRequest, longNotes.StatusCode);
        Assert.Contains("notes", (await longNotes.ReadJsonAsync<Problem>()).Errors!.Keys);
    }

    [Theory]
    [InlineData(null, null)]
    [InlineData(20, null)]
    [InlineData(null, 20)]
    public async Task A_Quick_Weave_that_leaves_a_size_out_stays_within_the_cap(int? width, int? height)
    {
        await using var app = factory.With(("DemoMode:MaxRealmSize", "20"));
        using var visitor = DemoApiFactory.CreateVisitor(app);
        await StatusAsync(visitor);

        for (var i = 0; i < 5; i++)
        {
            // A field coating: now and then the generator can't fit a dungeon's rooms on a floor this small.
            var response = await visitor.PostJsonAsync("/api/gm/weave", new QuickWeaveRequest(CoatingId: BeastwardWax, Width: width, Height: height));
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            var woven = await response.ReadJsonAsync<QuickWeaveResultDto>();

            var realm = (await GetRealmAsync(visitor, woven.RealmId)).Summary;
            Assert.InRange(realm.Width, 15, 20);
            Assert.InRange(realm.Height, 15, 20);
            Assert.Equal(width ?? realm.Width, realm.Width);
            Assert.Equal(height ?? realm.Height, realm.Height);
        }
    }

    [Theory]
    [InlineData(null, null)]
    [InlineData(50, null)]
    [InlineData(null, 50)]
    public async Task A_size_left_out_is_chosen_large_enough_for_the_events_asked_for(int? width, int? height)
    {
        await using var app = factory.With(("DemoMode:MaxRealmSize", "60"));
        using var visitor = DemoApiFactory.CreateVisitor(app);
        await StatusAsync(visitor);

        for (var i = 0; i < 8; i++)
        {
            // 20 events need at least 2,400 tiles; a field coating, because a dungeon takes no event count.
            var response = await visitor.PostJsonAsync(
                "/api/gm/weave", new QuickWeaveRequest(CoatingId: BeastwardWax, Width: width, Height: height, EventCount: 20));
            Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync());

            var realm = (await GetRealmAsync(visitor, (await response.ReadJsonAsync<QuickWeaveResultDto>()).RealmId)).Summary;
            Assert.InRange(realm.Width, 15, 60);
            Assert.InRange(realm.Height, 15, 60);
        }
    }

    [Fact]
    public async Task A_ritual_that_leaves_the_size_out_stays_within_the_cap_and_still_replays_and_reopens()
    {
        await using var app = factory.With(("DemoMode:MaxRealmSize", "20"));
        using var visitor = DemoApiFactory.CreateVisitor(app);
        var player = (await StatusAsync(visitor)).PlayerId!.Value;
        foreach (var componentId in new[] { WheatgoldThread, BrigandsPitch })
        {
            var grant = await visitor.PostJsonAsync($"/api/components/{componentId}/assign", new AssignComponentInput(player, 3));
            Assert.Equal(HttpStatusCode.OK, grant.StatusCode);
        }

        var selection = new RitualSelection(player, BeginnerNeedle, WheatgoldThread, BrigandsPitch);
        var key = $"capped-{Guid.NewGuid()}";

        var first = await PerformOkAsync(visitor, selection, key);
        var replay = await PerformAsync(visitor, selection, key);
        var reopened = await PerformOkAsync(visitor, selection);

        var realm = await GetRealmAsync(visitor, first.RealmId);
        Assert.InRange(realm.Summary.Width, 15, 20);
        Assert.InRange(realm.Summary.Height, 15, 20);

        // The cap fills the size in after the request is hashed, so a retry is still the same request...
        Assert.Equal(HttpStatusCode.OK, replay.StatusCode);
        Assert.Equal(first, await replay.ReadJsonAsync<RitualResultDto>());

        // ...and it doesn't count as a size the visitor chose, so the same ingredients still reopen the same realm.
        Assert.Equal(first.MapId, reopened.MapId);
        Assert.Equal(realm.AreasJson("terrainRows"), (await GetRealmAsync(visitor, reopened.RealmId)).AreasJson("terrainRows"));
    }

    [Fact]
    public async Task A_map_from_before_the_cap_was_lowered_is_refused()
    {
        using var earlier = factory.CreateVisitor();
        await StatusAsync(earlier);
        var woven = await (await earlier.PostJsonAsync("/api/gm/weave", new QuickWeaveRequest(CoatingId: BeastwardWax, Width: 40, Height: 18))).ReadJsonAsync<QuickWeaveResultDto>();

        await using var app = factory.With(("DemoMode:MaxRealmSize", "20"));
        using var visitor = DemoApiFactory.CreateVisitor(app);
        var player = (await StatusAsync(visitor)).PlayerId!.Value;

        var weave = await visitor.PostJsonAsync("/api/gm/weave", new QuickWeaveRequest(MapId: woven.MapId));
        var ritual = await PreviewAsync(visitor, new RitualPreviewRequest(player, MapId: woven.MapId));

        Assert.Equal(HttpStatusCode.BadRequest, weave.StatusCode);
        Assert.Contains("mapId", (await weave.ReadJsonAsync<Problem>()).Errors!.Keys);
        Assert.Contains(ritual.Issues, i => i.Field == "mapId" && i.Message.Contains("at most 20", StringComparison.Ordinal));
    }

    [Fact]
    public async Task The_most_events_the_demo_offers_can_be_woven()
    {
        using var visitor = factory.CreateVisitor();
        var most = (await StatusAsync(visitor)).MaxEventCount;

        var response = await visitor.PostJsonAsync("/api/gm/weave", new QuickWeaveRequest(CoatingId: BeastwardWax, EventCount: most));

        Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData("DemoMode:MaxRealmSize", "14")]   // below the generator's smallest realm
    [InlineData("DemoMode:MaxRealmSize", "100")]  // a 100x100 realm may roll 50 events, over the event cap
    [InlineData("DemoMode:MaxEventCount", "24")]  // a 60x60 realm may roll 25
    public void Caps_the_generator_could_not_keep_to_stop_the_app_at_startup(string key, string value)
    {
        using var app = factory.With((key, value));

        Assert.Throws<OptionsValidationException>(() => app.CreateClient());
    }

    [Fact]
    public void Request_bodies_are_capped_in_Kestrel()
    {
        var kestrel = factory.Services.GetRequiredService<IOptions<KestrelServerOptions>>().Value;

        Assert.Equal(new DemoModeOptions().MaxRequestBodyBytes, kestrel.Limits.MaxRequestBodySize);
    }

    [Fact]
    public async Task Past_the_hourly_cap_for_an_IP_a_new_visitor_gets_no_player_and_no_session()
    {
        using var app = factory.With(("DemoMode:NewVisitorsPerIpPerHour", "1"), ("DemoMode:TrustedProxyNetworks:0", TrustedNetwork));

        var first = await StatusAsync(Visitor(app, clientIp: "203.0.113.1"));
        var players = await PlayerCountAsync(app);
        var response = await Visitor(app, clientIp: "203.0.113.1").GetAsync(new Uri("/api/demo", UriKind.Relative));
        var second = await response.ReadJsonAsync<DemoStatus>();
        Assert.Equal(players, await PlayerCountAsync(app));

        var elsewhere = await StatusAsync(Visitor(app, clientIp: "203.0.113.2"));
        Assert.Equal(players + 1, await PlayerCountAsync(app));

        Assert.False(first.Full);
        Assert.True(second.Full);
        Assert.Null(second.PlayerId);
        Assert.False(response.Headers.Contains("Set-Cookie"));
        Assert.False(elsewhere.Full);
        Assert.NotEqual(first.PlayerId, elsewhere.PlayerId);
    }

    [Fact]
    public async Task The_client_IP_header_is_ignored_unless_it_comes_through_the_web_container()
    {
        using var app = factory.With(("DemoMode:NewVisitorsPerIpPerHour", "1"), ("DemoMode:TrustedProxyNetworks:0", TrustedNetwork));

        // Straight to the API from elsewhere: both count as the socket's address, whatever they claim.
        await StatusAsync(Visitor(app, clientIp: "198.51.100.1", socket: "192.0.2.9"));
        var players = await PlayerCountAsync(app);
        await StatusAsync(Visitor(app, clientIp: "198.51.100.2", socket: "192.0.2.9"));

        Assert.Equal(players, await PlayerCountAsync(app));
    }

    [Fact]
    public async Task Past_the_total_cap_a_new_visitor_gets_no_player_and_no_existing_player_is_handed_out()
    {
        using var app = factory.With(("DemoMode:NewVisitorsPerIpPerHour", "100000"));
        using var owner = DemoApiFactory.CreateVisitor(app);
        var mine = await StatusAsync(owner); // at least one player exists
        var players = await PlayerCountAsync(app);

        using var capped = factory.With(("DemoMode:MaxPlayers", players.ToString(System.Globalization.CultureInfo.InvariantCulture)));
        using var latecomer = DemoApiFactory.CreateVisitor(capped);
        var status = await StatusAsync(latecomer);

        Assert.True(status.Full);
        Assert.Null(status.PlayerId);
        Assert.Equal(players, await PlayerCountAsync(capped));
        var read = await latecomer.GetAsync(new Uri($"/api/players/{mine.PlayerId}/inventory", UriKind.Relative));
        Assert.Equal(HttpStatusCode.Forbidden, read.StatusCode);
    }

    [Fact]
    public async Task While_paused_writes_get_503_and_reads_still_work()
    {
        using var app = factory.With(("DemoMode:Paused", "true"));
        using var visitor = DemoApiFactory.CreateVisitor(app);

        var status = await StatusAsync(visitor);
        var write = await visitor.PostJsonAsync("/api/gm/weave/preview", new QuickWeaveRequest(BeginnerNeedle));
        var read = await visitor.GetAsync(new Uri("/api/realms", UriKind.Relative));

        // Routing ignores case, so the pause must too.
        HttpResponseMessage[] mixedCase =
        [
            await visitor.PostJsonAsync("/API/gm/weave", new QuickWeaveRequest(BeginnerNeedle)),
            await visitor.PostJsonAsync("/Api/Gm/Weave/Preview", new QuickWeaveRequest(BeginnerNeedle)),
        ];

        Assert.True(status.Paused);
        Assert.Null(status.PlayerId);
        Assert.All(mixedCase, r => Assert.Equal(HttpStatusCode.ServiceUnavailable, r.StatusCode));
        Assert.Equal(HttpStatusCode.ServiceUnavailable, write.StatusCode);
        Assert.NotNull(write.Headers.RetryAfter);
        Assert.Equal(DemoLimits.PausedTitle, (await write.ReadJsonAsync<Problem>()).Title);
        Assert.Equal(HttpStatusCode.OK, read.StatusCode);
    }

    private static HttpClient Visitor(WebApplicationFactory<Program> app, string clientIp, string? socket = null)
    {
        var client = DemoApiFactory.CreateVisitor(app);
        client.DefaultRequestHeaders.Add(DemoLimits.ClientIpHeader, clientIp);
        if (socket is not null)
        {
            client.DefaultRequestHeaders.Add(DemoApiFactory.SocketHeader, socket);
        }

        return client;
    }

    private static async Task<int> PlayerCountAsync(WebApplicationFactory<Program> app)
    {
        using var scope = app.Services.CreateScope();
        var inventory = scope.ServiceProvider.GetRequiredService<IInventoryModule>();
        return (await inventory.ListPlayersPageAsync(null, 1, 1, [])).TotalCount;
    }
}
