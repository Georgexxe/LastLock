# When the coach locks K’Sante

In LastLock’s Game 5 example, the coach can lock K’Sante and see the risk of facing Aurora. Opening **Compare 3 drills** used to put *Renekton into Aurora* at the top. Renekton was a valid alternative. The list had lost the coach’s choice.

## Why we missed it

The first walkthrough used Renekton. That champion happened to come first in the original list, so the problem was invisible. Replaying the same decision with K’Sante exposed it. The notes for the matchups were correct. The display order was the problem.

![The earlier board shows K’Sante locked and Renekton first](workflow/before-drills.png)

## The change in JetBrains WebStorm

The original ordering was isolated in `src/app/drillOrder.ts`. With the LastLock project open in WebStorm 2026.3.2, the helper was changed and saved in the TypeScript editor. It walks the list once, putting matchups for the locked champion first and preserving the order within both groups. A missing pick leaves the list alone. The practice screen remembers the original lock while the coach previews alternatives.

| Before the edit | Saved implementation |
| --- | --- |
| ![Original helper in WebStorm](workflow/webstorm-before.jpg) | ![Completed helper in WebStorm](workflow/webstorm-after.jpg) |

The change affects which drill a coach sees first. It gives the champion no extra weight in the draft analysis.

## How to check it

Choose **Try a sample**, lock **K’Sante** and open **Compare 3 drills**. Select **K’Sante into Aurora**. The projection rises from five to six covered pairs. Add that drill and open the practice plan. Only that matchup should be assigned, with five pairs still ready today.

![K’Sante into Aurora is now first and five pairs are ready](workflow/after-drills.png)

Two of three ordering checks failed before the edit. All three passed afterward. The browser replay also changed from Renekton first to K’Sante first. See the [recorded test output](workflow/results.txt).

WebStorm was used for the source edit. Vitest and Playwright ran separately from the command line. The example uses fictional teams and player notes.

## Reproduce in the source tree

With dependencies and Chromium installed, run these commands from the project root.

```sh
npm run build
npx vitest run tests/unit/drillOrder.test.ts
npx playwright test release.spec.ts --grep "drills follow"
```
