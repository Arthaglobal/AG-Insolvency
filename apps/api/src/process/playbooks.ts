/**
 * Sector playbooks: the first 30 days of running a corporate debtor as a going concern, by kind of
 * business. Each is a rule pack the legal/finance reviewer corrects from the practice's experience;
 * the steps join the OPERATIONS workstream of the process plan when the case's sector is set.
 *
 * DRAFT — written from general turnaround practice, to be corrected by VRC. Days are working targets
 * from the commencement date, not statutory deadlines.
 */
import type { MilestoneDef } from './process-rules';

export const SECTORS = ['MANUFACTURING', 'REAL_ESTATE', 'EPC_CONTRACTING', 'TRADING', 'SERVICES', 'HOSPITALITY', 'OTHER'] as const;
export type Sector = (typeof SECTORS)[number];
export const SECTOR_LABEL: Record<Sector, string> = {
  MANUFACTURING: 'Manufacturing', REAL_ESTATE: 'Real estate / housing projects', EPC_CONTRACTING: 'EPC and contracting', TRADING: 'Trading and distribution', SERVICES: 'Services', HOSPITALITY: 'Hospitality', OTHER: 'Other',
};

export interface Playbook { sector: Sector; version: number; status: 'DRAFT' | 'APPROVED'; steps: MilestoneDef[] }

const ops = (key: string, day: number | null, title: string, norm: string, ref = 's.20, s.25'): MilestoneDef => ({ key, workstream: 'OPERATIONS', title, ref, day, norm, owner: 'IRP/RP' });

export const MANUFACTURING_PLAYBOOK: Playbook = {
  sector: 'MANUFACTURING', version: 1, status: 'DRAFT',
  steps: [
    ops('MFG_SITE_VISIT', 2, 'Visit every plant and godown; photograph and seal stores; meet the plant head', 'Day 1–2'),
    ops('MFG_SECURITY', 3, 'Security at gates and stores; stop outward movement of goods without the RP\'s written approval', 'Day 1–3'),
    ops('MFG_POWER', 5, 'Meet the DISCOM: arrears, disconnection risk, instalment plan; confirm captive power and fuel stock', 'Day 1–5'),
    ops('MFG_RAW_MATERIAL', 7, 'Stock-take of raw material, WIP and finished goods; identify what can run with cash on hand', 'Day 3–7'),
    ops('MFG_CRITICAL_VENDORS', 7, 'List critical vendors (inputs, consumables, logistics); agree cash-and-carry or short credit as a going concern', 'Day 3–7'),
    ops('MFG_CUSTOMERS', 10, 'Call the top ten customers: confirm orders, delivery dates, payment terms; reassure in writing', 'Day 3–10'),
    ops('MFG_WORKFORCE', 7, 'Address the workforce and unions: wages during CIRP, shifts, attendance; identify key operators', 'Day 2–7'),
    ops('MFG_STATUTORY', 14, 'GST, TDS, PF/ESI, factory licence, pollution consent and fire NOC: current status; file what is due', 'Day 7–14'),
    ops('MFG_INSURANCE', 10, 'Insure plant, stock and vehicles; check policies in force and claims pending', 'Day 3–10'),
    ops('MFG_RUN_DECISION', 14, 'Decide, on the 13-week cash flow, which lines run, at what capacity, and the interim-finance need', 'Day 10–14'),
    ops('MFG_MIS', 21, 'Weekly MIS: production, yield, power units, sales, collections, headcount; the operations review', 'From day 14'),
    ops('MFG_ASSET_REGISTER', 30, 'Fixed-asset verification against the register; tag and photograph; identify encumbered and idle assets', 'Day 14–30'),
    ops('MFG_BANK_SWEEP', 7, 'Collections into the CIRP account only; stop standing instructions and auto-debits to lenders', 'Day 1–7'),
    ops('MFG_IT_ACCESS', 5, 'Take control of ERP/Tally, email domain, GST and bank logins; change passwords; preserve data', 'Day 1–5'),
  ],
};

export const PLAYBOOKS: Playbook[] = [MANUFACTURING_PLAYBOOK];
export const playbookFor = (sector: string | null | undefined) => PLAYBOOKS.find((p) => p.sector === sector) ?? null;
