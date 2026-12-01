import { useSettings } from '../api/queries'

/** Whether the GM shares the component catalog with players (anything but hidden). */
export function useCatalogShared(): boolean {
  const view = useSettings().data?.playerCatalog
  return view !== undefined && view !== 'hidden'
}
