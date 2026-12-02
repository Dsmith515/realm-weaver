import { useCombobox } from 'downshift'
import { useState } from 'react'
import { useComponents } from '../api/queries'
import type { Component } from '../api/types'
import { summarize } from '../catalog/describe'

interface ComponentComboboxProps {
  /** The component type to pick from, e.g. "thread". */
  type: string
  /** The visible label and accessible name, e.g. "Thread". */
  label: string
  selected: Component | undefined
  onChange: (component: Component | undefined) => void
  /** Shown while nothing is picked, e.g. "Random within the limits". */
  placeholder: string
}

/**
 * Pick one component by typing: one box that searches the catalog on the server (name or description) and drops down
 * the matches, each with a short summary ("Rare · Volcanic · Fire"). Arrow keys move through the list, Enter picks,
 * Escape closes it. Downshift supplies the keyboard handling and the combobox ARIA; the markup and styling are ours.
 * Clearing the pick (the × button) goes back to the placeholder, a random pick.
 */
export function ComponentCombobox({ type, label, selected, onChange, placeholder }: ComponentComboboxProps) {
  const [inputValue, setInputValue] = useState(selected?.name ?? '')
  // While the box shows the picked component's name, list everything rather than just that one name.
  const search = selected && inputValue === selected.name ? '' : inputValue.trim()
  const components = useComponents({ type, search: search || undefined, pageSize: 50 })
  const items = components.data?.items ?? []

  const { isOpen, highlightedIndex, getLabelProps, getInputProps, getMenuProps, getItemProps, getToggleButtonProps } = useCombobox<Component>({
    items,
    itemToString: (c) => c?.name ?? '',
    selectedItem: selected ?? null,
    inputValue,
    onInputValueChange: ({ inputValue: next }) => setInputValue(next ?? ''),
    onSelectedItemChange: ({ selectedItem }) => onChange(selectedItem ?? undefined),
  })

  const clear = () => {
    setInputValue('')
    onChange(undefined)
  }

  return (
    <div className="combobox">
      <label className="visually-hidden" {...getLabelProps()}>
        {label}
      </label>
      <div className="combobox__control">
        <input className="combobox__input" placeholder={placeholder} {...getInputProps()} />
        {selected && (
          <button type="button" className="combobox__clear" aria-label={`Clear ${label.toLowerCase()}`} onClick={clear}>
            ×
          </button>
        )}
        <button type="button" className="combobox__toggle" aria-label={`Show ${label.toLowerCase()} list`} {...getToggleButtonProps()}>
          ▾
        </button>
      </div>
      <ul className="combobox__menu" hidden={!isOpen} {...getMenuProps()}>
        {isOpen && items.length === 0 && <li className="combobox__empty">{components.isPending ? 'Loading…' : 'No matches'}</li>}
        {isOpen &&
          items.map((c, index) => (
            <li
              key={c.id}
              className={`combobox__item${highlightedIndex === index ? ' combobox__item--active' : ''}${selected?.id === c.id ? ' combobox__item--selected' : ''}`}
              {...getItemProps({ item: c, index })}
            >
              <span className="combobox__name">{c.name}</span> <span className="combobox__summary">{summarize(c)}</span>
            </li>
          ))}
      </ul>
    </div>
  )
}
