// The scenarios that write: steady Quick Weaves, and a burst past the demo's limits.
import http from 'k6/http'
import { check } from 'k6'
import { Counter } from 'k6/metrics'
import { baseUrl, countErrors, visitor } from './lib.js'

/** Weaves turned away with 429. The burst must cause some. */
export const limited = new Counter('limited')

/** An empty body lets the API pick every component, like Quick Weave's random roll. */
function weaveRequest() {
  const { headers, cookies } = visitor()
  return {
    method: 'POST',
    url: `${baseUrl}/api/gm/weave`,
    body: '{}',
    params: {
      headers: { ...headers, 'Content-Type': 'application/json' },
      cookies,
      tags: { kind: 'write', name: 'POST /api/gm/weave' },
    },
  }
}

/** One Quick Weave. The scenario decides how often, so there's no sleep here. */
export function weave() {
  const { method, url, body, params } = weaveRequest()
  const response = http.request(method, url, body, params)
  countErrors(response)
  check(response, { 'weave answered 201': (r) => r.status === 201 })
}

/** One visitor sends 40 weaves at once: more than the 30 writes a minute they're allowed. */
export function burst() {
  const responses = http.batch(Array.from({ length: 40 }, weaveRequest))
  for (const response of responses) {
    countErrors(response)
    if (response.status === 429) {
      limited.add(1)
    }
    check(response, { 'burst answered 201 or 429': (r) => r.status === 201 || r.status === 429 })
    check(response, { 'a 429 says when to try again': (r) => r.status !== 429 || Number(r.headers['Retry-After']) > 0 })
  }
}
