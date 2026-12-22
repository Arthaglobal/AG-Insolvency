/**
 * A suspended director's own record in the case (case study VRC, section 6.1, need 5): tenure, the
 * hand-over register with the RP's acknowledgements, written answers to the RP's queries, and the
 * look-back windows of the avoidance provisions computed against the insolvency commencement date
 * (ICD) and the director's tenure. Pure: no database. Every date is computed here.
 *
 * TO BE CONFIRMED BY THE LEGAL REVIEWER:
 * - s.43(4): a preference is avoidable if given to a related party within two years before the ICD,
 *   or to anyone else within one year.
 * - s.46(1): an undervalued transaction within two years before the ICD (related party) or one year
 *   (others).
 * - s.50: an extortionate credit transaction within two years before the ICD.
 * - s.49 (transactions defrauding creditors) and s.66 (fraudulent and wrongful trading): no fixed
 *   look-back period in the Code.
 * - A director of the corporate debtor is its related party (s.5(24)(a)); transactions with the
 *   director, or for their benefit, fall in the two-year windows.
 * - Counting: "within N years preceding the ICD" is taken as from the same calendar date N years
 *   before the ICD to the day before the ICD (VRC: ICD 25.08.2025, related-party window from
 *   25.08.2023).
 */

export const LEGAL_REVIEW = 'To be confirmed by the legal reviewer.';

const DAY = 86_400_000;
const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const isoOf = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => isoOf(ms(iso) + n * DAY);
/** The same calendar date N years earlier (29 February falls back to 28 February). */
export function yearsBefore(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const target = new Date(Date.UTC(y - n, m - 1, d));
  if (target.getUTCMonth() !== m - 1) return isoOf(Date.UTC(y - n, m - 1, 28));
  return isoOf(target.getTime());
}

export interface Span { from: string; to: string }
const overlap = (a: Span, b: Span): Span | null => {
  const from = ms(a.from) > ms(b.from) ? a.from : b.from;
  const to = ms(a.to) < ms(b.to) ? a.to : b.to;
  return ms(from) <= ms(to) ? { from, to } : null;
};

export interface LookbackWindow {
  section: '43' | '45' | '49' | '50' | '66';
  title: string;
  ref: string;
  /** Window for transactions with others (null: none, or no fixed window). */
  others: Span | null;
  /** Window for transactions with related parties, including the director. */
  related: Span | null;
  noFixedWindow: boolean;
  /** The part of the director's tenure inside the related-party window (or the whole tenure before the ICD when there is no fixed window). */
  tenureInside: Span | null;
  text: string;
}

const DEFS: { section: LookbackWindow['section']; title: string; ref: string; others: number | null; related: number | null }[] = [
  { section: '43', title: 'Preferential transactions', ref: 's.43(4)', others: 1, related: 2 },
  { section: '45', title: 'Undervalued transactions', ref: 's.45, s.46(1)', others: 1, related: 2 },
  { section: '50', title: 'Extortionate credit transactions', ref: 's.50', others: 2, related: 2 },
  { section: '49', title: 'Transactions defrauding creditors', ref: 's.49', others: null, related: null },
  { section: '66', title: 'Fraudulent or wrongful trading', ref: 's.66', others: null, related: null },
];

export function lookbackWindows(icd: string, tenure: { from: string; to: string | null } | null): LookbackWindow[] {
  const end = addDays(icd, -1);
  const served: Span | null = tenure ? { from: tenure.from, to: tenure.to && ms(tenure.to) < ms(end) ? tenure.to : end } : null;
  const servedBefore = served && ms(served.from) <= ms(served.to) ? served : null;
  return DEFS.map((d) => {
    const others = d.others ? { from: yearsBefore(icd, d.others), to: end } : null;
    const related = d.related ? { from: yearsBefore(icd, d.related), to: end } : null;
    const noFixed = d.others === null;
    const inside = servedBefore ? (related ? overlap(related, servedBefore) : servedBefore) : null;
    let text: string;
    if (noFixed) text = `No fixed look-back period: a transaction of any date can be questioned.${servedBefore ? ` All of your tenure before the ICD (${servedBefore.from} to ${servedBefore.to}) is open to it.` : ''}`;
    else {
      text = `With related parties (including you): ${related!.from} to ${related!.to}.${d.others !== d.related ? ` With others: ${others!.from} to ${others!.to}.` : ''}`;
      if (servedBefore) text += inside ? ` Your tenure inside the related-party window: ${inside.from} to ${inside.to}${inside.from === servedBefore.from && inside.to === servedBefore.to ? ' (all of it)' : ''}.` : ' None of your tenure falls inside this window.';
    }
    return { section: d.section, title: d.title, ref: d.ref, others, related, noFixedWindow: noFixed, tenureInside: inside, text: `${text} ${LEGAL_REVIEW}` };
  });
}

const KIND_SECTION: Record<string, LookbackWindow['section']> = { PREFERENTIAL: '43', UNDERVALUED: '45', EXTORTIONATE: '50', FRAUDULENT: '66' };

/** Whether a transaction that concerns the director falls inside its window, in plain words. */
export function transactionWindow(t: { kind: string; relatedParty: boolean; transactionOn: string | null }, windows: LookbackWindow[]): { inside: boolean | null; text: string } {
  const w = windows.find((x) => x.section === KIND_SECTION[t.kind]);
  if (!w) return { inside: null, text: 'Kind not recognised.' };
  if (!t.transactionOn) return { inside: null, text: 'The date of the transaction is not recorded.' };
  if (w.noFixedWindow) return { inside: true, text: `${w.ref} has no fixed look-back period.` };
  const span = t.relatedParty ? w.related! : w.others!;
  const inside = ms(span.from) <= ms(t.transactionOn) && ms(t.transactionOn) <= ms(span.to);
  return { inside, text: inside ? `Inside the ${w.ref} window for ${t.relatedParty ? 'related parties' : 'others'} (${span.from} to ${span.to}).` : `Outside the ${w.ref} window for ${t.relatedParty ? 'related parties' : 'others'} (${span.from} to ${span.to}); it could still be questioned under s.49 or s.66, which have no fixed window.` };
}

export function tenureProblems(t: { from: string; to: string | null }, icd: string | null): string[] {
  const out: string[] = [];
  if (t.to && ms(t.to) < ms(t.from)) out.push('The end of your tenure cannot be before its start.');
  if (icd && ms(t.from) > ms(icd)) out.push('The tenure starts after the insolvency commencement date. Check the dates.');
  return out;
}

export function handoverProblems(h: { item: string; handedOverOn: string | null; notHandedReason: string | null }): string[] {
  const out: string[] = [];
  if (h.item.trim().length < 2) out.push('Name the item (books of account, bank statements, keys, mail …).');
  if (!h.handedOverOn && !(h.notHandedReason && h.notHandedReason.trim().length >= 5)) out.push('Give the date it was handed over, or say why it was not.');
  if (h.handedOverOn && h.notHandedReason) out.push('Give either the hand-over date or the reason it was not handed over, not both.');
  return out;
}

export type HandoverState = 'ACKNOWLEDGED' | 'AWAITING_ACK' | 'NOT_HANDED_OVER';
export function handoverState(h: { handedOverOn: string | null; rpAcknowledgedOn: string | null }): HandoverState {
  if (!h.handedOverOn) return 'NOT_HANDED_OVER';
  return h.rpAcknowledgedOn ? 'ACKNOWLEDGED' : 'AWAITING_ACK';
}

/** Applications filed on avoidance transactions concerning the director that are not in the IA register (so no reply date can be tracked). */
export function unregisteredApplications(transactions: { id: string; kind: string; status: string; applicationRef: string | null; applicationOn: string | null }[], dockets: string[]): { transactionId: string; text: string }[] {
  const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const have = new Set(dockets.map(norm));
  return transactions
    .filter((t) => (t.status === 'APPLICATION_FILED' || t.status === 'ORDERED') && !(t.applicationRef && have.has(norm(t.applicationRef))))
    .map((t) => ({ transactionId: t.id, text: `An application${t.applicationRef ? ` (${t.applicationRef})` : ''}${t.applicationOn ? ` filed on ${t.applicationOn}` : ''} concerns you but is not in the IA register, so no reply date is tracked. Ask the RP's office to record it.` }));
}
