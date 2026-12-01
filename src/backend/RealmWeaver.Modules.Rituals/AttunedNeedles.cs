using System.Text.Json;

using RealmWeaver.Modules.Catalog.Contracts;
using RealmWeaver.Modules.Inventory.Contracts;
using RealmWeaver.Modules.Realms.Contracts;

namespace RealmWeaver.Modules.Rituals;

/// <summary>Copies players' attuned needles (name, abilities, boon) for the records that keep them (ADR 0006).</summary>
internal static class AttunedNeedles
{
    /// <summary>Each player's attuned needle as it is now, by player id. A player with none, or a missing needle, is left out.</summary>
    public static async Task<IReadOnlyDictionary<Guid, AttunedNeedleDto>> CopyAsync(
        ICatalogModule catalog, IEnumerable<PlayerDto> players, CancellationToken cancellationToken)
    {
        var attuned = players.Where(p => p.AttunedNeedleId is not null).ToDictionary(p => p.Id, p => p.AttunedNeedleId!.Value);
        var needles = await catalog.GetComponentsAsync([.. attuned.Values.Distinct()], cancellationToken);

        var copies = new Dictionary<Guid, AttunedNeedleDto>();
        foreach (var (playerId, needleId) in attuned)
        {
            if (needles.TryGetValue(needleId, out var needle) && needle.Needle is { } details)
            {
                var boon = details.Boon is { } b ? JsonNamingPolicy.CamelCase.ConvertName(b.ToString()) : null;
                copies[playerId] = new AttunedNeedleDto(needle.Id, needle.Name, details.Abilities, boon);
            }
        }

        return copies;
    }
}
