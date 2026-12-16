// The load-test gate (docs/deploy/README.md): can staging, with the demo's limits on, carry a busy day?
//
//   k6 run --no-usage-report deploy/load-test/gate.js                  the gate: 10 minutes
//   k6 run --no-usage-report -e MINUTES=1 deploy/load-test/gate.js     a quick try
//
// It talks to http://localhost:8082: an SSH tunnel to staging, or a local copy. How it works: docs/learning/k6.md.
import http from 'k6/http'
import { sleep } from 'k6'
import exec from 'k6/execution'
import { baseUrl, read } from './lib.js'
export { burst, weave } from './weave.js'

const minutes = Number(__ENV.MINUTES || 10)

const reads = {
  list: 'GET /api/realms',
  realm: 'GET /api/realms/{id}',
  map: 'GET /api/realms/{id}/export (svg)',
  completions: 'GET /api/realms/{id}/completions',
  roster: 'GET /api/realms/{id}/roster',
  details: 'GET /api/maps/{id}/details',
  catalog: 'GET /api/components',
  settings: 'GET /api/settings',
}

export const options = {
  scenarios: {
    browse: { executor: 'constant-vus', exec: 'browse', vus: 10, duration: `${minutes}m` },
    weave: { executor: 'constant-arrival-rate', exec: 'weave', rate: 2, timeUnit: '1m', duration: `${minutes}m`, preAllocatedVUs: 2 },
    burst: { executor: 'per-vu-iterations', exec: 'burst', vus: 1, iterations: 1, startTime: `${minutes * 60 + 35}s` },
  },
  thresholds: {
    'http_req_duration{kind:read}': ['p(95)<500'],
    server_errors: ['count==0'],
    checks: ['rate==1'],
    limited: ['count>0'],
    'iterations{scenario:weave}': ['count>0'],
    // Never fails. k6 only prints a line for a tag that has a threshold, and these lines say which endpoint is slow.
    ...Object.fromEntries(Object.values(reads).map((name) => [`http_req_duration{name:${name}}`, ['max>=0']])),
    'http_req_duration{name:POST /api/gm/weave}': ['max>=0'],
  },
  summaryTrendStats: ['med', 'p(95)', 'p(99)', 'max', 'count'],
}

/** Runs once, before any scenario. Stops the test unless the target is staging, in demo mode, with realms to look at. */
export function setup() {
  if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(baseUrl)) {
    exec.test.abort(`${baseUrl} isn't a local address. The gate only runs through a tunnel or against a local copy.`)
  }

  // No visitor header or cookie kept: this makes one throwaway player.
  const response = http.get(`${baseUrl}/api/demo`, { tags: { kind: 'setup' } })
  if (response.status !== 200) exec.test.abort(`${baseUrl}/api/demo answered ${response.status} ${response.error}. Is the tunnel open?`)
  const demo = response.json()
  if (!demo.enabled) exec.test.abort('Demo mode is off, so there are no rate limits to test. Turn it on first (see the runbook).')
  if (!(demo.feedbackUrl || '').includes('load-test=staging')) {
    exec.test.abort('This is not staging set up for the load test. If the tunnel goes to port 8081, that is the live demo.')
  }
  if (demo.paused) exec.test.abort('The target is paused, so every write would be refused.')

  const realms = http.get(`${baseUrl}/api/realms?pageSize=1`, { tags: { kind: 'setup' } }).json('totalCount')
  if (realms < 5) exec.test.abort(`Only ${realms} realms to browse. Quick Weave at least 5 first.`)
}

/** A visitor looks through the realms, opens one, then searches the catalog: the requests each page makes. */
export function browse() {
  const [list] = read([reads.list, '/api/realms?page=1&pageSize=25'])
  think()

  const realms = list.status === 200 ? list.json('items') : []
  if (realms.length > 0) {
    const { id, mapComponentId, areas } = pick(realms)
    read([reads.realm, `/api/realms/${id}`])
    read(
      [reads.map, `/api/realms/${id}/export?format=svg&area=${areas[0].id}`],
      [reads.completions, `/api/realms/${id}/completions?page=1&pageSize=10`],
      [reads.roster, `/api/realms/${id}/roster?page=1&pageSize=10`],
      [reads.details, `/api/maps/${mapComponentId}/details`],
      [reads.list, `/api/realms?mapId=${mapComponentId}&mirror=true&pageSize=100`],
    )
    think()
  }

  read([reads.catalog, '/api/components?page=1&pageSize=25'], [reads.settings, '/api/settings'])
  think()
  read([reads.catalog, `/api/components?page=1&pageSize=25&search=${pick(['moss', 'ember', 'iron', 'frost'])}`])
  think()
}

/** Reading time between pages: 2 to 6 seconds. */
function think() {
  sleep(2 + Math.random() * 4)
}

function pick(items) {
  return items[Math.floor(Math.random() * items.length)]
}
