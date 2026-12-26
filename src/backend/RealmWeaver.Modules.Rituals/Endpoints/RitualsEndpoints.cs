using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Routing;

using RealmWeaver.Infrastructure.Http;
using RealmWeaver.Modules.Rituals.Contracts;
using RealmWeaver.Modules.Rituals.Persistence;

namespace RealmWeaver.Modules.Rituals.Endpoints;

internal static class RitualsEndpoints
{
    public const string IdempotencyKeyHeader = "Idempotency-Key";
    public const string ReplayedHeader = "Idempotent-Replayed";

    public static void Map(IEndpointRouteBuilder app)
    {
        var rituals = app.MapGroup("/api/rituals").WithTags("Rituals");

        rituals.MapPost("/preview", PreviewAsync).WithName("PreviewRitual")
            .WithDescription("Resolves the slots without changing anything: map auto-fill, random fill, mismatch and danger, and anything that would stop the ritual.");

        rituals.MapPost("/", PerformAsync).WithName("PerformRitual")
            .Produces<RitualResultDto>(StatusCodes.Status201Created)
            .Produces<RitualResultDto>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict)
            .ProducesProblem(StatusCodes.Status422UnprocessableEntity)
            .WithDescription(
                "Performs the ritual in one transaction. Requires an Idempotency-Key header: repeating a request with the same key "
                + "returns the first result (200, Idempotent-Replayed: true) instead of performing it again. "
                + "400: invalid selection. 409: components not owned, or spent by a concurrent ritual (reload and retry). "
                + "422: the key was already used for a different request, or the realm can't be generated.");

        rituals.MapGet("/{id:guid}", GetAsync).WithName("GetRitual");

        // Completing a run spans Realms (the completion) and Inventory (the map), so Rituals orchestrates it.
        app.MapPost("/api/realms/{id:guid}/completion", CompleteAsync).WithTags("Realms").WithName("CompleteRun")
            .WithDescription(
                "GM: records that the given players completed one of the realm's objectives (any rolled one, or the pin), and hands the "
                + "realm's map to the recipients who don't hold it, in the same transaction. Repeatable: any party can complete a realm again. "
                + "400: no players, an unknown player or objective, recipients who aren't in the party, or more than one recipient for a Unique map. "
                + "409: a Unique map was just given to someone else.");

        // GM tools. Like the GM catalog there's no access control yet: a TODO for when authentication arrives.
        var gm = app.MapGroup("/api/gm/weave").WithTags("GM");
        gm.MapPost("/preview", QuickWeavePreviewAsync).WithName("PreviewQuickWeave")
            .WithDescription("Resolves a Quick Weave without saving anything: chosen slots as given, empty ones picked at random within the limits (or taken from the chosen map, unless randomSlots names them). existingRealmId is set when this would open a realm already woven.");
        gm.MapPost("/", QuickWeaveAsync).WithName("QuickWeave")
            .Produces<QuickWeaveResultDto>(StatusCodes.Status201Created)
            .Produces<QuickWeaveResultDto>(StatusCodes.Status200OK)
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status422UnprocessableEntity)
            .WithDescription(
                "Generates a realm from the whole catalog with no inventory checks and nothing consumed. Without a map it records a new, "
                + "unowned map that can then be assigned to players. Send the ids a preview resolved to weave exactly what was previewed. "
                + "200 instead of 201: that map was already woven with these components, so its realm is returned and nothing is stored.");
    }

    private static async Task<Results<Ok<RunCompletionDto>, ProblemHttpResult, ValidationProblem>> CompleteAsync(
        Guid id, [FromBody] CompleteRunInput input, RunCompletionService completion, CancellationToken cancellationToken)
    {
        // The body is non-nullable in C#, but JSON can still leave fields out.
        var players = (input.PlayerIds ?? []).Distinct().ToList();
        var recipients = input.MapRecipientIds?.Distinct().ToList();
        var errors = new ValidationErrors();
        errors.Require(!string.IsNullOrWhiteSpace(input.ObjectiveKey), "objectiveKey", "Choose the objective the players completed.");
        errors.Require(players.Count > 0, "playerIds", "Choose the players who completed it.");
        errors.Require(players.Count <= CompleteRunInput.MaxPartySize, "playerIds", $"Choose at most {CompleteRunInput.MaxPartySize} players at a time.");
        errors.Require(recipients is null || recipients.All(players.Contains), "mapRecipientIds", "Only players in the party can receive the map.");
        if (!errors.IsValid)
        {
            return Problems.Validation(errors.ToDictionary());
        }

        var normalized = new CompleteRunInput(input.ObjectiveKey.Trim(), players, recipients);
        return await completion.CompleteAsync(id, normalized, cancellationToken) switch
        {
            CompletionOutcome.Completed done => TypedResults.Ok(done.Result),
            CompletionOutcome.UnknownObjective => Problems.Validation(new Dictionary<string, string[]> { ["objectiveKey"] = ["That isn't one of this realm's objectives."] }),
            CompletionOutcome.UnknownPlayers unknown => Problems.Validation(new Dictionary<string, string[]>
            {
                ["playerIds"] = [$"No such player: {string.Join(", ", unknown.Ids)}."],
            }),
            CompletionOutcome.TooManyForUnique => Problems.Validation(new Dictionary<string, string[]> { ["mapRecipientIds"] = ["This map is Unique: hand it to one player only."] }),
            CompletionOutcome.Conflict => TypedResults.Problem(statusCode: StatusCodes.Status409Conflict, title: "This Unique map was just given to another player."),
            _ => Problems.NotFound("Realm", id),
        };
    }

    private static async Task<Ok<QuickWeavePreviewDto>> QuickWeavePreviewAsync(
        [FromBody] QuickWeaveRequest request, QuickWeaveService weaver, CancellationToken cancellationToken) =>
        TypedResults.Ok((await weaver.ResolveAsync(request, cancellationToken)).Preview);

    private static async Task<IResult> QuickWeaveAsync([FromBody] QuickWeaveRequest request, QuickWeaveService weaver, CancellationToken cancellationToken) =>
        await weaver.WeaveAsync(request, cancellationToken) switch
        {
            QuickWeaveOutcome.Woven { Result: { RealmCreated: false } opened } => TypedResults.Ok(opened),
            QuickWeaveOutcome.Woven woven => TypedResults.Created($"/api/realms/{woven.Result.RealmId}", woven.Result),
            QuickWeaveOutcome.Invalid invalid => Problems.Validation(invalid.Issues
                .GroupBy(i => i.Field)
                .ToDictionary(g => g.Key, g => g.Select(i => i.Message).ToArray())),
            QuickWeaveOutcome.GenerationFailed failed => Problem(StatusCodes.Status422UnprocessableEntity, "The realm couldn't be generated.", failed.Detail),
            var other => throw new InvalidOperationException($"Unhandled Quick Weave outcome {other.GetType().Name}."),
        };

    private static async Task<Results<Ok<RitualPreviewDto>, ProblemHttpResult>> PreviewAsync(
        [FromBody] RitualPreviewRequest request, RitualResolver resolver, CancellationToken cancellationToken) =>
        await resolver.ResolveAsync(request.ToSelection(), request.Randomize, cancellationToken) is { } resolution
            ? TypedResults.Ok(resolution.Preview)
            : Problems.NotFound("Player", request.PlayerId);

    private static async Task<IResult> PerformAsync(
        [FromBody] RitualSelection selection,
        [FromHeader(Name = IdempotencyKeyHeader)] string? idempotencyKey,
        RitualService rituals,
        HttpContext http,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(idempotencyKey) || idempotencyKey.Length > Ritual.MaxIdempotencyKeyLength)
        {
            return Problems.Validation(new Dictionary<string, string[]>
            {
                [IdempotencyKeyHeader] = [$"Send a unique {IdempotencyKeyHeader} header (1 to {Ritual.MaxIdempotencyKeyLength} characters) with each ritual, and reuse it when retrying."],
            });
        }

        var outcome = await rituals.PerformAsync(selection, idempotencyKey.Trim(), cancellationToken);
        switch (outcome)
        {
            case PerformOutcome.Performed performed:
                return TypedResults.Created($"/api/rituals/{performed.Result.RitualId}", performed.Result);

            case PerformOutcome.Replayed replayed:
                http.Response.Headers[ReplayedHeader] = "true";
                return TypedResults.Ok(replayed.Result);

            case PerformOutcome.PlayerNotFound:
                return Problems.NotFound("Player", selection.PlayerId);

            case PerformOutcome.Invalid invalid:
                return Problems.Validation(invalid.Issues
                    .GroupBy(i => i.Field)
                    .ToDictionary(g => g.Key, g => g.Select(i => i.Message).ToArray()));

            case PerformOutcome.NotOwned notOwned:
                return Problem(
                    StatusCodes.Status409Conflict,
                    "You don't have everything this ritual needs.",
                    string.Join(" ", notOwned.Issues.Select(i => i.Message)));

            case PerformOutcome.Conflict conflict:
                return Problem(StatusCodes.Status409Conflict, "The ritual lost a race for your components.", conflict.Detail);

            case PerformOutcome.KeyReused:
                return Problem(
                    StatusCodes.Status422UnprocessableEntity,
                    "This Idempotency-Key was already used for a different ritual.",
                    "Use a new key for a new ritual. Reuse a key only to retry the exact same request.");

            case PerformOutcome.GenerationFailed failed:
                return Problem(StatusCodes.Status422UnprocessableEntity, "The realm couldn't be generated.", failed.Detail);

            default:
                throw new InvalidOperationException($"Unhandled ritual outcome {outcome.GetType().Name}.");
        }
    }

    private static async Task<Results<Ok<RitualResultDto>, ProblemHttpResult>> GetAsync(Guid id, RitualService rituals, CancellationToken cancellationToken) =>
        await rituals.GetAsync(id, cancellationToken) is { } ritual
            ? TypedResults.Ok(ritual)
            : Problems.NotFound("Ritual", id);

    private static ProblemHttpResult Problem(int status, string title, string detail) =>
        TypedResults.Problem(statusCode: status, title: title, detail: detail);
}
