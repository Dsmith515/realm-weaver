using System.Net;

using RealmWeaver.Api.IntegrationTests.Infrastructure;
using RealmWeaver.Generation.Model;
using RealmWeaver.Modules.Catalog.Contracts;
using RealmWeaver.Modules.Inventory.Contracts;

using static RealmWeaver.Api.IntegrationTests.Infrastructure.RitualTestKit;

namespace RealmWeaver.Api.IntegrationTests;

[Collection(PostgresApiTests.Name)]
public class PlayerCatalogEndpointTests(RealmWeaverApiFactory factory)
{
    [Fact]
    public async Task Held_shows_what_a_player_has_ever_held_even_once_spent_or_archived()
    {
        using var client = factory.CreateClient();
        await SetViewAsync(client, PlayerCatalogView.Held);
        var player = await CreatePlayerWithAsync(client, MossgreenThread, BeastwardWax);
        var archived = await CreateThreadAsync(client);
        await AssignAsync(client, archived.Id, player.Id);
        await client.DeleteAsync(new Uri($"/api/components/{archived.Id}", UriKind.Relative));

        // A ritual spends one of each; a thread spent down to nothing still counts as held once.
        var spent = await CreateThreadAsync(client);
        await AssignAsync(client, spent.Id, player.Id);
        await PerformOkAsync(client, SmallField(player.Id, thread: spent.Id));

        var neverHeld = await CreateThreadAsync(client);

        var page = await ListAsync(client, player.Id);

        Assert.Equal(PlayerCatalogView.Held, page.View);
        Assert.Contains(page.Items, i => i.Id == archived.Id && i.IsArchived && i.HeldNow);
        Assert.Contains(page.Items, i => i.Id == spent.Id && !i.HeldNow);
        Assert.Contains(page.Items, i => i.Id == MossgreenThread && i.HeldNow);
        Assert.DoesNotContain(page.Items, i => i.Id == neverHeld.Id);
    }

    [Fact]
    public async Task All_shows_the_live_catalog_and_hidden_shows_nothing()
    {
        using var client = factory.CreateClient();
        var player = await CreatePlayerWithAsync(client);
        try
        {
            await SetViewAsync(client, PlayerCatalogView.All);
            var neverHeld = await CreateThreadAsync(client);
            var all = await ListAsync(client, player.Id, $"type=thread&search={Uri.EscapeDataString(neverHeld.Name)}");
            Assert.Contains(all.Items, i => i.Id == neverHeld.Id && !i.HeldNow);
            Assert.All(all.Items, i => Assert.False(i.IsArchived));

            await SetViewAsync(client, PlayerCatalogView.Hidden);
            var hidden = await client.GetAsync(new Uri($"/api/players/{player.Id}/catalog", UriKind.Relative));
            Assert.Equal(HttpStatusCode.Forbidden, hidden.StatusCode);
        }
        finally
        {
            await SetViewAsync(client, PlayerCatalogView.Held);
        }
    }

    [Fact]
    public async Task A_player_sees_a_maps_shape_and_rules_but_not_its_seed_or_objectives()
    {
        using var client = factory.CreateClient();
        await SetViewAsync(client, PlayerCatalogView.Held);
        var player = await CreatePlayerWithAsync(client, MossgreenThread, BeastwardWax);
        var ritual = await PerformAndRecordAsync(client, SmallField(player.Id));
        await SetMapFlagsAsync(client, ritual.MapId, new MapFlags(Unique: true));

        var json = await client.GetStringAsync(new Uri($"/api/players/{player.Id}/catalog?type=map", UriKind.Relative));
        var map = Assert.Single((await ListAsync(client, player.Id, "type=map")).Items, i => i.Id == ritual.MapId);

        Assert.Equal(RealmKind.Field, map.Map!.Kind);
        Assert.True(map.Map.Flags.Unique);
        Assert.DoesNotContain("\"seed\"", json, StringComparison.Ordinal);
        Assert.DoesNotContain("\"objectives\"", json, StringComparison.Ordinal);
    }

    [Fact]
    public async Task An_unknown_player_is_not_found()
    {
        using var client = factory.CreateClient();
        await SetViewAsync(client, PlayerCatalogView.Held);

        var response = await client.GetAsync(new Uri($"/api/players/{Guid.NewGuid()}/catalog", UriKind.Relative));

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task A_rituals_new_map_suggests_structures_instead_of_placing_them()
    {
        using var client = factory.CreateClient();
        var player = await CreatePlayerWithAsync(client);
        var thread = await CreateThreadAsync(client); // a new Thread, so the ritual makes a new map
        await AssignAsync(client, thread.Id, player.Id);
        await AssignAsync(client, BeastwardWax, player.Id);

        var ritual = await PerformOkAsync(client, SmallField(player.Id, thread: thread.Id));

        Assert.True(ritual.MapCreated);
        var recipe = (await client.GetJsonAsync<ComponentDto>($"/api/components/{ritual.MapId}")).Map!.Recipe!;
        Assert.False(recipe.IncludeStructures);
        Assert.True(recipe.SuggestStructures);
    }

    private static Task<PlayerCatalogPage> ListAsync(HttpClient client, Guid playerId, string query = "") =>
        client.GetJsonAsync<PlayerCatalogPage>($"/api/players/{playerId}/catalog?pageSize=100&{query}");

    private static async Task SetViewAsync(HttpClient client, PlayerCatalogView view)
    {
        var current = await client.GetJsonAsync<CatalogSettingsDto>("/api/settings");
        var response = await client.PutJsonAsync("/api/settings", current with { PlayerCatalog = view });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    private static async Task<ComponentDto> CreateThreadAsync(HttpClient client)
    {
        var input = new ComponentInput(ComponentType.Thread, $"Catalog {Guid.NewGuid().ToString("N")[..6]} Thread", Rarity.Common, 1, null, false,
            Thread: new ThreadDetails(Biome.Plains, Element.None));
        var response = await client.PostJsonAsync("/api/components", input);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return await response.ReadJsonAsync<ComponentDto>();
    }

    private static async Task AssignAsync(HttpClient client, Guid componentId, Guid playerId) =>
        Assert.Equal(HttpStatusCode.OK, (await client.PostJsonAsync($"/api/components/{componentId}/assign", new AssignComponentInput(playerId))).StatusCode);
}
