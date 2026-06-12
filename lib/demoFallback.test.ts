import { describe, it, expect } from 'vitest';
import { selectFallback, HERO_DOCUMENT_NUMBER } from './demoFallback';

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
  });
});
