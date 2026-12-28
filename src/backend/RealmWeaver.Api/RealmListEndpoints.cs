using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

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
/// A page of realms with their mirrors under them (<see cref="RealmGroupDto"/>), and the same extras as
/// <see cref="RealmListPage"/>. <see cref="TotalCount"/> counts groups, and <see cref="MirrorCount"/> the matching
/// mirrors in all of them.
/// </summary>
public sealed record RealmGroupListPage(
    IReadOnlyList<RealmGroupDto> Items,
    int Page,
    int PageSize,
    int TotalCount,
    int MirrorCount,
    IReadOnlyDictionary<Guid, MapFlags> MapFlags,
    IReadOnlyList<Guid> HeldMapIds);

/// <summary>The filters and page both realm lists take, from the query string.</summary>
internal sealed record RealmListParameters(
    [FromQuery(Name = "scope")] string? Scope = null,
    [FromQuery(Name = "playerId")] Guid? PlayerId = null,
    [FromQuery(Name = "mapId")] Guid? MapId = null,
    [FromQuery(Name = "q")] string? Q = null,
    [FromQuery(Name = "kind")] string? Kind = null,
    [FromQuery(Name = "biome")] string? Biome = null,
    [FromQuery(Name = "mirror")] bool? Mirror = null,
    [FromQuery(Name = "rule")] string? Rule = null,
    [FromQuery(Name = "page")] int Page = 1,
    [FromQuery(Name = "pageSize")] int PageSize = 25);

/// <summary>
/// The realms lists, composed from the Realms (summaries and filters), Inventory (maps a player holds) and Catalog
/// (map rule flags, which the GM can still change, so they're looked up live rather than copied) contracts (ADR 0006).
/// </summary>
internal static class RealmListEndpoints
{
    private const string Filters =
        "scope=all|quick|ritual|assigned|completed (assigned and completed need playerId). " +
        "playerId alone, or with all or ritual, means realms that player wove. q matches any part of the map or component names, or the whole seed. " +
        "kind, biome, mirror and rule (mapRequired|noMirrors|unique: the map's current rule flag) narrow it further. " +
        "With playerId, mobTypes is empty for a realm whose map that player doesn't hold.";

    private const int MaxPageSize = 100;

    public static void MapRealmList(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/realms", ListAsync).WithTags("Realms").WithName("ListRealms")
            .WithDescription("A page of realm summaries, newest first. " + Filters);
        app.MapGet("/api/realms/groups", ListGroupsAsync).WithTags("Realms").WithName("ListRealmGroups")
            .WithDescription(
                "A page of realms with their mirrors under them, by the newest realm in each group. A realm that doesn't match is still there, with matches=false, when one of its mirrors does. " +
                "Each group carries its newest 50 matching mirrors. With playerId, only realms in that player's scope are counted, and a mirror whose original isn't among them is a group of its own. " + Filters);
    }

    private static async Task<Results<Ok<RealmListPage>, ValidationProblem>> ListAsync(
        [AsParameters] RealmListParameters parameters,
        IRealmsModule realms,
        IInventoryModule inventory,
        ICatalogModule catalog,
        CancellationToken cancellationToken)
    {
        var (request, errors) = await ReadAsync(parameters, inventory, catalog, cancellationToken);
        if (request is null)
        {
            return Problems.Validation(errors);
        }

        var result = await realms.ListAsync(request.Query, cancellationToken);
        var (flags, held) = await ExtrasAsync(result.Items, request, catalog, cancellationToken);
        return TypedResults.Ok(new RealmListPage(
            [.. result.Items.Select(request.ForViewer)], result.Page, result.PageSize, result.TotalCount, flags, held));
    }

    private static async Task<Results<Ok<RealmGroupListPage>, ValidationProblem>> ListGroupsAsync(
        [AsParameters] RealmListParameters parameters,
        IRealmsModule realms,
        IInventoryModule inventory,
        ICatalogModule catalog,
        CancellationToken cancellationToken)
    {
        var (request, errors) = await ReadAsync(parameters, inventory, catalog, cancellationToken);
        if (request is null)
        {
            return Problems.Validation(errors);
        }

        var result = await realms.ListGroupsAsync(request.Query, request.Visible, cancellationToken);
        var (flags, held) = await ExtrasAsync([.. result.Items.Select(g => g.Realm)], request, catalog, cancellationToken);
        return TypedResults.Ok(new RealmGroupListPage(
            [.. result.Items.Select(g => g with { Realm = request.ForViewer(g.Realm), Mirrors = [.. g.Mirrors.Select(request.ForViewer)] })],
            result.Page,
            result.PageSize,
            result.TotalCount,
            result.MirrorCount,
            flags,
            held));
    }

    /// <summary>
    /// A list request once read. <paramref name="Visible"/> is what the viewer may know of: everything for the GM, whose
    /// scopes only filter, and the realms in their scope for a player.
    /// </summary>
    private sealed record ListRequest(RealmListQuery Query, RealmListQuery Visible, bool IsPlayer, IReadOnlyList<Guid> Held)
    {
        /// <summary>A player learns what lives in a realm by holding its map, as in the briefing.</summary>
        public RealmSummaryDto ForViewer(RealmSummaryDto realm) =>
            IsPlayer && !Held.Contains(realm.MapComponentId) ? realm with { MobTypes = [] } : realm;
    }

    private static async Task<(ListRequest? Request, IDictionary<string, string[]> Errors)> ReadAsync(
        RealmListParameters p, IInventoryModule inventory, ICatalogModule catalog, CancellationToken cancellationToken)
    {
        var errors = new ValidationErrors();
        var scope = errors.ParseEnum<RealmListScope>(p.Scope, "scope") ?? RealmListScope.All;
        var kind = errors.ParseEnum<RealmKind>(p.Kind, "kind");
        var biome = errors.ParseEnum<Biome>(p.Biome, "biome");
        var rule = errors.ParseEnum<MapRule>(p.Rule, "rule");
        errors.Require(p.Page >= 1, "page", "Pages start at 1.");
        errors.Require(p.PageSize is >= 1 and <= MaxPageSize, "pageSize", $"Page size must be between 1 and {MaxPageSize}.");
        errors.Require(
            p.PlayerId is not null || scope is not (RealmListScope.Assigned or RealmListScope.Completed),
            "playerId",
            "Name the player whose assigned or completed realms to list.");
        if (!errors.IsValid)
        {
            return (null, errors.ToDictionary());
        }

        // The maps the player holds now: the assigned scope lists only these, and every scope marks them on the cards.
        IReadOnlyList<Guid> held = p.PlayerId is { } player ? await HeldMapIdsAsync(inventory, player, cancellationToken) : [];
        var scoped = new RealmListQuery(
            Source: scope switch
            {
                RealmListScope.Quick => RealmSource.QuickWeave,
                RealmListScope.Ritual => RealmSource.Ritual,
                _ => RealmSource.All,
            },
            WovenBy: scope is RealmListScope.All or RealmListScope.Ritual ? p.PlayerId : null,
            MapComponentIds: scope == RealmListScope.Assigned ? held : null,
            CompletedBy: scope == RealmListScope.Completed ? p.PlayerId : null);

        // Rule flags live in Catalog and can change, so the maps with the rule on now are looked up, then narrow the list.
        var maps = scoped.MapComponentIds;
        if (rule is { } mapRule)
        {
            var ruled = await catalog.FindMapIdsWithRuleAsync(mapRule, cancellationToken);
            maps = maps is null ? ruled : [.. maps.Intersect(ruled)];
        }

        var query = scoped with
        {
            MapComponentId = p.MapId,
            MapComponentIds = maps,
            Search = p.Q,
            Kind = kind,
            Biome = biome,
            Mirror = p.Mirror,
            Page = p.Page,
            PageSize = p.PageSize,
        };
        var isPlayer = p.PlayerId is not null;
        return (new ListRequest(query, isPlayer ? scoped : new RealmListQuery(), isPlayer, held), new Dictionary<string, string[]>());
    }

    /// <summary>What the cards show from other modules: the page's maps with a rule on now, and those the player holds.</summary>
    private static async Task<(IReadOnlyDictionary<Guid, MapFlags> Flags, IReadOnlyList<Guid> Held)> ExtrasAsync(
        IReadOnlyList<RealmSummaryDto> realms, ListRequest request, ICatalogModule catalog, CancellationToken cancellationToken)
    {
        var mapIds = realms.Select(r => r.MapComponentId).Distinct().ToList();
        var maps = await catalog.GetComponentsAsync(mapIds, cancellationToken);
        var flags = maps.Values
            .Where(m => m.Map?.Flags is { MapRequired: true } or { ComponentsMustMatch: true } or { Unique: true })
            .ToDictionary(m => m.Id, m => m.Map!.Flags!);
        return (flags, [.. mapIds.Where(request.Held.Contains)]);
    }

    private static async Task<IReadOnlyList<Guid>> HeldMapIdsAsync(IInventoryModule inventory, Guid playerId, CancellationToken cancellationToken) =>
        (await inventory.GetInventoryAsync(playerId, cancellationToken) ?? [])
            .Where(i => i.Component.Type == ComponentType.Map && i.Quantity > 0)
            .Select(i => i.Component.Id)
            .ToList();
}
