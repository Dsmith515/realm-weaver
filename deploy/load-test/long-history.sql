-- Gives the five newest realms' maps 10,000 completions each, by parties of 20 from 480 made-up players, so the load test
-- covers long histories (#101). Staging or a local copy only; a reset clears it. See "Running the gate" in docs/deploy/README.md.
BEGIN;
INSERT INTO realms.completions (id, realm_id, map_component_id, objective, players, completed_at)
SELECT gen_random_uuid(), r.id, r.map_component_id, r.document->'objectives'->0,
  (SELECT jsonb_agg(jsonb_build_object('id', md5('load-' || (g * 7 + k * 13) % 480)::uuid, 'name', 'Load ' || (g * 7 + k * 13) % 480, 'mapGiven', false)) FROM generate_series(1, 20) k),
  now() - (10000 - g) * interval '1 second'
FROM (SELECT * FROM realms.realms ORDER BY created_at DESC LIMIT 5) r, generate_series(1, 10000) g;
INSERT INTO realms.completers (map_component_id, player_id, name, completions, first_completed_at)
SELECT c.map_component_id, (p->>'id')::uuid, max(p->>'name'), count(*)::int, min(c.completed_at)
FROM realms.completions c CROSS JOIN LATERAL jsonb_array_elements(c.players) p
GROUP BY 1, 2
ON CONFLICT (map_component_id, player_id) DO UPDATE SET completions = EXCLUDED.completions, first_completed_at = EXCLUDED.first_completed_at;
COMMIT;
ANALYZE realms.completions, realms.completers;
SELECT map_component_id, count(*) AS completions FROM realms.completions GROUP BY 1;
