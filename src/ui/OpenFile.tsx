import { useEffect, useId, useRef, useState, type DragEvent } from 'react'
import { capital, plural } from '../app/language'
import { matchupsCsv, poolsCsv, previewFile, type Preview } from '../data/importFile'
import { writePlan } from '../data/parsePlan'
import { openFiles } from '../data/uploads'
import { gameNumber, teamName } from '../domain/plan'
import type { Plan } from '../domain/types'
import { errorsIn, validatePlan } from '../domain/validate'
import { game5 } from '../example/game5'
import { Button, Dialog } from './bits'
import { saveFile } from './files'

interface Props {
  /** The plan that players or matchups would be added to. Null on the start screen. */
  current: Plan | null
  /** Name of a saved plan that opening a full plan would replace. */
  replacing: string | null
  onClose: () => void
  onOpenPlan: (plan: Plan) => void
  onUpdate: (plan: Plan, label: string) => void
  /** Match files belong on the scouting screen. */
  onHistory: (files: Source[]) => void
}

interface Source {
  name: string
  text: string
}

/** Choose, paste or drop a file, read what it would change, then apply it or walk away. Nothing changes before that. */
export function OpenFile({ current, replacing, onClose, onOpenPlan, onUpdate, onHistory }: Props) {
  const [source, setSource] = useState<Source | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [problem, setProblem] = useState('')
  const [pasted, setPasted] = useState('')
  const [over, setOver] = useState(false)
  const pending = useRef(0)
  useEffect(() => () => { pending.current++ }, [])
  const input = useRef<HTMLInputElement>(null)
  const id = useId()

  const read = (next: Source, addNames = false) => {
    pending.current++
    setSource(next)
    setPreview(previewFile(next.text, current, addNames))
  }
  const take = async (files: FileList | File[] | null) => {
    const list = [...(files ?? [])]
    // Clearing the field lets the same file be chosen again after it has been fixed.
    if (input.current) input.current.value = ''
    if (list.length === 0) return
    setProblem('')
    const id = ++pending.current
    try {
      const { texts, history } = await openFiles(list)
      if (pending.current !== id) return
      if (history) onHistory(texts)
      else read(texts[0]!)
    } catch (error) {
      if (pending.current === id) setProblem(error instanceof Error && !(error instanceof DOMException) ? error.message : 'Choose the file again.')
    }
  }
  const startAgain = () => {
    pending.current++
    setSource(null)
    setPreview(null)
    setProblem('')
  }
  const drop = (event: DragEvent) => {
    event.preventDefault()
    setOver(false)
    void take(event.dataTransfer.files)
  }

  return (
    <Dialog title={current ? 'Open or add a file' : 'Open a plan'} onClose={onClose} wide>
      {!preview ? (
        <div className="open-file">
          <div
            className="drop"
            data-over={over || undefined}
            onDragOver={(event) => {
              event.preventDefault()
              setOver(true)
            }}
            onDragLeave={() => setOver(false)}
            onDrop={drop}
          >
            <label htmlFor={id}>{current ? 'Choose a plan, a player list or a matchup list' : 'Choose a plan saved from LastLock'}</label>
            <input ref={input} id={id} type="file" multiple accept=".json,.csv,application/json,text/csv" onChange={(event) => void take(event.target.files)} />
            <p>You can also drop the file here.</p>
          </div>
          {problem && <p className="warning" role="alert">{problem}</p>}
          <details className="plain">
            <summary>Paste the text instead</summary>
            <label className="visually-hidden" htmlFor={`${id}-text`}>File text</label>
            <textarea id={`${id}-text`} className="input" rows={7} value={pasted} onChange={(event) => setPasted(event.target.value)} spellCheck={false} />
            <Button disabled={!pasted.trim()} onClick={() => read({ name: 'Pasted text', text: pasted })}>Check this text</Button>
          </details>
          <details className="plain">
            <summary>Get an example to fill in</summary>
            <p>Each one opens in a spreadsheet or text editor. Replace the example rows with your own.</p>
            <div className="row wrap">
              <Button onClick={() => saveFile('lastlock-example-plan.json', writePlan(game5()), 'application/json')}>Complete plan</Button>
              <Button onClick={() => saveFile('lastlock-example-players.csv', poolsCsv(game5()), 'text/csv')}>Player list</Button>
              <Button onClick={() => saveFile('lastlock-example-matchups.csv', matchupsCsv(game5()), 'text/csv')}>Matchup list</Button>
            </div>
          </details>
        </div>
      ) : (
        <Review
          name={source!.name}
          preview={preview}
          current={current}
          replacing={replacing}
          onBack={startAgain}
          onAddNames={() => read(source!, true)}
          onApply={() => {
            if (!preview.next) return
            if (preview.kind === 'plan') onOpenPlan(preview.next)
            else onUpdate(preview.next, preview.kind === 'pools' ? 'add players from a file' : 'add matchups from a file')
          }}
        />
      )}
    </Dialog>
  )
}

function Review({ name, preview, current, replacing, onBack, onAddNames, onApply }: {
  name: string
  preview: Preview
  current: Plan | null
  replacing: string | null
  onBack: () => void
  onAddNames: () => void
  onApply: () => void
}) {
  const { problems, changes, notes, unknownNames, next, kind } = preview
  const failed = problems.length > 0
  return (
    <div className="review">
      <p className="review-name">{name}</p>
      {failed ? (
        <>
          <h3>{capital(plural(problems.length, 'thing'))} to fix before this can be used</h3>
          <p>{current ? 'Your plan hasn’t changed.' : 'Nothing has been opened.'}</p>
          <ul className="problems">
            {problems.slice(0, 30).map((entry, index) => (
              <li key={index}>
                <b>{entry.where}{entry.field && entry.field !== 'header' ? `, ${entry.field.replace(/_/g, ' ')}` : ''}</b>
                <span>{entry.message}</span>
              </li>
            ))}
          </ul>
          {problems.length > 30 && <p>And {problems.length - 30} more.</p>}
        </>
      ) : kind === 'plan' ? (
        <PlanSummary plan={next!} replacing={replacing} />
      ) : changes.length === 0 ? (
        <h3>This file matches what’s already in your plan.</h3>
      ) : (
        <>
          <h3>{capital(plural(changes.length, 'change'))} to your plan</h3>
          <div className="grid-scroll" tabIndex={0} role="group" aria-label="Changes">
            <table className="changes">
              <thead>
                <tr><th scope="col">What</th><th scope="col">Now</th><th scope="col">After</th></tr>
              </thead>
              <tbody>
                {changes.map((change, index) => (
                  <tr key={index}><th scope="row">{change.subject}</th><td>{change.before}</td><td>{change.after}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {notes.map((note) => <p key={note} className="quiet">{note}</p>)}
      <div className="row wrap review-actions">
        {!failed && (kind === 'plan' || changes.length > 0) && (
          <Button tone="solid" onClick={onApply}>{kind === 'plan' ? 'Open this plan' : 'Make these changes'}</Button>
        )}
        {failed && unknownNames.length > 0 && (
          <Button tone="line" onClick={onAddNames}>
            {unknownNames.length === 1 ? `Add “${unknownNames[0]}” to the champion list` : `Add these ${unknownNames.length} names to the champion list`}
          </Button>
        )}
        <Button tone="text" onClick={onBack}>Choose another file</Button>
      </div>
    </div>
  )
}

function PlanSummary({ plan, replacing }: { plan: Plan; replacing: string | null }) {
  const errors = errorsIn(validatePlan(plan))
  return (
    <>
      <h3>{plan.title || 'Untitled plan'}</h3>
      <p>
        {teamName(plan, 'us')} against {teamName(plan, 'them')}.{' '}
        {plan.kind === 'quick' ? 'The last picks only.' : `Game ${gameNumber(plan)} of ${plan.bestOf}.`}{' '}
        {capital(plural(plan.matchups.length, 'matchup'))} recorded.
      </p>
      {errors.length > 0 && <p>{capital(plural(errors.length, 'thing'))} still {errors.length === 1 ? 'needs' : 'need'} finishing, so it opens in the editor.</p>}
      {replacing && <p className="warning">This replaces “{replacing}”. Save it as a file first if you want to keep it.</p>}
    </>
  )
}
