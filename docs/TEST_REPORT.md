# LastLock 1.2 verification

This release was checked on Windows with Node 24 and Google Chrome. All names and match records were synthetic.

## Release verification

The source was copied into an empty project directory. An offline install from the local npm cache completed. The production build and TypeScript check passed. Vitest ran 216 tests across 13 files with two workers and default isolation. All passed.

Two Playwright tests ran against the production build in Chrome. The first followed a failed pick through to the printable practice plan. The second confirmed that the selected champion led the recommendations and the plan kept five confirmed pairs after adding a drill. Both passed. This pass covered those two scenarios only.

## Draft room review

The draft room, animated lane map, sample decision, matchup explanations and practice plan were checked locally in Chrome. The app starts empty. The sample is optional.

The production build, TypeScript check and 24 import tests passed. Three of five focused browser tests passed on the first run. A keyboard test still expected the earlier completion message, and the map grid extended beyond its clipped illustration. After updating the expected message and fitting the grid to the illustration, both checks passed again. The five checks covered an empty start, keyboard drafting and reload, a 360 × 800 layout, revealing lanes only after choosing, and adding a drill to the printable plan.

The offline walkthrough included Escape and focus return, a second visit to the draft builder, switching opponents, adding a practice drill, and viewing sample match history. The sample plan printed to a single A4 page. Phone sizes were emulated in Chrome. No participant study or physical phone test was performed.

## Previous customer walkthrough

The new start screen explains the last pick and what the practice notes are used for. A first visit starts with no plan. **Try a sample** opens a fictional draft. **Build a draft** starts from scratch.

Type checking and the production build passed. Eight of ten targeted Chrome checks passed on the first pass. The checks for an unrelated plan and the two-step example exposed a wording mismatch across views. After aligning the wording, both passed. Follow-up checks also passed for choosing before the reveal, making a practice plan and using the phone menu. Eleven distinct browser checks passed across these runs.

The updated portable build was checked in Chrome at 320, 360, 390, 768, 1280 and 1920 pixels. No horizontal overflow was observed. The phone walkthrough included comparing drills, previewing one and opening the practice plan. The example with one assigned drill printed to one A4 page.

The checks below were run earlier in the 1.2 release cycle. The full unit suite was not repeated for the wording update.

## Earlier release checks

- Strict TypeScript checks, the Vite production build and offline packaging passed.
- All 216 Vitest cases passed across 13 files, including the independent 30-sheet comparison. Vitest used one thread worker with isolation disabled.
- Ten of eleven targeted Playwright checks passed on the initial candidate, including both automated accessibility scans, keyboard navigation, printing and the K’Sante replay. The new scouting disclosure measured 39.6 pixels. After increasing its minimum height to 44 pixels, all three final checks passed for touch targets, large-file filter recovery and the phone menu. The offline build differed only in that CSS rule.
- A separate Chrome walkthrough checked the landing page at 320, 360, 390, 768, 1280 and 1920 pixels. There was no horizontal overflow. At 390 pixels, Escape returned focus to More and the drill action stayed in view after a preview.
- With network access disabled, the portable file opened from disk, rendered the illustration and previewed six covered pairs. It produced a scrim assignment and processed a large two-file scouting example with 12 finished games. The offline case study loaded its screenshots at 390 and 1280 pixels.
- The sample sheet with one assignment printed to a single A4 page. Longer notes and the optional complete list can add pages.

## Regressions

The original board put Renekton first after locking K’Sante. Two ordering tests caught the problem. See the [WebStorm case study](JETBRAINS_WORKFLOW.md). The selected champion now leads the list without changing the confirmed record. A keyboard check also caught focus loss after dismissing the phone menu. The dialog now restores focus while it is still mounted.

Clearing both participation statuses temporarily removes every match from the scouting example. The screen now explains which filter to change. Selecting only played restored 11 games. The filter counts were 12, 11, 0 and 11.

The independent comparison across 30 practice sheets reached its original 60-second time limit on this machine. Its limit is now 180 seconds. Every combination is still checked. The comparison now requires the entire expected set of repairs and rejects duplicates.

## Scope

The browser checks were targeted. The full browser suite was not rerun on 1.2. Existing dependencies were reused. Uploads used Playwright’s file chooser or file input. No licensed match files, real coaching study, hosted deployment or native Windows file picker were tested.

## Archive

### LastLock 1.1 verification

The release was checked on Windows with Node 24.24 and headless Google Chrome. The production app was served from a local HTTP origin. The separate portable file ran directly from disk with network access disabled.

### Release checks

- Strict TypeScript checking and Vite production build passed.
- All 213 Vitest cases passed across 12 files. Command used the threads pool with one worker and isolation disabled.
- The complete 64-case browser run passed 62 cases. It caught a keyboard focus regression and Chrome refetching the site icon during scouting. Both were fixed. All six targeted tests passed on the rebuilt version, including the two earlier failures, both new browser regressions, the paper output and the drill trial. No second full 64-case run was performed. The first run included both automated accessibility scans, keyboard navigation, phone and desktop layouts, and animation checks.
- The portable file showed the illustration, a live five-to-six pair preview, a sheet with the original five recorded and a synthetic scouting file large enough to use the history worker. Chrome reported no errors on this path.
- The default A4 sheet with one drill produced one page. The optional full list of pairs and longer notes can use more pages.

### Independent checks

- Enumerated all 64 fully known and 729 partially observed three-by-two matchup tables. No verdict mismatches.
- Compared 48 legal pair and final-pick combinations across two player-pool configurations. No mismatches.
- The original scouting fixture contained 12 complete games across two participation statuses. Excluding the benched row left 11. Excluding both statuses left zero. Selecting played again restored 11.
- A personal Game 5 draft survived adding licensed-format history and reloading. No player records moved to the substitute. A new record for the same lane and champions validated through CSV and manual confirmation. The regression suite also covers conflicting duplicate records, undo and a JSON round trip.
- At 1280 × 720, both home plates retained their x and y positions through the opposing swap. The practice note moved from Renekton against Aurora to Renekton against Gragas. The trial remained separate from confirmed practice.

### Scope

The dependency tree was reused from the clean audit install. Only package metadata and scripts changed in the manifest. The release was not installed again from an empty cache. The Windows file window was driven via Playwright’s chooser interface. No live competition service or real GRID data was used. These checks do not measure whether an experienced drafter improves with practice.
