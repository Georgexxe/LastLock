import { Arena } from './Arena'
import { Button } from './bits'

interface Props {
  saved: string | null
  onNew: () => void
  onExample: () => void
  onOpen: () => void
  onScout: () => void
  onResume: () => void
}

function Icon({ path }: { path: string }) {
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path}/></svg>
}

export function Start({ saved, onNew, onExample, onOpen, onScout, onResume }: Props) {
  return (
    <main className="room">
      <section className="launch">
        <h1>Draft room</h1>
        <p>Try your last pick in League of Legends. Use your practice notes to see which matchups your team still needs to work on.</p>
        {saved !== null && <Button tone="solid" className="continue" onClick={onResume}>Continue {saved ? '“' + saved + '”' : 'your last plan'}</Button>}
        <Button tone={saved === null ? 'solid' : 'line'} onClick={onNew} id="start-new"><Icon path="M5 12h14M12 5v14"/>Build a draft</Button>
        <div className="file-actions">
          <Button tone="text" aria-label="Open a plan" aria-describedby="plan-hint" onClick={onOpen}>
            <Icon path="M3 18V5a1 1 0 0 1 1-1h5l2 3h8a1 1 0 0 1 1 1v2M3 19l2-8h17l-2 8H3Z"/>
            <span>Open a plan<small id="plan-hint">Continue from a saved LastLock file.</small></span>
            <Icon path="m9 6 6 6-6 6"/>
          </Button>
          <Button tone="text" aria-label="Explore match files" aria-describedby="scout-hint" onClick={onScout}>
            <Icon path="M4 3v17h17M9 15v-5m5 5V4m5 11V8"/>
            <span>Explore match files<small id="scout-hint">See which champions each player has used.</small></span>
            <Icon path="m9 6 6 6-6 6"/>
          </Button>
        </div>
      </section>
      <button id="start-example" className="sample" type="button" onClick={onExample} aria-label="Try a sample" aria-describedby="play-title play-info">
        <Arena/>
        <span className="sample-copy">
          <strong id="play-title">Game 5</strong>
          <span id="play-info">They can swap lanes. Who will you pick for top?</span>
          <span className="play"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 1.5 14 8 3 14.5Z" fill="currentColor"/></svg>Try a sample</span>
        </span>
      </button>
    </main>
  )
}
