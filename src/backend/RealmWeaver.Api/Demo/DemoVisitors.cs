using System.Threading.RateLimiting;

using Microsoft.Extensions.Options;

using RealmWeaver.Modules.Inventory.Contracts;

namespace RealmWeaver.Api.Demo;

/// <summary>
/// Hands each new visitor a player of their own (ADR 0015) while the caps allow: new players per IP per hour, and players
/// in total. Past a cap the visitor gets none, and so no session: the demo is full for them. An existing player is never
/// handed to someone else, because whoever holds a session can read and change that player's notes and items.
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

    /// <summary>A new player for a new visitor from <paramref name="clientIp"/>, or null once a cap is reached.</summary>
    public async Task<PlayerDto?> PlayerForNewVisitorAsync(string clientIp, IInventoryModule inventory, CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken);
        try
        {
            var total = players ??= (await inventory.ListPlayersPageAsync(null, 1, 1, [], cancellationToken)).TotalCount;
            if (total >= demo.MaxPlayers)
            {
                return null;
            }

            using var lease = perIp.AttemptAcquire(clientIp);
            return lease.IsAcquired ? await CreateAsync(inventory, total, cancellationToken) : null;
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

    public void Dispose()
    {
        perIp.Dispose();
        gate.Dispose();
    }
}
