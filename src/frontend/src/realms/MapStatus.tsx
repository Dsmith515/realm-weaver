import { errorMessage } from '../api/client'

/** What the map's frame says while there's no map in it. */
export function MapStatus({ error }: { error: Error | null }) {
  return error ? <p className="error-text">{errorMessage(error)}</p> : <p className="muted">Drawing the map…</p>
}
