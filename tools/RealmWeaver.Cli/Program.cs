using System.Globalization;
using RealmWeaver.Generation;
using RealmWeaver.Generation.Export;
using RealmWeaver.Generation.Model;

// Small developer tool: generate a realm and write SVG, prompt, Markdown and JSON files.
//   dotnet run --project tools/RealmWeaver.Cli -- --seed 42 --biome forest --size 40x30 --events 12 --mobs beast,undead
const string Usage = """
    Usage: realmweaver [options]
      --seed <n>          Seed (default: random)
      --kind <name>       field|dungeon|fieldwithdungeon (default: field)
      --floors <n>        Dungeon floors 1-3 (default: 1)
      --floor-events <n>  Events per dungeon floor (default: scaled random)
      --biome <name>      plains|forest|desert|tundra|swamp|volcanic|mountains|coast (default: plains)
      --element <name>    none|fire|water|earth|air|frost|lightning|light|shadow (default: none)
      --size <W>x<H>      Map size, 15-100 each (default: random)
      --events <n>        Event count, 5-60 capped by size (default: scaled random)
      --mobs <a,b>        Mob tags, e.g. beast,undead (default: any)
      --difficulty <n>    Needle difficulty 1-10 (default: 1)
      --danger <n>        Extra danger, e.g. mismatched map (default: 0)
      --variant <n>       Encounter variant (default: 0)
      --population <name> abandoned|sparse|modest|bustling|overcrowded for every settlement (default: rolled)
      --settlements <rule>  random|none|anywhere|onfield (default: random)
      --structures <on|off>  Show settlement buildings in the exports (default: on)
      --out <dir>         Output directory (default: samples)
    """;

var options = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
for (var i = 0; i < args.Length; i++)
{
    if (args[i] is "-h" or "--help")
    {
        Console.WriteLine(Usage);
        return 0;
    }

    if (!args[i].StartsWith("--", StringComparison.Ordinal) || i + 1 >= args.Length)
    {
        Console.Error.WriteLine($"Unexpected argument '{args[i]}'.\n{Usage}");
        return 1;
    }

    options[args[i][2..]] = args[++i];
}

string? Opt(string name) => options.GetValueOrDefault(name);
int? IntOpt(string name) => Opt(name) is { } v ? int.Parse(v, CultureInfo.InvariantCulture) : null;

int? width = null;
int? height = null;
if (Opt("size") is { } size)
{
    var parts = size.Split('x', 'X');
    width = int.Parse(parts[0], CultureInfo.InvariantCulture);
    height = int.Parse(parts.Length > 1 ? parts[1] : parts[0], CultureInfo.InvariantCulture);
}

var seed = Opt("seed") is { } s ? ulong.Parse(s, CultureInfo.InvariantCulture) : (ulong)Random.Shared.NextInt64();
var request = new GenerationRequest
{
    Seed = seed,
    Kind = Enum.Parse<RealmKind>(Opt("kind") ?? "field", ignoreCase: true),
    FloorCount = IntOpt("floors") ?? 1,
    FloorEventCount = IntOpt("floor-events"),
    Biome = Enum.Parse<Biome>(Opt("biome") ?? "plains", ignoreCase: true),
    Element = Enum.Parse<Element>(Opt("element") ?? "none", ignoreCase: true),
    Width = width,
    Height = height,
    EventCount = IntOpt("events"),
    MobTags = Opt("mobs")?.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries) ?? [],
    Difficulty = IntOpt("difficulty") ?? 1,
    DangerModifier = IntOpt("danger") ?? 0,
    EncounterVariant = IntOpt("variant") ?? 0,
    SettlementPopulation = Opt("population") is { } p ? Enum.Parse<SettlementPopulation>(p, ignoreCase: true) : null,
    Settlements = Enum.Parse<SettlementRule>(Opt("settlements") ?? "random", ignoreCase: true),
};
var renderOptions = new RenderOptions(ShowStructures: !string.Equals(Opt("structures"), "off", StringComparison.OrdinalIgnoreCase));

RealmDocument realm;
try
{
    realm = RealmGenerator.Generate(request);
}
catch (RealmGenerationException ex)
{
    Console.Error.WriteLine(ex.Message);
    return 2;
}

var outDir = Opt("out") ?? "samples";
Directory.CreateDirectory(outDir);
var name = Path.Combine(outDir, $"{request.Biome.ToString().ToLowerInvariant()}-{seed}");

foreach (var area in realm.Areas)
{
    File.WriteAllText($"{name}-{area.Id}.svg", SvgExporter.Render(realm, area.Id, renderOptions));
    File.WriteAllText($"{name}-{area.Id}.prompt.txt", PromptExporter.Build(realm, area.Id, renderOptions));
    var rooms = area.Rooms.Count > 0 ? $", {area.Rooms.Count} rooms" : "";
    Console.WriteLine($"  {area.Name}: {area.Width}x{area.Height}, {area.Events.Count} events{rooms}, {area.Features.Count} features, spawn {area.Spawn}");
}

File.WriteAllText(name + ".md", MarkdownExporter.Build(realm, renderOptions));
File.WriteAllText(name + ".json", RealmJson.Serialize(realm, renderOptions));
Console.WriteLine($"Seed {seed}: wrote {name}-<area>.svg / .prompt.txt, {name}.md and {name}.json");
return 0;
