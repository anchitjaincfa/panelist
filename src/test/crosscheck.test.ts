/**
 * THE 22 CROSS-CHECK INVARIANTS — the primary seam detector.
 *
 * Two prior builds went green with every agent's own tests passing and still produced wrong
 * numbers, because SEAM BUGS ARE VALUE-LEVEL, NOT TYPE-LEVEL. A unit test written by the agent
 * who wrote the code shares that agent's misunderstanding. These do not: each one crosses a
 * boundary between two owners.
 *
 * HOW TO USE THIS FILE, if you are a breadth agent:
 *   - Every invariant below is `it.todo(...)` with the EXACT assertion written in the comment
 *     directly above it.
 *   - When your domain makes an invariant checkable, DELETE the `.todo` and write the assertion
 *     as stated. Do not weaken it, do not narrow the scope, and do not skip it because it is
 *     failing — a failing invariant is the whole point of the file.
 *   - Do not delete an invariant. If one is genuinely wrong, stop and report it.
 *
 * Acceptance criterion 9 requires all of these passing on main.
 */
import { describe, it } from 'vitest';

describe('I1-I5 · money and the enrollment grain', () => {
  // ASSERT: for every adjudicated line in every scenario,
  //   line.paidCents + line.patientRespCents === line.allowedCents
  // exactly, with no tolerance. The plan payment is the RESIDUAL; computing it independently
  // as rate(allowed, 8000) leaks a penny on roughly half of all lines.
  it.todo('I1 · planPaid + patientResp === allowed on every adjudicated line');

  // ASSERT: walk the whole WorldState tree; every `number` satisfies Number.isInteger(v) and
  //   !Object.is(v, -0). Do NOT grep the golden JSON for NaN/Infinity/-0 — JSON.stringify
  //   emits null/0 for those, so that check can never fire.
  it.todo('I2 · every number in state is a finite integer and never -0');

  // ASSERT: for every claim c in every scenario, c.dosDay <= state.meta.today.
  // A claim dated after today means the clock and the claim generator disagree.
  it.todo('I3 · no claim is dated after today');

  // ASSERT: for every EnrollmentSegment s with s.effectiveToExclusive !== null,
  //   s.effectiveToExclusive > s.effectiveFrom.
  // A payer term date T is stored as T + 1. A segment that ends before it starts means somebody
  // stored the inclusive date directly, which is the one-day CO-B7 error in every scenario.
  it.todo('I4 · every closed enrollment segment is a non-empty half-open interval');

  // ASSERT: for every pair (a, b) of segments with grainEquals(a.key, b.key) and a !== b,
  //   overlaps(a, b) === false.
  // Two simultaneous truths at one grain is not a state the world can be in.
  it.todo('I5 · no two segments of the same 5-tuple overlap in time');
});

describe('I6-I11 · evidence semantics', () => {
  // ASSERT: for every Evidence e,
  //   state.meta.startDay <= e.observedOn <= state.meta.today.
  // Evidence the operator has not been able to see yet must not be in `observed`.
  it.todo('I6 · every piece of evidence was observable on or before today');

  // ASSERT: for every documentary Evidence e with e.issuedOn !== null,
  //   fromIso(e.issuedOn) <= e.observedOn.
  // issuedOn MAY precede observedOn — that lag IS the roster-load story. The reverse is a bug:
  // it would mean the operator held a document before the payer wrote it.
  it.todo('I7 · issuedOn never falls after observedOn');

  // ASSERT: take a scenario with an adjudicated claim. Apply SetProviderField(primaryTin) to
  //   change the provider's CURRENT tin. Re-run the enrollment join for that claim. The joined
  //   segment must be IDENTICAL, because the claim joins on its OWN 5-tuple
  //   (renderingProviderId, payerId, productId, billingTin, serviceLocationId).
  // THIS IS THE MOST LIKELY SEAM BUG IN THE BUILD. A CO-B7 arising from a TIN or location
  // mismatch is invisible if anyone resolves the tuple from the provider record.
  it.todo('I8 · the claim-to-enrollment join uses the claim 5-tuple, never the provider record');

  // ASSERT: for every Contradiction with resolvedOn !== null, there is a corresponding
  //   ResolveContradiction event in the replay. No code path sets resolvedOn on its own.
  // Contradictions are disagreement ACROSS channels and are NEVER auto-resolved.
  it.todo('I9 · no contradiction is ever resolved without an operator event');

  // ASSERT: for every Evidence e with e.supersededBy !== null, the superseding evidence has the
  //   SAME source.channel, the SAME subject and the SAME question, and a later `ord`.
  // Supersession is same-channel. Cross-channel disagreement is a Contradiction, not a
  // supersession, and collapsing the two silently discards the operator's decision.
  it.todo('I10 · supersession is same channel, same subject, same question, strictly later');

  // ASSERT: for every hypothesis marked CONFIRMED, the confirming evidence set contains at
  //   least one item whose channel criterion is not 'never_confirming'.
  // rep_call is never_confirming: it can SUGGEST, never CONFIRM alone. Reps are wrong roughly
  // 30% of the time and that rate is published.
  it.todo('I11 · a rep call alone never confirms anything');
});

describe('I12-I15 · budget and aggregation', () => {
  // ASSERT: for every scenario, budget.actionsUsedToday <= budget.actionsPerDay at every step,
  //   and budget.actionsUsedTotal === the sum of channelActionCost over every accepted costly
  //   event in the replay.
  it.todo('I12 · the action budget is never exceeded and the total matches the replay');

  // ASSERT: take a world, place an evidence request, cancel it. budget.actionsUsedTotal is
  //   UNCHANGED by the cancellation.
  // NO REFUND on an unanswered request. A call that came back with nothing was still a call.
  it.todo('I13 · cancelling a request never refunds an action');

  // ASSERT: every aggregate money figure equals the plain integer sum of the already-rounded
  //   line-level Cents that compose it. Never sum a rate-times-base; never average and then
  //   multiply. A money mean is display-only and may not be re-multiplied by n.
  it.todo('I14 · aggregation introduces zero additional rounding');

  // ASSERT: no rendered percent string is ever parsed back into a number. Grep engine/ and
  //   view/ for Number(, parseFloat( and parseInt( applied to a value that came from
  //   format.percent. A display percent has no numeric identity.
  it.todo('I15 · a rendered percent is never fed back into a computation');
});

describe('I16-I19 · deadlines and rounding direction', () => {
  // ASSERT: for every claim, the rendered timely-filing deadline equals
  //   addDays(dosDay, payer.timelyFilingDays) exactly — the same integer both A1 and A3 use.
  it.todo('I16 · the timely-filing deadline is date of service plus the payer window');

  // ASSERT: for every denied claim, the rendered appeal deadline equals
  //   addDays(denialDay, payer.appealDays) exactly.
  it.todo('I17 · the appeal deadline is the denial date plus the payer window');

  // ASSERT: breakEvenSessions === ceilDiv(fixed - fee, ownRate - platformRate), AND
  //   (breakEvenSessions - 1) * (ownRate - platformRate) < (fixed - fee).
  // The second half is what makes the direction load-bearing: `round` would say 8 where 8
  // sessions still loses money. BREAKEVEN_ROUNDING === 'ceil'.
  it.todo('I18 · break-even rounds up, and one fewer session does not clear the fixed cost');

  // ASSERT: daysInAr === divRound(endingArCents * days, chargesCents), on integers.
  //   Never Math.round(a / b) on floats. DAYS_IN_AR_ROUNDING === 'round'.
  it.todo('I19 · days in AR rounds to nearest on an integer ratio');
});

describe('I20-I22 · coding and the headline', () => {
  // ASSERT: minutesToCpt(37) === '90832', minutesToCpt(38) === '90834',
  //   minutesToCpt(52) === '90834', minutesToCpt(53) === '90837'.
  // The AMA midpoint boundaries. An off-by-one here silently downcodes or upcodes every long
  // session in the world, and the money looks plausible either way.
  it.todo('I20 · the AMA midpoint boundaries hold exactly at 37/38 and 52/53');

  // ASSERT: crisisLines(74) === [90839 x1]; crisisLines(75) === [90839 x1, 90840 x1];
  //   crisisLines(105) === [90839 x1, 90840 x2]. And in NO case does 90840 appear without
  //   90839 — it never stands alone.
  it.todo('I21 · the crisis ladder adds 90840 only at 75 minutes, and never alone');

  // ASSERT: the own-contract rate the Independence Analyzer uses for its break-even is the
  //   SAME value the revenue ledger uses as the contracted allowed for 90837 at that grain —
  //   one source of truth, read from the same assumption key.
  // Without this the headline sentence and the ledger can disagree on the same screen, and
  // both look right. The own rate is a USER-OWNED ASSUMPTION with a Medicare-derived default,
  // rendered with the assumption marker.
  it.todo('I22 · the break-even own rate is the same number the ledger calls contracted allowed');
});
