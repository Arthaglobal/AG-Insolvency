/**
 * The NCLT listing and the register of interlocutory applications (IAs), seen by a suspended
 * director (case study VRC, section 6.1, need 2): who filed each IA, against whom, the prayer, the
 * next date, the status and the orders, and alerts when an IA names the director, when an order is
 * passed (with the s.61 appeal dates) and when a reply is due. Entered by the RP's team by hand from
 * the cause list and orders; nothing is scraped from the NCLT. Pure: no database.
 *
 * TO BE CONFIRMED BY THE LEGAL REVIEWER:
 * - s.61(2): an appeal to the NCLAT within 30 days; s.61(2) proviso: the NCLAT may allow a further
 *   period of up to 15 days for sufficient cause. Counting here: the day of the order is excluded
 *   (General Clauses Act s.9), so the 30th day is the order date + 30.
 * - When time starts: V. Nagarajan v. SKS Ispat and Power Ltd (SC, 2021) held that time runs from the
 *   date the order is pronounced, not from receipt of the copy; time to obtain a certified copy may
 *   be excluded under s.12(2) of the Limitation Act if applied for in time. The app counts from the
 *   order date as recorded and does not compute the exclusion.
 * - Reply dates are those the Adjudicating Authority fixes (in the notice or the order); the app does
 *   not invent one.
 */

export const IA_STATUSES = ['PENDING', 'RESERVED', 'ALLOWED', 'PARTLY_ALLOWED', 'DISMISSED', 'WITHDRAWN', 'DISPOSED'] as const;
export type IaStatus = (typeof IA_STATUSES)[number];
export const IA_STATUS_LABEL: Record<IaStatus, string> = {
  PENDING: 'Pending', RESERVED: 'Orders reserved', ALLOWED: 'Allowed', PARTLY_ALLOWED: 'Partly allowed', DISMISSED: 'Dismissed', WITHDRAWN: 'Withdrawn', DISPOSED: 'Disposed of',
};
export const OPEN_STATUSES: readonly IaStatus[] = ['PENDING', 'RESERVED'];

/** Sections under which an application seeks relief against those who dealt with the company. */
export const RELIEF_SECTIONS = ['43', '45', '49', '50', '66'] as const;
export type ReliefSection = (typeof RELIEF_SECTIONS)[number];
export const RELIEF_LABEL: Record<ReliefSection, string> = {
  '43': 's.43 preferential transactions', '45': 's.45 undervalued transactions', '49': 's.49 transactions defrauding creditors', '50': 's.50 extortionate credit', '66': 's.66 fraudulent or wrongful trading',
};

export const APPEAL_DAYS = 30;
export const APPEAL_CONDONABLE_DAYS = 15;
export const LEGAL_REVIEW = 'To be confirmed by the legal reviewer.';

const DAY = 86_400_000;
const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
export const addDays = (iso: string, n: number) => new Date(ms(iso) + n * DAY).toISOString().slice(0, 10);
export const daysFrom = (from: string, to: string) => Math.round((ms(to) - ms(from)) / DAY);

/** The s.61 dates for an order of the Adjudicating Authority. */
export function appealDates(orderOn: string, today: string) {
  const lastDay = addDays(orderOn, APPEAL_DAYS);
  const condonableTo = addDays(orderOn, APPEAL_DAYS + APPEAL_CONDONABLE_DAYS);
  const daysLeft = daysFrom(today, lastDay);
  return {
    orderOn, lastDay, condonableTo, daysLeft,
    state: daysLeft >= 0 ? 'OPEN' as const : daysFrom(today, condonableTo) >= 0 ? 'CONDONATION_ONLY' as const : 'TIME_PASSED' as const,
    text: `Appeal to the NCLAT by ${lastDay} (30 days from the order); up to ${condonableTo} only if the NCLAT condones the delay for sufficient cause (s.61(2)). ${LEGAL_REVIEW}`,
  };
}

export interface IaOrder { on: string; summary: string; documentId?: string | null }

export interface IaInput {
  id: string;
  forum: string;
  docketRaw: string;
  kind: string;
  filedOn: string | null;
  filedByPartyId: string | null;
  filedByName: string | null;
  respondentPartyIds: string[];
  prayer: string | null;
  reliefSections: string[];
  status: string;
  nextHearingOn: string | null;
  nextItemNo: string | null;
  replyDueOn: string | null;
  orders: IaOrder[];
  decidedOn: string | null;
  parentId: string | null;
}

export interface PartyRef { id: string; name: string; kind: string }

/** Problems with an IA's register entry, in plain words. */
export function iaProblems(p: { status?: string; respondentPartyIds?: string[]; reliefSections?: string[]; filedOn?: string | null; nextHearingOn?: string | null; replyDueOn?: string | null; orders?: IaOrder[] }, partyIds: Set<string>): string[] {
  const out: string[] = [];
  if (p.status !== undefined && !(IA_STATUSES as readonly string[]).includes(p.status)) out.push('Choose the status of the application.');
  if (p.respondentPartyIds?.some((id) => !partyIds.has(id))) out.push('Each respondent must be a party on this case (add the party first).');
  if (p.respondentPartyIds && new Set(p.respondentPartyIds).size !== p.respondentPartyIds.length) out.push('A respondent is listed twice.');
  if (p.reliefSections?.some((s) => !(RELIEF_SECTIONS as readonly string[]).includes(s))) out.push('Relief sections are 43, 45, 49, 50 or 66.');
  if (p.filedOn && p.nextHearingOn && ms(p.nextHearingOn) < ms(p.filedOn)) out.push('The next hearing cannot be before the filing date.');
  if (p.filedOn && p.replyDueOn && ms(p.replyDueOn) < ms(p.filedOn)) out.push('The reply date cannot be before the filing date.');
  for (const o of p.orders ?? []) {
    if (p.filedOn && ms(o.on) < ms(p.filedOn)) out.push(`The order of ${o.on} is before the filing date.`);
  }
  return out;
}

export type AlertKind = 'IA_NAMES_ME' | 'ORDER_PASSED' | 'REPLY_DUE' | 'HEARING_SOON';

export interface DirectorAlert {
  kind: AlertKind;
  /** The proceeding; with `seq`, the acknowledgement key. */
  proceedingId: string;
  /** For an order, its position in the list (1 = first); 0 otherwise. */
  seq: number;
  on: string;
  title: string;
  text: string;
  /** The date that matters: appeal last day, reply date or hearing date. */
  dueOn: string | null;
  daysLeft: number | null;
  namesMe: boolean;
  urgent: boolean;
}

/** One row of the register as the director sees it. */
export interface IaView extends IaInput {
  statusLabel: string;
  filedBy: string | null;
  respondents: { id: string; name: string; namesMe: boolean }[];
  namesMe: boolean;
  reliefLabels: string[];
  avoidance: boolean;
  orderDates: (IaOrder & ReturnType<typeof appealDates>)[];
}

export function iaView(p: IaInput, parties: PartyRef[], myPartyId: string | null, today: string): IaView {
  const name = (id: string | null) => parties.find((x) => x.id === id)?.name ?? null;
  const respondents = p.respondentPartyIds.map((id) => ({ id, name: name(id) ?? 'a party', namesMe: id === myPartyId }));
  return {
    ...p,
    statusLabel: IA_STATUS_LABEL[p.status as IaStatus] ?? p.status,
    filedBy: name(p.filedByPartyId) ?? p.filedByName,
    respondents,
    namesMe: respondents.some((r) => r.namesMe),
    reliefLabels: p.reliefSections.map((s) => RELIEF_LABEL[s as ReliefSection] ?? `s.${s}`),
    avoidance: p.reliefSections.length > 0,
    orderDates: [...p.orders].sort((a, b) => a.on.localeCompare(b.on)).map((o) => ({ ...o, ...appealDates(o.on, today) })),
  };
}

/**
 * Alerts for one director. An IA that names them; every order on the case's proceedings with the
 * appeal dates (orders on an IA that names them first); the reply date on an avoidance or s.66
 * application that names them; and a hearing within 14 days on an IA that names them.
 */
export function directorAlerts(rows: IaView[], today: string): DirectorAlert[] {
  const out: DirectorAlert[] = [];
  for (const r of rows) {
    const label = `${r.kind} ${r.docketRaw}`;
    if (r.namesMe) {
      out.push({
        kind: 'IA_NAMES_ME', proceedingId: r.id, seq: 0, on: r.filedOn ?? today, title: `${label} names you as a respondent`,
        text: `Filed${r.filedOn ? ` on ${r.filedOn}` : ''}${r.filedBy ? ` by ${r.filedBy}` : ''}.${r.prayer ? ` Prayer: ${r.prayer}` : ''} Read it with your counsel and file a reply with documents.`,
        dueOn: r.nextHearingOn, daysLeft: r.nextHearingOn ? daysFrom(today, r.nextHearingOn) : null, namesMe: true, urgent: (OPEN_STATUSES as readonly string[]).includes(r.status),
      });
      if (r.avoidance && (OPEN_STATUSES as readonly string[]).includes(r.status)) {
        out.push(r.replyDueOn
          ? { kind: 'REPLY_DUE', proceedingId: r.id, seq: 0, on: r.filedOn ?? today, title: `Your reply in ${label} (${r.reliefLabels.join(', ')})`, text: `Reply due on ${r.replyDueOn}, as fixed by the Adjudicating Authority.`, dueOn: r.replyDueOn, daysLeft: daysFrom(today, r.replyDueOn), namesMe: true, urgent: daysFrom(today, r.replyDueOn) <= 14 }
          : { kind: 'REPLY_DUE', proceedingId: r.id, seq: 0, on: r.filedOn ?? today, title: `Your reply in ${label} (${r.reliefLabels.join(', ')})`, text: 'No reply date is recorded yet. Ask your counsel for the date in the notice or order and tell the RP\'s office so it is recorded here.', dueOn: null, daysLeft: null, namesMe: true, urgent: true });
      }
      if (r.nextHearingOn && (OPEN_STATUSES as readonly string[]).includes(r.status)) {
        const left = daysFrom(today, r.nextHearingOn);
        if (left >= 0 && left <= 14) out.push({ kind: 'HEARING_SOON', proceedingId: r.id, seq: 0, on: today, title: `${label} is listed on ${r.nextHearingOn}`, text: `${r.nextItemNo ? `Item ${r.nextItemNo} on the cause list. ` : ''}Check the cause list the day before; the listing can change.`, dueOn: r.nextHearingOn, daysLeft: left, namesMe: true, urgent: left <= 3 });
      }
    }
    r.orderDates.forEach((o, i) => {
      out.push({
        kind: 'ORDER_PASSED', proceedingId: r.id, seq: i + 1, on: o.on, title: `Order of ${o.on} in ${label}${r.namesMe ? ' (names you)' : ''}`,
        text: `${o.summary} ${o.text}`, dueOn: o.lastDay, daysLeft: o.daysLeft, namesMe: r.namesMe, urgent: r.namesMe && o.state !== 'TIME_PASSED',
      });
    });
  }
  return out.sort((a, b) => Number(b.urgent) - Number(a.urgent) || Number(b.namesMe) - Number(a.namesMe) || b.on.localeCompare(a.on));
}

/** Kind of acknowledgement mark for an alert (stored as a notice receipt). */
export const alertReceiptKind = (k: AlertKind) => `ALERT_${k}`;
