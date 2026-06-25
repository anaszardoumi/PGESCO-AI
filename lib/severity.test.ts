import { describe, it, expect } from 'vitest';
import { sanitizeSeniorSeverities, TOLERANCE_CLAUSE_RX, HEDGED_CRITICAL_RX } from './severity';
import { SeniorEngineerResult, FormalComment } from './types';

function sr(comments: Partial<FormalComment>[], status = '3'): SeniorEngineerResult {
  const formal_comments = comments.map((c, i) => ({
    comment_number: i + 1, category: 'Technical', severity: 'Major', location: '', comment_text: '', ...c,
  })) as FormalComment[];
  const count = (s: string) => formal_comments.filter(c => c.severity === s).length;
  return {
    document_info: { equipment_type: '', vendor: '', document_number: '', revision: '', date: '', project: '', contract_number: '' },
    executive_summary: '', agents_contributed: [], formal_comments,
    status_code: status, status_code_text: status === '3' ? 'Rejected' : '', status_code_justification: '',
    total_findings: { critical: count('Critical'), major: count('Major'), minor: count('Minor') },
  };
}

describe('TOLERANCE_CLAUSE_RX', () => {
  it('matches tolerance/variation wording', () => {
    expect(TOLERANCE_CLAUSE_RX.test('Remove the ±5% variation tolerance on guaranteed values.')).toBe(true);
    expect(TOLERANCE_CLAUSE_RX.test('state guaranteed values as firm maxima')).toBe(true);
    expect(TOLERANCE_CLAUSE_RX.test('values shall be stated as fixed commitments')).toBe(true);
  });
  it('does NOT match a genuine numeric breach', () => {
    expect(TOLERANCE_CLAUSE_RX.test('The submitted rating of 800 A is below the required 1100 A.')).toBe(false);
    expect(TOLERANCE_CLAUSE_RX.test('Conductor temperature rise 70 C exceeds the permitted 65 C.')).toBe(false);
  });
});

describe('sanitizeSeniorSeverities', () => {
  it('demotes a tolerance-clause Critical to Major and flips Code 3 → Code 2', () => {
    const result = sanitizeSeniorSeverities(sr([
      { severity: 'Critical', comment_text: 'Remove the ±5% variation tolerance; state guaranteed values as firm maxima.' },
      { severity: 'Major', comment_text: 'Provide the Main Bus Duct data.' },
    ], '3'));
    expect(result.formal_comments[0].severity).toBe('Major');
    expect(result.total_findings.critical).toBe(0);
    expect(result.status_code).toBe('2');
    expect(result.status_code_text).toBe('Revise and Resubmit');
  });

  it('leaves a genuine numeric-breach Critical (and Code 3) untouched', () => {
    const result = sanitizeSeniorSeverities(sr([
      { severity: 'Critical', comment_text: 'The submitted continuous current rating of 800 A is below the required 1100 A.' },
    ], '3'));
    expect(result.formal_comments[0].severity).toBe('Critical');
    expect(result.total_findings.critical).toBe(1);
    expect(result.status_code).toBe('3');
  });

  it('is a no-op when there are no tolerance-clause Criticals', () => {
    const input = sr([{ severity: 'Major', comment_text: 'Use the PGESCO cover sheet.' }], '2');
    const result = sanitizeSeniorSeverities(input);
    expect(result.status_code).toBe('2');
    expect(result.total_findings).toEqual({ critical: 0, major: 1, minor: 0 });
  });

  it('demotes a HEDGED/uncertain "Critical" (transposed/borrowed value) and flips Code 3 → Code 2', () => {
    // Mirrors the real Rev 0 miss: 1100 A is the aux value, main data is missing.
    const input = sr([
      { severity: 'Critical', comment_text: 'Main bus continuous current rating is stated as 1,100 A against the requirement of 13,000 A; supplier shall correct this rating or confirm whether the main and auxiliary bus data sections have been transposed.' },
      { severity: 'Major', comment_text: 'Provide the missing Main Bus Duct data.' },
    ], '3');
    input.executive_summary = 'The submittal is rejected on a Critical finding (Code 3).';
    const result = sanitizeSeniorSeverities(input);
    expect(result.formal_comments[0].severity).toBe('Major');
    expect(result.total_findings.critical).toBe(0);
    expect(result.status_code).toBe('2');
    expect(result.executive_summary).not.toMatch(/rejected/i);
    expect(result.executive_summary).not.toMatch(/Code 3/);
  });

  it('HEDGED_CRITICAL_RX matches uncertainty markers but not a definitive breach', () => {
    expect(HEDGED_CRITICAL_RX.test('confirm whether the sections are transposed')).toBe(true);
    expect(HEDGED_CRITICAL_RX.test('these appear to be the auxiliary bus ratings')).toBe(true);
    expect(HEDGED_CRITICAL_RX.test('The rating of 800 A is below the required 1100 A.')).toBe(false);
  });

  it('drops a false "use the PGESCO cover sheet" comment when the PGESCO cover IS present', () => {
    const input = sr([
      { severity: 'Major', comment_text: 'Use the PGESCO standard cover sheet; the proprietary vendor cover sheet is not acceptable.' },
      { severity: 'Major', comment_text: 'Complete the Appendix B2 guaranteed loss values.' },
      { severity: 'Minor', comment_text: 'Confirm the IP65 rating.' },
    ], '2');
    const result = sanitizeSeniorSeverities(input, { hasPgescoCover: true });
    expect(result.formal_comments).toHaveLength(2);
    expect(result.formal_comments.some(c => /cover sheet/i.test(c.comment_text))).toBe(false);
    expect(result.formal_comments.map(c => c.comment_number)).toEqual([1, 2]); // renumbered
    expect(result.total_findings).toEqual({ critical: 0, major: 1, minor: 1 });
    expect(result.status_code).toBe('2');
  });

  it('KEEPS the cover comment when the PGESCO cover is NOT present (e.g. Rev 0)', () => {
    const input = sr([
      { severity: 'Major', comment_text: 'Use the PGESCO standard cover sheet; the proprietary vendor cover sheet is not acceptable.' },
    ], '2');
    const result = sanitizeSeniorSeverities(input, { hasPgescoCover: false });
    expect(result.formal_comments).toHaveLength(1);
    expect(result.formal_comments[0].comment_text).toMatch(/cover sheet/i);
  });

  it('ADDS a cover comment when the PGESCO cover is absent and the model missed it', () => {
    const input = sr([
      { severity: 'Major', comment_text: 'Complete the Appendix B2 guaranteed loss values.' },
    ], '2');
    const result = sanitizeSeniorSeverities(input, { hasPgescoCover: false });
    expect(result.formal_comments.some(c => /pgesco.*cover/i.test(c.comment_text))).toBe(true);
    expect(result.formal_comments.map(c => c.comment_number)).toEqual([1, 2]); // renumbered
    expect(result.total_findings.major).toBe(2);
  });

  it('a clean (Code 1) submittal without the PGESCO cover is bumped to Code 2', () => {
    const input = sr([], '1');
    const result = sanitizeSeniorSeverities(input, { hasPgescoCover: false });
    expect(result.formal_comments).toHaveLength(1);
    expect(result.status_code).toBe('2');
  });
});
