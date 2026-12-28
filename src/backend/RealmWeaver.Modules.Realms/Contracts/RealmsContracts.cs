using System.Text.Json.Serialization;

using RealmWeaver.Generation.Model;

namespace RealmWeaver.Modules.Realms.Contracts;

/// <summary>
/// A generated realm to store. The document is the immutable snapshot of what the generator produced.
/// <see cref="Components"/> copies the map and component names at weaving time (ADR 0006), so listing realms
/// never calls the Catalog module. <see cref="WeaverName"/> copies the weaving player's name the same way, so a list
/// can say "Woven by Aria" without calling Inventory. Null for a GM Quick Weave.
/// </summary>
public sealed record NewRealm(
    Guid Id,
    Guid? PlayerId,
    Guid MapComponentId,
    int DangerModifier,
    int EncounterVariant,
    RealmDocument Document,
    RealmComponentsDto? Components = null,
    string? WeaverName = null);

/// <summary>A component a realm was woven from, as it was named then.</summary>
public sealed record ComponentRefDto(Guid Id, string Name);

/// <summary>The map and the components in the slots when the realm was woven. Null for realms from before this was recorded.</summary>
public sealed record RealmComponentsDto(
    string MapName,
    ComponentRefDto Needle,
    ComponentRefDto Thread,
    ComponentRefDto Coating);

/// <summary>
/// A copy of a player's attuned needle's name, abilities and boon (a Catalog <c>NeedleBoon</c> name) when they completed
/// an objective: what they brought to that run.
/// </summary>
public sealed record AttunedNeedleDto(Guid Id, string Name, IReadOnlyList<string> Abilities, string? Boon);

/// <summary>
/// A realm without its document. <see cref="OriginalRealmId"/> is set on a mirror only: the first realm woven from the
/// same map with its rolled encounters, so a mirror can link back to it even after names change.
/// </summary>
public sealed record RealmSummaryDto(
    Guid Id,
    Guid? PlayerId,
    Guid MapComponentId,
    RealmKind Kind,
    Biome Biome,
    Element Element,
    IReadOnlyList<string> MobTypes,
    int Width,
    int Height,
    int FloorCount,
    int Threat,
    int DangerModifier,
    int EncounterVariant,
    [property: JsonNumberHandling(JsonNumberHandling.AllowReadingFromString | JsonNumberHandling.WriteAsString)]
    ulong Seed,
    string GeneratorVersion,
    DateTimeOffset CreatedAt,
    IReadOnlyList<RealmAreaSummaryDto> Areas,
    RealmComponentsDto? Components = null,
    RealmObjective? PinnedObjective = null,
    int CompletionCount = 0,
    string? WeaverName = null,
    Guid? OriginalRealmId = null)
{
    /// <summary>A mirror: a recorded map woven with different components. Same layout, rerolled encounters.</summary>
    public bool IsMirror => EncounterVariant != 0;
}

/// <summary>One exportable map in a realm: the field, or a dungeon floor.</summary>
public sealed record RealmAreaSummaryDto(string Id, AreaKind Kind, string Name, int FloorNumber);

/// <summary>A realm with its document, and a digest of what this realm holds: a mirror's is its own, not its original's.</summary>
public sealed record RealmDto(RealmSummaryDto Summary, RealmDocument Document, Generation.Export.RealmDigest Digest);

/// <summary>
/// The GM marking an objective complete for a group of players. A realm can be completed any number of times, by the
/// same party or a new one, since every map can be visited again (ADR 0011). Completions belong to the realm's map, so
/// every run woven from it shares one history; <see cref="IsFirst"/> marks the earliest.
/// </summary>
public sealed record RealmCompletionDto(
    Guid Id,
    Guid RealmId,
    RealmObjective Objective,
    DateTimeOffset CompletedAt,
    IReadOnlyList<CompletionPlayerDto> Players,
    bool IsFirst);

/// <summary>
/// A player in a completion, with their name and attuned needle as they were then (ADR 0006: Realms never calls
/// Inventory) and whether the GM handed them the map at that moment. <see cref="AttunedNeedle"/> is null when they had
/// none, or for completions recorded before it was copied.
/// </summary>
public sealed record CompletionPlayerDto(Guid Id, string Name, bool MapGiven, AttunedNeedleDto? AttunedNeedle = null);

/// <summary>A player who completed at least one objective on this map, across every run woven from it.</summary>
public sealed record CompleterDto(Guid Id, string Name, int Completions, DateTimeOffset FirstCompletedAt, bool InFirstCompletion);

/// <summary>
/// A page of a map's completion history, newest first (<see cref="TotalCount"/> across all pages), and the players who
/// have completed something on it: the earliest ones, at most <see cref="MaxPlayers"/>, whatever the page.
/// <see cref="PlayerCount"/> counts all of them. <see cref="ObjectiveCounts"/> says how often each objective (by key) was
/// completed on this realm or another run with the same encounters: a mirror rolls its own objectives, so its original's
/// completions don't count towards them. Objectives with none are left out.
/// </summary>
public sealed record RealmCompletionsDto(
    IReadOnlyList<RealmCompletionDto> Completions,
    IReadOnlyList<CompleterDto> Players,
    int PlayerCount,
    int Page,
    int PageSize,
    int TotalCount,
    IReadOnlyDictionary<string, int> ObjectiveCounts)
{
    public const int MaxPlayers = 50;
}

public enum CompletionResult
{
    Completed,
    NotFound,

    /// <summary>The key isn't one of the realm's rolled objectives or its GM pin.</summary>
    UnknownObjective,
}

public sealed record RealmCompletionResult(CompletionResult Result, RealmCompletionDto? Completion = null);

/// <summary>A page of realm summaries.</summary>
public sealed record RealmSummaryPage(IReadOnlyList<RealmSummaryDto> Items, int Page, int PageSize, int TotalCount);

/// <summary>
/// A realm with the mirrors shown under it. <see cref="Matches"/> is false when the realm is only there to give its
/// matching mirrors a place. <see cref="MirrorCount"/> counts every mirror the viewer can see under it, and
/// <see cref="Mirrors"/> holds the newest of the <see cref="MatchingMirrorCount"/> that match. A mirror with no original
/// the viewer can see is a group of its own.
/// </summary>
public sealed record RealmGroupDto(
    RealmSummaryDto Realm, bool Matches, int MirrorCount, int MatchingMirrorCount, IReadOnlyList<RealmSummaryDto> Mirrors);

/// <summary>A page of groups. <see cref="TotalCount"/> counts groups, and <see cref="MirrorCount"/> the matching mirrors in all of them.</summary>
public sealed record RealmGroupPage(IReadOnlyList<RealmGroupDto> Items, int Page, int PageSize, int TotalCount, int MirrorCount);

/// <summary>Who opened a realm: a GM Quick Weave (no player) or a player's ritual.</summary>
public enum RealmSource
{
    All,
    QuickWeave,
    Ritual,
}

/// <summary>
/// Which realms to list, newest first. Every filter that is set must match.
/// <see cref="MapComponentIds"/> limits the list to realms opened from those maps; the caller works them out (for example
/// the maps a player holds, which is Inventory's knowledge). <see cref="Search"/> matches any part of the map or
/// component names, ignoring case, or the whole seed.
/// </summary>
public sealed record RealmListQuery(
    RealmSource Source = RealmSource.All,
    Guid? WovenBy = null,
    Guid? MapComponentId = null,
    IReadOnlyCollection<Guid>? MapComponentIds = null,
    Guid? CompletedBy = null,
    string? Search = null,
    RealmKind? Kind = null,
    Biome? Biome = null,
    bool? Mirror = null,
    int Page = 1,
    int PageSize = 25);

/// <summary>Body for a GM pinning an objective: the <see cref="RealmObjective.Key"/> of a rolled or candidate objective.</summary>
public sealed record PinObjectiveInput(string Key);

/// <summary>
/// What makes two weaves of one map the same realm. An original matches by map alone, since any needle of the right base
/// type opens it; a mirror also needs the same components, because two could share an <paramref name="EncounterVariant"/>.
/// </summary>
public sealed record WovenRealmKey(Guid MapComponentId, int EncounterVariant, Guid NeedleId, Guid ThreadId, Guid CoatingId);

/// <summary>The Realms module's public contract for other modules.</summary>
public interface IRealmsModule
{
    /// <summary>Stores a realm. Joins the caller's unit of work when one is running.</summary>
    Task<RealmSummaryDto> SaveAsync(NewRealm realm, CancellationToken cancellationToken = default);

    /// <summary>
    /// The first realm already woven from this map with these encounters, or null: the original for variant 0, otherwise
    /// the mirror made with exactly these components.
    /// </summary>
    Task<Guid?> FindWovenAsync(WovenRealmKey key, CancellationToken cancellationToken = default);

    /// <summary>
    /// Stores a realm unless <see cref="FindWovenAsync"/> would find one, and returns the stored one's id either way. Must
    /// run in a unit of work: it holds a lock until the commit, so two weaves at once can't both store the same realm.
    /// </summary>
    Task<Guid> SaveOnceAsync(NewRealm realm, CancellationToken cancellationToken = default);

    Task<RealmSummaryDto?> GetSummaryAsync(Guid realmId, CancellationToken cancellationToken = default);

    /// <summary>A page of realm summaries matching <paramref name="query"/>, newest first. Documents aren't loaded.</summary>
    Task<RealmSummaryPage> ListAsync(RealmListQuery query, CancellationToken cancellationToken = default);

    /// <summary>
    /// The realms matching <paramref name="query"/>, with each map's mirrors under their original: the oldest realm of the
    /// map that isn't a mirror, among those matching <paramref name="visible"/>. Groups are ordered by their newest
    /// matching realm. <paramref name="visible"/> is everything the viewer may know of, and its page is ignored: nothing
    /// outside it is counted or returned, and a mirror whose original is outside it doesn't name that original.
    /// </summary>
    Task<RealmGroupPage> ListGroupsAsync(RealmListQuery query, RealmListQuery visible, CancellationToken cancellationToken = default);

    /// <summary>
    /// Records that <paramref name="players"/> completed one of the realm's rolled objectives (or its pin). Repeatable:
    /// each call adds a completion and updates the players' counts, as two writes. The caller runs it in a unit of work,
    /// so they commit or roll back together (ADR 0005).
    /// </summary>
    Task<RealmCompletionResult> CompleteAsync(Guid realmId, string objectiveKey, IReadOnlyList<CompletionPlayerDto> players, CancellationToken cancellationToken = default);

    /// <summary>
    /// A page of the completion history of the realm's map, newest first, with the first players who completed
    /// something. Null when the realm doesn't exist.
    /// </summary>
    Task<RealmCompletionsDto?> GetCompletionsAsync(Guid realmId, int page = 1, int pageSize = 10, CancellationToken cancellationToken = default);

    /// <summary>How many completions each player has on a map. Players with none are left out.</summary>
    Task<IReadOnlyDictionary<Guid, int>> CountCompletionsByPlayerAsync(Guid mapComponentId, CancellationToken cancellationToken = default);

    /// <summary>
    /// The first non-mirror realm opened from a map, with a digest of its mobs, loot and resource nodes.
    /// Null when no such realm is stored (for example a map the GM created by hand).
    /// </summary>
    Task<RealmDigestDto?> GetOriginalDigestAsync(Guid mapComponentId, CancellationToken cancellationToken = default);

    /// <summary>
    /// The realm as a player sees it (<see cref="RealmBriefingDto"/>). The caller decides whether the viewer holds the
    /// realm's map, since that's the Inventory module's knowledge; holding it adds the kinds of things to find.
    /// Null when the realm doesn't exist.
    /// </summary>
    Task<RealmBriefingDto?> GetBriefingAsync(Guid realmId, bool holdsMap, CancellationToken cancellationToken = default);
}

/// <summary>A map's original realm and what it holds.</summary>
public sealed record RealmDigestDto(Guid RealmId, int Threat, Generation.Export.RealmDigest Digest);

/// <summary>
/// A realm as a player sees it before the run: what kind of place it is, how dangerous, and what the party can aim for,
/// with no map, no locations and nothing a GM keeps to themselves. A player who holds the realm's map also gets
/// <see cref="Finds"/> and the <see cref="Areas"/> to draw its map by. Still a preview (ADR 0012): the API doesn't check who is asking yet, but the shape is the one a
/// signed-in player will be sent.
/// </summary>
public sealed record RealmBriefingDto(
    Guid RealmId,
    string? MapName,
    RealmKind Kind,
    Biome Biome,
    Element Element,
    int Threat,
    int DangerModifier,
    int FloorCount,
    bool IsMirror,
    IReadOnlyList<string> WovenFrom,
    int CompletionCount,
    IReadOnlyList<BriefingObjectiveDto> Objectives,
    bool HoldsMap,
    BriefingFindsDto? Finds = null,
    IReadOnlyList<RealmAreaSummaryDto>? Areas = null);

/// <summary>
/// An objective as a player sees it: what to do and a hint, never where. <see cref="Id"/> is "O1".."O3", or "P" for a
/// GM pin that isn't one of the rolled objectives; <see cref="IsPinned"/> marks the GM's pick either way.
/// </summary>
public sealed record BriefingObjectiveDto(string Id, string Title, string Hint, bool IsPinned);

/// <summary>The kinds of creatures, loot and resource nodes in the realm, by name only: no counts, no locations.</summary>
public sealed record BriefingFindsDto(IReadOnlyList<string> Creatures, IReadOnlyList<string> Loot, IReadOnlyList<string> ResourceNodes);
