using System.Net;

using RealmWeaver.Api.IntegrationTests.Infrastructure;
using RealmWeaver.Generation.Model;
using RealmWeaver.Modules.Catalog.Contracts;
using RealmWeaver.Modules.Inventory.Contracts;
using RealmWeaver.Modules.Realms.Contracts;
using RealmWeaver.Modules.Rituals.Contracts;

using static RealmWeaver.Api.IntegrationTests.Infrastructure.RitualTestKit;

namespace RealmWeaver.Api.IntegrationTests;

[Collection(PostgresApiTests.Name)]
public class QuickWeaveEndpointTests(RealmWeaverApiFactory factory)
{
    private static QuickWeaveRequest Small(QuickWeaveLimits? limits = null) => new(Limits: limits, Width: 24, Height: 20);

    [Fact]
    public async Task Quick_weave_records_an_unowned_map_and_realm_without_touching_any_inventory()
    {
        using var client = factory.CreateClient();
        var player = await CreatePlayerWithAsync(client, MossgreenThread, BeastwardWax);
        var before = await QuantitiesAsync(client, player.Id);

        var result = await WeaveOkAsync(client, new QuickWeaveRequest(BeginnerNeedle, MossgreenThread, BeastwardWax, Width: 24, Height: 20));

        Assert.True(result.MapCreated);
        Assert.Equal(before, await QuantitiesAsync(client, player.Id));
        var map = await client.GetJsonAsync<ComponentDto>($"/api/components/{result.MapId}");
        Assert.Null(map.Map?.CreatedByPlayerId);
        Assert.Equal(Biome.Forest, map.Map?.Recipe?.Biome);
        var realm = await GetRealmAsync(client, result.RealmId);
        Assert.Null(realm.Summary.PlayerId);
        Assert.Contains((await client.GetJsonAsync<RealmSummaryPage>("/api/realms?scope=quick")).Items, r => r.Id == result.RealmId);
        Assert.DoesNotContain((await client.GetJsonAsync<RealmSummaryPage>($"/api/realms?playerId={player.Id}")).Items, r => r.Id == result.RealmId);
    }

    [Fact]
    public async Task Random_picks_respect_every_limit()
    {
        using var client = factory.CreateClient();
        var limits = new QuickWeaveLimits(Rarities: [Rarity.Common, Rarity.Uncommon], MinTier: 1, MaxTier: 3, Biomes: [Biome.Forest, Biome.Plains], Kinds: [RealmKind.Field]);

        for (var i = 0; i < 15; i++)
        {
            var preview = await PreviewAsync(client, Small(limits));

            Assert.True(preview.CanWeave, string.Join("; ", preview.Issues.Select(x => x.Message)));
            Assert.All(new[] { preview.Needle!, preview.Thread!, preview.Coating! }, s =>
            {
                Assert.Equal(SlotSource.Random, s.Source);
                Assert.Contains(s.Component.Rarity, limits.Rarities!);
            });
            Assert.InRange(preview.Needle!.Component.Needle!.DifficultyTier, 1, 3);
            Assert.Contains(preview.Thread!.Component.Thread!.Biome, limits.Biomes!);
            Assert.Equal(RealmKind.Field, preview.Coating!.Component.Coating!.RealmKind);
        }
    }

    [Fact]
    public async Task Element_and_mob_type_limits_narrow_the_random_thread_and_coating()
    {
        using var client = factory.CreateClient();
        // Fire threads: Sandspun (desert) and Emberwire (volcanic). Coatings with beasts: Beastward Wax and Blightsap
        // Varnish (plant and beast), so a coating fits when it has any of the chosen types.
        var limits = new QuickWeaveLimits(Elements: [Element.Fire], MobTypes: ["beast"]);

        for (var i = 0; i < 15; i++)
        {
            var preview = await PreviewAsync(client, Small(limits));

            Assert.True(preview.CanWeave, string.Join("; ", preview.Issues.Select(x => x.Message)));
            Assert.Equal(Element.Fire, preview.Thread!.Component.Thread!.Element);
            Assert.Contains("beast", preview.Coating!.Component.Coating!.MobTypes);
        }

        // A hand-picked coating ignores the limits: Gravedust Lacquer has only undead.
        var picked = await PreviewAsync(client, Small(limits) with { CoatingId = GravedustLacquer });
        Assert.Equal(SlotSource.Selected, picked.Coating!.Source);
        Assert.Empty(picked.Issues);
    }

    [Fact]
    public async Task Mob_types_lists_every_tag_used_by_a_coating_sorted()
    {
        using var client = factory.CreateClient();
        var tags = await client.GetJsonAsync<List<string>>("/api/components/mob-types");

        Assert.Equal(tags.Order(StringComparer.Ordinal), tags);
        Assert.Equal(tags.Distinct(StringComparer.Ordinal), tags);
        Assert.Subset(tags.ToHashSet(), new HashSet<string> { "beast", "bandit", "humanoid", "undead", "goblinoid", "elemental", "plant" });
    }

    [Fact]
    public async Task Limits_nothing_fits_and_bad_tier_ranges_are_reported()
    {
        using var client = factory.CreateClient();

        var nothing = await PreviewAsync(client, Small(new QuickWeaveLimits(Rarities: [Rarity.Legendary], Kinds: [RealmKind.Field])));
        var backwards = await client.PostJsonAsync("/api/gm/weave", Small(new QuickWeaveLimits(MinTier: 6, MaxTier: 2)));

        Assert.Contains(nothing.Issues, i => i.Slot == RitualSlot.Coating && i.Code == "no-candidates");
        Assert.Equal(HttpStatusCode.BadRequest, backwards.StatusCode);
        Assert.Contains("limits.maxTier", (await backwards.ReadJsonAsync<Problem>()).Errors!.Keys);
    }

    [Fact]
    public async Task Weaving_a_gm_map_again_opens_the_same_realm_and_it_can_be_assigned()
    {
        using var client = factory.CreateClient();
        var first = await WeaveOkAsync(client, new QuickWeaveRequest(BeginnerNeedle, MossgreenThread, BrigandsPitch, Width: 24, Height: 20));

        var preview = await PreviewAsync(client, new QuickWeaveRequest(MapId: first.MapId));
        var again = await OpenOkAsync(client, new QuickWeaveRequest(MapId: first.MapId));

        Assert.True(first.RealmCreated);
        Assert.Equal(first.RealmId, preview.ExistingRealmId);
        Assert.False(again.RealmCreated);
        Assert.False(again.MapCreated);
        Assert.False(again.IsMismatch);
        Assert.Equal(first.RealmId, again.RealmId);

        var player = await CreatePlayerWithAsync(client);
        var assign = await client.PostJsonAsync($"/api/components/{first.MapId}/assign", new AssignComponentInput(player.Id));
        Assert.Equal(HttpStatusCode.OK, assign.StatusCode);
        Assert.Equal(1, (await QuantitiesAsync(client, player.Id))[first.MapId]);
    }

    [Fact]
    public async Task Quick_weave_can_leave_settlements_out_or_guarantee_one_on_the_field()
    {
        using var client = factory.CreateClient();
        var none = await WeaveOkAsync(
            client,
            new QuickWeaveRequest(BeginnerNeedle, MossgreenThread, BrigandsPitch, Width: 60, Height: 40, EventCount: 20, Settlements: SettlementRule.None));
        var onField = await WeaveOkAsync(
            client,
            new QuickWeaveRequest(BeginnerNeedle, MossgreenThread, BrigandsPitch, Width: 60, Height: 40, EventCount: 20, Settlements: SettlementRule.OnField));

        static List<System.Text.Json.JsonElement> SettlementsOf(RealmView realm) => [.. realm.Document.GetProperty("areas").EnumerateArray()
            .SelectMany(a => a.GetProperty("events").EnumerateArray())
            .Where(e => e.GetProperty("category").GetString() == "settlement")];
        Assert.Empty(SettlementsOf(await GetRealmAsync(client, none.RealmId)));
        // On the field, with its buildings placed; a settlement on a dungeon floor has none (rooms, not buildings).
        var onFieldRealm = (await GetRealmAsync(client, onField.RealmId)).Document.GetProperty("areas").EnumerateArray().First(a => a.GetProperty("kind").GetString() == "field");
        var settlements = onFieldRealm.GetProperty("events").EnumerateArray().Where(e => e.GetProperty("category").GetString() == "settlement").ToList();
        Assert.NotEmpty(settlements);
        Assert.All(settlements, e => Assert.NotEqual(0, e.GetProperty("structures").GetArrayLength()));

        Assert.Equal(SettlementRule.None, (await client.GetJsonAsync<ComponentDto>($"/api/components/{none.MapId}")).Map!.Recipe!.Settlements);
        Assert.Equal(SettlementRule.OnField, (await client.GetJsonAsync<ComponentDto>($"/api/components/{onField.MapId}")).Map!.Recipe!.Settlements);
    }

    [Fact]
    public async Task A_gm_map_records_its_settlement_settings_and_rebuilds_with_them()
    {
        using var client = factory.CreateClient();
        var first = await WeaveOkAsync(
            client,
            new QuickWeaveRequest(BeginnerNeedle, MossgreenThread, BrigandsPitch, Width: 60, Height: 40, EventCount: 20, Population: SettlementPopulation.Abandoned, Settlements: SettlementRule.OnField));

        var map = await client.GetJsonAsync<ComponentDto>($"/api/components/{first.MapId}");
        Assert.Equal(SettlementPopulation.Abandoned, map.Map!.Recipe!.SettlementPopulation);
        Assert.Equal(SettlementRule.OnField, map.Map.Recipe.Settlements);

        // A mirror of the recorded map uses the settings in its recipe, not the request's defaults.
        var mirror = await WeaveOkAsync(client, new QuickWeaveRequest(ThreadId: WheatgoldThread, MapId: first.MapId));
        var areas = (await GetRealmAsync(client, mirror.RealmId)).Document.GetProperty("areas");

        var settlements = areas.EnumerateArray()
            .SelectMany(a => a.GetProperty("events").EnumerateArray())
            .Where(e => e.GetProperty("category").GetString() == "settlement")
            .ToList();
        Assert.NotEmpty(settlements);
        Assert.All(settlements, e => Assert.Equal("abandoned", e.GetProperty("population").GetString()));
        Assert.All(settlements.Where(e => e.GetProperty("structures").GetArrayLength() > 0), e => Assert.All(e.GetProperty("structures").EnumerateArray(), b => Assert.True(b.GetProperty("ruined").GetBoolean())));
    }

    [Fact]
    public async Task A_mirror_is_stored_once_and_other_components_make_another()
    {
        using var client = factory.CreateClient();
        var first = await WeaveOkAsync(client, new QuickWeaveRequest(BeginnerNeedle, MossgreenThread, BrigandsPitch, Width: 24, Height: 20));
        var request = new QuickWeaveRequest(ThreadId: WheatgoldThread, MapId: first.MapId);

        Assert.Null((await PreviewAsync(client, request)).ExistingRealmId);
        var mirror = await WeaveOkAsync(client, request);
        var again = await OpenOkAsync(client, request);
        var other = await WeaveOkAsync(client, request with { CoatingId = BeastwardWax });

        Assert.True(mirror.IsMismatch);
        Assert.Equal(mirror.RealmId, again.RealmId);
        Assert.Equal(3, new[] { first.RealmId, mirror.RealmId, other.RealmId }.Distinct().Count());
    }

    [Fact]
    public async Task Weaving_the_same_mirror_at_the_same_time_stores_one_realm()
    {
        using var client = factory.CreateClient();
        var first = await WeaveOkAsync(client, new QuickWeaveRequest(BeginnerNeedle, MossgreenThread, BrigandsPitch, Width: 24, Height: 20));
        var request = new QuickWeaveRequest(ThreadId: WheatgoldThread, MapId: first.MapId);

        var results = await Task.WhenAll(Enumerable.Range(0, 6).Select(async _ =>
        {
            var response = await client.PostJsonAsync("/api/gm/weave", request);
            Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
            return await response.ReadJsonAsync<QuickWeaveResultDto>();
        }));

        Assert.Single(results.Select(r => r.RealmId).Distinct());
        Assert.Single(results, r => r.RealmCreated);
    }

    [Fact]
    public async Task The_same_components_without_a_map_make_a_new_realm_every_time()
    {
        using var client = factory.CreateClient();
        var request = new QuickWeaveRequest(BeginnerNeedle, MossgreenThread, BrigandsPitch, Width: 24, Height: 20);

        var first = await WeaveOkAsync(client, request);
        var second = await WeaveOkAsync(client, request);

        Assert.True(second.MapCreated);
        Assert.NotEqual(first.RealmId, second.RealmId);
        Assert.NotEqual(first.MapId, second.MapId);
    }

    [Fact]
    public async Task Random_slots_roll_within_the_limits_on_a_chosen_map_and_the_rest_keep_its_components()
    {
        using var client = factory.CreateClient();
        var first = await WeaveOkAsync(client, new QuickWeaveRequest(BeginnerNeedle, MossgreenThread, BrigandsPitch, Width: 24, Height: 20));
        var request = new QuickWeaveRequest(MapId: first.MapId, Limits: new(Biomes: [Biome.Plains]), RandomSlots: [RitualSlot.Thread]);

        var preview = await PreviewAsync(client, request);

        Assert.Equal(SlotSource.Random, preview.Thread!.Source);
        Assert.Equal(Biome.Plains, preview.Thread.Component.Thread!.Biome);
        Assert.Equal((SlotSource.FromMap, BrigandsPitch), (preview.Coating!.Source, preview.Coating.Component.Id));
        Assert.Equal([RitualSlot.Thread], preview.MismatchedSlots);

        // A slot picked by hand is never rolled over.
        var picked = await PreviewAsync(client, request with { ThreadId = WheatgoldThread });
        Assert.Equal((SlotSource.Selected, WheatgoldThread), (picked.Thread!.Source, picked.Thread.Component.Id));
    }

    private static async Task<QuickWeavePreviewDto> PreviewAsync(HttpClient client, QuickWeaveRequest request)
    {
        var response = await client.PostJsonAsync("/api/gm/weave/preview", request);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.ReadJsonAsync<QuickWeavePreviewDto>();
    }

    /// <summary>Weaves something already woven: 200 with the stored realm, not 201.</summary>
    private static async Task<QuickWeaveResultDto> OpenOkAsync(HttpClient client, QuickWeaveRequest request)
    {
        var response = await client.PostJsonAsync("/api/gm/weave", request);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.ReadJsonAsync<QuickWeaveResultDto>();
    }

    private static async Task<QuickWeaveResultDto> WeaveOkAsync(HttpClient client, QuickWeaveRequest request)
    {
        var response = await client.PostJsonAsync("/api/gm/weave", request);
        Assert.True(response.StatusCode == HttpStatusCode.Created, $"Expected 201 but got {(int)response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
        return await response.ReadJsonAsync<QuickWeaveResultDto>();
    }
}
