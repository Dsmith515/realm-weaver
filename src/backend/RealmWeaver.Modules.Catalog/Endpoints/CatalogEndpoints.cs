using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Routing;

using RealmWeaver.Generation.Model;
using RealmWeaver.Infrastructure.Http;
using RealmWeaver.Modules.Catalog.Contracts;

namespace RealmWeaver.Modules.Catalog.Endpoints;

internal static class CatalogEndpoints
{
    public static void Map(IEndpointRouteBuilder app)
    {
        var components = app.MapGroup("/api/components").WithTags("Components");

        components.MapGet("/", SearchAsync).WithName("ListComponents")
            .WithDescription("A page of the catalog. sort=name|type|rarity|rank|assignable|created (default name) with desc=true to reverse; ties sort by name.");
        components.MapGet("/{id:guid}", GetAsync).WithName("GetComponent");
        components.MapGet("/name-suffixes", () => TypedResults.Ok(ComponentRules.NameSuffixes)).WithName("GetNameSuffixes")
            .WithDescription("The words a Needle, Thread or Coating name may end with.");
        components.MapGet("/mob-types", MobTypesAsync).WithName("ListMobTypes")
            .WithDescription("Every mob type tag used by a coating in the catalog (archived ones included), sorted. Tags are lowercase ids; clients format them for display.");
        components.MapPost("/", CreateAsync).WithName("CreateComponent");
        components.MapPut("/{id:guid}", UpdateAsync).WithName("UpdateComponent")
            .WithDescription("Replaces a component. Once a map uses it, its recipe fields (tier, biome, element, mob types, realm kind, floors) are locked: 409. "
                + "A map can only be made Unique while at most one player holds it: 409.");
        components.MapDelete("/{id:guid}", ArchiveAsync).WithName("ArchiveComponent")
            .WithDescription("Archives the component. It disappears from the catalog but stays readable for players who own it.");

        var settings = app.MapGroup("/api/settings").WithTags("Settings");
        settings.MapGet("/", GetSettingsAsync).WithName("GetSettings");
        settings.MapPut("/", UpdateSettingsAsync).WithName("UpdateSettings");
    }

    private static async Task<Ok<IReadOnlyList<string>>> MobTypesAsync(CatalogService catalog, CancellationToken cancellationToken)
    {
        var coatings = await catalog.ListByTypeAsync(ComponentType.Coating, includeArchived: true, cancellationToken);
        IReadOnlyList<string> tags = [.. coatings.SelectMany(c => c.Coating!.MobTypes).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal)];
        return TypedResults.Ok(tags);
    }

    private static async Task<Results<Ok<PagedResult<ComponentDto>>, ValidationProblem>> SearchAsync(
        CatalogService catalog,
        CancellationToken cancellationToken,
        string? type = null,
        string? rarity = null,
        string? biome = null,
        string? search = null,
        bool? assignable = null,
        bool includeArchived = false,
        int page = 1,
        int pageSize = 50,
        string? sort = null,
        bool desc = false)
    {
        // Enums arrive as camelCase strings (as in JSON bodies); minimal-API binding would be case-sensitive.
        var errors = new ValidationErrors();
        var typeFilter = errors.ParseEnum<ComponentType>(type, "type");
        var rarityFilter = errors.ParseEnum<Rarity>(rarity, "rarity");
        var biomeFilter = errors.ParseEnum<Biome>(biome, "biome");
        var sortBy = errors.ParseEnum<ComponentSort>(sort, "sort") ?? ComponentSort.Name;
        errors.Require(page >= 1, "page", "Pages start at 1.");
        errors.Require(pageSize is >= 1 and <= CatalogService.MaxPageSize, "pageSize", $"Page size must be between 1 and {CatalogService.MaxPageSize}.");
        if (!errors.IsValid)
        {
            return Problems.Validation(errors.ToDictionary());
        }

        var query = new ComponentQuery(typeFilter, rarityFilter, biomeFilter, search, assignable, includeArchived, page, pageSize, sortBy, desc);
        return TypedResults.Ok(await catalog.SearchAsync(query, cancellationToken));
    }

    private static async Task<Results<Ok<ComponentDto>, ProblemHttpResult>> GetAsync(Guid id, CatalogService catalog, CancellationToken cancellationToken) =>
        await catalog.GetWithUsageAsync(id, cancellationToken) is { } component
            ? TypedResults.Ok(component)
            : Problems.NotFound("Component", id);

    private static async Task<Results<Created<ComponentDto>, ValidationProblem>> CreateAsync(
        [FromBody] ComponentInput input, CatalogService catalog, CancellationToken cancellationToken)
    {
        var errors = ComponentRules.Validate(input);
        if (errors.IsValid)
        {
            await catalog.ValidateReferencesAsync(input, errors, cancellationToken);
        }

        if (!errors.IsValid)
        {
            return Problems.Validation(errors.ToDictionary());
        }

        input = await catalog.WithRecipeAsync(input, cancellationToken);
        var created = await catalog.CreateAsync(input, id: null, cancellationToken);
        return TypedResults.Created($"/api/components/{created.Id}", created);
    }

    private static async Task<Results<Ok<ComponentDto>, ProblemHttpResult, ValidationProblem>> UpdateAsync(
        Guid id, [FromBody] ComponentInput input, CatalogService catalog, IMapHolderCount holders, CancellationToken cancellationToken)
    {
        var existing = await catalog.GetWithUsageAsync(id, cancellationToken);
        if (existing is null)
        {
            return Problems.NotFound("Component", id);
        }

        var errors = ComponentRules.Validate(input);
        errors.Require(input.Type == existing.Type, "type", "A component's type can't be changed.");
        if (errors.IsValid)
        {
            await catalog.ValidateReferencesAsync(input, errors, cancellationToken);
        }

        if (!errors.IsValid)
        {
            return Problems.Validation(errors.ToDictionary());
        }

        // Maps snapshot their recipe, but locking the source fields too keeps the catalog honest about what a map was made of.
        if (existing.UsedByMapCount > 0 && ComponentRules.LockedFieldChanges(existing, input) is { Count: > 0 } locked)
        {
            var maps = existing.UsedByMapCount == 1 ? "1 map" : $"{existing.UsedByMapCount} maps";
            return Problems.Conflict(
                $"{existing.Name} is used by {maps}, so {string.Join(", ", locked)} can't change. Clone it to make a variant.");
        }

        // A Unique map has one holder (ADR 0009). Turning it on for a shared map would leave two, and the GM can't take
        // a map back. A grant racing this edit can still slip through; that window is accepted in Phase 1.
        if (input.Map?.Flags is { Unique: true } && existing.Map?.Flags is not { Unique: true }
            && await holders.CountHoldersAsync(id, cancellationToken) is > 1 and var count)
        {
            return Problems.Conflict($"{count} players hold {existing.Name}, so it can't become Unique. A Unique map has one holder.");
        }

        input = await catalog.WithRecipeAsync(input, cancellationToken);
        return await catalog.UpdateAsync(id, input, cancellationToken) is { } updated
            ? TypedResults.Ok(updated with { UsedByMapCount = existing.UsedByMapCount })
            : Problems.NotFound("Component", id);
    }

    private static async Task<Results<NoContent, ProblemHttpResult>> ArchiveAsync(Guid id, CatalogService catalog, CancellationToken cancellationToken) =>
        await catalog.ArchiveAsync(id, cancellationToken)
            ? TypedResults.NoContent()
            : Problems.NotFound("Component", id);

    private static async Task<Ok<CatalogSettingsDto>> GetSettingsAsync(CatalogService catalog, CancellationToken cancellationToken) =>
        TypedResults.Ok(await catalog.GetSettingsAsync(cancellationToken));

    private static async Task<Ok<CatalogSettingsDto>> UpdateSettingsAsync(
        [FromBody] CatalogSettingsDto input, CatalogService catalog, CancellationToken cancellationToken) =>
        TypedResults.Ok(await catalog.UpdateSettingsAsync(input, cancellationToken));
}
