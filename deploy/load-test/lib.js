// Shared by every scenario in gate.js: the target, each virtual user's demo session, and the error count.
import http from 'k6/http'
import { check } from 'k6'
import { Counter } from 'k6/metrics'
import exec from 'k6/execution'

export const baseUrl = (__ENV.BASE_URL || 'http://localhost:8082').replace(/\/$/, '')

/** 5xx answers, plus requests that got no answer at all (status 0: refused, reset or timed out). The gate allows none. */
export const serverErrors = new Counter('server_errors')

const sessionCookie = '__Host-rw-demo'

// k6 runs this file once per virtual user (VU), so each VU has its own copy of this variable: its own visitor.
let session

/**
 * The cookie and headers that make this VU one demo visitor. The first call starts the session, as opening the site does.
 * Two things a browser and Cloudflare would do are done by hand:
 * - The session cookie is Secure, so k6's cookie jar won't send it over the tunnel's plain http. It's sent explicitly.
 * - Each VU gets its own address (203.0.113.0/24 is reserved for examples), because the demo allows only ten new
 *   visitors an hour from one. The API believes the header because it arrives through staging's own nginx.
 */
export function visitor() {
  const headers = { 'CF-Connecting-IP': `203.0.113.${exec.vu.idInTest}` }
  if (!session) {
    const response = http.get(`${baseUrl}/api/demo`, { headers, tags: { kind: 'session', name: 'GET /api/demo' } })
    countErrors(response)
    const cookie = response.cookies[sessionCookie]
    if (!cookie) exec.test.abort(`No demo session for VU ${exec.vu.idInTest} (status ${response.status}): ${response.body}`)
    session = cookie[0].value
  }
  return { headers, cookies: { [sessionCookie]: session } }
}

export function countErrors(response) {
  if (response.status === 0 || response.status >= 500) {
    serverErrors.add(1)
    console.error(`${response.request.method} ${response.url}: ${response.status} ${response.error}`)
  }
}

/**
 * GETs several paths at once, as a page does. Each is [name, path]: the name groups a path with ids in it into one line
 * of the results. Tagged kind:read, which is what the p95 limit measures. Returns the responses in the same order.
 */
export function read(...requests) {
  const params = visitor()
  const responses = http.batch(
    requests.map(([name, path]) => ['GET', baseUrl + path, null, { ...params, tags: { kind: 'read', name } }]),
  )
  for (const response of responses) {
    countErrors(response)
    check(response, { 'read answered 200': (r) => r.status === 200 })
  }
  return responses
}
