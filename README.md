# LastLock

LastLock helps League of Legends coaches decide what to practise before a series. Rehearse a final pick, test how it holds up when the opposing team switches lanes, and print a practice plan.

![Marlow has locked Renekton. If Aurora goes top, his practice record has a gap.](docs/images/lanes-swapped.png)

## Why the last pick matters

Marlow has played Renekton against Gragas and Ornn against Aurora. Both opponents can play top. Once the other team picks both, Marlow has to commit to one champion before he knows who he will face.

LastLock checks whether a single pick works against every legal assignment of that pair. In the sample draft, five of the six possible pairs have a practised answer. A coach can preview a drill for the sixth without changing any practice records.

The app runs in the browser. Coaches supply the players, champion pools and practice notes. LastLock uses those inputs for pre-match preparation. It does not connect to the game client or predict match outcomes.

## Quick start

Use Node.js 22.22.2 or later in the 22.x line, 24.15 or later in the 24.x line, or 26+. From the repository root, run

```sh
npm ci
npm run dev
```

Open the local address printed by Vite.

1. Choose **Try a sample** and pick **Renekton**.
2. Select **Swap their lanes**. Marlow keeps Renekton while his opponent changes.
3. Open **Compare 3 drills** and preview **Renekton against Aurora**.
4. Choose **Add to practice plan** and open the sheet. The preview covers all six pairs. The saved practice record still covers five.

To use your own team, choose **Build a draft** or open a plan from disk. The sample is optional and uses fictional records.

## Production build

```sh
npm run build
npm run preview
```

Serve the contents of `dist/` on any static host. See [deployment](docs/DEPLOYMENT.md) for configuration.

Run `npm run portable` to build a standalone `LastLock.html` that opens in Chrome without a server. Export important plans as JSON before moving the file or changing browser profiles.

## Your own files

| File | What it holds | Example |
|---|---|---|
| Plan, JSON | A complete rehearsal | [`game-5.json`](public/examples/game-5.json), [`thursday-scrim.json`](public/examples/thursday-scrim.json) |
| Players, CSV | `team,player,role,champion` | [`game-5-players.csv`](public/examples/game-5-players.csv) |
| Matchups, CSV | `role,our_champion,their_champion,status,note` | [`game-5-matchups.csv`](public/examples/game-5-matchups.csv) |

`status` is `prepared`, `unprepared` or `unknown`. A matchup that isn't listed counts as unknown. Every file is checked and shown
to you before it changes anything. The plan format is described by a [JSON Schema](public/schema/lastlock-plan-v2.schema.json).

**Explore match files** reads `games.csv` and `rosters.csv` from the GRID starter dataset. Those files are read on
your device, never saved or exported, and are not part of this repository. To see how it works without them, choose **Explore a sample team**, or open [`made-up-games.csv`](public/examples/made-up-games.csv) and
[`made-up-rosters.csv`](public/examples/made-up-rosters.csv).

### Import limits and privacy

Open one plan or update of up to 1 MB, or select both match files together, each up to 32 MiB. Large match imports run in
a dedicated worker. A personal plan stays saved when match files are added. The resulting rehearsal lives in this tab.
Return to the saved rehearsal to recover the original. Filtering every participation status out excludes all games.
Check the source's status meanings before relying on totals.

## Tests and benchmarks

```sh
npm run typecheck
npm test
npx playwright install chromium
npm run test:browser
npm run bench
```

`npm run check` runs the type check, the tests, the build and the browser tests in one go. The results we recorded, including what
was not tested, are in the [test report](docs/TEST_REPORT.md).

If Playwright can't download its browser, set `LASTLOCK_CHROMIUM` to the path of another Chromium and, if needed,
`LASTLOCK_CHROMIUM_ARGS` to a JSON list of arguments. The app itself needs no environment variables.

## Engineering notes

- [Method](docs/METHODOLOGY.md): coverage rules and worked examples
- [Architecture](docs/ARCHITECTURE.md): the parts and what each may depend on
- [Design](docs/DESIGN.md): the plates, the type, the colours and the motion
- [Keeping the coach’s pick first](docs/JETBRAINS_WORKFLOW.md) documents the WebStorm fix and its regression tests
- [Proposed study](docs/VALIDATION_STUDY.md): how we would find out whether it helps a coach

## Privacy

There is no account, server or tracking. The production page's security policy blocks all network requests from the app's code.
Your own plan is kept in this browser so that you can come back to it, and in the files you save.

## License and notices

The code is under the [MIT License](LICENSE). Fonts and libraries keep their own licenses, listed in
[Third-party notices](THIRD_PARTY_NOTICES.md). The teams, players and practice notes in the examples are made up.

LastLock isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in
producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of
Riot Games, Inc.
