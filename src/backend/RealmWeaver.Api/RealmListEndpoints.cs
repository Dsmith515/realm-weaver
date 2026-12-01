using Microsoft.AspNetCore.Http.HttpResults;

using RealmWeaver.Generation.Model;
using RealmWeaver.Infrastructure.Http;
using RealmWeaver.Modules.Catalog.Contracts;
using RealmWeaver.Modules.Inventory.Contracts;
using RealmWeaver.Modules.Realms.Contracts;

namespace RealmWeaver.Api;

/// <summary>Which realms a list shows: the GM's tabs (all, quick, ritual) and a player's (woven, assigned, completed).</summary>
public enum RealmListScope
{
    /// <summary>Every realm. With playerId: the realms that player wove.</summary>
    All,

    /// <summary>GM Quick Weaves.</summary>
    Quick,

    /// <summary>Realms players opened with a ritual. With playerId: only that player's.</summary>
    Ritual,

    /// <summary>Realms whose map the player holds now (playerId required).</summary>
    Assigned,

    /// <summary>Realms where the player completed an objective (playerId required).</summary>
    Completed,
}

/// <summary>
/// A page of realm summaries, plus what the list cards show from other modules: each map's current rule flags (only
/// maps with at least one rule are listed), and, when a player was named, which of the page's maps they hold.
/// </summary>
public sealed record RealmListPage(
    IReadOnlyList<RealmSummaryDto> Items,
    int Page,
    int PageSize,
    int TotalCount,
    IReadOnlyDictionary<Guid, MapFlags> MapFlags,
    IReadOnlyList<Guid> HeldMapIds);

/// <summary>
/// The realms list, composed from the Realms (summaries and filters), Inventory (maps a player holds) and Catalog
/// (map rule flags, which the GM can still change, so they're looked up live rather than copied) contracts (ADR 0006).
/// </summary>
internal static class RealmListEndpoints
{
    public static void MapRealmList(this IEndpointRouteBuilder app) =>
        app.MapGet("/api/realms", ListAsync).WithTags("Realms").WithName("ListRealms")
            .WithDescription(
                "A page of realm summaries, newest first. scope=all|quick|ritual|assigned|completed (assigned and completed need playerId). " +
                "playerId alone, or with all or ritual, means realms that player wove. q matches any part of the map or component names, or the whole seed. " +
                "kind, biome, mirror and rule (mapRequired|noMirrors|unique: the map's current rule flag) narrow it further.");

    private static async Task<Results<Ok<RealmListPage>, ValidationProblem>> ListAsync(
        IRealmsModule realms,
        IInventoryModule inventory,
        ICatalogModule catalog,
        CancellationToken cancellationToken,
        string? scope = null,
        Guid? playerId = null,
        Guid? mapId = null,
        string? q = null,
        string? kind = null,
        string? biome = null,
        bool? mirror = null,
        string? rule = null,
        int page = 1,
        int pageSize = 25)
    {
        var errors = new ValidationErrors();
        var listScope = errors.ParseEnum<RealmListScope>(scope, "scope") ?? RealmListScope.All;
        var kindFilter = errors.ParseEnum<RealmKind>(kind, "kind");
        var biomeFilter = errors.ParseEnum<Biome>(biome, "biome");
        var ruleFilter = errors.ParseEnum<MapRule>(rule, "rule");
        errors.Require(page >= 1, "page", "Pages start at 1.");
        errors.Require(pageSize is >= 1 and <= MaxPageSize, "pageSize", $"Page size must be between 1 and {MaxPageSize}.");
        errors.Require(
            playerId is not null || listScope is not (RealmListScope.Assigned or RealmListScope.Completed),
            "playerId",
            "Name the player whose assigned or completed realms to list.");
        if (!errors.IsValid)
        {
            return Problems.Validation(errors.ToDictionary());
        }

        // The maps the player holds now: the assigned scope lists only these, and every scope marks them on the cards.
        IReadOnlyList<Guid> held = playerId is { } player ? await HeldMapIdsAsync(inventory, player, cancellationToken) : [];

        // Rule flags live in Catalog and can change, so the maps with the rule on now are looked up, then narrow the list.
        IReadOnlyCollection<Guid>? mapFilter = listScope == RealmListScope.Assigned ? held : null;
        if (ruleFilter is { } mapRule)
        {
            var ruled = await catalog.FindMapIdsWithRuleAsync(mapRule, cancellationToken);
            mapFilter = mapFilter is null ? ruled : [.. mapFilter.Intersect(ruled)];
        }

        var query = new RealmListQuery(
            Source: listScope switch
            {
                RealmListScope.Quick => RealmSource.QuickWeave,
                RealmListScope.Ritual => RealmSource.Ritual,
                _ => RealmSource.All,
            },
            WovenBy: listScope is RealmListScope.All or RealmListScope.Ritual ? playerId : null,
            MapComponentId: mapId,
            MapComponentIds: mapFilter,
            CompletedBy: listScope == RealmListScope.Completed ? playerId : null,
            Search: q,
            Kind: kindFilter,
            Biome: biomeFilter,
            Mirror: mirror,
            Page: page,
            PageSize: pageSize);
        var result = await realms.ListAsync(query, cancellationToken);

        var mapIds = result.Items.Select(r => r.MapComponentId).Distinct().ToList();
        var maps = await catalog.GetComponentsAsync(mapIds, cancellationToken);
        var flags = maps.Values
            .Where(m => m.Map?.Flags is { MapRequired: true } or { ComponentsMustMatch: true } or { Unique: true })
            .ToDictionary(m => m.Id, m => m.Map!.Flags!);

        return TypedResults.Ok(new RealmListPage(
            result.Items, result.Page, result.PageSize, result.TotalCount, flags, [.. mapIds.Where(held.Contains)]));
    }

    private const int MaxPageSize = 100;

    private static async Task<IReadOnlyList<Guid>> HeldMapIdsAsync(IInventoryModule inventory, Guid playerId, CancellationToken cancellationToken) =>
        (await inventory.GetInventoryAsync(playerId, cancellationToken) ?? [])
            .Where(i => i.Component.Type == ComponentType.Map && i.Quantity > 0)
            .Select(i => i.Component.Id)
            .ToList();
}
