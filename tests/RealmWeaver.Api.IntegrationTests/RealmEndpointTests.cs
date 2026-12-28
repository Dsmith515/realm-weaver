using System.IO.Compression;
using System.Net;
using System.Text.Json;

using RealmWeaver.Api.IntegrationTests.Infrastructure;
using RealmWeaver.Generation.Model;
using RealmWeaver.Modules.Realms.Contracts;
using RealmWeaver.Modules.Rituals.Contracts;

using static RealmWeaver.Api.IntegrationTests.Infrastructure.RitualTestKit;

namespace RealmWeaver.Api.IntegrationTests;

[Collection(PostgresApiTests.Name)]
public class RealmEndpointTests(RealmWeaverApiFactory factory)
{
    [Fact]
    public async Task A_field_with_a_dungeon_lists_every_area_and_exports_each_one()
    {
        using var client = factory.CreateClient();
        var player = await CreatePlayerWithAsync(client, MossgreenThread, BrigandsPitch);
        var ritual = await PerformOkAsync(client, SmallField(player.Id, coating: BrigandsPitch));

        var realm = await GetRealmAsync(client, ritual.RealmId);

        Assert.Equal(RealmKind.FieldWithDungeon, realm.Summary.Kind);
        Assert.Equal(1, realm.Summary.FloorCount);
        Assert.Equal([AreaKind.Field, AreaKind.DungeonFloor], realm.Summary.Areas.Select(a => a.Kind));
        foreach (var area in realm.Summary.Areas)
        {
            var svg = await client.GetAsync(new Uri($"/api/realms/{ritual.RealmId}/export?format=svg&area={area.Id}", UriKind.Relative));
            Assert.Equal(HttpStatusCode.OK, svg.StatusCode);
            Assert.Equal("image/svg+xml", svg.Content.Headers.ContentType?.MediaType);
            Assert.StartsWith("<svg", (await svg.Content.ReadAsStringAsync()).TrimStart(), StringComparison.Ordinal);
            Assert.EndsWith($"-{area.Id}.svg", svg.Content.Headers.ContentDisposition?.FileName?.Trim('"'), StringComparison.Ordinal);
        }
    }

    [Fact]
    public async Task All_maps_come_as_one_zip_with_the_same_files_as_the_single_downloads()
    {
        using var client = factory.CreateClient();
        var player = await CreatePlayerWithAsync(client, MossgreenThread, BrigandsPitch);
        var ritual = await PerformOkAsync(client, SmallField(player.Id, coating: BrigandsPitch));
        var areas = (await GetRealmAsync(client, ritual.RealmId)).Summary.Areas;
        Task<HttpResponseMessage> ExportAsync(string query) =>
            client.GetAsync(new Uri($"/api/realms/{ritual.RealmId}/export?structures=show&{query}", UriKind.Relative));

        var response = await ExportAsync("format=zip");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("application/zip", response.Content.Headers.ContentType?.MediaType);
        Assert.EndsWith("-maps.zip", response.Content.Headers.ContentDisposition?.FileName?.Trim('"'), StringComparison.Ordinal);
        await using var zip = new ZipArchive(await response.Content.ReadAsStreamAsync());
        Assert.Equal(areas.Count * 2, zip.Entries.Count);
        foreach (var area in areas)
        {
            foreach (var format in (string[])["svg", "prompt"])
            {
                var single = await ExportAsync($"format={format}&area={area.Id}");
                var entry = zip.GetEntry(single.Content.Headers.ContentDisposition!.FileName!.Trim('"'));
                Assert.NotNull(entry);
                using var reader = new StreamReader(await entry.OpenAsync());
                Assert.Equal(await single.Content.ReadAsStringAsync(), await reader.ReadToEndAsync());
            }
        }
    }

    [Theory]
    [InlineData("prompt", "text/plain")]
    [InlineData("md", "text/markdown")]
    [InlineData("json", "application/json")]
    public async Task Text_exports_have_the_right_content_type(string format, string mediaType)
    {
        using var client = factory.CreateClient();
        var player = await CreatePlayerWithAsync(client, MossgreenThread, BeastwardWax);
        var ritual = await PerformOkAsync(client, SmallField(player.Id));

        var response = await client.GetAsync(new Uri($"/api/realms/{ritual.RealmId}/export?format={format}", UriKind.Relative));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(mediaType, response.Content.Headers.ContentType?.MediaType);
        var body = await response.Content.ReadAsStringAsync();
        Assert.False(string.IsNullOrWhiteSpace(body));
        if (format == "json")
        {
            using var json = JsonDocument.Parse(body);
            var summary = (await GetRealmAsync(client, ritual.RealmId)).Summary;
            Assert.Equal(summary.Seed.ToString(System.Globalization.CultureInfo.InvariantCulture), json.RootElement.GetProperty("seed").GetString());
        }
    }

    [Fact]
    public async Task Exports_hide_structures_unless_asked_and_the_player_view_has_no_markers()
    {
        using var client = factory.CreateClient();
        var weave = await client.PostJsonAsync("/api/gm/weave", new QuickWeaveRequest(BeginnerNeedle, MossgreenThread, BrigandsPitch, Width: 60, Height: 40, EventCount: 20, Settlements: SettlementRule.OnField));
        var realmId = (await weave.ReadJsonAsync<QuickWeaveResultDto>()).RealmId;

        async Task<string> ExportAsync(string query) =>
            await (await client.GetAsync(new Uri($"/api/realms/{realmId}/export?{query}", UriKind.Relative))).Content.ReadAsStringAsync();

        Assert.DoesNotContain("data-structure-id", await ExportAsync("format=svg"), StringComparison.Ordinal);
        Assert.Contains("data-structure-id", await ExportAsync("format=svg&structures=show"), StringComparison.Ordinal);
        Assert.DoesNotContain("| Structure | Name |", await ExportAsync("format=md"), StringComparison.Ordinal);
        Assert.Contains("| Structure | Name |", await ExportAsync("format=md&structures=show"), StringComparison.Ordinal);

        var player = await ExportAsync("format=svg&view=player");
        Assert.Contains("id=\"terrain\"", player, StringComparison.Ordinal);
        Assert.DoesNotContain("data-event-id", player, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Export_rejects_unknown_formats_and_areas()
    {
        using var client = factory.CreateClient();
        var player = await CreatePlayerWithAsync(client, MossgreenThread, BeastwardWax);
        var ritual = await PerformOkAsync(client, SmallField(player.Id));

        var badFormat = await client.GetAsync(new Uri($"/api/realms/{ritual.RealmId}/export?format=pdf", UriKind.Relative));
        var badArea = await client.GetAsync(new Uri($"/api/realms/{ritual.RealmId}/export?format=svg&area=floor-9", UriKind.Relative));
        var unknownRealm = await client.GetAsync(new Uri($"/api/realms/{Guid.NewGuid()}/export", UriKind.Relative));
        var badStructures = await client.GetAsync(new Uri($"/api/realms/{ritual.RealmId}/export?structures=maybe", UriKind.Relative));
        var playerPrompt = await client.GetAsync(new Uri($"/api/realms/{ritual.RealmId}/export?format=prompt&view=player", UriKind.Relative));

        Assert.Contains("format", (await badFormat.ReadJsonAsync<Problem>()).Errors!.Keys);
        Assert.Contains("area", (await badArea.ReadJsonAsync<Problem>()).Errors!.Keys);
        Assert.Contains("structures", (await badStructures.ReadJsonAsync<Problem>()).Errors!.Keys);
        Assert.Contains("view", (await playerPrompt.ReadJsonAsync<Problem>()).Errors!.Keys);
        Assert.Equal(HttpStatusCode.NotFound, unknownRealm.StatusCode);
    }

    [Fact]
    public async Task Realms_are_listed_newest_first_per_player_and_per_map()
    {
        using var client = factory.CreateClient();
        var player = await CreatePlayerWithAsync(client, MossgreenThread, BeastwardWax);
        var first = await PerformAndRecordAsync(client, SmallField(player.Id));
        var second = await PerformOkAsync(client, new Modules.Rituals.Contracts.RitualSelection(player.Id, MapId: first.MapId));

        var byPlayer = (await client.GetJsonAsync<RealmSummaryPage>($"/api/realms?playerId={player.Id}")).Items;
        var byMap = (await client.GetJsonAsync<RealmSummaryPage>($"/api/realms?mapId={first.MapId}")).Items;

        Assert.Equal([second.RealmId, first.RealmId], byPlayer.Select(r => r.Id));
        Assert.Equal([second.RealmId, first.RealmId], byMap.Select(r => r.Id));
        Assert.All(byPlayer, r => Assert.Single(r.Areas));
    }
}
