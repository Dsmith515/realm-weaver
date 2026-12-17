using RealmWeaver.Generation;
using RealmWeaver.Generation.Events;
using RealmWeaver.Generation.Model;
using RealmWeaver.Generation.Randomness;
using RealmWeaver.Modules.Catalog.Contracts;

namespace RealmWeaver.Modules.Rituals.Contracts;

/// <summary>
/// The largest width or height a host lets this module weave. It's the generator's own limit unless the host registers a
/// lower one, as the public demo does (ADR 0015). It works by choosing the sizes a request leaves out, before
/// generation, so the generator and its output for a given request don't change (ADR 0002).
/// </summary>
public sealed record RealmSizeCap(int MaxSize)
{
    public static readonly RealmSizeCap None = new(GeneratorLimits.MaxSize);

    /// <summary>
    /// The request with any missing width or height chosen within the cap, from the realm's seed. The map records the
    /// chosen size, so weaving it again gives the same realm. Without a lower cap the generator still chooses.
    /// </summary>
    public GenerationRequest Apply(GenerationRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (MaxSize >= GeneratorLimits.MaxSize || (request.Width is not null && request.Height is not null))
        {
            return request;
        }

        var rng = new SeededRandom(request.Seed).Fork("capped-size");
        var width = request.Width ?? rng.NextInclusive(SmallestSide(w => w * (request.Height ?? w)), MaxSize);

        // The generator's own rule for a height that goes with this width, then room for the events, then the cap.
        var (_, height) = RealmGenerator.ResolveSize(request with { Width = width }, rng);
        return request with
        {
            Width = width,
            Height = request.Height ?? Math.Min(Math.Max(height, SmallestSide(h => width * h)), MaxSize),
        };

        // The smallest side whose area holds the events asked for, so choosing the size doesn't make the weave fail.
        // Too many for even the largest realm here: the generator refuses them, with the range it allows.
        int SmallestSide(Func<int, int> areaFor)
        {
            var side = GeneratorLimits.MinSize;
            while (side < MaxSize && EventBudget.OverrideCap(areaFor(side)) < request.EventCount)
            {
                side++;
            }

            return side;
        }
    }

    /// <summary>Why a recorded map can't be woven here, or null when it fits. Only possible if the cap was lowered after it was made.</summary>
    internal RitualIssue? Check(ComponentDto? map) =>
        map?.Map is { } details && (details.Width > MaxSize || details.Height > MaxSize)
            ? new RitualIssue(RitualSlot.Map, "mapId", RitualResolver.InvalidOption,
                $"{map.Name} is {details.Width}×{details.Height} tiles. Realms here are at most {MaxSize} on a side.")
            : null;
}
