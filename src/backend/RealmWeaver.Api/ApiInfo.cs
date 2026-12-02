namespace RealmWeaver.Api;

public sealed record ApiInfo(string Name, string Version, GeneratorInfo Generator);

/// <summary>
/// The generator's version and the limits its inputs must respect, so forms can show the allowed ranges (in tiles
/// for sizes) instead of hard-coding them.
/// </summary>
public sealed record GeneratorInfo(string Version, int MinSize, int MaxSize, int MinEvents, int MaxEvents, int MaxFloors, int MinTier, int MaxTier);
