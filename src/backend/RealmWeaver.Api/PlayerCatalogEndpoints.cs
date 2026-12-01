using Microsoft.AspNetCore.Http.HttpResults;

using RealmWeaver.Generation.Model;
using RealmWeaver.Infrastructure.Http;
using RealmWeaver.Modules.Catalog.Contracts;
using RealmWeaver.Modules.Inventory.Contracts;

namespace RealmWeaver.Api;

/// <summary>
/// What a player sees of a map in the catalog: its shape and rules, but not its seed, recipe ids or objectives, which
/// would tell them what's in it and where (the same line the realm briefing draws).
/// </summary>
public sealed record PlayerMapSummaryDto(RealmKind? Kind, int? Threat, int Width, int Height, MapFlags Flags);

/// <summary>
/// A catalog entry as a player sees it, read-only. <see cref="HeldNow"/> says whether they hold it at the moment.
/// </summary>
public sealed record PlayerCatalogItemDto(
    Guid Id,
    ComponentType Type,
    string Name,
    Rarity Rarity,
    int Rank,
    string Description,
    bool IsConsumable,
    bool IsArchived,
    bool HeldNow,
    NeedleDetails? Needle,
    ThreadDetails? Thread,
    CoatingDetails? Coating,
    PlayerMapSummaryDto? Map);

/// <summary>A page of a player's catalog, and which view the GM allows (held, or all).</summary>
public sealed record PlayerCatalogPage(IReadOnlyList<PlayerCatalogItemDto> Items, int Page, int PageSize, int TotalCount, PlayerCatalogView View);

/// <summary>
/// The read-only catalog a player can browse, composed from Catalog (the components and the GM's setting) and
/// Inventory (what the player holds and has held) contracts (ADR 0006). The role switch is a preview, not security
/// (ADR 0012), so the GM's setting shapes the view rather than guarding data.
/// </summary>
internal static class PlayerCatalogEndpoints
{
    private const int MaxPageSize = 100;

    public static void MapPlayerCatalog(this IEndpointRouteBuilder app) =>
        app.MapGet("/api/players/{playerId:guid}/catalog", ListAsync).WithTags("Players").WithName("ListPlayerCatalog")
            .WithDescription(
                "The components a player can browse, read-only, as the GM's playerCatalog setting allows: held (everything the player " +
                "holds or has held, archived included) or all (every component that isn't archived). " +
                "403 when the GM has hidden the catalog. Filters and paging work like GET /api/components.");

    private static async Task<Results<Ok<PlayerCatalogPage>, ValidationProblem, ProblemHttpResult>> ListAsync(
        Guid playerId,
        ICatalogModule catalog,
        IInventoryModule inventory,
        CancellationToken cancellationToken,
        string? type = null,
        string? rarity = null,
        string? biome = null,
        string? search = null,
        int page = 1,
        int pageSize = 50,
        string? sort = null,
        bool desc = false)
    {
        var errors = new ValidationErrors();
        var typeFilter = errors.ParseEnum<ComponentType>(type, "type");
        var rarityFilter = errors.ParseEnum<Rarity>(rarity, "rarity");
        var biomeFilter = errors.ParseEnum<Biome>(biome, "biome");
        var sortBy = errors.ParseEnum<ComponentSort>(sort, "sort") ?? ComponentSort.Name;
        errors.Require(page >= 1, "page", "Pages start at 1.");
        errors.Require(pageSize is >= 1 and <= MaxPageSize, "pageSize", $"Page size must be between 1 and {MaxPageSize}.");
        if (!errors.IsValid)
        {
            return Problems.Validation(errors.ToDictionary());
        }

        var view = (await catalog.GetSettingsAsync(cancellationToken)).PlayerCatalog;
        if (view == PlayerCatalogView.Hidden)
        {
            return Problems.Forbidden("Catalog hidden", "The GM hasn't shared the component catalog with players.");
        }

        if (await inventory.GetHeldComponentsAsync(playerId, cancellationToken) is not { } held)
        {
            return Problems.NotFound("Player", playerId);
        }

        // Held: only what they've ever held, archived or not, so their history stays. All: the live catalog.
        var heldOnly = view == PlayerCatalogView.Held;
        var query = new ComponentQuery(typeFilter, rarityFilter, biomeFilter, search, Assignable: null, IncludeArchived: heldOnly, page, pageSize, sortBy, desc,
            Ids: heldOnly ? held.Ever : null);
        var result = await catalog.SearchAsync(query, cancellationToken);

        return TypedResults.Ok(new PlayerCatalogPage(
            [.. result.Items.Select(c => ToItem(c, held.Now.Contains(c.Id)))], result.Page, result.PageSize, result.TotalCount, view));
    }

    private static PlayerCatalogItemDto ToItem(ComponentDto c, bool heldNow) => new(
        c.Id,
        c.Type,
        c.Name,
        c.Rarity,
        c.Rank,
        c.Description,
        c.IsConsumable,
        c.IsArchived,
        heldNow,
        c.Needle,
        c.Thread,
        c.Coating,
        c.Map is { } m ? new PlayerMapSummaryDto(m.Recipe?.Kind, m.Threat, m.Width, m.Height, m.Flags ?? new MapFlags()) : null);
}
