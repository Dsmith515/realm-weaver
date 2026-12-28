using System.IO.Compression;
using System.Text;

using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Routing;

using RealmWeaver.Generation.Export;
using RealmWeaver.Generation.Model;
using RealmWeaver.Infrastructure.Http;
using RealmWeaver.Modules.Realms.Contracts;

namespace RealmWeaver.Modules.Realms.Endpoints;

internal static class RealmsEndpoints
{
    private static readonly string[] Formats = ["svg", "prompt", "json", "md", "zip"];

    public static void Map(IEndpointRouteBuilder app)
    {
        var realms = app.MapGroup("/api/realms").WithTags("Realms");
        // GET /api/realms (the list) is composed in the Api project from several modules (RealmListEndpoints, ADR 0006).
        realms.MapGet("/{id:guid}", GetAsync).WithName("GetRealm");
        realms.MapGet("/mirror-counts", MirrorCountsAsync).WithName("CountMirrors")
            .WithDescription("How many mirror realms have been woven from each of the given maps (mapId, repeated, at most 100). Maps with none are left out.");
        realms.MapGet("/{id:guid}/completions", CompletionsAsync).WithName("ListCompletions")
            .WithDescription("A page of the completion history of the realm's map (every run woven from it), newest first (page, pageSize up to 100, default 10), and every player who completed at least one objective there.");
        realms.MapGet("/{id:guid}/objectives/candidates", CandidatesAsync).WithName("ListObjectiveCandidates")
            .WithDescription("Every objective a GM can pin: the rolled objectives first, then the other hooks of the placed events and the realm-wide objectives.");
        realms.MapPut("/{id:guid}/pinned-objective", PinAsync).WithName("PinObjective")
            .WithDescription("Pins one candidate objective, by key, for this run. Stored on the realm, never on the map.");
        realms.MapDelete("/{id:guid}/pinned-objective", UnpinAsync).WithName("UnpinObjective");
        realms.MapGet("/{id:guid}/export", ExportAsync).WithName("ExportRealm")
            .Produces<string>(StatusCodes.Status200OK, "image/svg+xml", "text/plain", "text/markdown", "application/json")
            .WithDescription("format=svg|prompt (one area; area defaults to the first) or json|md|zip (the whole realm; the zip holds every area's SVG and image prompt). structures=hide|show (default hide) leaves settlement buildings out of, or puts them in, every format. view=gm|player (default gm; svg only): the player view draws terrain and grid with no markers, seed or placement legend.");
    }

    private static async Task<Results<Ok<RealmCompletionsDto>, ProblemHttpResult, ValidationProblem>> CompletionsAsync(
        Guid id, RealmsService realms, CancellationToken cancellationToken, int page = 1, int pageSize = 10)
    {
        if (page < 1 || pageSize is < 1 or > RealmsService.MaxListSize)
        {
            return Problems.Validation(new Dictionary<string, string[]>
            {
                ["pageSize"] = [$"Page must be at least 1 and page size between 1 and {RealmsService.MaxListSize}."],
            });
        }

        return await realms.GetCompletionsAsync(id, page, pageSize, cancellationToken) is { } completions
            ? TypedResults.Ok(completions)
            : Problems.NotFound("Realm", id);
    }

    private static async Task<Results<Ok<Dictionary<Guid, int>>, ValidationProblem>> MirrorCountsAsync(
        [FromQuery(Name = "mapId")] Guid[] mapIds, RealmsService realms, CancellationToken cancellationToken)
    {
        if (mapIds.Length > RealmsService.MaxListSize)
        {
            return Problems.Validation(new Dictionary<string, string[]> { ["mapId"] = [$"Ask for at most {RealmsService.MaxListSize} maps at a time."] });
        }

        return TypedResults.Ok(await realms.CountMirrorsAsync(mapIds, cancellationToken));
    }

    private static async Task<Results<Ok<RealmDto>, ProblemHttpResult>> GetAsync(Guid id, RealmsService realms, CancellationToken cancellationToken) =>
        await realms.GetAsync(id, cancellationToken) is { } realm
            ? TypedResults.Ok(realm)
            : Problems.NotFound("Realm", id);

    private static async Task<Results<Ok<IReadOnlyList<RealmObjective>>, ProblemHttpResult>> CandidatesAsync(
        Guid id, RealmsService realms, CancellationToken cancellationToken) =>
        await realms.GetObjectiveCandidatesAsync(id, cancellationToken) is { } candidates
            ? TypedResults.Ok(candidates)
            : Problems.NotFound("Realm", id);

    private static async Task<Results<Ok<RealmSummaryDto>, ProblemHttpResult, ValidationProblem>> PinAsync(
        Guid id, PinObjectiveInput input, RealmsService realms, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(input.Key))
        {
            return Problems.Validation(new Dictionary<string, string[]> { ["key"] = ["Give the key of the objective to pin."] });
        }

        return await realms.PinObjectiveAsync(id, input.Key, cancellationToken) switch
        {
            PinOutcome.Pinned pinned => TypedResults.Ok(pinned.Summary),
            PinOutcome.UnknownObjective => Problems.Validation(new Dictionary<string, string[]> { ["key"] = ["This realm offers no objective with that key."] }),
            _ => Problems.NotFound("Realm", id),
        };
    }

    private static async Task<Results<Ok<RealmSummaryDto>, ProblemHttpResult>> UnpinAsync(Guid id, RealmsService realms, CancellationToken cancellationToken) =>
        await realms.PinObjectiveAsync(id, key: null, cancellationToken) is PinOutcome.Pinned pinned
            ? TypedResults.Ok(pinned.Summary)
            : Problems.NotFound("Realm", id);

    private static async Task<Results<FileContentHttpResult, ProblemHttpResult, ValidationProblem>> ExportAsync(
        Guid id, RealmsService realms, CancellationToken cancellationToken, string format = "svg", string? area = null,
        string structures = "hide", string view = "gm")
    {
        var realm = await realms.GetAsync(id, cancellationToken);
        if (realm is null)
        {
            return Problems.NotFound("Realm", id);
        }

        var errors = new ValidationErrors();
        var normalizedFormat = format.ToLowerInvariant();
        errors.Require(Formats.Contains(normalizedFormat), "format", $"Use one of: {string.Join(", ", Formats)}.");
        errors.Require(
            area is null || realm.Document.Areas.Any(a => a.Id == area),
            "area",
            $"This realm's areas are: {string.Join(", ", realm.Document.Areas.Select(a => a.Id))}.");
        var normalizedStructures = structures.ToLowerInvariant();
        errors.Require(normalizedStructures is "hide" or "show", "structures", "Use hide or show.");
        var normalizedView = view.ToLowerInvariant();
        errors.Require(normalizedView is "gm" or "player", "view", "Use gm or player.");
        errors.Require(normalizedView == "gm" || normalizedFormat == "svg", "view", "Only the svg format has a player view.");
        if (!errors.IsValid)
        {
            return Problems.Validation(errors.ToDictionary());
        }

        var document = realm.Document;
        var options = new RenderOptions(normalizedStructures == "show", normalizedView == "player" ? RenderView.Player : RenderView.Gm);
        var areaId = area ?? document.Areas[0].Id;
        var baseName = $"realm-{id.ToString("N")[..8]}";
        if (normalizedFormat == "zip")
        {
            return TypedResults.File(ZipAreas(document, options, baseName, realm.Summary.CreatedAt), "application/zip", $"{baseName}-maps.zip");
        }

        var (content, contentType, fileName) = normalizedFormat switch
        {
            "svg" => (SvgExporter.Render(document, areaId, options), "image/svg+xml", $"{baseName}-{areaId}.svg"),
            "prompt" => (PromptExporter.Build(document, areaId, options), "text/plain; charset=utf-8", $"{baseName}-{areaId}.prompt.txt"),
            "json" => (RealmJson.Serialize(document, options), "application/json", $"{baseName}.json"),
            _ => (MarkdownExporter.Build(document, options), "text/markdown; charset=utf-8", $"{baseName}.md"),
        };

        return TypedResults.File(Encoding.UTF8.GetBytes(content), contentType, fileName);
    }

    /// <summary>Every area's SVG and image prompt, named as their single downloads are. Drawn one at a time, so only the zip builds up in memory.</summary>
    private static byte[] ZipAreas(RealmDocument document, RenderOptions options, string baseName, DateTimeOffset createdAt)
    {
        using var buffer = new MemoryStream();
        using (var zip = new ZipArchive(buffer, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var area in document.Areas)
            {
                Add($"{baseName}-{area.Id}.svg", SvgExporter.Render(document, area.Id, options));
                Add($"{baseName}-{area.Id}.prompt.txt", PromptExporter.Build(document, area.Id, options));
            }

            void Add(string name, string content)
            {
                var entry = zip.CreateEntry(name);
                entry.LastWriteTime = createdAt;
                using var stream = entry.Open();
                stream.Write(Encoding.UTF8.GetBytes(content));
            }
        }

        return buffer.ToArray();
    }
}
