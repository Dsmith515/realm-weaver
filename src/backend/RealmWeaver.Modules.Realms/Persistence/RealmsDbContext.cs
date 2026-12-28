using Microsoft.EntityFrameworkCore;

using RealmWeaver.Generation.Model;

namespace RealmWeaver.Modules.Realms.Persistence;

/// <summary>
/// A generated realm. <see cref="Document"/> is the full <see cref="RealmDocument"/> as jsonb; the other columns
/// are copies of a few of its values for listing without parsing. The document never changes; only the GM's
/// <see cref="PinnedObjective"/> is set later. Completions live in their own table.
/// </summary>
internal sealed class Realm
{
    public Guid Id { get; set; }

    /// <summary>The player who performed the ritual, or null for a GM's Quick Weave. A plain id: players live in the Inventory module.</summary>
    public Guid? PlayerId { get; set; }

    /// <summary>The Map component this realm was opened from. A plain id: maps live in the Catalog module.</summary>
    public Guid MapComponentId { get; set; }

    public RealmKind Kind { get; set; }

    public Biome Biome { get; set; }

    // Copied from the document, so lists can show them without loading it.
    public Element Element { get; set; }

    public List<string> MobTypes { get; set; } = [];

    public int Width { get; set; }

    public int Height { get; set; }

    public int FloorCount { get; set; }

    public int Threat { get; set; }

    public int DangerModifier { get; set; }

    public int EncounterVariant { get; set; }

    public ulong Seed { get; set; }

    public required string GeneratorVersion { get; set; }

    public required string Document { get; set; }

    /// <summary>The areas' ids, kinds and names, so listing realms doesn't parse whole documents.</summary>
    public required string Areas { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    // Copies of names at weaving time (ADR 0006). Null for realms stored before they were recorded.
    public string? MapName { get; set; }

    public Guid? NeedleId { get; set; }

    public string? NeedleName { get; set; }

    public Guid? ThreadId { get; set; }

    public string? ThreadName { get; set; }

    public Guid? CoatingId { get; set; }

    public string? CoatingName { get; set; }

    /// <summary>The weaving player's name at weaving time (ADR 0006). Null for a GM Quick Weave, or a realm from before it was recorded.</summary>
    public string? WeaverName { get; set; }

    /// <summary>
    /// A GM's chosen objective for this run, as jsonb (a <see cref="RealmObjective"/>). Stored on the realm, not the
    /// map, so it never changes the map's recipe or recorded objectives.
    /// </summary>
    public string? PinnedObjective { get; set; }
}

/// <summary>
/// One time a group of players completed an objective on a realm (ADR 0011). Keyed by the map as well as the realm, so
/// every run woven from the same map shares one history.
/// </summary>
internal sealed class Completion
{
    public Guid Id { get; set; }

    public Guid RealmId { get; set; }

    /// <summary>The realm's map. A plain id: maps live in the Catalog module.</summary>
    public Guid MapComponentId { get; set; }

    /// <summary>The <see cref="RealmObjective"/> completed, as jsonb.</summary>
    public required string Objective { get; set; }

    /// <summary>
    /// The players, as a jsonb array of <see cref="Contracts.CompletionPlayerDto"/>: ids from Inventory, names and attuned
    /// needles copied.
    /// </summary>
    public required string Players { get; set; }

    public DateTimeOffset CompletedAt { get; set; }
}

/// <summary>
/// One player's completions on one map, kept up to date in the same transaction as each <see cref="Completion"/>, so
/// who has completed something can be read without loading the map's whole history.
/// </summary>
internal sealed class Completer
{
    /// <summary>A plain id: maps live in the Catalog module.</summary>
    public Guid MapComponentId { get; set; }

    /// <summary>A plain id: players live in the Inventory module.</summary>
    public Guid PlayerId { get; set; }

    /// <summary>The player's name at their newest completion (ADR 0006).</summary>
    public required string Name { get; set; }

    public int Completions { get; set; }

    public DateTimeOffset FirstCompletedAt { get; set; }
}

internal sealed class RealmsDbContext(DbContextOptions<RealmsDbContext> options) : DbContext(options)
{
    public const string Schema = "realms";

    public DbSet<Realm> Realms => Set<Realm>();

    public DbSet<Completion> Completions => Set<Completion>();

    public DbSet<Completer> Completers => Set<Completer>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDefaultSchema(Schema);

        modelBuilder.Entity<Realm>(realm =>
        {
            realm.ToTable("realms");
            realm.Property(r => r.Kind).HasConversion<string>().HasMaxLength(24);
            realm.Property(r => r.Biome).HasConversion<string>().HasMaxLength(24);
            realm.Property(r => r.Element).HasConversion<string>().HasMaxLength(24);
            realm.Property(r => r.GeneratorVersion).HasMaxLength(20);
            realm.Property(r => r.Document).HasColumnType("jsonb");
            realm.Property(r => r.Areas).HasColumnType("jsonb");
            realm.Property(r => r.PinnedObjective).HasColumnType("jsonb");
            realm.Property(r => r.MapName).HasMaxLength(100);
            realm.Property(r => r.NeedleName).HasMaxLength(100);
            realm.Property(r => r.ThreadName).HasMaxLength(100);
            realm.Property(r => r.CoatingName).HasMaxLength(100);
            realm.HasIndex(r => new { r.PlayerId, r.CreatedAt });
            realm.HasIndex(r => r.MapComponentId);
        });

        modelBuilder.Entity<Completion>(completion =>
        {
            completion.ToTable("completions");
            completion.Property(c => c.Objective).HasColumnType("jsonb");
            completion.Property(c => c.Players).HasColumnType("jsonb");
            completion.HasOne<Realm>().WithMany().HasForeignKey(c => c.RealmId).OnDelete(DeleteBehavior.Cascade);
            completion.HasIndex(c => new { c.MapComponentId, c.CompletedAt });
        });

        modelBuilder.Entity<Completer>(completer =>
        {
            completer.ToTable("completers");
            completer.HasKey(c => new { c.MapComponentId, c.PlayerId });
            completer.Property(c => c.Name).HasMaxLength(60);
            completer.HasIndex(c => new { c.MapComponentId, c.FirstCompletedAt });
        });
    }
}
