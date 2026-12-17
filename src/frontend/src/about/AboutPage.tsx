const repository = 'https://github.com/Dsmith515/realm-weaver'

/** What Realm Weaver is for, how it works and how it's built. */
export function AboutPage() {
  return (
    <section className="about">
      <h1>About Realm Weaver</h1>
      <p>
        Realm Weaver is a game master&apos;s tool for tabletop role-playing games. It weaves realms (battle maps for fields
        and dungeons, the events and creatures placed on them, and the exports needed to run them) and keeps a
        catalog of the components you create and hand out to players. Every realm is saved, so you can reopen it and
        play it again.
      </p>

      <h2>How it works</h2>
      <p>
        For a one-shot or a story beat, <strong>Quick Weave</strong> builds a new realm straight from the catalog. In
        play, realms are woven in a <strong>ritual</strong> from components a player owns:
      </p>
      <ul>
        <li>
          <strong>Needle</strong>: how dangerous the realm is.
        </li>
        <li>
          <strong>Thread</strong>: where it is, meaning the biome and element.
        </li>
        <li>
          <strong>Coating</strong>: who lives there, plus the realm's kind and number of dungeon floors.
        </li>
        <li>
          <strong>Map</strong>: the recorded recipe and seed. In a ritual, the same Needle, Thread and Coating reopen
          the same realm even without it; a map the GM marks <em>Map required</em> is sealed and only opens for its
          holders.
        </li>
      </ul>
      <p>
        Use a map with different components and you get a <strong>mirror</strong>: the same layout with new encounters.
      </p>
      <p>
        Each realm comes with objectives. When a party completes one, the GM records it on the realm page and can hand
        the map to the players who should keep it. The realm keeps a history of who completed what, and any party can
        return.
      </p>

      <h2>What you get</h2>
      <ul>
        <li>A map with terrain, rooms, events and placements you can highlight.</li>
        <li>An SVG map, a Markdown placement sheet and the realm as JSON.</li>
        <li>An image prompt describing the map, ready for an image generator of your choice.</li>
      </ul>

      <h2>Principles</h2>
      <ul>
        <li>
          <strong>Repeatable.</strong> Every map grows from a seed. The same seed and recipe give the same map, which
          is how a recorded map can bring a realm back.
        </li>
        <li>
          <strong>Original content.</strong> Events, creatures and rules are original or written by you. Nothing is
          copied from published games.
        </li>
        <li>
          <strong>Free to use.</strong> The public demo costs nothing to try, and you can run your own copy with
          Docker, with no paid services.
        </li>
      </ul>

      <h2>Where it's heading</h2>
      <p>
        The player pages are a preview. Shared sessions, where players log in, watch a ritual together and trade
        components, belong to a later session client built on this API. Also ahead: Thimbles that steer what a realm
        contains, and richer settlements. The full plan is in the{' '}
        <a href={`${repository}/blob/main/docs/roadmap.md`}>roadmap</a>.
      </p>

      <h2>How it&apos;s built</h2>
      <p>
        Realm Weaver is also a learning project in software engineering, built one milestone at a time. The API is a
        modular monolith on .NET with PostgreSQL, and the frontend is React and TypeScript. Every change is tested,
        scanned and deployed to a staging site automatically, and reaches the public demo once it&apos;s approved.
      </p>
      <p>
        The <a href={repository}>source code</a> is on GitHub, along with the{' '}
        <a href={`${repository}/tree/main/docs/adr`}>decision records</a> that explain why it&apos;s built this way.
      </p>
    </section>
  )
}
