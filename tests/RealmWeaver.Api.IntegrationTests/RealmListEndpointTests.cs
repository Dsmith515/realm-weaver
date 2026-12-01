using System.Net;

using RealmWeaver.Api.IntegrationTests.Infrastructure;
using RealmWeaver.Modules.Catalog.Contracts;
using RealmWeaver.Modules.Rituals.Contracts;

using static RealmWeaver.Api.IntegrationTests.Infrastructure.RitualTestKit;

namespace RealmWeaver.Api.IntegrationTests;

[Collection(PostgresApiTests.Name)]
public class RealmListEndpointTests(RealmWeaverApiFactory factory)
{
    [Fact]
    public async Task Scopes_separate_quick_weaves_from_rituals_and_name_the_weaver()
    {
        using var client = factory.CreateClient();
        var player = await CreatePlayerWithAsync(client, MossgreenThread, BeastwardWax);
        var ritual = await PerformOkAsync(client, SmallField(player.Id));
        var quick = await QuickWeaveAsync(client);

        var quickList = await ListAsync(client, "scope=quick");
        var ritualList = await ListAsync(client, "scope=ritual");

        Assert.Contains(quickList.Items, r => r.Id == quick.RealmId);
        Assert.DoesNotContain(quickList.Items, r => r.Id == ritual.RealmId);
        Assert.DoesNotContain(ritualList.Items, r => r.Id == quick.RealmId);
        var woven = Assert.Single(ritualList.Items, r => r.Id == ritual.RealmId);
        Assert.Equal(player.Name, woven.WeaverName);
        Assert.Null(Assert.Single(quickList.Items, r => r.Id == quick.RealmId).WeaverName);
    }

    [Fact]
    public async Task A_players_assigned_realms_are_the_maps_they_hold_and_completed_ones_are_where_they_completed_an_objective()
    {
        using var client = factory.CreateClient();
        var weaver = await CreatePlayerWithAsync(client, MossgreenThread, BeastwardWax);
        var companion = await CreatePlayerWithAsync(client);
        var ritual = await PerformOkAsync(client, SmallField(weaver.Id));
        var key = (await ObjectivesAsync(client, ritual.RealmId))[0].Key;

        // Both complete the run; only the weaver is handed the map.
        await CompleteAsync(client, ritual.RealmId, new CompleteRunInput(key, [weaver.Id, companion.Id], [weaver.Id]));

        var weaverAssigned = await ListAsync(client, $"scope=assigned&playerId={weaver.Id}");
        Assert.Contains(weaverAssigned.Items, r => r.Id == ritual.RealmId);
        Assert.Contains(ritual.MapId, weaverAssigned.HeldMapIds);

        Assert.DoesNotContain((await ListAsync(client, $"scope=assigned&playerId={companion.Id}")).Items, r => r.Id == ritual.RealmId);
        var companionCompleted = await ListAsync(client, $"scope=completed&playerId={companion.Id}");
        Assert.Contains(companionCompleted.Items, r => r.Id == ritual.RealmId);
        Assert.Empty(companionCompleted.HeldMapIds);
        Assert.Empty((await ListAsync(client, $"scope=completed&playerId={(await CreatePlayerWithAsync(client)).Id}")).Items);
    }

    [Fact]
    public async Task Assigned_and_completed_need_a_player()
    {
        using var client = factory.CreateClient();

        var assigned = await client.GetAsync(new Uri("/api/realms?scope=assigned", UriKind.Relative));
        var badScope = await client.GetAsync(new Uri("/api/realms?scope=mine", UriKind.Relative));

        Assert.Equal(HttpStatusCode.BadRequest, assigned.StatusCode);
        Assert.Contains("playerId", (await assigned.ReadJsonAsync<Problem>()).Errors!.Keys);
        Assert.Equal(HttpStatusCode.BadRequest, badScope.StatusCode);
        Assert.Contains("scope", (await badScope.ReadJsonAsync<Problem>()).Errors!.Keys);
    }

    [Fact]
    public async Task Search_kind_biome_and_mirror_narrow_a_players_realms()
    {
        using var client = factory.CreateClient();
        var player = await CreatePlayerWithAsync(client, MossgreenThread, BeastwardWax);
        var ritual = await PerformOkAsync(client, SmallField(player.Id));
        var seed = (await GetRealmAsync(client, ritual.RealmId)).Summary.Seed;
        var mine = $"playerId={player.Id}";

        async Task<bool> Finds(string filter) => (await ListAsync(client, $"{mine}&{filter}")).Items.Any(r => r.Id == ritual.RealmId);

        Assert.True(await Finds("q=MOSSGREEN"));   // a component name, any case
        Assert.True(await Finds($"q={seed}"));     // the whole seed
        Assert.False(await Finds("q=no-such-name"));
        Assert.False(await Finds("q=%25"));        // a literal %, not a wildcard
        Assert.True(await Finds("biome=forest"));
        Assert.False(await Finds("biome=desert"));
        Assert.True(await Finds("kind=field"));
        Assert.False(await Finds("kind=dungeon"));
        Assert.True(await Finds("mirror=false"));
        Assert.False(await Finds("mirror=true"));
    }

    [Fact]
    public async Task The_page_carries_the_current_rule_flags_of_its_maps()
    {
        using var client = factory.CreateClient();
        var player = await CreatePlayerWithAsync(client, MossgreenThread, BeastwardWax);
        var ritual = await PerformOkAsync(client, SmallField(player.Id));

        Assert.False((await ListAsync(client, $"playerId={player.Id}")).MapFlags.ContainsKey(ritual.MapId));

        await SetMapFlagsAsync(client, ritual.MapId, new MapFlags(Unique: true));
        var flags = (await ListAsync(client, $"playerId={player.Id}")).MapFlags[ritual.MapId];

        Assert.True(flags.Unique);
        Assert.False(flags.MapRequired);
    }

    [Fact]
    public async Task A_rule_lists_only_realms_whose_map_has_it_on_now()
    {
        using var client = factory.CreateClient();
        var player = await CreatePlayerWithAsync(client, MossgreenThread, BeastwardWax);
        var ritual = await PerformOkAsync(client, SmallField(player.Id));
        var mine = $"playerId={player.Id}";

        async Task<bool> Finds(string filter) => (await ListAsync(client, $"{mine}&{filter}")).Items.Any(r => r.Id == ritual.RealmId);

        Assert.False(await Finds("rule=unique"));
        await SetMapFlagsAsync(client, ritual.MapId, new MapFlags(Unique: true));

        Assert.True(await Finds("rule=unique"));
        Assert.False(await Finds("rule=mapRequired"));
        Assert.False(await Finds("rule=noMirrors"));
        var badRule = await client.GetAsync(new Uri("/api/realms?rule=rare", UriKind.Relative));
        Assert.Equal(HttpStatusCode.BadRequest, badRule.StatusCode);
    }

    [Fact]
    public async Task A_mirror_names_the_original_realm_of_its_map()
    {
        using var client = factory.CreateClient();
        var player = await CreatePlayerWithAsync(client, MossgreenThread, WheatgoldThread, BeastwardWax);
        var first = await PerformAndRecordAsync(client, SmallField(player.Id));
        var mirror = await PerformOkAsync(client, new RitualSelection(player.Id, ThreadId: WheatgoldThread, MapId: first.MapId));

        var list = await ListAsync(client, $"playerId={player.Id}");

        Assert.Null(Assert.Single(list.Items, r => r.Id == first.RealmId).OriginalRealmId);
        Assert.Equal(first.RealmId, Assert.Single(list.Items, r => r.Id == mirror.RealmId).OriginalRealmId);
        Assert.Equal(first.RealmId, (await GetRealmAsync(client, mirror.RealmId)).Summary.OriginalRealmId);
    }

    [Fact]
    public async Task Mirror_counts_say_how_many_mirrors_each_map_has()
    {
        using var client = factory.CreateClient();
        var player = await CreatePlayerWithAsync(client, MossgreenThread, WheatgoldThread, BeastwardWax);
        var first = await PerformAndRecordAsync(client, SmallField(player.Id));
        var before = await CountsAsync(client, first.MapId);
        await PerformOkAsync(client, new RitualSelection(player.Id, ThreadId: WheatgoldThread, MapId: first.MapId));

        var after = await CountsAsync(client, first.MapId);

        Assert.Equal(before.GetValueOrDefault(first.MapId) + 1, after[first.MapId]);
        Assert.Empty(await CountsAsync(client, Guid.NewGuid())); // a map with no mirrors is left out
    }

    private static Task<Dictionary<Guid, int>> CountsAsync(HttpClient client, Guid mapId) =>
        client.GetJsonAsync<Dictionary<Guid, int>>($"/api/realms/mirror-counts?mapId={mapId}");

    private static Task<RealmListPage> ListAsync(HttpClient client, string query) =>
        client.GetJsonAsync<RealmListPage>($"/api/realms?pageSize=100&{query}");

    private static async Task<QuickWeaveResultDto> QuickWeaveAsync(HttpClient client)
    {
        var response = await client.PostJsonAsync("/api/gm/weave", new QuickWeaveRequest(BeginnerNeedle, MossgreenThread, BeastwardWax, Width: 24, Height: 20));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return await response.ReadJsonAsync<QuickWeaveResultDto>();
    }
}
