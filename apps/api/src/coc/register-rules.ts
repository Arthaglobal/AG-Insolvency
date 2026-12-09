import { abs, fromScaled, parseDecimal, percentOf, SCALE, sum, toScaled } from '../common/decimal';
import { CocRulePack } from './rulepack';

/**
 * Creditor register import (PKG-001 SC-03, COC-01): read a CSV, check each line and the totals,
 * and show the result before anything is saved. Pure: no database.
 *
 * Columns (header row, any order, case-insensitive):
 *   party_ref, party_name, category, related_party, representative_email, admitted_amount, voting_share_percent, evidence_ref
 * category: FINANCIAL_CREDITOR | AUTHORISED_REPRESENTATIVE | OPERATIONAL_CREDITOR_REPRESENTATIVE | SUSPENDED_DIRECTOR | OTHER_INVITEE
 */

export const REQUIRED = ['party_ref', 'party_name', 'category', 'representative_email'] as const;
export const COLUMNS = [...REQUIRED, 'related_party', 'admitted_amount', 'voting_share_percent', 'evidence_ref'] as const;
export const CATEGORIES = ['FINANCIAL_CREDITOR', 'AUTHORISED_REPRESENTATIVE', 'OPERATIONAL_CREDITOR_REPRESENTATIVE', 'SUSPENDED_DIRECTOR', 'OTHER_INVITEE'] as const;
export type Category = (typeof CATEGORIES)[number];
/** Categories that can carry a vote. */
export const VOTING: readonly Category[] = ['FINANCIAL_CREDITOR', 'AUTHORISED_REPRESENTATIVE'];

export type Severity = 'ERROR' | 'WARNING';
export interface Issue { line: number; field: string; severity: Severity; message: string }

export interface RegisterLine {
  line: number;
  partyRef: string;
  partyName: string;
  category: Category;
  relatedParty: boolean;
  email: string;
  /** Scaled (4 decimals) rupees; null when not given. */
  admittedAmount: bigint | null;
  /** Scaled percentage; 0 for those without a vote. */
  votingShare: bigint;
  evidenceRef: string | null;
  /** Entitled to vote under the pack (financial creditor, not related where related parties may not vote, share > 0). */
  votes: boolean;
}

export interface RegisterCheck {
  lines: RegisterLine[];
  issues: Issue[];
  totals: { votingShare: string; admittedAmountVoting: string | null; voters: number; lines: number };
  /** True when there are no errors: the RP may approve this version. */
  approvable: boolean;
}

/** Minimal RFC 4180 CSV reader: quoted fields, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false; else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((x) => x.trim() !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((x) => x.trim() !== '')) rows.push(row);
  return rows;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const yes = (v: string) => /^(y|yes|true|1)$/i.test(v.trim());
const no = (v: string) => v.trim() === '' || /^(n|no|false|0)$/i.test(v.trim());

export function checkRegister(csv: string, pack: Pick<CocRulePack, 'voting' | 'rounding'>): RegisterCheck {
  const issues: Issue[] = [];
  const rows = parseCsv(csv);
  if (rows.length === 0) {
    return { lines: [], issues: [{ line: 0, field: '_', severity: 'ERROR', message: 'The file is empty.' }], totals: { votingShare: '0', admittedAmountVoting: null, voters: 0, lines: 0 }, approvable: false };
  }
  const header = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
  const idx = (c: string) => header.indexOf(c);
  for (const c of REQUIRED) if (idx(c) < 0) issues.push({ line: 1, field: c, severity: 'ERROR', message: `Column "${c}" is missing.` });
  for (const h of header) if (h && !(COLUMNS as readonly string[]).includes(h)) issues.push({ line: 1, field: h, severity: 'WARNING', message: `Column "${h}" is not used and will be ignored.` });
  if (issues.some((i) => i.severity === 'ERROR')) {
    return { lines: [], issues, totals: { votingShare: '0', admittedAmountVoting: null, voters: 0, lines: 0 }, approvable: false };
  }

  const lines: RegisterLine[] = [];
  const seenRef = new Map<string, number>();
  const seenRep = new Map<string, number>();
  rows.slice(1).forEach((r, i) => {
    const line = i + 2;
    const get = (c: string) => (idx(c) >= 0 ? (r[idx(c)] ?? '').trim() : '');
    const err = (field: string, message: string) => issues.push({ line, field, severity: 'ERROR', message });
    const warn = (field: string, message: string) => issues.push({ line, field, severity: 'WARNING', message });

    const partyRef = get('party_ref');
    const partyName = get('party_name');
    const categoryRaw = get('category').toUpperCase().replace(/\s+/g, '_');
    const email = get('representative_email').toLowerCase();
    if (!partyRef) err('party_ref', 'Party reference is empty.');
    if (!partyName) err('party_name', 'Party name is empty.');
    if (!(CATEGORIES as readonly string[]).includes(categoryRaw)) err('category', `Category "${get('category')}" is not one of ${CATEGORIES.join(', ')}.`);
    if (!EMAIL.test(email)) err('representative_email', `"${get('representative_email')}" is not a valid email.`);
    const category = categoryRaw as Category;

    const relRaw = get('related_party');
    if (!yes(relRaw) && !no(relRaw)) err('related_party', `Related party must be Y or N, not "${relRaw}".`);
    const relatedParty = yes(relRaw);

    const amtRaw = get('admitted_amount');
    const admittedAmount = amtRaw ? parseDecimal(amtRaw, 2) : null;
    if (amtRaw && admittedAmount === null) err('admitted_amount', `Admitted amount "${amtRaw}" is not a clean number (use digits, with at most 2 decimals).`);
    if (admittedAmount !== null && admittedAmount < 0n) err('admitted_amount', 'Admitted amount cannot be negative.');

    const shareRaw = get('voting_share_percent');
    let votingShare = 0n;
    if (shareRaw) {
      const v = parseDecimal(shareRaw.replace(/%$/, ''), 4);
      if (v === null) err('voting_share_percent', `Voting share "${shareRaw}" is not a clean percentage (at most 4 decimals).`);
      else if (v < 0n || v > 100n * SCALE) err('voting_share_percent', 'Voting share must be between 0 and 100.');
      else votingShare = v;
    }

    const canVote = VOTING.includes(category);
    if (!canVote && votingShare > 0n) err('voting_share_percent', `A ${category.toLowerCase().replace(/_/g, ' ')} has no vote; voting share must be 0 or empty.`);
    if (canVote && relatedParty && !pack.voting.relatedPartyVotes && votingShare > 0n) {
      err('voting_share_percent', 'A related-party financial creditor may not vote under the rule pack; its voting share must be 0.');
    }
    if (canVote && !relatedParty && votingShare === 0n) warn('voting_share_percent', 'A financial creditor with 0% voting share: it will attend without a vote.');
    if (canVote && admittedAmount === null) warn('admitted_amount', 'No admitted amount: the voting share cannot be cross-checked.');

    if (partyRef) {
      if (seenRef.has(partyRef)) err('party_ref', `Party reference "${partyRef}" is repeated (first on line ${seenRef.get(partyRef)}).`);
      else seenRef.set(partyRef, line);
    }
    const repKey = `${partyRef}|${email}`;
    if (seenRep.has(repKey)) err('representative_email', `The same representative is listed twice for "${partyRef}".`);
    else seenRep.set(repKey, line);

    const evidenceRef = get('evidence_ref') || null;
    if (canVote && votingShare > 0n && !evidenceRef) warn('evidence_ref', 'No evidence reference for a voting entry (claim verification record, authorisation).');

    lines.push({
      line, partyRef, partyName, category, relatedParty, email, admittedAmount, votingShare, evidenceRef,
      votes: canVote && votingShare > 0n && (pack.voting.relatedPartyVotes || !relatedParty),
    });
  });

  const voters = lines.filter((l) => l.votes);
  const total = sum(voters.map((l) => l.votingShare));
  const tolerance = toScaled(pack.rounding.totalTolerancePercent);
  if (voters.length === 0) issues.push({ line: 0, field: 'voting_share_percent', severity: 'ERROR', message: 'No one in the register has a vote.' });
  else if (abs(total - 100n * SCALE) > tolerance) {
    issues.push({ line: 0, field: 'voting_share_percent', severity: 'ERROR', message: `Voting shares add up to ${fromScaled(total)}%, not 100% (allowed difference ${pack.rounding.totalTolerancePercent}%).` });
  }

  // Cross-check each voter's share against its admitted amount (shares follow the financial debt owed).
  const withAmounts = voters.filter((l) => l.admittedAmount !== null);
  const amountTotal = sum(withAmounts.map((l) => l.admittedAmount!));
  if (withAmounts.length === voters.length && amountTotal > 0n) {
    for (const l of voters) {
      const expected = percentOf(l.admittedAmount!, amountTotal);
      if (abs(expected - l.votingShare) > tolerance) {
        issues.push({ line: l.line, field: 'voting_share_percent', severity: 'WARNING', message: `Voting share ${fromScaled(l.votingShare)}% differs from the share of admitted amounts (${fromScaled(expected)}%). Check the register.` });
      }
    }
  }

  return {
    lines,
    issues: issues.sort((a, b) => a.line - b.line),
    totals: { votingShare: fromScaled(total), admittedAmountVoting: withAmounts.length ? fromScaled(amountTotal) : null, voters: voters.length, lines: lines.length },
    approvable: !issues.some((i) => i.severity === 'ERROR'),
  };
}
