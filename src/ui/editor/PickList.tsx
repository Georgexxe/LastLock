import { useMemo, useState } from 'react'
import { Names, joinWords } from '../../domain/names'
import type { Champion, ChampionId, Plan } from '../../domain/types'
import { Button } from '../bits'
import { ChampionList, ChampionPicker } from '../ChampionPicker'

interface Props {
  plan: Plan
  label: string
  /** Added to the label for screen readers when several lists on the page share it. */
  context?: string
  ids: readonly ChampionId[]
  max: number
  marks?: ReadonlyMap<ChampionId, string>
  onChange: (ids: ChampionId[], added?: Champion) => void
}

/** A short list of champions with search, paste and removal. Names it can't match are shown, never dropped. */
export function PickList({ plan, label, context, ids, max, marks, onChange }: Props) {
  const names = useMemo(() => new Names(plan.champions), [plan.champions])
  const [unknown, setUnknown] = useState<string[]>([])
  const [skipped, setSkipped] = useState(0)
  const full = ids.length >= max
  const spoken = context ? `${label}, ${context}` : label
  return (
    <div className="pick-list">
      <p className="field-label">
        {label} {max <= 5 && <span className="tally">{ids.length} of {max}</span>}
      </p>
      <ChampionList ids={ids} names={names} label={spoken} marks={marks} onRemove={(index) => onChange(ids.filter((_, i) => i !== index))} />
      {!full && (
        <ChampionPicker
          label={`Add to ${spoken}`}
          hideLabel
          placeholder={ids.length ? 'Add another' : 'Type a name, or paste a list'}
          champions={plan.champions}
          chosen={ids}
          onChoose={(id) => onChange([...ids, id])}
          onAddName={(champion) => onChange([...ids, champion.id], champion)}
          onPaste={(pasted, missing) => {
            const next = [...ids, ...pasted.filter((id, i) => !ids.includes(id) && pasted.indexOf(id) === i)]
            setUnknown(missing)
            setSkipped(Math.max(0, next.length - max))
            onChange(next.slice(0, max))
          }}
        />
      )}
      {(unknown.length > 0 || skipped > 0) && (
        <div className="paste-note" role="status">
          {unknown.length > 0 && <p>Not found: {joinWords(unknown)}. Check the spelling, or type the name to add it.</p>}
          {skipped > 0 && <p>{skipped} more {skipped === 1 ? 'name' : 'names'} didn’t fit. This list holds {max}.</p>}
          <Button tone="text" onClick={() => { setUnknown([]); setSkipped(0) }}>Dismiss</Button>
        </div>
      )}
    </div>
  )
}

export const addChampion = (plan: Plan, champion?: Champion): Plan =>
  !champion || plan.champions.some((known) => known.id === champion.id) ? plan : { ...plan, champions: [...plan.champions, champion] }
