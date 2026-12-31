import { Dialog } from './bits'

const KEYS: [string, string][] = [
  ['1 to 9', 'Lock in one of our options'],
  ['Enter', 'Go on to the next pair'],
  ['S', 'Swap their lanes'],
  ['Ctrl Z', 'Undo the last change'],
  ['Ctrl Shift Z', 'Redo it'],
  ['Esc', 'Stop trying a matchup, or close a window'],
  ['?', 'Open this guide'],
]

export function Guide({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="How LastLock works" onClose={onClose} wide>
      <div className="guide">
        <section>
          <h3>What is a draft?</h3>
          <p>Before a League of Legends match, each team chooses five champions. You’re making the last choice for your team. You can see the opponents’ champions, but you may still be unsure who will face your player.</p>
          <h3>Try your first draft</h3>
          <p>Choose <b>Try a sample</b> on the home screen. Pick Renekton for Marlow. Look at the opponent in the top lane, then choose <b>Swap their lanes</b>. Your champion stays the same. The opponent changes.</p>
          <h3>Read the result</h3>
          <p><b>Practised</b> means the player has prepared for that opponent. <b>Unprepared</b> means the player needs more practice. A missing note means you still need to ask. A lane marked <b>Not checked</b> is outside this exercise.</p>
          <h3>Make a practice plan</h3>
          <p>Choose <b>Compare 3 drills</b> in the sample. A drill is one matchup to practise. Select a row to see what could improve. Add it to your plan and print a copy for practice. Update the player’s notes once they’ve tried it.</p>
          <h3>What it can’t tell you</h3>
          <p>
            It doesn’t judge champion strength or predict who wins. Every answer comes from the players, champions and matchups you
            entered. A matchup you haven’t recorded stays unknown.
          </p>
        </section>
        <section>
          <h3>Use your own team</h3>
          <p>Choose <b>Build a draft</b> to enter champions and player notes. Use <b>Open a plan</b> for a saved LastLock file, or <b>Explore match files</b> to find champions shared by two opponents.</p>
          <h3>Playing a series</h3>
          <p>
            A champion picked by either team in an earlier game is gone for both teams for the rest of the series. Bans count for one
            game. Which side of the map a team plays on is separate from who picks first, and never changes a result here.
          </p>
          <h3>Keyboard</h3>
          <dl className="keys">
            {KEYS.map(([key, what]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
          <h3>Your data</h3>
          <p>Personal plans are saved in this browser. Use Files to keep a copy. Scouting drafts from match files last until you close the tab.</p>
        </section>
      </div>
    </Dialog>
  )
}
