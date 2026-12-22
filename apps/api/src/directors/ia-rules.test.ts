import { describe, expect, it } from 'vitest';
import { appealDates, directorAlerts, IaInput, iaProblems, iaView } from './ia-rules';

const parties = [{ id: 'rp', name: 'RP', kind: 'OTHER' }, { id: 'me', name: 'Director D', kind: 'SUSPENDED_DIRECTOR' }, { id: 'e', name: 'Director E', kind: 'SUSPENDED_DIRECTOR' }];
const ia = (over: Partial<IaInput> = {}): IaInput => ({
  id: 'p1', forum: 'NCLT', docketRaw: 'IA 12/2026', kind: 'IA', filedOn: '2026-03-01', filedByPartyId: 'rp', filedByName: null, respondentPartyIds: ['me', 'e'],
  prayer: 'Reverse the payment of Rs 45 lakh', reliefSections: ['43', '66'], status: 'PENDING', nextHearingOn: '2026-03-20', nextItemNo: '14', replyDueOn: '2026-03-15', orders: [], decidedOn: null, parentId: null, ...over,
});

describe('s.61 appeal dates', () => {
  it('gives 30 days from the order, and up to 15 more only on condonation', () => {
    expect(appealDates('2026-03-10', '2026-03-12')).toMatchObject({ lastDay: '2026-04-09', condonableTo: '2026-04-24', daysLeft: 28, state: 'OPEN' });
    expect(appealDates('2026-03-10', '2026-04-10').state).toBe('CONDONATION_ONLY');
    expect(appealDates('2026-03-10', '2026-04-25').state).toBe('TIME_PASSED');
    expect(appealDates('2026-03-10', '2026-03-12').text).toContain('legal reviewer');
  });
});

describe('IA register', () => {
  it('flags the respondents that name me', () => {
    const v = iaView(ia(), parties, 'me', '2026-03-10');
    expect(v.namesMe).toBe(true);
    expect(v.respondents).toEqual([{ id: 'me', name: 'Director D', namesMe: true }, { id: 'e', name: 'Director E', namesMe: false }]);
    expect(v.filedBy).toBe('RP');
    expect(v.avoidance).toBe(true);
    expect(iaView(ia({ respondentPartyIds: ['e'] }), parties, 'me', '2026-03-10').namesMe).toBe(false);
  });
  it('checks entries', () => {
    const ids = new Set(parties.map((p) => p.id));
    expect(iaProblems({ status: 'PENDING', respondentPartyIds: ['me'], reliefSections: ['43'] }, ids)).toEqual([]);
    expect(iaProblems({ status: 'X', respondentPartyIds: ['zz', 'me', 'me'], reliefSections: ['44'], filedOn: '2026-03-01', nextHearingOn: '2026-02-01', replyDueOn: '2026-02-01', orders: [{ on: '2026-01-01', summary: 'x' }] }, ids)).toHaveLength(7);
  });
});

describe('director alerts', () => {
  it('alerts when an IA names me, with the reply date and a hearing within 14 days', () => {
    const a = directorAlerts([iaView(ia(), parties, 'me', '2026-03-10')], '2026-03-10');
    expect(a.map((x) => x.kind).sort()).toEqual(['HEARING_SOON', 'IA_NAMES_ME', 'REPLY_DUE']);
    expect(a.find((x) => x.kind === 'REPLY_DUE')).toMatchObject({ dueOn: '2026-03-15', daysLeft: 5, urgent: true });
  });
  it('says when no reply date is recorded on an avoidance application naming me', () => {
    const a = directorAlerts([iaView(ia({ replyDueOn: null, nextHearingOn: null }), parties, 'me', '2026-03-10')], '2026-03-10');
    expect(a.find((x) => x.kind === 'REPLY_DUE')).toMatchObject({ dueOn: null, urgent: true });
    expect(a.some((x) => x.kind === 'HEARING_SOON')).toBe(false);
  });
  it('alerts on every order with its appeal date; ones naming me first', () => {
    const rows = [
      iaView(ia({ id: 'cp', docketRaw: 'CP 5/2025', kind: 'CP', respondentPartyIds: [], reliefSections: [], orders: [{ on: '2026-04-01', summary: 'Extension of 60 days.' }] }), parties, 'me', '2026-04-05'),
      iaView(ia({ status: 'ALLOWED', orders: [{ on: '2026-03-30', summary: 'Allowed.' }, { on: '2026-03-15', summary: 'Reply time extended.' }] }), parties, 'me', '2026-04-05'),
    ];
    const orders = directorAlerts(rows, '2026-04-05').filter((x) => x.kind === 'ORDER_PASSED');
    expect(orders.map((o) => `${o.proceedingId}:${o.seq}:${o.on}`)).toEqual(['p1:2:2026-03-30', 'p1:1:2026-03-15', 'cp:1:2026-04-01']);
    expect(orders[0]).toMatchObject({ dueOn: '2026-04-29', daysLeft: 24, namesMe: true });
    // A disposed application no longer asks for a reply.
    expect(directorAlerts(rows, '2026-04-05').some((x) => x.kind === 'REPLY_DUE')).toBe(false);
  });
});
