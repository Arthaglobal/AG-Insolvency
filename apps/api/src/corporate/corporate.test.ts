import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STATUSES } from '../project/project';
import { BUILT_IN_SECTIONS, directoryFolders, folderFor } from './corporate';

describe('case directory folders', () => {
  it("files each person's card by the capacity they act in", () => {
    expect(['IRP', 'RP', 'LIQUIDATOR', 'COORDINATOR'].map(folderFor)).toEqual(['RP_OFFICE', 'RP_OFFICE', 'RP_OFFICE', 'RP_OFFICE']);
    expect(folderFor('SUSPENDED_DIRECTOR')).toBe('DIRECTORS');
    expect(folderFor('FINANCIAL_CREDITOR')).toBe('FINANCIAL_CREDITORS');
    expect(folderFor('COUNSEL')).toBe('ADVOCATES');
    expect(folderFor('SUPPORT')).toBe('OTHERS');
  });

  it("does not show bidders other people's details, nor bidders to directors and advocates", () => {
    expect(directoryFolders('RESOLUTION_APPLICANT')).toEqual(['RP_OFFICE']);
    expect(directoryFolders('SUSPENDED_DIRECTOR')).not.toContain('RESOLUTION_APPLICANTS');
    expect(directoryFolders('COUNSEL')).not.toContain('RESOLUTION_APPLICANTS');
    expect(directoryFolders('FINANCIAL_CREDITOR')).toContain('RESOLUTION_APPLICANTS');
  });

  it('has built-in corporate sections with unique keys and order', () => {
    expect(new Set(BUILT_IN_SECTIONS.map((s) => s.key)).size).toBe(BUILT_IN_SECTIONS.length);
    expect(new Set(BUILT_IN_SECTIONS.map((s) => s.seq)).size).toBe(BUILT_IN_SECTIONS.length);
  });
});

describe('project plan file (docs/project/plan.json)', () => {
  const plan = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', '..', 'docs', 'project', 'plan.json'), 'utf8')) as { items: { key: string; status: string; rev: number; title: string }[] };

  it('loads, with unique item keys, known statuses and a revision number on every item', () => {
    expect(plan.items.length).toBeGreaterThan(0);
    expect(new Set(plan.items.map((i) => i.key)).size).toBe(plan.items.length);
    for (const i of plan.items) {
      expect(STATUSES as readonly string[], i.key).toContain(i.status);
      expect(Number.isInteger(i.rev), i.key).toBe(true);
      expect(i.title.trim(), i.key).not.toBe('');
    }
  });
});
