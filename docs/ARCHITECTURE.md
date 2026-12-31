# Architecture

LastLock is a static web app. Everything runs in the coach's browser.

```
files, forms ──> data ──> domain ──> engine ──> analysis worker ──> screens
                 check    plan       reasoning   newest answer only   words, plates
```

| Folder | Job | May depend on |
|---|---|---|
| `src/domain` | The plan, champion names, what is available, and checking a plan for mistakes | Nothing but `engine/types` |
| `src/engine` | The two questions, on a small `Problem` with no names, notes or example in it | `domain/types` |
| `src/data` | Reading and writing plan JSON, players CSV, matchups CSV and match history CSV | `domain` |
| `src/analysis` | Running the engine in a Web Worker and dropping late answers | `domain`, `engine` |
| `src/app` | State, edits, undo, saving in the browser, the run-through, the next question on the board, turning scouted champions into a plan, and all result wording | `domain`, `engine`, `data`, `example` |
| `src/motion` | Moving plates, View Transitions, reduced motion | Nothing |
| `src/ui` | Screens | All of the above |
| `src/example` | The Game 5 plan and the made-up match files | `domain` |

The example is an ordinary plan. It goes through the same reading, checking and analysis as a coach's own file, and nothing in the
engine or the screens refers to it by name.

## State

`src/app/state.ts` is one reducer. It holds the example and the coach's own work separately, each with its plan, its history for
undo and redo, and its view. Opening the example never touches the coach's own work. A third temporary workspace holds rehearsals that incorporate licensed match history. The previous personal workspace remains available even after a reload. Large match files are read by a dedicated worker that is terminated when the filter changes.

A trial matchup lives in the view and not in the plan. It is applied to a copy of the `Problem` just before analysis, so it can't be
saved, exported or printed as current preparation.

A run-through is part of the view too (`src/app/run.ts`). It holds the pairs, the coach's picks and how far they got, and nothing about
whether a pick was right. That is worked out again from the plan each time it is shown, so ticking a drill or adding a note can't
leave an old answer behind. Changing the draft ends the round.

`src/app/steps.ts` turns the plan's mistakes and missing parts into one question and one place on the board. The builder has no
steps or pages of its own to keep in line with the plan.

All result wording is in `src/app/language.ts`, so the board, the notes and the printed sheet use the same words.

## Analysis

The pair on the board is worked out on the page at once. The comparison of every pair and every fourth pick runs in a worker. Each
request carries a revision number. When the plan changes, the previous answer is cleared, and a reply with an older number is
dropped.

The engine keeps each champion's allowed roles as a five-bit mask and remembers what it has already worked out: fifth picks for
each fourth, lineups for each of their pairs and our arrangements for each pair of picks. Lineups that look the same in the checked
lanes are judged once and still counted in full.

Timings are in the [test report](TEST_REPORT.md).

## Motion

Plates are ordinary elements placed by layout. In a run-through, their two champions wait below the lanes and travel from there to
the lane that `run.ts` chose, after our plate has landed. When the draft changes, `src/motion/motion.ts` compares where each plate was and
where it is now, and moves it between the two with the Web Animations API, using `transform` and `opacity`. Opposing plates follow a
short arc in opposite directions when they swap. Ours has no animation at all during a swap. A new action cancels the movement and
starts from where the plates are on screen.

The first screen becomes the board with a View Transition, where the browser has them. With reduced motion everything is placed at
once.

## Files and safety

- Files are limited in size and row count and checked before they are applied. A file with an error changes nothing.
- Text from files is always shown as text.
- CSV files we write protect cells that a spreadsheet would run as a formula.
- The production page carries a Content Security Policy with `connect-src 'none'`.
- The coach's plan is saved in `localStorage`. Plans made from licensed match data are never saved, exported or printed.

## Choices

- **No server and no language model.** The answer is exact and can be explained from the coach's own notes, so there is nothing to
  send anywhere.
- **No motion or component library.** There is one signature movement, and it needs exact control of where plates start and stop.
- **Plain CSS with tokens.** `src/styles/tokens.css` defines the shared baseline. `src/styles/studio.css` applies the illustrated edition’s palette and responsive layout.
