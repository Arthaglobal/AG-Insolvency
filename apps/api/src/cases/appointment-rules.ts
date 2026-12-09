/**
 * The appointment of the insolvency professional on a case and its life (IRP → RP), individual IP
 * or IPE, and independence from stakeholders. Pure: no database.
 *
 * Sources (to be confirmed by the legal reviewer):
 * - IRP's term continues until the RP is appointed (Code s.16(5)); the CoC at its first meeting
 *   resolves to appoint the IRP as RP or to replace him (s.22(2)); pending confirmation or
 *   replacement the IRP performs the RP's functions ("deemed RP"), and reports the assignment to
 *   the IPA as an RP acting as deemed RP (IBBI FAQ, CIRP & Liquidation, Sep 2025).
 * - On demitting office (including as deemed RP) the IP files Form III within 7 days (same FAQ).
 * - The IRP's fees and costs are CIRP costs only once ratified by the CoC (IBBI orders).
 * - An IPE may itself be registered as an IP and engage its partners or directors for an
 *   assignment (IP Regulations); a partner or director cannot continue as RP if the entity or any
 *   other partner or director represents another stakeholder in the process (CIRP Regulations).
 */

export type AppointmentRole = 'IRP' | 'RP' | 'LIQUIDATOR';
export type AppointeeType = 'INDIVIDUAL' | 'IPE';
export type AppointmentStatus =
  /** In office. For an IRP: before the CoC has decided. */
  | 'IN_OFFICE'
  /** IRP whom the CoC has not yet confirmed or replaced: continues with all the RP's functions. */
  | 'DEEMED_RP'
  /** IRP confirmed as RP: this IRP record closes and an RP record opens for the same person. */
  | 'CONFIRMED_AS_RP'
  /** Replaced by order of the Adjudicating Authority: hand over, then file Form III. */
  | 'REPLACED'
  /** Ended for another reason (end of process, resignation accepted …). */
  | 'ENDED';

export const STATUS_LABEL: Record<AppointmentStatus, string> = {
  IN_OFFICE: 'In office',
  DEEMED_RP: 'Continuing as deemed RP (not yet confirmed or replaced)',
  CONFIRMED_AS_RP: 'Confirmed as RP',
  REPLACED: 'Replaced',
  ENDED: 'Ended',
};

export type Outcome = 'CONFIRMED' | 'DEEMED_PENDING' | 'REPLACED' | 'ENDED';

const NEXT: Record<AppointmentStatus, Outcome[]> = {
  IN_OFFICE: ['CONFIRMED', 'DEEMED_PENDING', 'REPLACED', 'ENDED'],
  DEEMED_RP: ['CONFIRMED', 'REPLACED', 'ENDED'],
  CONFIRMED_AS_RP: [],
  REPLACED: [],
  ENDED: [],
};

/** Problems with recording an outcome, in plain words; empty when it can be recorded. */
export function outcomeProblems(a: { role: AppointmentRole; status: AppointmentStatus }, o: { outcome: Outcome; resolutionConfirmed: boolean; orderRef: string | null; endedOn: string | null }): string[] {
  const out: string[] = [];
  if (!NEXT[a.status].includes(o.outcome)) return [`An appointment that is "${STATUS_LABEL[a.status].toLowerCase()}" cannot be marked ${o.outcome.toLowerCase().replace('_', ' ')}.`];
  if ((o.outcome === 'CONFIRMED' || o.outcome === 'DEEMED_PENDING') && a.role !== 'IRP') out.push('Only an interim resolution professional is confirmed as RP or continues as deemed RP.');
  if (o.outcome === 'CONFIRMED' && !o.resolutionConfirmed) out.push('Link the confirmed CoC decision that appoints the IRP as RP.');
  if (o.outcome === 'REPLACED' && !o.orderRef) out.push("Record the Adjudicating Authority's order that replaces the professional.");
  if ((o.outcome === 'REPLACED' || o.outcome === 'ENDED') && !o.endedOn) out.push('Record the date the professional demitted office.');
  return out;
}

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Form III is due within 7 days of demitting office (IBBI FAQ). */
export const formThreeDueOn = (endedOn: string) => addDays(endedOn, 7);

/** Hand-over list when a professional is replaced (a starting point; the RP adds to it). */
export const HANDOVER_ITEMS = [
  'Hand over books of account, records and documents of the corporate debtor to the new RP',
  'Hand over assets in custody, keys and access to premises',
  'Transfer bank account mandates and statements of the CIRP account',
  'Hand over the creditor register, claims files and verification working papers',
  'Hand over CoC minutes, notices, attendance and voting records',
  'Hand over pending applications, litigation status and correspondence',
  'Hand over logins (MCA, GST, income tax, banking) and credentials registers',
  'Place IRP fees and costs incurred before the CoC for ratification',
] as const;

/** What to do when the CoC defers confirmation: a reminder list for the deemed RP. */
export const DEEMED_RP_ITEMS = [
  'Report the assignment to the IPA as an RP acting as deemed RP',
  'Place confirmation or replacement of the IRP on the agenda of the next CoC meeting',
] as const;

/** Capacities that act for a stakeholder; someone from the professional's IPE may not hold them. */
export const STAKEHOLDER_CAPACITIES = ['FINANCIAL_CREDITOR', 'OPERATIONAL_CREDITOR', 'SUSPENDED_DIRECTOR', 'COUNSEL', 'RESOLUTION_APPLICANT'] as const;

/**
 * Independence: refuses a stakeholder capacity for anyone who belongs to the IPE of the appointed
 * professional (or the IPE appointed as IP).
 */
export function independenceProblem(grant: { userId: string; capacity: string }, ipeMemberIds: Set<string>, ipeName: string | null): string | null {
  if (!ipeName || !(STAKEHOLDER_CAPACITIES as readonly string[]).includes(grant.capacity)) return null;
  if (!ipeMemberIds.has(grant.userId)) return null;
  return `This person belongs to ${ipeName}, the insolvency professional entity of the appointed professional. Someone from that entity cannot act for a stakeholder in this process.`;
}

/** Problems with a new appointment record. */
export function appointmentProblems(a: { role: AppointmentRole; appointeeType: AppointeeType; ipRegNo: string; ipeName: string | null; ipeRegNo: string | null; orderRef: string; orderDate: string }): string[] {
  const out: string[] = [];
  if (!/^IBBI\/IPA-\d{3}\/IP-[A-Z]\d{5}\/\d{4}-\d{2}\/\d{5}$/.test(a.ipRegNo.trim())) out.push('Enter the IBBI registration number of the individual insolvency professional (e.g. IBBI/IPA-001/IP-P00000/2017-18/10000).');
  if (a.appointeeType === 'IPE') {
    if (!a.ipeName?.trim()) out.push('Enter the name of the insolvency professional entity appointed.');
    if (!a.ipeRegNo?.trim()) out.push("Enter the IPE's IBBI registration number.");
  }
  if (!a.orderRef.trim()) out.push('Enter the order that appoints the professional.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a.orderDate)) out.push('Enter the date of the order.');
  return out;
}
