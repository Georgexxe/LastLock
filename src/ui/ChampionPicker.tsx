import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ALIASES } from '../domain/catalog'
import { championId, cleanLabel, Names } from '../domain/names'
import { readNames } from '../data/importFile'
import type { Champion, ChampionId } from '../domain/types'

interface Props {
  label: string
  hideLabel?: boolean
  champions: readonly Champion[]
  /** Champions that can't be chosen, with the reason a coach would want to read. */
  blocked?: ReadonlyMap<ChampionId, string>
  chosen?: readonly ChampionId[]
  placeholder?: string
  disabled?: boolean
  onChoose: (id: ChampionId) => void
  /** Called when several names are pasted at once. */
  onPaste?: (ids: ChampionId[], unknown: string[]) => void
  onAddName?: (champion: Champion) => void
  describedBy?: string
  children?: ReactNode
}

const LIMIT = 8

/** A searchable champion field. Works fully from the keyboard and accepts a pasted list. */
export function ChampionPicker(props: Props) {
  const { label, hideLabel, champions, blocked, chosen = [], placeholder, disabled, onChoose, onPaste, onAddName } = props
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const folded = championId(query)

  const matches = useMemo(() => {
    if (!folded) return []
    const alias = ALIASES[folded]
    const rank = (champion: Champion) => {
      const name = championId(champion.label)
      if (name === folded || champion.id === alias) return 0
      if (name.startsWith(folded)) return 1
      return name.includes(folded) ? 2 : 3
    }
    return champions
      .map((champion) => ({ champion, order: rank(champion) }))
      .filter((entry) => entry.order < 3 && !chosen.includes(entry.champion.id))
      .sort((a, b) => a.order - b.order || a.champion.label.localeCompare(b.champion.label))
      .slice(0, LIMIT)
      .map((entry) => entry.champion)
  }, [champions, chosen, folded])
  const alreadyHere = folded ? champions.find((c) => championId(c.label) === folded && chosen.includes(c.id)) : undefined
  const canAdd = Boolean(onAddName && folded && matches.length === 0 && !alreadyHere)
  const options = matches.length + (canAdd ? 1 : 0)
  const showing = open && folded !== ''

  const reset = () => {
    setQuery('')
    setActive(0)
    setOpen(false)
  }
  const choose = (index: number) => {
    const champion = matches[index]
    if (champion) {
      if (blocked?.has(champion.id)) return
      onChoose(champion.id)
      reset()
    } else if (canAdd) {
      const added = { id: folded, label: cleanLabel(query) }
      onAddName!(added)
      reset()
    }
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!options) return
      event.preventDefault()
      setOpen(true)
      setActive((index) => (index + (event.key === 'ArrowDown' ? 1 : options - 1)) % options)
    } else if (event.key === 'Enter' && showing && options) {
      event.preventDefault()
      choose(active)
    } else if (event.key === 'Escape' && query) {
      event.preventDefault()
      event.stopPropagation()
      reset()
    }
  }

  return (
    <div className="picker">
      <label className={hideLabel ? 'visually-hidden' : 'field-label'} htmlFor={id}>
        {label}
      </label>
      <input
        ref={input}
        id={id}
        className="input"
        type="text"
        role="combobox"
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        disabled={disabled}
        aria-expanded={showing}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-describedby={props.describedBy}
        aria-activedescendant={showing && options ? `${id}-${active}` : undefined}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value)
          setActive(0)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        onPaste={(event) => {
          const text = event.clipboardData.getData('text')
          if (!onPaste || !/[,;\n\t|]/.test(text.trim())) return
          event.preventDefault()
          const { ids, unknown } = readNames(text, champions)
          onPaste(ids, unknown)
          reset()
        }}
      />
      {showing && (
        <ul className="picker-list" id={`${id}-list`} role="listbox" aria-label={label}>
          {matches.map((champion, index) => {
            const reason = blocked?.get(champion.id)
            return (
              <li
                key={champion.id}
                id={`${id}-${index}`}
                role="option"
                aria-selected={index === active}
                aria-disabled={Boolean(reason)}
                className={index === active ? 'is-active' : undefined}
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => choose(index)}
              >
                <span>{champion.label}</span>
                {reason && <small>{reason}</small>}
              </li>
            )
          })}
          {canAdd && (
            <li
              id={`${id}-${matches.length}`}
              role="option"
              aria-selected={active === matches.length}
              className={active === matches.length ? 'is-active' : undefined}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => choose(matches.length)}
            >
              <span>Add “{cleanLabel(query)}” to this plan’s champion list</span>
            </li>
          )}
          {options === 0 && (
            <li className="picker-none" role="option" aria-selected="false" aria-disabled="true">
              {alreadyHere ? `${alreadyHere.label} is already here.` : 'No champion by that name.'}
            </li>
          )}
        </ul>
      )}
      {props.children}
    </div>
  )
}

/** Chosen champions as plain names, each with its own remove button. */
export function ChampionList({ ids, names, onRemove, label, marks }: {
  ids: readonly ChampionId[]
  names: Names
  onRemove: (index: number) => void
  label: string
  marks?: ReadonlyMap<ChampionId, string>
}) {
  if (ids.length === 0) return null
  return (
    <ul className="chosen" aria-label={label}>
      {ids.map((id, index) => (
        <li key={`${id}-${index}`}>
          <span>{names.of(id)}</span>
          {marks?.get(id) && <small>{marks.get(id)}</small>}
          <button type="button" className="remove" aria-label={`Remove ${names.of(id)}`} onClick={() => onRemove(index)}>
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="M2 2l8 8M10 2l-8 8" />
            </svg>
          </button>
        </li>
      ))}
    </ul>
  )
}
