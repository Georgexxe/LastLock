# Method

## The decision

Bans are over and both teams have picked three champions. We take our fourth, they take their last two, and we take the last pick.
We see which two champions they took before we choose. We don't see who will play them.

A coach can have a prepared answer for each lineup and still have no single pick that works for all of them. LastLock finds those
pairs before the series.

The hidden lineup is an assumption of the drill. A coach who knows where a champion will be played removes it from the other
player's list, and the engine then considers fewer lineups.

## What goes in

- The champions still available: the coach's list, without picks from earlier games by either team (Hard Fearless), this game's
  bans and this game's picks.
- For each of the five players on both teams, the champions they may be given.
- Any champion the coach has fixed to one role.
- Matchup notes: our player, our champion, their champion, the lane, and `prepared`, `unprepared` or `unknown`.
- Which lanes to check.

A missing note is unknown. The engine never fills one in from a champion's name, a pick rate or a result.

## Question one: can we still finish the draft?

For a fourth pick *C*, the possible fifth picks *F(C)* are the available champions that, with our first three and *C*, can be given
to our five players one each, respecting their lists and any fixed roles. All five champions may move. The engine searches the
assignments with backtracking, so a flexible early pick can make room for a later one.

Their pairs are every two different available champions, without *C*, that complete a lineup for them in the same way. A pair counts
once however many ways it can be arranged.

After pair *P*, our remaining fifth picks are *F(C)* without the champions in *P*. Their picks can remove a champion from us. They
can't move our players. If *F(C)* was already empty, the draft was stuck before they picked, and the app says that instead of
blaming their pair.

If *F(C)* holds three or more champions, two picks can't remove them all.

## Question two: can we commit before we know the lanes?

For each pair, the engine lists **every** assignment of their five champions, and every complete **answer** we have: one fifth pick
with one fixed assignment of our own five.

An answer is checked against each of their lineups in the chosen lanes:

- unprepared, if any chosen lane has an unprepared matchup
- unknown, if none is unprepared and at least one isn't recorded
- prepared, otherwise

A pair is covered only when **one and the same answer** is prepared against every lineup. The results are:

| Result | Meaning |
|---|---|
| Covered | One answer is prepared against every lineup. |
| Split | Every lineup has a prepared answer, and no single answer covers them all. |
| Uncovered | At least one lineup has no answer at all. |
| Fails either way | No single answer can cover them all. Unrecorded matchups decide which kind of failure it is. |
| Needs checking | A single answer might exist. It depends on matchups nobody has recorded, and the app names them. |
| No finish | Their pair took every champion that could finish our draft. |
| Already stuck | We couldn't finish the draft even before their pair. |
| Doesn't fit | Their recorded players can't field this pair. |

An empty list of lineups never counts as success. Nor does an empty list of pairs.

### Champion names aren't enough

It is tempting to collect the champions that work against each lineup and keep the names they have in common. That gives false
comfort. Suppose champion *f* works against their first lineup only if it goes top, and against the second only if it goes mid. The
name is on both lists, and no arrangement of our team works against both. LastLock compares whole arrangements. The case is in
[`tests/unit/commitment.test.ts`](../tests/unit/commitment.test.ts).

It is also not enough to look at lineups two at a time. With accepted answers {A, B}, {B, C} and {A, C}, every two lineups share an
answer and all three together don't. The app then shows all three.

### Comparing fourth picks

A fourth pick holds up when every pair it leaves them, and there must be at least one, has a covering answer of its own. The answer
may be different for each pair, because we see the pair before choosing.

Different fourth picks leave different numbers of pairs. The app gives both numbers and the pairs that fail. It doesn't turn them
into percentages or a ranking.

## Trying a matchup

The coach ticks the matchups they would consider practising. The engine changes one of them to prepared in a copy, runs the whole
analysis again, and reports which pairs become covered, which stay open and which still depend on missing notes. All options that
do equally well are listed. The coach's notes aren't changed, and the app labels this state as a preview.

## The run-through

The run-through asks the same questions in the order a draft does. It works out the pairs that are still possible after our fourth
pick and shows them one at a time. The coach locks in a last pick, and then the lanes appear.

- **Which lanes are shown.** Always the lineup that is hardest on the pick: one with an unprepared matchup if there is one, then one
  with an unrecorded matchup, and otherwise the first. This is a rule of the drill and not a guess about what a team would do. The
  app says so at the end.
- **Which pairs come up.** All of them, up to eight. A longer list is split into rounds of eight. Each round mixes pairs with a gap and
  pairs without one, in a fixed order that doesn't give away which is which. Together the rounds cover every pair.
- **What is reported.** For each pair: the pick held, or the matchup that caught it, or the matchup nobody has recorded, and whether
  another pick would have covered the pair. If none would, the app lists every single matchup that would close it once practised.
- **What isn't reported.** No score, percentage or rating of the coach. The run-through never changes the plan.

## The example

In Game 5, with Orianna fourth, there are six pairs and seven lineups. Five pairs are covered. Gragas and Aurora can go top or mid
either way round:

| Our top | Gragas top | Aurora top |
|---|---|---|
| Renekton | Practised | Unprepared |
| Ornn | Unprepared | Practised |
| K'Sante | Practised | Unprepared |

Each lineup has an answer and no row works for both. The other fourth picks:

| Our fourth | Their pairs | Covered | Open |
|---|---:|---:|---|
| Orianna | 6 | 5 | Gragas and Aurora |
| Gragas | 3 | 3 | None |
| Renekton | 3 | 1 | Gragas and Aurora, Aurora and Taliyah |
| Ornn | 6 | 4 | Gragas and Aurora, Gragas and Taliyah |
| K'Sante | 6 | 4 | Gragas and Aurora, Aurora and Taliyah |

If our mid player can't play Gragas, every remaining fourth pick leaves a gap. Practising any one of Renekton against Aurora, Ornn
against Gragas or K'Sante against Aurora closes it for Orianna.

## How it is checked

- A second solver, [`tests/reference/solver.ts`](../tests/reference/solver.ts), tries every permutation. It shares no code with the
  engine. The two are compared on 400 generated plans with fixed seeds, and on every table above.
- With three answers and two lineups there are 64 possible practice sheets. 37 have a shared answer, 12 are split and 15 leave a
  lineup uncovered. The engine is checked against all 64, and against all 729 sheets that also allow unknown matchups. Each of
  those is compared with every way of filling in its unknowns.
- The outcome and the suggested practice for every pair in a run-through are compared with the same second solver, on 30 practice
  sheets dealt from fixed seeds and every fourth pick.
- Sixteen deliberate faults were put into the engine one at a time, and ten more into the run-through, scouting and the board. The
  tests caught all twenty-six.

These counts describe constructed inputs. They say nothing about how often such drafts happen in professional games.

## Limits

- It doesn't judge champion strength, team composition, lane priority or who wins.
- It is as good as the lists and notes it is given. A champion missing from their list is a lineup that isn't checked. **Test a
  pair you don't expect** checks any two available champions, for availability only.
- Scouting counts who has played what in the files it is given. It doesn't say how likely a pick is, and the files don't say who
  played which role. The coach confirms both.
- "Practised" is the coach's word. Playing a champion in a past match doesn't make a matchup practised.
- Lanes the coach didn't choose aren't checked, and the board says so.
- It covers the closing order where they pick first: our fourth, their last two, our fifth. If we pick first, the plan can be
  entered from the other side.
- Rules are standard Hard Fearless with five bans a side. Skipped bans can be entered.
