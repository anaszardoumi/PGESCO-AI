import { describe, it, expect } from 'vitest';
import { selectFallback, applyFallbackMetadata, HERO_DOCUMENT_NUMBER } from './demoFallback';

describe('selectFallback', () => {
  it('returns the hero result on an exact document-number match', () => {
    const r = selectFallback({ documentNumber: HERO_DOCUMENT_NUMBER, equipmentType: 'Isolated Phase Bus Duct' });
    expect(r).not.toBeNull();
    expect(r!.seniorEngineerResult.document_info.document_number).toBe(HERO_DOCUMENT_NUMBER);
    expect(r!.agentStatuses).toHaveLength(4);
  });

  it('matches by equipment type when the document number is unknown', () => {
    const r = selectFallback({ documentNumber: 'SOME-UNKNOWN-DOC', equipmentType: 'Isolated Phase Bus Duct' });
    expect(r).not.toBeNull();
    expect(r!.seniorEngineerResult.document_info.equipment_type).toBe('Isolated Phase Bus Duct');
  });

  it('returns null when neither the document number nor the equipment type is registered', () => {
    expect(selectFallback({ documentNumber: 'NOPE', equipmentType: 'Motor' })).toBeNull();
  });

  it('produces a schema-valid result with consistent totals and sequential comments', () => {
    const r = selectFallback({ documentNumber: HERO_DOCUMENT_NUMBER, equipmentType: 'Isolated Phase Bus Duct' })!;
    const sr = r.seniorEngineerResult;
    const { critical, major, minor } = sr.total_findings;
    expect(critical).toBe(sr.formal_comments.filter(c => c.severity === 'Critical').length);
    expect(major).toBe(sr.formal_comments.filter(c => c.severity === 'Major').length);
    expect(minor).toBe(sr.formal_comments.filter(c => c.severity === 'Minor').length);
    sr.formal_comments.forEach((c, i) => expect(c.comment_number).toBe(i + 1));
    expect(['1', '2', '3', '4']).toContain(sr.status_code);
    // status code must agree with severity counts (Critical=>3, else open=>2, else 1)
    const expected = critical > 0 ? '3' : (major + minor > 0 ? '2' : '1');
    expect(sr.status_code).toBe(expected);
  });

  it('groups the hero comments across multiple PGESCO sections', () => {
    const sr = selectFallback({ documentNumber: HERO_DOCUMENT_NUMBER, equipmentType: 'Isolated Phase Bus Duct' })!.seniorEngineerResult;
    const sections = new Set(sr.formal_comments.map(c => c.section).filter(Boolean));
    expect(sections.size).toBeGreaterThanOrEqual(4);
    // comments are terse one-liners, not paragraphs
    expect(sr.formal_comments.every(c => c.comment_text.length <= 200)).toBe(true);
  });

  it('mirrors the real arc: Rev 0 → Code 2, Rev 1 → Code 2 (with comparison), Rev 2 → Code 1', () => {
    const args = { documentNumber: HERO_DOCUMENT_NUMBER, equipmentType: 'Isolated Phase Bus Duct' };
    const rev0 = selectFallback({ ...args, revisionLabel: 'Rev 0' })!.seniorEngineerResult;
    const rev1 = selectFallback({ ...args, revisionLabel: 'Rev 1' })!.seniorEngineerResult;
    const rev2 = selectFallback({ ...args, revisionLabel: 'Rev 2' })!.seniorEngineerResult;
    expect(rev0.status_code).toBe('2');
    expect(rev1.status_code).toBe('2');
    expect(rev1.revision_comparison).toBeDefined();
    expect(rev2.status_code).toBe('1');
    expect(rev2.formal_comments).toHaveLength(0);
    expect(rev2.revision_comparison?.new_issues_introduced).toBe(0);
    // count falls as the vendor fixes things
    expect(rev1.formal_comments.length).toBeLessThan(rev0.formal_comments.length);
  });

  it('never rejects (the safety net is capped — no Code 3 on any revision)', () => {
    const args = { documentNumber: HERO_DOCUMENT_NUMBER, equipmentType: 'Isolated Phase Bus Duct' };
    for (const revisionLabel of ['Rev 0', 'Rev 1', 'Rev 2', 'Rev 3']) {
      const sr = selectFallback({ ...args, revisionLabel })!.seniorEngineerResult;
      expect(sr.status_code).not.toBe('3');
      expect(sr.total_findings.critical).toBe(0);
    }
  });

  it('applyFallbackMetadata overwrites document_info with the real submittal identity', () => {
    const r = selectFallback({ documentNumber: HERO_DOCUMENT_NUMBER, equipmentType: 'Isolated Phase Bus Duct', revisionLabel: 'Rev 1' })!;
    applyFallbackMetadata(r, { project: 'Libya Power Plant', contract_number: '1225114', vendor: 'ALFA', revision: 'Rev 1' });
    const di = r.seniorEngineerResult.document_info;
    expect(di.project).toBe('Libya Power Plant');
    expect(di.contract_number).toBe('1225114');
    expect(di.vendor).toBe('ALFA');
    expect(di.revision).toBe('Rev 1');
  });
});
