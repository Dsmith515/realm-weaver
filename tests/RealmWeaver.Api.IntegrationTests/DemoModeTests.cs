using System.Net;

using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;

using RealmWeaver.Api.Demo;
using RealmWeaver.Api.IntegrationTests.Infrastructure;
using RealmWeaver.Modules.Catalog.Contracts;
using RealmWeaver.Modules.Inventory.Contracts;
using RealmWeaver.Modules.Rituals.Contracts;

using static RealmWeaver.Api.IntegrationTests.Infrastructure.RitualTestKit;

namespace RealmWeaver.Api.IntegrationTests;

/// <summary>
/// The demo's server-side rules (ADR 0015). The UI hides what a visitor can't do; these check that a hand-written
/// request gets the same answer.
/// </summary>
[Collection(DemoApiTests.Name)]
public class DemoModeTests(DemoApiFactory factory)
{
    private static async Task<DemoStatus> StatusAsync(HttpClient visitor) => await visitor.GetJsonAsync<DemoStatus>("/api/demo");

    [Fact]
    public async Task The_first_visit_starts_a_session_with_a_named_player_and_the_starter_kit()
    {
        using var visitor = factory.CreateVisitor();

        var response = await visitor.GetAsync(new Uri("/api/demo", UriKind.Relative));
        var status = await response.ReadJsonAsync<DemoStatus>();

        Assert.True(status.Enabled);
        Assert.False(status.Paused);
        Assert.StartsWith($"{VisitorNames.Title} ", status.PlayerName, StringComparison.Ordinal);
        Assert.Equal(DemoApiFactory.FeedbackUrl.AbsoluteUri, status.FeedbackUrl);
        Assert.Equal("no-store", response.Headers.CacheControl?.ToString());

        var cookie = Assert.Single(response.Headers.GetValues("Set-Cookie"));
        Assert.StartsWith($"{DemoSessions.CookieName}=", cookie, StringComparison.Ordinal);
        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("secure", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=lax", cookie, StringComparison.OrdinalIgnoreCase);

        var inventory = await visitor.GetJsonAsync<List<InventoryItemDto>>($"/api/players/{status.PlayerId}/inventory");
        Assert.Contains(inventory, i => i.Component.Id == BeginnerNeedle);
    }

    [Fact]
    public async Task A_visitor_keeps_their_player_until_the_next_reset()
    {
        using var visitor = factory.CreateVisitor();

        var first = await StatusAsync(visitor);
        var again = await StatusAsync(visitor);

        Assert.Equal(first.PlayerId, again.PlayerId);
        Assert.Equal(first.NextResetUtc, again.NextResetUtc);
        Assert.Equal(new TimeOnly(9, 0), TimeOnly.FromDateTime(first.NextResetUtc!.Value.UtcDateTime));
        Assert.InRange(first.NextResetUtc.Value, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow.AddDays(1));
    }

    [Fact]
    public async Task A_forged_cookie_is_no_session()
    {
        using var visitor = factory.CreateVisitor();
        var player = (await StatusAsync(visitor)).PlayerId;

        using var forger = factory.CreateVisitor();
        using var request = new HttpRequestMessage(HttpMethod.Get, new Uri($"/api/players/{player}/inventory", UriKind.Relative));
        request.Headers.Add("Cookie", $"{DemoSessions.CookieName}={player}");
        var forged = await forger.SendAsync(request);

        Assert.Equal(HttpStatusCode.Forbidden, forged.StatusCode);
        Assert.Equal("No demo session.", (await forged.ReadJsonAsync<Problem>()).Title);
    }

    [Fact]
    public async Task Routes_under_a_player_accept_only_the_sessions_own_player()
    {
        using var visitor = factory.CreateVisitor();
        using var other = factory.CreateVisitor();
        var mine = (await StatusAsync(visitor)).PlayerId!.Value;
        var theirs = (await StatusAsync(other)).PlayerId!.Value;
        var threadId = (await visitor.GetJsonAsync<List<InventoryItemDto>>($"/api/players/{mine}/inventory"))
            .First(i => i.Component.Type == ComponentType.Thread).Component.Id;

        Assert.Equal(HttpStatusCode.OK, (await visitor.GetAsync(new Uri($"/api/players/{mine}", UriKind.Relative))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await visitor.GetAsync(new Uri($"/api/players/{mine}/catalog", UriKind.Relative))).StatusCode);

        HttpResponseMessage[] refused =
        [
            await visitor.GetAsync(new Uri($"/api/players/{theirs}", UriKind.Relative)),
            await visitor.GetAsync(new Uri($"/api/players/{theirs}/inventory", UriKind.Relative)),
            await visitor.GetAsync(new Uri($"/api/players/{theirs}/catalog", UriKind.Relative)),
            await visitor.PutJsonAsync($"/api/players/{theirs}/attunement", new AttuneNeedleInput(BeginnerNeedle)),
            await visitor.DeleteAsync(new Uri($"/api/players/{theirs}/attunement", UriKind.Relative)),
            await visitor.PostJsonAsync($"/api/players/{theirs}/inventory", new AddInventoryItemInput(MossgreenThread)),
            await visitor.PutJsonAsync($"/api/players/{theirs}/inventory/{threadId}/notes", new InventoryNotesInput("mine now")),
            await visitor.PostJsonAsync($"/api/players/{theirs}/inventory/{threadId}/discard", new DiscardInput(1)),
        ];

        Assert.All(refused, r => Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode));
        Assert.Equal("Not your player.", (await refused[0].ReadJsonAsync<Problem>()).Title);
    }

    [Fact]
    public async Task Without_a_session_nothing_acts_as_a_player()
    {
        using var visitor = factory.CreateVisitor();
        var player = (await StatusAsync(visitor)).PlayerId!.Value;
        using var stranger = factory.CreateVisitor(); // never asked /api/demo, so it has no cookie

        var inventory = await stranger.GetAsync(new Uri($"/api/players/{player}/inventory", UriKind.Relative));
        var preview = await stranger.PostJsonAsync("/api/rituals/preview", new RitualPreviewRequest(player));

        Assert.Equal(HttpStatusCode.Forbidden, inventory.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, preview.StatusCode);
    }

    [Fact]
    public async Task Rituals_spend_the_sessions_player_whatever_the_body_says()
    {
        using var visitor = factory.CreateVisitor();
        using var other = factory.CreateVisitor();
        var mine = (await StatusAsync(visitor)).PlayerId!.Value;
        var theirs = (await StatusAsync(other)).PlayerId!.Value;

        // GM hand-outs stay open: give both players the same field thread and coating.
        foreach (var playerId in new[] { mine, theirs })
        {
            foreach (var componentId in new[] { MossgreenThread, BeastwardWax })
            {
                var grant = await visitor.PostJsonAsync($"/api/components/{componentId}/assign", new AssignComponentInput(playerId, 3));
                Assert.Equal(HttpStatusCode.OK, grant.StatusCode);
            }
        }

        var theirsBefore = await QuantitiesAsync(other, theirs);
        var mineBefore = await QuantitiesAsync(visitor, mine);

        var preview = await PreviewAsync(visitor, new RitualPreviewRequest(theirs, BeginnerNeedle, MossgreenThread, BeastwardWax));
        var ritual = await PerformOkAsync(visitor, SmallField(theirs));

        Assert.Equal(mine, preview.PlayerId);
        Assert.Equal(mine, ritual.PlayerId);
        Assert.Equal(theirsBefore, await QuantitiesAsync(other, theirs));
        Assert.Equal(mineBefore[MossgreenThread] - 1, (await QuantitiesAsync(visitor, mine))[MossgreenThread]);
    }

    [Fact]
    public async Task A_hand_out_never_shows_the_recipients_notes_or_holdings()
    {
        using var owner = factory.CreateVisitor();
        var player = (await StatusAsync(owner)).PlayerId!.Value;
        const string note = "a secret only the owner may read";
        await owner.PostJsonAsync($"/api/components/{MossgreenThread}/assign", new AssignComponentInput(player, 3));
        foreach (var item in new[] { BeginnerNeedle, MossgreenThread })
        {
            var set = await owner.PutJsonAsync($"/api/players/{player}/inventory/{item}/notes", new InventoryNotesInput(note));
            Assert.Equal(HttpStatusCode.OK, set.StatusCode);
        }

        using var other = factory.CreateVisitor();
        await StatusAsync(other);
        using var cookieless = factory.CreateVisitor();
        foreach (var giver in new[] { other, cookieless })
        {
            Assert.Equal(HttpStatusCode.Forbidden, (await giver.GetAsync(new Uri($"/api/players/{player}/inventory", UriKind.Relative))).StatusCode);

            foreach (var (item, quantity) in new[] { (BeginnerNeedle, 1), (MossgreenThread, 2) })
            {
                var response = await giver.PostJsonAsync($"/api/components/{item}/assign", new AssignComponentInput(player, quantity));
                var raw = await response.Content.ReadAsStringAsync();

                Assert.Equal(HttpStatusCode.OK, response.StatusCode);
                Assert.DoesNotContain(note, raw, StringComparison.Ordinal);
                Assert.DoesNotContain("acquiredAt", raw, StringComparison.Ordinal);
                Assert.DoesNotContain("given", raw, StringComparison.OrdinalIgnoreCase);
                Assert.Equal(new AssignReceipt(player, item), await response.ReadJsonAsync<AssignReceipt>());
            }
        }

        var own = await owner.GetJsonAsync<List<InventoryItemDto>>($"/api/players/{player}/inventory");
        Assert.All(own.Where(i => i.Component.Id == BeginnerNeedle || i.Component.Id == MossgreenThread), i => Assert.Equal(note, i.Notes));
    }

    [Fact]
    public async Task Players_come_only_from_sessions()
    {
        using var visitor = factory.CreateVisitor();
        await StatusAsync(visitor);

        var response = await visitor.PostJsonAsync("/api/players", new CreatePlayerInput("Anything I like"));

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Catalog_and_settings_writes_are_refused_with_a_reason()
    {
        using var visitor = factory.CreateVisitor();
        var thread = await visitor.GetJsonAsync<ComponentDto>($"/api/components/{MossgreenThread}");
        var settings = await visitor.GetJsonAsync<CatalogSettingsDto>("/api/settings");
        var input = new ComponentInput(thread.Type, "Renamed by a visitor", thread.Rarity, thread.Rank, thread.Description, thread.IsPlayerAssignable, Thread: thread.Thread);

        HttpResponseMessage[] refused =
        [
            await visitor.PostJsonAsync("/api/components", input with { Name = "New by a visitor" }),
            await visitor.PutJsonAsync($"/api/components/{MossgreenThread}", input),
            await visitor.DeleteAsync(new Uri($"/api/components/{MossgreenThread}", UriKind.Relative)),
            await visitor.PutJsonAsync("/api/settings", settings with { PlayersCanSelfAssign = !settings.PlayersCanSelfAssign }),
        ];

        Assert.All(refused, r => Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode));
        var problem = await refused[1].ReadJsonAsync<Problem>();
        Assert.Equal(DemoRules.CatalogFixedTitle, problem.Title);
        Assert.Equal(DemoRules.CatalogFixedDetail, problem.Detail);
        var after = await visitor.GetJsonAsync<ComponentDto>($"/api/components/{MossgreenThread}");
        Assert.Equal((thread.Name, thread.IsArchived), (after.Name, after.IsArchived));
        Assert.Equal(settings, await visitor.GetJsonAsync<CatalogSettingsDto>("/api/settings"));
    }

    [Fact]
    public void Every_api_endpoint_has_a_demo_rule_and_every_rule_an_endpoint()
    {
        var named = factory.Services.GetRequiredService<EndpointDataSource>().Endpoints
            .OfType<RouteEndpoint>()
            .Where(e => e.RoutePattern.RawText?.StartsWith("/api/", StringComparison.Ordinal) == true)
            .Select(e => e.Metadata.GetMetadata<IEndpointNameMetadata>()?.EndpointName ?? $"(unnamed) {e.RoutePattern.RawText}")
            .ToHashSet(StringComparer.Ordinal);

        Assert.Empty(named.Except(DemoRules.ByEndpointName.Keys));
        Assert.Empty(DemoRules.ByEndpointName.Keys.Except(named));
    }

    [Theory]
    [InlineData("2026-12-07T08:59:59Z", "2026-12-07T09:00:00Z")]
    [InlineData("2026-12-07T09:00:00Z", "2026-12-08T09:00:00Z")]
    [InlineData("2026-12-31T23:30:00-06:00", "2027-01-01T09:00:00Z")]
    public void The_next_reset_is_the_first_reset_time_after_now(string now, string expected)
    {
        var options = new DemoModeOptions();

        Assert.Equal(DateTimeOffset.Parse(expected, System.Globalization.CultureInfo.InvariantCulture),
            options.NextResetAfter(DateTimeOffset.Parse(now, System.Globalization.CultureInfo.InvariantCulture)));
    }
}
