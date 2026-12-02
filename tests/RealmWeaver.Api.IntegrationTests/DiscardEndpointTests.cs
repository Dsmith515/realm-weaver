using System.Net;

using RealmWeaver.Api.IntegrationTests.Infrastructure;
using RealmWeaver.Modules.Catalog.Contracts;
using RealmWeaver.Modules.Inventory.Contracts;

using static RealmWeaver.Api.IntegrationTests.Infrastructure.RitualTestKit;

namespace RealmWeaver.Api.IntegrationTests;

[Collection(PostgresApiTests.Name)]
public class DiscardEndpointTests(RealmWeaverApiFactory factory)
{
    private static string DiscardUrl(Guid playerId, Guid componentId) => $"/api/players/{playerId}/inventory/{componentId}/discard";

    /// <summary>A new player and one of their starter threads (a stack of 3).</summary>
    private static async Task<(PlayerDto Player, Guid ThreadId, int Held)> PlayerWithThreadAsync(HttpClient client)
    {
        var player = await CreatePlayerWithAsync(client);
        var items = await client.GetJsonAsync<List<InventoryItemDto>>($"/api/players/{player.Id}/inventory");
        var thread = items.First(i => i.Component.Type == ComponentType.Thread);
        return (player, thread.Component.Id, thread.Quantity);
    }

    [Fact]
    public async Task A_player_discards_some_of_a_consumable_and_then_the_rest()
    {
        using var client = factory.CreateClient();
        var (player, threadId, held) = await PlayerWithThreadAsync(client);

        var some = await client.PostJsonAsync(DiscardUrl(player.Id, threadId), new DiscardInput(held - 1));
        Assert.Equal(HttpStatusCode.OK, some.StatusCode);
        Assert.Equal(1, (await some.ReadJsonAsync<InventoryItemDto>()).Quantity);
        Assert.Equal(1, (await QuantitiesAsync(client, player.Id))[threadId]);

        // The last one: the stack (quantity 0) leaves the inventory list.
        var rest = await client.PostJsonAsync(DiscardUrl(player.Id, threadId), new DiscardInput(1));
        Assert.Equal(0, (await rest.ReadJsonAsync<InventoryItemDto>()).Quantity);
        Assert.False((await QuantitiesAsync(client, player.Id)).ContainsKey(threadId));
    }

    [Fact]
    public async Task Discarding_more_than_held_a_needle_or_something_not_held_is_refused()
    {
        using var client = factory.CreateClient();
        var (player, threadId, held) = await PlayerWithThreadAsync(client);

        var tooMany = await client.PostJsonAsync(DiscardUrl(player.Id, threadId), new DiscardInput(held + 1));
        var none = await client.PostJsonAsync(DiscardUrl(player.Id, threadId), new DiscardInput(0));
        var needle = await client.PostJsonAsync(DiscardUrl(player.Id, BeginnerNeedle), new DiscardInput(1));
        var notHeld = await client.PostJsonAsync(DiscardUrl(player.Id, Guid.NewGuid()), new DiscardInput(1));
        var noPlayer = await client.PostJsonAsync(DiscardUrl(Guid.NewGuid(), threadId), new DiscardInput(1));

        Assert.Contains($"You hold {held}.", (await tooMany.ReadJsonAsync<Problem>()).Errors!["quantity"]);
        Assert.Contains("quantity", (await none.ReadJsonAsync<Problem>()).Errors!.Keys);
        Assert.Contains("componentId", (await needle.ReadJsonAsync<Problem>()).Errors!.Keys);
        Assert.Equal(HttpStatusCode.NotFound, notHeld.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, noPlayer.StatusCode);
        Assert.Equal(held, (await QuantitiesAsync(client, player.Id))[threadId]);
    }

    [Fact]
    public async Task Two_discards_at_once_never_spend_the_same_items()
    {
        // A stack of 3 and two requests for 2 each: only one can succeed. Without the xmin guard both could read 3, both
        // pass the check and both write 1, throwing away 4 items from a stack of 3. Repeated to give the race a chance.
        for (var round = 0; round < 5; round++)
        {
            using var client = factory.CreateClient();
            var (player, threadId, held) = await PlayerWithThreadAsync(client);
            Assert.Equal(3, held);

            var responses = await Task.WhenAll(
                client.PostJsonAsync(DiscardUrl(player.Id, threadId), new DiscardInput(2)),
                client.PostJsonAsync(DiscardUrl(player.Id, threadId), new DiscardInput(2)));

            // One wins. The other either lost the race on the version (409, reload and retry) or ran after it and was
            // told how many are left (400). Either way exactly 2 are gone.
            Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK);
            Assert.Single(responses, r => r.StatusCode is HttpStatusCode.Conflict or HttpStatusCode.BadRequest);
            Assert.Equal(1, (await QuantitiesAsync(client, player.Id))[threadId]);
        }
    }
}
