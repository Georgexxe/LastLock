import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import type { Analysis } from '../../analysis/protocol'
import type { Action, Tab, View } from '../../app/state'
import type { OurAnswer } from '../../engine/types'
import { stillness } from '../../motion/motion'
import type { Rehearsal } from '../Rehearse'
import { FourthTab } from './FourthTab'
import { PairsTab } from './PairsTab'
import { PairTab } from './PairTab'
import { PlayersTab } from './PlayersTab'
import { PracticeTab } from './PracticeTab'

export interface NotesProps {
  data: Rehearsal
  view: View
  analysis: Analysis | null
  dispatch: (action: Action) => void
  choose: (option: OurAnswer, from: DOMRect | null, lineup?: number) => void
}

const TABS: [Tab, string][] = [
  ['pair', 'This pair'],
  ['pairs', 'All pairs'],
  ['fourth', 'Fourth pick'],
  ['practice', 'To practise'],
  ['players', 'Players'],
]

/** The sheet of paper beside the lanes: options, evidence and what to do next. */
export function Notes(props: NotesProps) {
  const { view, dispatch } = props
  const list = useRef<HTMLDivElement>(null)
  const paper = useRef<HTMLElement>(null)
  const more = useMoreBelow(paper)
  useEffect(() => {
    const notes = paper.current
    if (!notes) return
    notes.scrollTop = 0
    if (view.tab === 'practice' && window.matchMedia('(max-width:960px)').matches) {
      const id = requestAnimationFrame(() => notes.scrollIntoView({ block: 'start', behavior: stillness() ? 'auto' : 'smooth' }))
      return () => cancelAnimationFrame(id)
    }
    return
  }, [view.tab])
  const show = (tab: Tab) => dispatch({ type: 'view', view: { tab } })
  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    event.preventDefault()
    const index = TABS.findIndex(([tab]) => tab === view.tab)
    const next = TABS[(index + step + TABS.length) % TABS.length]![0]
    show(next)
    list.current?.querySelector<HTMLButtonElement>(`#tab-${next}`)?.focus()
  }
  return (
    <section className="notes" aria-label="Practice notes" ref={paper}>
      <div className="tabs" role="tablist" aria-label="Practice notes" ref={list} onKeyDown={onKeyDown}>
        {TABS.map(([tab, label]) => (
          <button
            key={tab}
            id={`tab-${tab}`}
            type="button"
            role="tab"
            aria-selected={view.tab === tab}
            aria-controls="tab-panel"
            tabIndex={view.tab === tab ? 0 : -1}
            onClick={() => show(tab)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="panel" id="tab-panel" role="tabpanel" aria-labelledby={`tab-${view.tab}`} key={view.tab}>
        {view.tab === 'pair' && <PairTab {...props} />}
        {view.tab === 'pairs' && <PairsTab {...props} />}
        {view.tab === 'fourth' && <FourthTab {...props} />}
        {view.tab === 'practice' && <PracticeTab {...props} />}
        {view.tab === 'players' && <PlayersTab {...props} />}
      </div>
      {more && <MoreBelow paper={paper} />}
    </section>
  )
}

/** True while the paper scrolls on its own and part of it is still out of sight. */
export function useMoreBelow(ref: RefObject<HTMLElement | null>): boolean {
  const [more, setMore] = useState(false)
  useEffect(() => {
    const element = ref.current!
    const check = () => {
      const scrolls = getComputedStyle(element).overflowY === 'auto'
      setMore(scrolls && element.scrollHeight - element.clientHeight - element.scrollTop > 24)
    }
    check()
    element.addEventListener('scroll', check, { passive: true })
    const size = new ResizeObserver(check)
    size.observe(element)
    const content = new MutationObserver(check)
    content.observe(element, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] })
    return () => {
      element.removeEventListener('scroll', check)
      size.disconnect()
      content.disconnect()
    }
  }, [ref])
  return more
}

/** Says that the paper goes on, and scrolls it. */
export function MoreBelow({ paper }: { paper: RefObject<HTMLElement | null> }) {
  return (
    <div className="more-below">
      <button
        type="button"
        tabIndex={-1}
        onClick={() => paper.current?.scrollBy({ top: paper.current.clientHeight * 0.7, behavior: stillness() ? 'auto' : 'smooth' })}
      >
        More below
      </button>
    </div>
  )
}
