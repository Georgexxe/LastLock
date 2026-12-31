# Draft board and practice sheet

Coaches and players often share a laptop. Keep the pick, opponent and practice status legible from across the desk. Put the supporting notes beside the draft.

## Matchup states

**The plates lock, or they don't.** Every champion is a nameplate with a stepped end. Our plate and their plate are the two halves of one joint. When our player has practised the matchup, the opposing plate slides in and the two halves close. When they haven't, the plate stops short and the open space between them fills with rust.

The logo is the same joint. The swap uses the same plates. The practice preview draws the same joint with a dashed seam. Nothing else on the screen competes with it.

This makes the failure visible without colour (the space stays open), without sound and without reading.

## Draft room

Open with the coach’s own draft, saved file or match data. The only place a new visitor can load the fictional Game 5 team from the draft room is the sample. Its original map traces the two possible lanes on entry. The whole illustration and caption form one button. On smaller screens the sample follows the coach’s actions.

## Materials and type

The board is navy (#13243B) and the notes appear on white. Blue identifies the main action. A completed joint carries a written practice status on green. An unprepared matchup leaves a rust band between the two champions. The gold control swaps the opposing lineup.

Libre Franklin is served locally. Champion names scale to their available width. The headline names the player, the champion and the opponent, so the coach can read the finding without interpreting a symbol.

## Layout

The window is one board. In a rehearsal, a sheet of paper lies on its right side, full height. The board holds the draft order, the headline and the two lanes. The sheet holds the options, the evidence and the next step. The option rows become the evidence rows once a pick is made, so the coach's eye never has to find them again.

Below 960 px the sheet follows the board in one column. At 390 px the lanes keep our plate left and theirs right, so the joint still reads.

The stepped plates preserve the geometry of the wordmark. Buttons have a small corner radius, with one-pixel rules between choices.

## Motion

| Token | Time | Used for |
|---|---|---|
| `--t-press` | 140 ms | Press, hover, toggle, checkbox |
| `--t-reveal` | 200 ms | The rust fill, a status change, a panel |
| `--t-swap` | 300 ms | Opposing plates exchanging lanes |
| `--t-place` | 340 ms | A chosen champion travelling to its lane |
| `--t-sheet` | 420 ms | The sheet arriving, moving between screens |

Easing: `--ease-place` `cubic-bezier(.2,.8,.2,1)` for things that arrive, `--ease-swap` `cubic-bezier(.55,0,.2,1)` for the exchange. No overshoot, no springs.

### Motion rules

1. The opening reveals the illustration once. On the board, movements follow a choice or a change to the draft.
2. Our plate never moves during an exchange.
3. The status changes when the plate arrives, never before.
4. A new action cancels the movement in progress and starts from where the plates are.
5. With reduced motion everything is placed at once and the final state is announced once.
6. The board uses transforms, opacity and clipping. The opening map draws its two routes with an animated stroke.

## Words

Coaching language, whole sentences, sentence case. "Renekton isn't ready for Aurora." No solver words, no percentages, no praise. Every number has a noun and a total: "5 of their 6 pairs".

## Version 2

The first version showed the answer as soon as the coach chose a pick. A rehearsal should make them commit first, so the order changed
and three screens were added. The idea, the materials, the type and the motion rules stayed the same.

- **Commit, then see.** Their two champions wait below the lanes. Our pick travels to its lane and stands alone for half a second. Then
  their plates go up, one after the other, and the joint closes or stays open. The paper says nothing until they have landed.
- **The way on is on the board.** "Next pair" sits where their champions were waiting, so the eye stays on the lanes for the whole
  round.
- **The end is a list, not a score.** Each pair gets its joint and one sentence. Rust marks only the pairs that caught us.
- **The form became the board.** A plan is filled in on the plates it will be rehearsed on. One place is open at a time, and the
  headline asks for the next missing thing in a coach's words.
- **Marking matchups works like a pen.** Choose a word once, then press the matchups it fits. The one being marked is drawn on the
  board as it changes.
- **A shared champion has two stepped ends.** In scouting, a champion that two of their players use is one plate that would fit
  either of them.
- **The locked joint keeps its word.** "Practised" used to sit in an empty box. It now sits on a dark end piece that finishes the lane.
- **The first screen of a rehearsal has something to read.** The ways their pair could line up are drawn as small plates under our
  options.
- **Fourth picks are compared as strips of joints,** with the same words underneath.
- **Five narrow lanes on a small laptop.** Lists run over two lines and the player's name moves to the paper. In one line they had
  shrunk below a readable size.

## Changed while building

The direction above was fixed before the interface was built. These are the changes that came from looking at the running app.

- **The joint closes completely.** The first version left a two-pixel seam between locked plates, which read as a mistake.
- **Dark plates have a fine edge.** Without it, their stepped end was hard to see against the lane.
- **Names are drawn at whole pixels** and plates aren't kept on their own layer at rest. Both had made the names look soft.
- **The headline always has room for two lines,** and the trial bar takes the place of the draft order at the same height. The
  lanes no longer move when the words change.
- **The status word waits.** It disappears when a plate leaves and comes back once the plate has stopped.
- **A blind choice comes first.** The sample opens on two possible lineups. The notes wait for the reveal.
- **The notes say when there is more below,** with a fade and a button.
- **A new plan isn't covered in errors.** Missing entries are listed only after the coach asks to start.
- **On a phone, each status goes under its joint symbol,** and the page returns to the lanes after a choice so that the movement can
  be seen. During a drill preview, the phone keeps the assignment button in view.
- **A preview describes the outcome after practice.** The gold segment shows the possible gain. Only the blue segment reflects recorded practice.
- **The board says why a lane isn't checked.** "Checking top only" sits beside the swap button, because "Not checked" alone doesn't say
  that this was their own choice.
