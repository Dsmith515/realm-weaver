using System.Globalization;
using System.Text.Json;

using Microsoft.EntityFrameworkCore;

using RealmWeaver.Generation.Content;
using RealmWeaver.Generation.Export;
using RealmWeaver.Generation.Model;
using RealmWeaver.Generation.Objectives;
using RealmWeaver.Infrastructure.Persistence;
using RealmWeaver.Modules.Realms.Contracts;
using RealmWeaver.Modules.Realms.Persistence;

namespace RealmWeaver.Modules.Realms;

internal sealed class RealmsService(RealmsDbContext db, TimeProvider clock) : IRealmsModule
{
    public const int MaxListSize = 100;

    /// <summary>The most mirrors a group carries: the newest. Searching finds the rest.</summary>
    public const int MaxGroupMirrors = 50;

    /// <summary>The first key of the advisory lock that serializes saving one map's realms once; the second is a hash of the map's id.</summary>
    private const int WovenRealmLock = 0x5257_4D52;

    public async Task<RealmSummaryDto> SaveAsync(NewRealm realm, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(realm);
        var document = realm.Document;
        var entity = new Realm
        {
            Id = realm.Id,
            PlayerId = realm.PlayerId,
            MapComponentId = realm.MapComponentId,
            Kind = document.Request.Kind,
            Biome = document.Request.Biome,
            Element = document.Request.Element,
            MobTypes = [.. document.Request.MobTags],
            Width = document.Areas[0].Width,
            Height = document.Areas[0].Height,
            FloorCount = document.Areas.Count(a => a.Kind == AreaKind.DungeonFloor),
            Threat = document.Threat,
            DangerModifier = realm.DangerModifier,
            EncounterVariant = realm.EncounterVariant,
            Seed = document.Seed,
            GeneratorVersion = document.GeneratorVersion,
            Document = RealmJson.Serialize(document),
            Areas = JsonSerializer.Serialize(AreasOf(document), RealmJson.Options),
            CreatedAt = clock.GetDatabaseUtcNow(),
            MapName = realm.Components?.MapName,
            NeedleId = realm.Components?.Needle.Id,
            NeedleName = realm.Components?.Needle.Name,
            ThreadId = realm.Components?.Thread.Id,
            ThreadName = realm.Components?.Thread.Name,
            CoatingId = realm.Components?.Coating.Id,
            CoatingName = realm.Components?.Coating.Name,
            WeaverName = realm.WeaverName,
        };

        db.Realms.Add(entity);
        await db.SaveChangesAsync(cancellationToken);
        return await SummaryOfAsync(entity, cancellationToken);
    }

    public async Task<Guid?> FindWovenAsync(WovenRealmKey key, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(key);
        var realms = db.Realms.AsNoTracking().Where(r => r.MapComponentId == key.MapComponentId && r.EncounterVariant == key.EncounterVariant);
        if (key.EncounterVariant != 0)
        {
            realms = realms.Where(r => r.NeedleId == key.NeedleId && r.ThreadId == key.ThreadId && r.CoatingId == key.CoatingId);
        }

        return await realms.OrderBy(r => r.CreatedAt).ThenBy(r => r.Id).Select(r => (Guid?)r.Id).FirstOrDefaultAsync(cancellationToken);
    }

    public async Task<Guid> SaveOnceAsync(NewRealm realm, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(realm);
        if (realm.Components is not { } components)
        {
            throw new ArgumentException("Saving a realm once needs its components.", nameof(realm));
        }

        // A transaction-level lock outside a transaction would be released at once and guard nothing.
        if (db.Database.CurrentTransaction is null)
        {
            throw new InvalidOperationException("SaveOnceAsync must run in a unit of work.");
        }

        await db.Database.ExecuteSqlAsync(
            $"SELECT pg_advisory_xact_lock({WovenRealmLock}, hashtext({realm.MapComponentId.ToString()}))", cancellationToken);
        var key = new WovenRealmKey(realm.MapComponentId, realm.EncounterVariant, components.Needle.Id, components.Thread.Id, components.Coating.Id);
        return await FindWovenAsync(key, cancellationToken) ?? (await SaveAsync(realm, cancellationToken)).Id;
    }

    public async Task<RealmSummaryDto?> GetSummaryAsync(Guid realmId, CancellationToken cancellationToken = default) =>
        (await GetAsync(realmId, cancellationToken))?.Summary;

    public async Task<RealmDto?> GetAsync(Guid realmId, CancellationToken cancellationToken)
    {
        var entity = await db.Realms.AsNoTracking().FirstOrDefaultAsync(r => r.Id == realmId, cancellationToken);
        if (entity is null)
        {
            return null;
        }

        var document = RealmJson.Deserialize(entity.Document);
        return new RealmDto(await SummaryOfAsync(entity, cancellationToken), document, RealmDigest.From(document));
    }

    public async Task<RealmDigestDto?> GetOriginalDigestAsync(Guid mapComponentId, CancellationToken cancellationToken = default)
    {
        var original = await db.Realms.AsNoTracking()
            .Where(r => r.MapComponentId == mapComponentId && r.EncounterVariant == 0)
            .OrderBy(r => r.CreatedAt)
            .ThenBy(r => r.Id)
            .Select(r => new { r.Id, r.Threat, r.Document })
            .FirstOrDefaultAsync(cancellationToken);

        return original is null
            ? null
            : new RealmDigestDto(original.Id, original.Threat, RealmDigest.From(RealmJson.Deserialize(original.Document)));
    }

    public async Task<RealmBriefingDto?> GetBriefingAsync(Guid realmId, bool holdsMap, CancellationToken cancellationToken = default)
    {
        if (await GetAsync(realmId, cancellationToken) is not { Summary: var summary, Document: var document, Digest: var digest })
        {
            return null;
        }

        var pin = summary.PinnedObjective;
        var objectives = document.Objectives
            .Select(o => new BriefingObjectiveDto(o.Id, o.Title, o.Description, o.Key == pin?.Key))
            .ToList();
        if (pin is not null && objectives.All(o => !o.IsPinned))
        {
            objectives.Insert(0, new BriefingObjectiveDto("P", pin.Title, pin.Description, IsPinned: true));
        }

        var components = summary.Components;
        return new RealmBriefingDto(
            summary.Id,
            components?.MapName,
            summary.Kind,
            summary.Biome,
            document.Request.Element,
            summary.Threat,
            summary.DangerModifier,
            summary.FloorCount,
            summary.IsMirror,
            components is null ? [] : [components.Needle.Name, components.Thread.Name, components.Coating.Name],
            summary.CompletionCount,
            objectives,
            holdsMap,
            holdsMap ? FindsOf(digest) : null,
            holdsMap ? summary.Areas : null);
    }

    /// <summary>Names only, each once, in the digest's order: a player learns what kinds of things are there, not how many or where.</summary>
    private static BriefingFindsDto FindsOf(RealmDigest digest) => new(
        [.. digest.Mobs.Select(m => m.Name).Distinct(StringComparer.Ordinal)],
        [.. digest.Loot.Select(e => e.Name).Distinct(StringComparer.Ordinal)],
        [.. digest.ResourceNodes.Select(e => e.Name).Distinct(StringComparer.Ordinal)]);

    /// <summary>
    /// Every objective the realm could offer: the rolled ones first, then the other hooks of its placed events and the
    /// realm-wide objectives. Null when the realm doesn't exist.
    /// </summary>
    public async Task<IReadOnlyList<RealmObjective>?> GetObjectiveCandidatesAsync(Guid realmId, CancellationToken cancellationToken)
    {
        var json = await db.Realms.AsNoTracking().Where(r => r.Id == realmId).Select(r => r.Document).FirstOrDefaultAsync(cancellationToken);
        return json is null ? null : CandidatesOf(RealmJson.Deserialize(json));
    }

    /// <summary>Pins one of the realm's candidate objectives, or clears the pin when <paramref name="key"/> is null.</summary>
    public async Task<PinOutcome> PinObjectiveAsync(Guid realmId, string? key, CancellationToken cancellationToken)
    {
        var entity = await db.Realms.FirstOrDefaultAsync(r => r.Id == realmId, cancellationToken);
        if (entity is null)
        {
            return new PinOutcome.NotFound();
        }

        if (key is null)
        {
            entity.PinnedObjective = null;
        }
        else
        {
            var candidate = CandidatesOf(RealmJson.Deserialize(entity.Document)).FirstOrDefault(o => o.Key == key);
            if (candidate is null)
            {
                return new PinOutcome.UnknownObjective();
            }

            entity.PinnedObjective = JsonSerializer.Serialize(candidate, RealmJson.Options);
        }

        await db.SaveChangesAsync(cancellationToken);
        return new PinOutcome.Pinned(await SummaryOfAsync(entity, cancellationToken));
    }

    public async Task<RealmCompletionResult> CompleteAsync(
        Guid realmId, string objectiveKey, IReadOnlyList<CompletionPlayerDto> players, CancellationToken cancellationToken = default)
    {
        var entity = await db.Realms.AsNoTracking()
            .Where(r => r.Id == realmId)
            .Select(r => new { r.MapComponentId, r.PinnedObjective, r.Document })
            .FirstOrDefaultAsync(cancellationToken);
        if (entity is null)
        {
            return new RealmCompletionResult(CompletionResult.NotFound);
        }

        // Any rolled objective counts, and so does the GM's pin.
        var pinned = entity.PinnedObjective is null ? null : JsonSerializer.Deserialize<RealmObjective>(entity.PinnedObjective, RealmJson.Options);
        var objective = RealmJson.Deserialize(entity.Document).Objectives.Append(pinned).FirstOrDefault(o => o?.Key == objectiveKey);
        if (objective is null)
        {
            return new RealmCompletionResult(CompletionResult.UnknownObjective);
        }

        var completion = new Completion
        {
            Id = Guid.CreateVersion7(),
            RealmId = realmId,
            MapComponentId = entity.MapComponentId,
            Objective = JsonSerializer.Serialize(objective, RealmJson.Options),
            Players = JsonSerializer.Serialize(players, RealmJson.Options),
            CompletedAt = clock.GetDatabaseUtcNow(),
        };
        db.Completions.Add(completion);
        await db.SaveChangesAsync(cancellationToken);

        // The increment happens in the database, so completions racing for the same player both count. One statement in
        // id order, so two overlapping parties take the rows in the same order and can't deadlock.
        var ids = players.Select(p => p.Id).ToArray();
        var names = players.Select(p => p.Name).ToArray();
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO realms.completers (map_component_id, player_id, name, completions, first_completed_at)
            SELECT {completion.MapComponentId}, p.id, p.name, 1, {completion.CompletedAt}
            FROM unnest({ids}, {names}) AS p(id, name)
            ORDER BY p.id
            ON CONFLICT (map_component_id, player_id)
            DO UPDATE SET
                name = EXCLUDED.name,
                completions = completers.completions + 1,
                first_completed_at = LEAST(completers.first_completed_at, EXCLUDED.first_completed_at)
            """,
            cancellationToken);

        return new RealmCompletionResult(CompletionResult.Completed, ToDto(completion, await IsFirstAsync(completion, cancellationToken)));
    }

    /// <summary>
    /// A page of the completion history of the realm's map, newest first, with the first players who completed something.
    /// Null when the realm doesn't exist. Reads only what it returns, so its cost doesn't grow with the history.
    /// </summary>
    public async Task<RealmCompletionsDto?> GetCompletionsAsync(Guid realmId, int page = 1, int pageSize = 10, CancellationToken cancellationToken = default)
    {
        var mapId = await db.Realms.Where(r => r.Id == realmId).Select(r => (Guid?)r.MapComponentId).FirstOrDefaultAsync(cancellationToken);
        if (mapId is null)
        {
            return null;
        }

        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, MaxListSize);
        var ofMap = db.Completions.AsNoTracking().Where(c => c.MapComponentId == mapId);
        var total = await ofMap.CountAsync(cancellationToken);
        var first = await ofMap
            .OrderBy(c => c.CompletedAt)
            .ThenBy(c => c.Id)
            .Select(c => new { c.Id, c.Players })
            .FirstOrDefaultAsync(cancellationToken);
        var firstParty = first is null ? [] : PlayersOf(first.Players).Select(p => p.Id).ToHashSet();

        var completers = db.Completers.AsNoTracking().Where(c => c.MapComponentId == mapId);
        var playerCount = await completers.CountAsync(cancellationToken);
        var players = await completers
            .OrderBy(c => c.FirstCompletedAt)
            .ThenBy(c => c.Name)
            .ThenBy(c => c.PlayerId)
            .Take(RealmCompletionsDto.MaxPlayers)
            .ToListAsync(cancellationToken);

        var entities = await ofMap
            .OrderByDescending(c => c.CompletedAt)
            .ThenByDescending(c => c.Id)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(cancellationToken);

        // Counted in the database: the objective is jsonb, and loading a long history to count it is what #101 undid. Two
        // mirrors can share a variant, so they're told apart by their components too, as in FindWovenAsync.
        var objectiveCounts = await db.Database.SqlQuery<ObjectiveCount>(
            $"""
            SELECT c.objective ->> 'key' AS key, count(*)::int AS count
            FROM realms.realms shown
            JOIN realms.realms r ON r.map_component_id = shown.map_component_id AND r.encounter_variant = shown.encounter_variant
                AND (shown.encounter_variant = 0
                    OR (r.needle_id, r.thread_id, r.coating_id) IS NOT DISTINCT FROM (shown.needle_id, shown.thread_id, shown.coating_id))
            JOIN realms.completions c ON c.realm_id = r.id
            WHERE shown.id = {realmId}
            GROUP BY c.objective ->> 'key'
            """).ToListAsync(cancellationToken);

        return new RealmCompletionsDto(
            [.. entities.Select(c => ToDto(c, c.Id == first?.Id))],
            [.. players.Select(p => new CompleterDto(p.PlayerId, p.Name, p.Completions, p.FirstCompletedAt, firstParty.Contains(p.PlayerId)))],
            playerCount,
            page,
            pageSize,
            total,
            objectiveCounts.ToDictionary(o => o.Key, o => o.Count));
    }

    private sealed record ObjectiveCount(string Key, int Count);

    public async Task<IReadOnlyDictionary<Guid, int>> CountCompletionsByPlayerAsync(Guid mapComponentId, CancellationToken cancellationToken = default) =>
        await db.Completers.AsNoTracking()
            .Where(c => c.MapComponentId == mapComponentId)
            .ToDictionaryAsync(c => c.PlayerId, c => c.Completions, cancellationToken);

    /// <summary>Rolled objectives keep their ids (O1..O3); the rest are marked "P" because they only appear when pinned.</summary>
    private static List<RealmObjective> CandidatesOf(RealmDocument document)
    {
        var rolled = document.Objectives;
        var others = ObjectivePicker.Candidates(document.Areas, StaticContentCatalog.Default)
            .Where(c => rolled.All(o => o.Key != c.Key))
            .Select(c => c with { Id = "P" });
        return [.. rolled, .. others];
    }

    /// <summary>How many mirror realms (encounter variant other than 0) each map has. Maps with none are left out.</summary>
    public async Task<Dictionary<Guid, int>> CountMirrorsAsync(IReadOnlyCollection<Guid> mapIds, CancellationToken cancellationToken = default)
    {
        var ids = mapIds.Distinct().ToList();
        return await db.Realms.AsNoTracking()
            .Where(r => ids.Contains(r.MapComponentId) && r.EncounterVariant != 0)
            .GroupBy(r => r.MapComponentId)
            .Select(g => new { MapId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.MapId, x => x.Count, cancellationToken);
    }

    /// <summary>Newest first. Summaries only; the documents can be large.</summary>
    public async Task<RealmSummaryPage> ListAsync(RealmListQuery query, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(query);
        var page = Math.Max(1, query.Page);
        var pageSize = Math.Clamp(query.PageSize, 1, MaxListSize);
        var realms = Filter(db.Realms.AsNoTracking(), query);

        var total = await realms.CountAsync(cancellationToken);
        var rows = await Rows(realms
                .OrderByDescending(r => r.CreatedAt)
                .ThenByDescending(r => r.Id)
                .Skip((page - 1) * pageSize)
                .Take(pageSize))
            .ToListAsync(cancellationToken);

        return new RealmSummaryPage([.. rows.Select(r => ToSummary(r.Realm, r.Completions, r.Original))], page, pageSize, total);
    }

    public async Task<RealmGroupPage> ListGroupsAsync(RealmListQuery query, RealmListQuery visible, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(query);
        ArgumentNullException.ThrowIfNull(visible);
        var page = Math.Max(1, query.Page);
        var pageSize = Math.Clamp(query.PageSize, 1, MaxListSize);
        var seen = Filter(db.Realms.AsNoTracking(), visible);
        var matching = Filter(seen, query);

        // Grouped before the page is cut, so a group is never split across pages. A mirror goes under its map's oldest
        // seen realm that isn't a mirror; without one, and for every other realm, the group is the realm's own. The
        // originals are found once and joined: looking one up per mirror took half a second at 20,000 realms.
        var unmirrored = seen.Where(r => r.EncounterVariant == 0);
        var originals = unmirrored.Where(o => !unmirrored.Any(e =>
            e.MapComponentId == o.MapComponentId && (e.CreatedAt < o.CreatedAt || (e.CreatedAt == o.CreatedAt && e.Id.CompareTo(o.Id) < 0))));
        var groups = matching
            .LeftJoin(originals, r => r.MapComponentId, o => o.MapComponentId, (r, o) => new
            {
                r.Id,
                r.CreatedAt,
                Head = r.EncounterVariant != 0 && o != null ? o.Id : r.Id,
            })
            .GroupBy(r => r.Head)
            .Select(g => new
            {
                Head = g.Key,
                Newest = g.Max(r => r.CreatedAt),
                Heads = g.Count(r => r.Id == r.Head),
                Mirrors = g.Count(r => r.Id != r.Head),
            });
        var totals = await groups
            .GroupBy(_ => 1)
            .Select(all => new { Groups = all.Count(), Mirrors = all.Sum(g => g.Mirrors) })
            .FirstOrDefaultAsync(cancellationToken);
        var shown = await groups
            .OrderByDescending(g => g.Newest)
            .ThenByDescending(g => g.Head)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(cancellationToken);

        var headIds = shown.Select(g => g.Head).ToList();
        var heads = await Rows(seen.Where(r => headIds.Contains(r.Id))).ToDictionaryAsync(r => r.Realm.Id, cancellationToken);
        var mapIds = heads.Values.Where(h => h.Realm.EncounterVariant == 0).Select(h => h.Realm.MapComponentId).Distinct().ToList();
        var mirrorCounts = await seen
            .Where(r => mapIds.Contains(r.MapComponentId))
            .GroupBy(r => r.MapComponentId)
            .Select(g => new
            {
                MapId = g.Key,
                Mirrors = g.Count(r => r.EncounterVariant != 0),
                Original = g.Where(r => r.EncounterVariant == 0).OrderBy(r => r.CreatedAt).ThenBy(r => r.Id).Select(r => r.Id).First(),
            })
            .ToDictionaryAsync(m => m.Original, m => m.Mirrors, cancellationToken);

        // Only one head per map can have mirrors, so its map finds them.
        var withMirrors = shown.Where(g => g.Mirrors > 0).Select(g => g.Head).ToList();
        var mirrors = (await Rows(db.Realms.AsNoTracking()
                    .Where(h => withMirrors.Contains(h.Id))
                    .SelectMany(h => matching
                        .Where(m => m.MapComponentId == h.MapComponentId && m.EncounterVariant != 0)
                        .OrderByDescending(m => m.CreatedAt)
                        .ThenByDescending(m => m.Id)
                        .Take(MaxGroupMirrors)))
                .ToListAsync(cancellationToken))
            .ToLookup(m => m.Realm.MapComponentId);

        return new RealmGroupPage(
            [
                .. shown.Where(g => heads.ContainsKey(g.Head)).Select(g =>
                {
                    var head = heads[g.Head];
                    return new RealmGroupDto(
                        ToSummary(head.Realm, head.Completions, null),
                        g.Heads > 0,
                        mirrorCounts.GetValueOrDefault(g.Head),
                        g.Mirrors,
                        g.Mirrors == 0
                            ? []
                            :
                            [
                                .. mirrors[head.Realm.MapComponentId]
                                    .OrderByDescending(m => m.Realm.CreatedAt)
                                    .ThenByDescending(m => m.Realm.Id)
                                    .Select(m => ToSummary(m.Realm, m.Completions, m.Original == g.Head ? m.Original : null)),
                            ]);
                }),
            ],
            page,
            pageSize,
            totals?.Groups ?? 0,
            totals?.Mirrors ?? 0);
    }

    /// <summary>What a summary needs, without loading documents.</summary>
    private IQueryable<SummaryRow> Rows(IQueryable<Realm> realms) =>
        realms.Select(r => new SummaryRow
        {
            Realm = new Realm
            {
                Id = r.Id,
                PlayerId = r.PlayerId,
                MapComponentId = r.MapComponentId,
                Kind = r.Kind,
                Biome = r.Biome,
                Element = r.Element,
                MobTypes = r.MobTypes,
                Width = r.Width,
                Height = r.Height,
                FloorCount = r.FloorCount,
                Threat = r.Threat,
                DangerModifier = r.DangerModifier,
                EncounterVariant = r.EncounterVariant,
                Seed = r.Seed,
                GeneratorVersion = r.GeneratorVersion,
                Document = string.Empty, // not loaded
                Areas = r.Areas,
                CreatedAt = r.CreatedAt,
                MapName = r.MapName,
                NeedleId = r.NeedleId,
                NeedleName = r.NeedleName,
                ThreadId = r.ThreadId,
                ThreadName = r.ThreadName,
                CoatingId = r.CoatingId,
                CoatingName = r.CoatingName,
                WeaverName = r.WeaverName,
                PinnedObjective = r.PinnedObjective,
            },
            Completions = db.Completions.Count(c => c.MapComponentId == r.MapComponentId),
            Original = r.EncounterVariant == 0
                ? null
                : db.Realms
                    .Where(o => o.MapComponentId == r.MapComponentId && o.EncounterVariant == 0)
                    .OrderBy(o => o.CreatedAt)
                    .ThenBy(o => o.Id)
                    .Select(o => (Guid?)o.Id)
                    .FirstOrDefault(),
        });

    private IQueryable<Realm> Filter(IQueryable<Realm> realms, RealmListQuery query)
    {
        realms = query.Source switch
        {
            RealmSource.QuickWeave => realms.Where(r => r.PlayerId == null),
            RealmSource.Ritual => realms.Where(r => r.PlayerId != null),
            _ => realms,
        };

        if (query.WovenBy is { } weaver)
        {
            realms = realms.Where(r => r.PlayerId == weaver);
        }

        if (query.MapComponentId is { } map)
        {
            realms = realms.Where(r => r.MapComponentId == map);
        }

        if (query.MapComponentIds is { } maps)
        {
            var ids = maps.ToList();
            realms = realms.Where(r => ids.Contains(r.MapComponentId));
        }

        if (query.CompletedBy is { } completer)
        {
            // Completion players are a jsonb array of {"id", "name", "mapGiven"}: containment finds any with this id.
            var contains = JsonSerializer.Serialize(new[] { new { id = completer } });
            var realmIds = db.Completions.Where(c => EF.Functions.JsonContains(c.Players, contains)).Select(c => c.RealmId);
            realms = realms.Where(r => realmIds.Contains(r.Id));
        }

        if (query.Kind is { } kind)
        {
            realms = realms.Where(r => r.Kind == kind);
        }

        if (query.Biome is { } biome)
        {
            realms = realms.Where(r => r.Biome == biome);
        }

        if (query.Mirror is { } mirror)
        {
            realms = mirror ? realms.Where(r => r.EncounterVariant != 0) : realms.Where(r => r.EncounterVariant == 0);
        }

        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var term = query.Search.Trim();
            var pattern = $"%{EscapeLike(term)}%";
            var seed = ulong.TryParse(term, CultureInfo.InvariantCulture, out var parsed) ? parsed : (ulong?)null;
            realms = realms.Where(r =>
                EF.Functions.ILike(r.MapName ?? string.Empty, pattern, @"\")
                || EF.Functions.ILike(r.NeedleName ?? string.Empty, pattern, @"\")
                || EF.Functions.ILike(r.ThreadName ?? string.Empty, pattern, @"\")
                || EF.Functions.ILike(r.CoatingName ?? string.Empty, pattern, @"\")
                || (seed != null && r.Seed == seed));
        }

        return realms;
    }

    /// <summary>Makes % and _ in a search term literal, so "50%" doesn't match everything.</summary>
    private static string EscapeLike(string term) =>
        term.Replace(@"\", @"\\", StringComparison.Ordinal).Replace("%", @"\%", StringComparison.Ordinal).Replace("_", @"\_", StringComparison.Ordinal);

    private async Task<RealmSummaryDto> SummaryOfAsync(Realm entity, CancellationToken cancellationToken)
    {
        var completions = await db.Completions.CountAsync(c => c.MapComponentId == entity.MapComponentId, cancellationToken);
        var original = entity.EncounterVariant == 0
            ? null
            : await db.Realms.AsNoTracking()
                .Where(o => o.MapComponentId == entity.MapComponentId && o.EncounterVariant == 0)
                .OrderBy(o => o.CreatedAt)
                .ThenBy(o => o.Id)
                .Select(o => (Guid?)o.Id)
                .FirstOrDefaultAsync(cancellationToken);
        return ToSummary(entity, completions, original);
    }

    /// <summary>The earliest completion of the map is the first. Two in the same instant: the lower (time-ordered v7) id wins.</summary>
    private async Task<bool> IsFirstAsync(Completion completion, CancellationToken cancellationToken)
    {
        var first = await db.Completions.AsNoTracking()
            .Where(c => c.MapComponentId == completion.MapComponentId)
            .OrderBy(c => c.CompletedAt)
            .ThenBy(c => c.Id)
            .Select(c => c.Id)
            .FirstAsync(cancellationToken);
        return first == completion.Id;
    }

    private static RealmCompletionDto ToDto(Completion c, bool isFirst) => new(
        c.Id,
        c.RealmId,
        JsonSerializer.Deserialize<RealmObjective>(c.Objective, RealmJson.Options)!,
        c.CompletedAt,
        PlayersOf(c.Players),
        isFirst);

    private static List<CompletionPlayerDto> PlayersOf(string json) =>
        JsonSerializer.Deserialize<List<CompletionPlayerDto>>(json, RealmJson.Options) ?? [];

    private static List<RealmAreaSummaryDto> AreasOf(RealmDocument document) =>
        [.. document.Areas.Select(a => new RealmAreaSummaryDto(a.Id, a.Kind, a.Name, a.FloorNumber))];

    private static RealmSummaryDto ToSummary(Realm entity, int completionCount, Guid? originalRealmId) => new(
        entity.Id,
        entity.PlayerId,
        entity.MapComponentId,
        entity.Kind,
        entity.Biome,
        entity.Element,
        entity.MobTypes,
        entity.Width,
        entity.Height,
        entity.FloorCount,
        entity.Threat,
        entity.DangerModifier,
        entity.EncounterVariant,
        entity.Seed,
        entity.GeneratorVersion,
        entity.CreatedAt,
        JsonSerializer.Deserialize<List<RealmAreaSummaryDto>>(entity.Areas, RealmJson.Options) ?? [],
        ComponentsOf(entity),
        entity.PinnedObjective is null ? null : JsonSerializer.Deserialize<RealmObjective>(entity.PinnedObjective, RealmJson.Options),
        completionCount,
        entity.WeaverName,
        originalRealmId);

    private static RealmComponentsDto? ComponentsOf(Realm entity) =>
        entity is { MapName: { } mapName, NeedleId: { } needleId, ThreadId: { } threadId, CoatingId: { } coatingId }
            ? new RealmComponentsDto(
                mapName,
                new ComponentRefDto(needleId, entity.NeedleName ?? string.Empty),
                new ComponentRefDto(threadId, entity.ThreadName ?? string.Empty),
                new ComponentRefDto(coatingId, entity.CoatingName ?? string.Empty))
            : null;
}

/// <summary>A realm without its document, and what its summary takes from other rows.</summary>
internal sealed class SummaryRow
{
    public required Realm Realm { get; init; }

    public int Completions { get; init; }

    public Guid? Original { get; init; }
}

internal abstract record PinOutcome
{
    public sealed record Pinned(RealmSummaryDto Summary) : PinOutcome;

    public sealed record NotFound : PinOutcome;

    public sealed record UnknownObjective : PinOutcome;
}
