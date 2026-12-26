using System.Net;
using System.Text.Json;

using RealmWeaver.Api.IntegrationTests.Infrastructure;
using RealmWeaver.Modules.Catalog.Contracts;
using RealmWeaver.Modules.Inventory.Contracts;
using RealmWeaver.Modules.Rituals.Contracts;

using static RealmWeaver.Api.IntegrationTests.Infrastructure.RitualTestKit;

namespace RealmWeaver.Api.IntegrationTests;

[Collection(PostgresApiTests.Name)]
public class MapDetailsEndpointTests(RealmWeaverApiFactory factory)
{
    [Fact]
    public async Task Map_details_compose_the_map_its_components_and_its_original_realm()
    {
        using var client = factory.CreateClient();
        var player = await CreatePlayerWithAsync(client, MossgreenThread, WheatgoldThread, BrigandsPitch);
        var first = await PerformAndRecordAsync(client, SmallField(player.Id, coating: BrigandsPitch));
        await PerformOkAsync(client, new RitualSelection(player.Id, ThreadId: WheatgoldThread, MapId: first.MapId)); // a mirror

        var details = await client.GetJsonAsync<MapDetails>($"/api/maps/{first.MapId}/details");

        Assert.Equal(first.MapId, details.Map.Id);
        Assert.Equal(("Beginner's Needle", "Mossgreen Thread", "Brigand's Pitch"), (details.Needle?.Name, details.Thread?.Name, details.Coating?.Name));
        Assert.Equal(first.RealmId, details.OriginalRealm?.RealmId);
        var realm = await GetRealmAsync(client, first.RealmId);
        Assert.Equal(realm.Summary.Threat, details.OriginalRealm?.Threat);
        var mobs = realm.Document.GetProperty("areas").EnumerateArray()
            .SelectMany(a => a.GetProperty("events").EnumerateArray())
            .SelectMany(e => e.GetProperty("mobs").EnumerateArray())
            .Sum(m => m.GetProperty("count").GetInt32());
        Assert.Equal(mobs, details.OriginalRealm!.Digest.Mobs.Sum(m => m.Count));
    }

    [Fact]
    public async Task A_mirror_has_a_digest_and_element_of_its_own_and_keeps_the_biome()
    {
        using var client = factory.CreateClient();
        var player = await CreatePlayerWithAsync(client, MossgreenThread, WheatgoldThread, BrigandsPitch);
        var first = await PerformAndRecordAsync(client, SmallField(player.Id, coating: BrigandsPitch));
        var second = await PerformOkAsync(client, new RitualSelection(player.Id, ThreadId: WheatgoldThread, MapId: first.MapId));

        var recorded = (await client.GetJsonAsync<MapDetails>($"/api/maps/{first.MapId}/details")).Thread!;
        var wheatgold = await client.GetJsonAsync<ComponentDto>($"/api/components/{WheatgoldThread}");
        var original = await client.GetJsonAsync<JsonElement>($"/api/realms/{first.RealmId}");
        var mirror = await client.GetJsonAsync<JsonElement>($"/api/realms/{second.RealmId}");

        Assert.Equal(PlacedMobs(original), DigestMobs(original));
        Assert.Equal(PlacedMobs(mirror), DigestMobs(mirror));
        Assert.NotEqual(DigestMobs(original), DigestMobs(mirror));

        Assert.NotEqual(recorded.Thread!.Element, wheatgold.Thread!.Element);
        Assert.Equal(wheatgold.Thread.Element.ToString(), Request(mirror, "element"), ignoreCase: true);
        Assert.Equal(recorded.Thread.Biome.ToString(), Request(mirror, "biome"), ignoreCase: true);
    }

    [Fact]
    public async Task Details_of_something_that_is_not_a_map_are_not_found()
    {
        using var client = factory.CreateClient();

        var notAMap = await client.GetAsync(new Uri($"/api/maps/{BeginnerNeedle}/details", UriKind.Relative));
        var unknown = await client.GetAsync(new Uri($"/api/maps/{Guid.NewGuid()}/details", UriKind.Relative));

        Assert.Equal(HttpStatusCode.NotFound, notAMap.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);
    }

    [Fact]
    public async Task A_player_can_keep_notes_on_an_item_they_own()
    {
        using var client = factory.CreateClient();
        var player = await CreatePlayerWithAsync(client, MossgreenThread, BeastwardWax);
        var ritual = await PerformAndRecordAsync(client, SmallField(player.Id));

        var saved = await client.PutJsonAsync($"/api/players/{player.Id}/inventory/{ritual.MapId}/notes", new InventoryNotesInput("  Wolves by the river.  "));
        var tooLong = await client.PutJsonAsync($"/api/players/{player.Id}/inventory/{ritual.MapId}/notes", new InventoryNotesInput(new string('x', 1001)));
        var notOwned = await client.PutJsonAsync($"/api/players/{player.Id}/inventory/{StarforgedNeedle}/notes", new InventoryNotesInput("Mine?"));

        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, tooLong.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, notOwned.StatusCode);
        var inventory = await client.GetJsonAsync<List<InventoryItemDto>>($"/api/players/{player.Id}/inventory");
        Assert.Equal("Wolves by the river.", inventory.Single(i => i.Component.Id == ritual.MapId).Notes);

        // Spending and regranting keeps the notes: they belong to the stack, not to one copy.
        await PerformOkAsync(client, new RitualSelection(player.Id, MapId: ritual.MapId));
        inventory = await client.GetJsonAsync<List<InventoryItemDto>>($"/api/players/{player.Id}/inventory");
        Assert.Equal("Wolves by the river.", inventory.Single(i => i.Component.Id == ritual.MapId).Notes);
    }

    private static string? Request(JsonElement realm, string input) => realm.GetProperty("document").GetProperty("request").GetProperty(input).GetString();

    /// <summary>Every group of mobs in the document, as "area/event/archetype xcount", with an event's same-mob groups summed.</summary>
    private static List<string> PlacedMobs(JsonElement realm) =>
        [.. realm.GetProperty("document").GetProperty("areas").EnumerateArray()
            .SelectMany(a => a.GetProperty("events").EnumerateArray()
                .SelectMany(e => e.GetProperty("mobs").EnumerateArray()
                    .GroupBy(m => m.GetProperty("archetypeId").GetString())
                    .Select(g => $"{a.GetProperty("id").GetString()}/{e.GetProperty("id").GetString()}/{g.Key} x{g.Sum(m => m.GetProperty("count").GetInt32())}")))
            .Order(StringComparer.Ordinal)];

    private static List<string> DigestMobs(JsonElement realm) =>
        [.. realm.GetProperty("digest").GetProperty("mobs").EnumerateArray()
            .SelectMany(m => m.GetProperty("placements").EnumerateArray()
                .Select(p => $"{p.GetProperty("areaId").GetString()}/{p.GetProperty("eventId").GetString()}/{m.GetProperty("archetypeId").GetString()} x{p.GetProperty("count").GetInt32()}"))
            .Order(StringComparer.Ordinal)];

    private sealed record MapDetails(ComponentDto Map, ComponentDto? Needle, ComponentDto? Thread, ComponentDto? Coating, OriginalRealm? OriginalRealm);

    private sealed record OriginalRealm(Guid RealmId, int Threat, Digest Digest);

    private sealed record Digest(IReadOnlyList<Mob> Mobs, IReadOnlyList<Entry> Loot, IReadOnlyList<Entry> ResourceNodes);

    private sealed record Mob(string ArchetypeId, string Name, int Count);

    private sealed record Entry(string AreaName, string Id, string Name, string Location);
}
