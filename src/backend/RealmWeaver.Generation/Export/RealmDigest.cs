using RealmWeaver.Generation.Content;
using RealmWeaver.Generation.Model;

namespace RealmWeaver.Generation.Export;

/// <summary>A mob archetype, how many of it the realm holds across every area, and where they are.</summary>
public sealed record MobTally(string ArchetypeId, string Name, int Count, IReadOnlyList<MobPlacement> Placements);

/// <summary>How many of one mob archetype an event holds, and where the event is.</summary>
public sealed record MobPlacement(string AreaId, AreaKind AreaKind, int FloorNumber, string EventId, string EventName, string Location, int Count);

/// <summary>One thing worth finding: a chest, a vault, or a resource node, and where it is.</summary>
public sealed record DigestEntry(string AreaName, string Id, string Name, string Location);

/// <summary>A settlement and how crowded and well off it is.</summary>
public sealed record SettlementEntry(string AreaName, string Id, string Name, string Location, SettlementPopulation? Population, SettlementWealth? Wealth);

/// <summary>
/// What a realm holds at a glance, for a map's details: its mobs, its potential loot (chests and treasure vaults),
/// its resource nodes and its settlements. Built from the document only, so it's as deterministic as the realm itself.
/// </summary>
public sealed record RealmDigest(
    IReadOnlyList<MobTally> Mobs,
    IReadOnlyList<DigestEntry> Loot,
    IReadOnlyList<DigestEntry> ResourceNodes,
    IReadOnlyList<SettlementEntry> Settlements)
{
    public const string ResourceNodeTemplateId = "resource-node";
    public const string TreasureVaultTemplateId = "treasure-vault";

    public static RealmDigest From(RealmDocument document)
    {
        ArgumentNullException.ThrowIfNull(document);

        // An event can hold two groups of the same archetype; they count as one placement.
        var mobs = document.Areas
            .SelectMany(a => a.Events.SelectMany(e => e.Mobs
                .GroupBy(m => m.ArchetypeId, StringComparer.Ordinal)
                .Select(g => (Archetype: g.Key, g.First().Name, Placement: new MobPlacement(a.Id, a.Kind, a.FloorNumber, e.Id, e.Name, e.Location, g.Sum(m => m.Count))))))
            .GroupBy(m => m.Archetype, StringComparer.Ordinal)
            .Select(g => new MobTally(g.Key, g.First().Name, g.Sum(m => m.Placement.Count), [.. g.Select(m => m.Placement)]))
            .OrderByDescending(m => m.Count)
            .ThenBy(m => m.Name, StringComparer.Ordinal)
            .ToList();

        var loot = document.Areas
            .SelectMany(a =>
                a.Features.Where(f => f.Kind == FeatureKind.Chest).Select(f => new DigestEntry(a.Name, f.Id, f.Description, f.Location))
                    .Concat(a.Events.Where(e => e.TemplateId == TreasureVaultTemplateId).Select(e => new DigestEntry(a.Name, e.Id, e.Name, e.Location))))
            .ToList();

        var resources = document.Areas
            .SelectMany(a => a.Events.Where(e => e.TemplateId == ResourceNodeTemplateId).Select(e => new DigestEntry(a.Name, e.Id, e.Name, e.Location)))
            .ToList();

        var settlements = document.Areas
            .SelectMany(a => a.Events.Where(e => e.Category == EventCategory.Settlement)
                .Select(e => new SettlementEntry(a.Name, e.Id, e.Name, e.Location, e.Population, e.Wealth)))
            .ToList();

        return new RealmDigest(mobs, loot, resources, settlements);
    }
}
