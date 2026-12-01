import { useState } from 'react'
import { NavLink, useLocation } from 'react-router'
import { BottomSheet } from '../components/BottomSheet'
import { useRole } from '../player/roleContext'
import { NavIcon } from './NavMenu'
import { useCatalogShared } from './useCatalogShared'
import { itemsFor, type NavGroup } from './navConfig'

interface TabBarProps {
  /** The id of the group whose sheet is open, if any. Layout holds it so the bars stay in view while a sheet is open. */
  sheet: string | undefined
  onSheetChange: (sheet: string | undefined) => void
}

/**
 * The phone navigation: a tab per top-level item, from the same config as the desktop rail (navConfig.ts). A single
 * page navigates straight away. A group opens a bottom sheet of its pages, each card with its one-line description.
 */
export function TabBar({ sheet, onSheetChange }: TabBarProps) {
  const { role } = useRole()
  const { pathname } = useLocation()
  const items = itemsFor(role, useCatalogShared())
  const close = () => onSheetChange(undefined)
  // The sheet keeps showing its group while it closes (see useModalDialog), so remember the last one opened.
  const [lastSheet, setLastSheet] = useState(sheet)
  if (sheet !== undefined && sheet !== lastSheet) setLastSheet(sheet)
  const group = items.find((item): item is NavGroup => item.kind === 'group' && item.id === lastSheet)

  return (
    <>
      <nav aria-label="Sections" className="app-tabbar">
        <ul className="app-tabbar__list">
          {items.map((item) => (
            <li key={item.kind === 'link' ? item.to : item.id}>
              {item.kind === 'link' ? (
                <NavLink to={item.to} className="app-tab">
                  <NavIcon icon={item.icon} tone={item.tone} size={24} />
                  <span className="app-tab__label">{item.label}</span>
                </NavLink>
              ) : (
                <button
                  type="button"
                  className={`app-tab${item.children.some((c) => pathname.startsWith(c.to)) ? ' active' : ''}`}
                  aria-haspopup="dialog"
                  aria-expanded={sheet === item.id}
                  onClick={() => onSheetChange(item.id)}
                >
                  <NavIcon icon={item.icon} tone={item.tone} size={24} />
                  <span className="app-tab__label">{item.label}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      </nav>

      <BottomSheet open={sheet !== undefined} onClose={close} label={group?.label} title={group?.label}>
        {group && (
          <div className="nav-cards">
            {group.children.map((child) => (
              <NavLink key={child.to} to={child.to} className="nav-card" onClick={close}>
                <NavIcon icon={child.icon} tone={child.tone} size={26} />
                <span className="nav-card__text">
                  <span className="nav-card__label">{child.label}</span>
                  {child.description && <span className="nav-card__description">{child.description}</span>}
                </span>
              </NavLink>
            ))}
          </div>
        )}
      </BottomSheet>
    </>
  )
}
