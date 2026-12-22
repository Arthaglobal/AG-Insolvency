/**
 * The marketing of the company as milestones, for a suspended director (case study VRC, section 6.1,
 * need 4): Form G and each re-issue, the number of expressions of interest, the provisional and final
 * lists of prospective resolution applicants, the dates plans were due and received, and the CoC's
 * voting date. Pure: no database.
 *
 * Nothing confidential reaches the director: no fair value or liquidation value, no plan contents,
 * values or applicant names, no bid terms (reg. 35(2) of the CIRP Regulations keeps the values with
 * the CoC; plans are not shared with directors). `confidentialKeys` checks the output before it leaves.
 *
 * TO BE CONFIRMED BY THE LEGAL REVIEWER: reg. 36A(1) Form G within 60 days of commencement; reg.
 * 36A(3)-(4) at least 15 days for expressions of interest; reg. 36A(10) provisional list within 10
 * days of the last date for EOIs; reg. 36A(12) final list within 10 days of the last date for
 * objections (5 days after the provisional list, reg. 36A(11)); reg. 36B(5) at least 30 days for plans
 * from the RFRP.
 */

export const LEGAL_REVIEW = 'To be confirmed by the legal reviewer.';

export interface RoundIn {
  id: string;
  seq: number;
  formGIssuedOn: string;
  eoiLastDate: string | null;
  eoiCount: number | null;
  provisionalListOn: string | null;
  finalListOn: string | null;
  rfrpIssuedOn: string | null;
  plansDueOn: string | null;
  /** Each change of the last date for plans: [{ from, to, changedOn, reason }]. */
  plansDueHistory: { from: string | null; to: string; changedOn: string; reason: string | null }[];
  reason: string | null;
}

export interface MarketingIn {
  commencement: string | null;
  rounds: RoundIn[];
  /** Dates plans were received (no names, no values). */
  plansReceivedOn: string[];
  /** CoC votes on a resolution plan: window and whether the outcome is confirmed. */
  votes: { opensAt: string; closesAt: string; status: string; meetingSeq: number }[];
  /** Fallback when no round is recorded: the process plan's resolution steps (done dates). */
  milestones: Record<string, string | null>;
  today: string;
}

const DAY = 86_400_000;
const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const days = (a: string, b: string) => Math.round((ms(b) - ms(a)) / DAY);
const addDays = (iso: string, n: number) => new Date(ms(iso) + n * DAY).toISOString().slice(0, 10);

export interface RoundView {
  seq: number;
  label: string;
  formGIssuedOn: string;
  eoiLastDate: string | null;
  eoiCount: number | null;
  provisionalListOn: string | null;
  finalListOn: string | null;
  rfrpIssuedOn: string | null;
  plansDueOn: string | null;
  plansDueChanges: { from: string | null; to: string; changedOn: string; reason: string | null }[];
  reason: string | null;
  checks: string[];
}

export function roundChecks(r: RoundIn, commencement: string | null): string[] {
  const out: string[] = [];
  if (r.seq === 1 && commencement && days(commencement, r.formGIssuedOn) > 60) out.push(`Form G was issued on day ${days(commencement, r.formGIssuedOn)}; the regulations expect it within 60 days of commencement.`);
  if (r.eoiLastDate && days(r.formGIssuedOn, r.eoiLastDate) < 15) out.push(`Only ${days(r.formGIssuedOn, r.eoiLastDate)} days were given for expressions of interest; the regulations expect at least 15.`);
  if (r.eoiLastDate && r.provisionalListOn && days(r.eoiLastDate, r.provisionalListOn) > 10) out.push(`The provisional list came ${days(r.eoiLastDate, r.provisionalListOn)} days after the last date for EOIs; the regulations expect 10.`);
  if (r.provisionalListOn && r.finalListOn && days(addDays(r.provisionalListOn, 5), r.finalListOn) > 10) out.push(`The final list came ${days(r.provisionalListOn, r.finalListOn)} days after the provisional list; the regulations expect it within 10 days of the last date for objections (5 days after the provisional list).`);
  if (r.rfrpIssuedOn && r.plansDueOn && days(r.rfrpIssuedOn, r.plansDueOn) < 30) out.push(`Plans were due ${days(r.rfrpIssuedOn, r.plansDueOn)} days after the RFRP; the regulations expect at least 30.`);
  if (r.eoiCount === 0) out.push('No expression of interest was received.');
  return out;
}

export function marketingView(i: MarketingIn) {
  const rounds: RoundView[] = [...i.rounds].sort((a, b) => a.seq - b.seq).map((r) => ({
    seq: r.seq, label: r.seq === 1 ? 'Form G' : `Form G re-issued (${ordinal(r.seq - 1)} re-issue)`,
    formGIssuedOn: r.formGIssuedOn, eoiLastDate: r.eoiLastDate, eoiCount: r.eoiCount, provisionalListOn: r.provisionalListOn, finalListOn: r.finalListOn, rfrpIssuedOn: r.rfrpIssuedOn,
    plansDueOn: r.plansDueOn, plansDueChanges: r.plansDueHistory.filter((h) => h.from !== null && h.from !== h.to), reason: r.reason, checks: roundChecks(r, i.commencement),
  }));
  const fromPlan = rounds.length === 0 && Object.values(i.milestones).some(Boolean);
  if (fromPlan) {
    const m = i.milestones;
    rounds.push({ seq: 1, label: 'Form G (from the process plan)', formGIssuedOn: m.RES_EOI_PUBLISH ?? '', eoiLastDate: m.RES_EOI_LAST ?? null, eoiCount: null, provisionalListOn: m.RES_PROVISIONAL_LIST ?? null, finalListOn: m.RES_FINAL_LIST ?? null, rfrpIssuedOn: m.RES_RFRP ?? null, plansDueOn: m.RES_PLANS_DUE ?? null, plansDueChanges: [], reason: null, checks: [] });
  }
  const received = [...i.plansReceivedOn].sort();
  const votes = [...i.votes].sort((a, b) => a.opensAt.localeCompare(b.opensAt));
  const observations: string[] = [];
  const issued = i.rounds.length;
  if (issued > 1) observations.push(`Form G has been issued ${issued} times.`);
  const changes = rounds.reduce((n, r) => n + r.plansDueChanges.length, 0);
  if (changes) {
    const all = rounds.flatMap((r) => r.plansDueChanges);
    observations.push(`The last date for plans has moved ${changes === 1 ? 'once' : `${changes} times`}: ${all.map((c) => `${c.from} to ${c.to}`).join('; ')}.`);
  }
  const lastDue = [...rounds].reverse().find((r) => r.plansDueOn)?.plansDueOn ?? null;
  if (lastDue && days(lastDue, i.today) > 0 && received.length === 0) observations.push(`The last date for plans (${lastDue}) has passed and no plan is recorded as received.`);
  if (received.length && votes.length === 0 && i.milestones.RES_COC_VOTE == null) observations.push(`${received.length === 1 ? 'One plan has' : `${received.length} plans have`} been received; no CoC vote on a plan is recorded yet.`);
  for (const r of rounds) for (const c of r.checks) observations.push(`${r.label}: ${c}`);
  return {
    rounds, fromPlan,
    plansReceived: { count: received.length, dates: received },
    votes: votes.map((v) => ({ meetingSeq: v.meetingSeq, opensAt: v.opensAt, closesAt: v.closesAt, outcomeConfirmed: v.status === 'CONFIRMED' })),
    cocVoteOn: votes[0]?.opensAt.slice(0, 10) ?? i.milestones.RES_COC_VOTE ?? null,
    observations,
  };
}

const ordinal = (n: number) => (n === 1 ? 'first' : n === 2 ? 'second' : n === 3 ? 'third' : `${n}th`);

/** Keys that must never appear in what a director is sent about marketing (reg. 35(2); plans are confidential). */
const FORBIDDEN = /value|amount|price|bid|applicantname|applicant_name|distribution|payable|admitted|terms|valuation|deposit/i;
export function confidentialKeys(o: unknown, path = ''): string[] {
  if (Array.isArray(o)) return o.flatMap((x, i) => confidentialKeys(x, `${path}[${i}]`));
  if (o && typeof o === 'object') return Object.entries(o).flatMap(([k, v]) => [...(FORBIDDEN.test(k) ? [`${path}.${k}`] : []), ...confidentialKeys(v, `${path}.${k}`)]);
  return [];
}

/** Problems with a round entered by the team, in plain words. */
export function roundProblems(r: Partial<RoundIn>): string[] {
  const out: string[] = [];
  const order: [keyof RoundIn, string][] = [['formGIssuedOn', 'Form G'], ['eoiLastDate', 'last date for EOIs'], ['provisionalListOn', 'provisional list'], ['finalListOn', 'final list'], ['rfrpIssuedOn', 'RFRP'], ['plansDueOn', 'last date for plans']];
  let prev: [string, string] | null = null;
  for (const [k, label] of order) {
    const v = r[k] as string | null | undefined;
    if (!v) continue;
    if (prev && ms(v) < ms(prev[0])) out.push(`The ${label} (${v}) cannot be before the ${prev[1]} (${prev[0]}).`);
    prev = [v, label];
  }
  if (r.eoiCount != null && (!Number.isInteger(r.eoiCount) || r.eoiCount < 0 || r.eoiCount > 10_000)) out.push('Enter the number of EOIs received.');
  if (r.seq && r.seq > 1 && !(r.reason && r.reason.trim().length >= 5)) out.push('Say why Form G was re-issued.');
  return out;
}
