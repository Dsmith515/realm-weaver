using System.Threading.RateLimiting;

using Microsoft.Extensions.Options;

using RealmWeaver.Modules.Inventory.Contracts;

namespace RealmWeaver.Api.Demo;

/// <summary>
/// Hands each new visitor a player (ADR 0015): a new one while the caps allow, otherwise one that already exists, so a
/// visitor past a cap still gets a working demo. The caps are new players per IP per hour and players in total.
/// </summary>
/// <remarks>
/// One API process serves the demo, so the count lives here, read from the database once and then kept up to date.
/// Deciding and creating happen under one lock: two visitors can't both take the last place.
/// </remarks>
public sealed class DemoVisitors(IOptions<DemoModeOptions> options) : IDisposable
{
    private readonly SemaphoreSlim gate = new(1, 1);
    private readonly DemoModeOptions demo = options.Value;
    private readonly PartitionedRateLimiter<string> perIp = PartitionedRateLimiter.Create<string, string>(ip =>
        RateLimitPartition.GetFixedWindowLimiter(ip, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = options.Value.NewVisitorsPerIpPerHour,
            Window = TimeSpan.FromHours(1),
            QueueLimit = 0,
            AutoReplenishment = true,
        }));

    private int? players;

    /// <summary>A player for a new visitor from <paramref name="clientIp"/>: created, or shared once a cap is reached.</summary>
    public async Task<PlayerDto> PlayerForNewVisitorAsync(string clientIp, IInventoryModule inventory, CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var total = players ??= (await inventory.ListPlayersPageAsync(null, 1, 1, [], cancellationToken)).TotalCount;
            if (total < demo.MaxPlayers)
            {
                using var lease = perIp.AttemptAcquire(clientIp);
                if (lease.IsAcquired)
                {
                    return await CreateAsync(inventory, total, cancellationToken);
                }
            }

            // Past a cap. In an empty demo there's no one to share, so someone has to be first.
            return await SharedPlayerAsync(inventory, total, cancellationToken) ?? await CreateAsync(inventory, total, cancellationToken);
        }
        finally
        {
            gate.Release();
        }
    }

    private async Task<PlayerDto> CreateAsync(IInventoryModule inventory, int total, CancellationToken cancellationToken)
    {
        var player = await inventory.CreatePlayerAsync(VisitorNames.Next(Random.Shared), cancellationToken);
        players = total + 1;
        return player;
    }

    /// <summary>Any existing player, picked at random: one page of one, at a random place in the list.</summary>
    private static async Task<PlayerDto?> SharedPlayerAsync(IInventoryModule inventory, int total, CancellationToken cancellationToken)
    {
        if (total <= 0)
        {
            return null;
        }

        var page = await inventory.ListPlayersPageAsync(null, Random.Shared.Next(total) + 1, 1, [], cancellationToken);
        return page.Items.Count > 0 ? page.Items[0] : null;
    }

    public void Dispose()
    {
        perIp.Dispose();
        gate.Dispose();
    }
}
