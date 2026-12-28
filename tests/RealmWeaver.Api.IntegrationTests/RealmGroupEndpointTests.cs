using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;

using Npgsql;

using RealmWeaver.Api.IntegrationTests.Infrastructure;
using RealmWeaver.Generation.Model;
using RealmWeaver.Modules.Inventory.Contracts;
using RealmWeaver.Modules.Realms;
using RealmWeaver.Modules.Realms.Contracts;
using RealmWeaver.Modules.Rituals.Contracts;

using static RealmWeaver.Api.IntegrationTests.Infrastructure.RitualTestKit;

namespace RealmWeaver.Api.IntegrationTests;

/// <summary>The realms list with each map's mirrors under their original (docs/design/mirrors-with-original-plan.md).</summary>
[Collection(PostgresApiTests.Name)]
public class RealmGroupEndpointTests(RealmWeaverApiFactory factory)
{
    [Fact]
    public async Task A_mirror_sits_under_its_original_and_says_what_changed()
    {
        using var client = factory.CreateClient();
        var player = await CreateWeaverAsync(client);
        var original = await PerformAndRecordAsync(client, SmallField(player.Id));
        var mirror = await PerformOkAsync(client, Mirror(player.Id, original.MapId, WheatgoldThread));

        var page = await GroupsAsync(client, $"playerId={player.Id}");

        var group = Assert.Single(page.Items);
        Assert.Equal((original.RealmId, true, 1, 1), (group.Realm.Id, group.Matches, group.MirrorCount, group.MatchingMirrorCount));
        Assert.Equal((1, 1), (page.TotalCount, page.MirrorCount));
        Assert.Equal(Element.Earth, group.Realm.Element);
        Assert.Equal(["beast"], group.Realm.MobTypes);
        var under = Assert.Single(group.Mirrors);
        Assert.Equal((mirror.RealmId, original.RealmId, Element.Light), (under.Id, under.OriginalRealmId, under.Element));
        Assert.Equal(["bandit", "humanoid"], under.MobTypes);
        Assert.Contains(original.MapId, page.HeldMapIds);
    }

    [Fact]
    public async Task Each_ritual_on_a_map_keeps_its_own_card_and_the_oldest_takes_the_mirrors()
    {
        using var client = factory.CreateClient();
        var player = await CreateWeaverAsync(client);
        var first = await PerformAndRecordAsync(client, SmallField(player.Id));
        var mirror = await PerformOkAsync(client, Mirror(player.Id, first.MapId, WheatgoldThread));
        var again = await PerformOkAsync(client, new RitualSelection(player.Id, MapId: first.MapId));

        var groups = (await GroupsAsync(client, $"playerId={player.Id}")).Items;

        Assert.Equal([again.RealmId, first.RealmId], groups.Select(g => g.Realm.Id));
        Assert.Equal([0, 1], groups.Select(g => g.MirrorCount));
        Assert.Equal(mirror.RealmId, Assert.Single(groups[1].Mirrors).Id);
        Assert.Empty(groups[0].Mirrors);
    }

    [Fact]
    public async Task Pages_are_cut_after_grouping_and_a_new_mirror_brings_its_original_to_the_top()
    {
        using var client = factory.CreateClient();
        var player = await CreateWeaverAsync(client);
        var oldest = await PerformAndRecordAsync(client, SmallField(player.Id));
        var middle = await PerformOkAsync(client, SmallField(player.Id, WheatgoldThread));
        await PerformOkAsync(client, Mirror(player.Id, oldest.MapId, WheatgoldThread));

        var one = await GroupsAsync(client, $"playerId={player.Id}&pageSize=1");
        var two = await GroupsAsync(client, $"playerId={player.Id}&pageSize=1&page=2");

        Assert.Equal(oldest.RealmId, Assert.Single(one.Items).Realm.Id);
        Assert.Single(one.Items[0].Mirrors);
        Assert.Equal(middle.RealmId, Assert.Single(two.Items).Realm.Id);
        Assert.All([one, two], p => Assert.Equal((2, 1), (p.TotalCount, p.MirrorCount)));

        // The same instant: the id decides, so a group is on one page only.
        await ExecuteAsync("UPDATE realms.realms SET created_at = '2026-01-01T00:00:00Z' WHERE player_id = $1", player.Id);
        one = await GroupsAsync(client, $"playerId={player.Id}&pageSize=1");
        two = await GroupsAsync(client, $"playerId={player.Id}&pageSize=1&page=2");
        Assert.Equal(new[] { oldest.RealmId, middle.RealmId }.Order(), new[] { one.Items[0].Realm.Id, two.Items[0].Realm.Id }.Order());
        Assert.Empty((await GroupsAsync(client, $"playerId={player.Id}&pageSize=1&page=3")).Items);
    }

    [Fact]
    public async Task A_filter_that_finds_only_a_mirror_still_shows_its_original()
    {
        using var client = factory.CreateClient();
        var player = await CreateWeaverAsync(client);
        var original = await PerformAndRecordAsync(client, SmallField(player.Id));
        await PerformOkAsync(client, Mirror(player.Id, original.MapId, WheatgoldThread));
        await PerformOkAsync(client, Mirror(player.Id, original.MapId, MossgreenThread));

        async Task<(bool, int, int)> FindAsync(string filter)
        {
            var g = Assert.Single((await GroupsAsync(client, $"playerId={player.Id}&{filter}")).Items);
            Assert.Equal((original.RealmId, g.MatchingMirrorCount), (g.Realm.Id, g.Mirrors.Count));
            return (g.Matches, g.MatchingMirrorCount, g.MirrorCount);
        }

        Assert.Equal((false, 1, 2), await FindAsync("q=wheatgold"));
        Assert.Equal((false, 2, 2), await FindAsync("mirror=true"));
        Assert.Equal((true, 0, 2), await FindAsync("mirror=false"));
        Assert.Equal((true, 1, 2), await FindAsync("q=mossgreen"));
        Assert.Equal((true, 2, 2), await FindAsync("biome=forest"));
        Assert.Empty((await GroupsAsync(client, $"playerId={player.Id}&q=no-such-name")).Items);
    }

    [Fact]
    public async Task The_gms_tabs_only_filter_so_a_players_mirror_sits_under_a_quick_weave()
    {
        using var client = factory.CreateClient();
        var player = await CreateWeaverAsync(client);
        var quick = await (await client.PostJsonAsync("/api/gm/weave", new QuickWeaveRequest(BeginnerNeedle, MossgreenThread, BeastwardWax, Width: 24, Height: 20)))
            .ReadJsonAsync<QuickWeaveResultDto>();
        await client.PostJsonAsync($"/api/components/{quick.MapId}/assign", new AssignComponentInput(player.Id, 1));
        var mirror = await PerformOkAsync(client, Mirror(player.Id, quick.MapId, WheatgoldThread));

        var made = Assert.Single((await GroupsAsync(client, $"scope=ritual&mapId={quick.MapId}")).Items);
        var quicks = Assert.Single((await GroupsAsync(client, $"scope=quick&mapId={quick.MapId}")).Items);
        var mine = Assert.Single((await GroupsAsync(client, $"scope=ritual&playerId={player.Id}")).Items);

        Assert.Equal((quick.RealmId, false, mirror.RealmId), (made.Realm.Id, made.Matches, Assert.Single(made.Mirrors).Id));
        Assert.Equal((quick.RealmId, true, 0), (quicks.Realm.Id, quicks.Matches, quicks.MatchingMirrorCount));
        // The player never wove the original, so their mirror stands alone and doesn't name it.
        Assert.Equal((mirror.RealmId, null, 0), (mine.Realm.Id, mine.Realm.OriginalRealmId, mine.MirrorCount));
    }

    [Fact]
    public async Task A_player_only_sees_and_counts_the_realms_in_their_own_tab()
    {
        using var client = factory.CreateClient();
        var weaver = await CreateWeaverAsync(client);
        var companion = await CreatePlayerWithAsync(client);
        var original = await PerformAndRecordAsync(client, SmallField(weaver.Id));
        var shared = await PerformOkAsync(client, Mirror(weaver.Id, original.MapId, WheatgoldThread));
        await PerformOkAsync(client, Mirror(weaver.Id, original.MapId, MossgreenThread));
        var key = (await ObjectivesAsync(client, shared.RealmId))[0].Key;

        // Both complete the first mirror, and nobody hands the companion the map.
        await CompleteAsync(client, shared.RealmId, new CompleteRunInput(key, [weaver.Id, companion.Id], []));

        var completed = $"scope=completed&playerId={companion.Id}";
        var page = await GroupsAsync(client, completed);
        var alone = Assert.Single(page.Items);
        Assert.Equal((shared.RealmId, null, 0, 0), (alone.Realm.Id, alone.Realm.OriginalRealmId, alone.MirrorCount, alone.MatchingMirrorCount));
        Assert.Equal((1, 0), (page.TotalCount, page.MirrorCount));
        // Without the map: the element, but not what lives there. The flat list says no more.
        Assert.Equal(Element.Light, alone.Realm.Element);
        Assert.Empty(alone.Realm.MobTypes);
        Assert.Empty((await client.GetJsonAsync<RealmListPage>($"/api/realms?{completed}")).Items[0].MobTypes);
        Assert.Empty((await GroupsAsync(client, $"scope=assigned&playerId={companion.Id}")).Items);

        // Holding the map opens every realm on it, whoever wove it.
        await client.PostJsonAsync($"/api/components/{original.MapId}/assign", new AssignComponentInput(companion.Id, 1));
        var assigned = Assert.Single((await GroupsAsync(client, $"scope=assigned&playerId={companion.Id}")).Items);
        Assert.Equal((original.RealmId, 2), (assigned.Realm.Id, assigned.MirrorCount));
        Assert.All(assigned.Mirrors, m => Assert.NotEmpty(m.MobTypes));
        // Completed is still its own tab: the original isn't in it, so the mirror still stands alone.
        alone = Assert.Single((await GroupsAsync(client, completed)).Items);
        Assert.Null(alone.Realm.OriginalRealmId);
        Assert.NotEmpty(alone.Realm.MobTypes);
    }

    [Fact]
    public async Task Mirrors_with_no_original_stand_alone_even_for_the_gm()
    {
        using var client = factory.CreateClient();
        var player = await CreateWeaverAsync(client);
        var original = await PerformAndRecordAsync(client, SmallField(player.Id));
        await PerformOkAsync(client, Mirror(player.Id, original.MapId, WheatgoldThread));
        await PerformOkAsync(client, Mirror(player.Id, original.MapId, MossgreenThread));
        await ExecuteAsync("DELETE FROM realms.realms WHERE id = $1", original.RealmId);

        var page = await GroupsAsync(client, $"mapId={original.MapId}");

        Assert.Equal((2, 0), (page.TotalCount, page.MirrorCount));
        Assert.All(page.Items, g => Assert.Equal((true, 0, null), (g.Realm.IsMirror, g.MirrorCount, g.Realm.OriginalRealmId)));
    }

    [Fact]
    public async Task A_group_carries_its_newest_50_mirrors_and_counts_them_all_in_a_fixed_number_of_queries()
    {
        using var client = factory.CreateClient();
        var player = await CreateWeaverAsync(client);
        var original = await PerformAndRecordAsync(client, SmallField(player.Id));
        var oldest = await PerformOkAsync(client, Mirror(player.Id, original.MapId, WheatgoldThread));
        var url = $"playerId={player.Id}";
        await GroupsAsync(client, url);
        factory.ExportedSpans.Clear();
        await GroupsAsync(client, url);
        var queries = DatabaseSpans();
        Assert.NotEqual(0, queries);

        await CopyMirrorAsync(oldest.RealmId, 49);
        Assert.Equal(50, Assert.Single((await GroupsAsync(client, url)).Items).Mirrors.Count);
        await CopyMirrorAsync(oldest.RealmId, 1);
        factory.ExportedSpans.Clear();
        var page = await GroupsAsync(client, url);

        Assert.Equal(queries, DatabaseSpans());
        var group = Assert.Single(page.Items);
        Assert.Equal((51, 51, 50), (group.MirrorCount, group.MatchingMirrorCount, group.Mirrors.Count));
        Assert.Equal((1, 51), (page.TotalCount, page.MirrorCount));
        Assert.DoesNotContain(group.Mirrors, m => m.Id == oldest.RealmId);
        Assert.Equal(group.Mirrors.Select(m => m.CreatedAt).OrderDescending(), group.Mirrors.Select(m => m.CreatedAt));
    }

    [Fact]
    public async Task The_migration_fills_in_realms_stored_before_it()
    {
        using var client = factory.CreateClient();
        var player = await CreateWeaverAsync(client);
        var realm = await PerformAndRecordAsync(client, SmallField(player.Id, WheatgoldThread, BrigandsPitch));
        using var scope = factory.Services.CreateScope();
        var context = (DbContext)scope.ServiceProvider.GetRequiredService(
            typeof(RealmsModule).Assembly.GetType("RealmWeaver.Modules.Realms.Persistence.RealmsDbContext", throwOnError: true)!);
        var migrator = context.GetService<IMigrator>();

        // Back to the columns not existing, then forward over the stored realms, as an update does.
        await migrator.MigrateAsync("Completers");
        await migrator.MigrateAsync();

        var summary = (await GetRealmAsync(client, realm.RealmId)).Summary;
        Assert.Equal(Element.Light, summary.Element);
        Assert.Equal(["bandit", "humanoid"], summary.MobTypes);
    }

    private static Task<PlayerDto> CreateWeaverAsync(HttpClient client) =>
        CreatePlayerWithAsync(client, MossgreenThread, WheatgoldThread, BeastwardWax, BrigandsPitch);

    private static RitualSelection Mirror(Guid playerId, Guid mapId, Guid thread) => new(playerId, BeginnerNeedle, thread, BrigandsPitch, mapId);

    private static Task<RealmGroupListPage> GroupsAsync(HttpClient client, string query) =>
        client.GetJsonAsync<RealmGroupListPage>($"/api/realms/groups?{query}");

    private int DatabaseSpans() => factory.ExportedSpans.ToList().Count(s => s.Source.Name == "Npgsql");

    /// <summary>Copies a mirror, a second newer each time: weaving fifty would take most of a minute.</summary>
    private async Task CopyMirrorAsync(Guid realmId, int copies)
    {
        await using var connection = new NpgsqlConnection(factory.ConnectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(
            """
            INSERT INTO realms.realms
            SELECT (jsonb_populate_record(r, jsonb_build_object('id', gen_random_uuid(), 'created_at', r.created_at + n * interval '1 second'))).*
            FROM realms.realms r, generate_series(1, $2) n
            WHERE r.id = $1
            """, connection)
        {
            Parameters = { new() { Value = realmId }, new() { Value = copies } },
        };
        Assert.Equal(copies, await command.ExecuteNonQueryAsync());
    }

    private async Task ExecuteAsync(string sql, Guid id)
    {
        await using var connection = new NpgsqlConnection(factory.ConnectionString);
        await connection.OpenAsync();
#pragma warning disable CA2100 // The statements are constants in this file.
        await using var command = new NpgsqlCommand(sql, connection) { Parameters = { new() { Value = id } } };
#pragma warning restore CA2100
        Assert.NotEqual(0, await command.ExecuteNonQueryAsync());
    }
}
