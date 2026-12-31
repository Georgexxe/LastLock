import { useLayoutEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode, type Ref } from 'react'
import type { MatchupStatus } from '../domain/types'
import { STATUS_WORDS } from '../data/importFile'

/** The LastLock mark: two pick slots with stepped ends, closed into one joint. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 40 24" aria-hidden="true" focusable="false">
      <path className="mark-ours" d="M0 0h24v12h-8v12H0z" />
      <path className="mark-theirs" d="M40 24H18V14h8V0h14z" />
    </svg>
  )
}

/** A small drawing of the joint: closed when practised, open when not, dashed when nobody has said. */
export function Joint({ status, trial }: { status: MatchupStatus; trial?: boolean }) {
  const open = status !== 'prepared'
  return (
    <svg className={`joint joint-${status}${trial ? ' joint-trial' : ''}`} viewBox="0 0 28 14" aria-hidden="true" focusable="false">
      {status === 'unprepared' && <path className="joint-gap" d="M12 0h8v7h-3v7H8V7h4z" />}
      <path className="joint-ours" d={open ? 'M.75.75H11v6H8v6.5H.75z' : 'M.75.75H16v6h-4v6.5H.75z'} />
      <path className="joint-theirs" d={open ? 'M27.25 13.25H17V7.25h3V.75h7.25z' : 'M27.25 13.25H13.5v-5h4V.75h9.75z'} />
    </svg>
  )
}

export function Status({ status, trial }: { status: MatchupStatus; trial?: boolean }) {
  return (
    <span className={`status status-${status}`}>
      <Joint status={status} trial={trial} />
      <span>{trial ? 'If practised' : STATUS_WORDS[status]}</span>
    </span>
  )
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement>; tone?: 'solid' | 'line' | 'text'; shortcut?: string }

export function Button({ tone = 'line', shortcut, className = '', children, ...rest }: ButtonProps) {
  return (
    <button type="button" className={`button button-${tone} ${className}`} aria-keyshortcuts={shortcut} {...rest}>
      {children}
    </button>
  )
}

/** Exchange arrows, drawn at the same weight as the rules on the board. */
export function SwapGlyph() {
  return (
    <svg className="glyph" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
      <path d="M5 15V3M5 3 2 6M5 3l3 3M13 3v12M13 15l-3-3M13 15l3-3" />
    </svg>
  )
}

export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useLayoutEffect(() => {
    const dialog = ref.current!
    // Close while the dialog is mounted so the browser can restore focus.
    const trigger = document.activeElement
    if (!dialog.open) dialog.showModal()
    return () => {
      dialog.close()
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className={`dialog${wide ? ' dialog-wide' : ''}`}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => event.target === ref.current && onClose()}
    >
      <div className="dialog-body">
        <header className="dialog-head">
          <h2 id={id}>{title}</h2>
          <Button tone="text" onClick={onClose}>
            Close
          </Button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
