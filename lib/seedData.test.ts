import { describe, it, expect } from 'vitest';
import { makeReviewResult, makeSubmittal, buildDemoProjects } from './seedData';
import { submittalStatusCode } from './equipment';

describe('makeReviewResult', () => {
  it('builds a schema-valid result with consistent totals', () => {
    const r = makeReviewResult({
      statusCode: '2',
      equipmentType: 'Power Transformer',
      vendor: 'Hyundai Electric',
      documentNumber: 'X-1',
      revisionLabel: 'Rev 0',
      projectName: 'Demo',
      contractNumber: 'C1',
      comments: [
        { category: 'Technical', severity: 'Major', location: 'Sheet 2', comment_text: 'x', action_required: 'y' },
        { category: 'Procedural', severity: 'Minor', location: 'Cover', comment_text: 'a', action_required: 'b' },
      ],
    });
    const sr = r.seniorEngineerResult;
    expect(sr.status_code).toBe('2');
    expect(sr.status_code_text).toBe('Revise and Resubmit');
    expect(sr.formal_comments).toHaveLength(2);
    expect(sr.formal_comments[0].comment_number).toBe(1);
    expect(sr.formal_comments[1].comment_number).toBe(2);
    expect(sr.total_findings).toEqual({ critical: 0, major: 1, minor: 1 });
    expect(r.agentStatuses).toHaveLength(4);
  });

  it('attaches per-agent reports (findings routed by category) and senior meta', () => {
    const r = makeReviewResult({
      statusCode: '2', equipmentType: 'Switchgear', vendor: 'Siemens',
      documentNumber: 'X-2', revisionLabel: 'Rev 0', projectName: 'Demo', contractNumber: 'C1',
      comments: [
        { category: 'Procedural', severity: 'Major', location: 'Cover', comment_text: 'c', action_required: 'a' },
        { category: 'Technical', severity: 'Minor', location: 'Sheet 1', comment_text: 'd', action_required: 'b' },
      ],
    });
    expect(r.agentReports).toHaveLength(4);
    const byName = (n: string) => r.agentReports!.find(a => a.name === n)!;
    expect(byName('PGESCO Knowledge Agent').findings).toHaveLength(1);   // the Procedural comment
    expect(byName('Standards Agent').findings).toHaveLength(1);          // the Technical comment
    expect(byName('Specification Compliance Agent').findings).toHaveLength(0);
    expect(r.agentReports!.every(a => typeof a.durationMs === 'number' && a.durationMs! > 0)).toBe(true);
    expect(r.seniorMeta?.durationMs).toBeGreaterThan(0);
    expect(r.seniorMeta?.tokensIn).toBeGreaterThan(0);
  });
});

describe('makeSubmittal', () => {
  it('orders revisions and derives latest status from the last revision', () => {
    const s = makeSubmittal({
      idSeed: 'sg1', documentNumber: 'D-100', equipmentType: 'Switchgear',
      discipline: 'Electrical', vendor: 'Siemens', responsibleEngineer: 'M. Hassan',
      projectName: 'Demo', contractNumber: 'C1', revisionStatuses: ['2', '1'],
    });
    expect(s.revisions).toHaveLength(2);
    expect(s.revisions[0].revisionLabel).toBe('Rev 0');
    expect(s.revisions[1].revisionLabel).toBe('Rev 1');
    expect(s.revisions[1].result.seniorEngineerResult.status_code).toBe('1');
    expect(s.specFile).toBeDefined();
  });

  it('creates a pending submittal with no revisions when revisionStatuses is empty', () => {
    const s = makeSubmittal({
      idSeed: 'c1', documentNumber: 'D-200', equipmentType: 'Power Cable',
      discipline: 'Electrical', vendor: 'Nexans', responsibleEngineer: 'A. Said',
      projectName: 'Demo', contractNumber: 'C1', revisionStatuses: [],
    });
    expect(s.revisions).toHaveLength(0);
  });
});

describe('buildDemoProjects', () => {
  const projects = buildDemoProjects();

  it('produces multiple projects and many machines', () => {
    expect(projects.length).toBeGreaterThanOrEqual(3);
    const machines = projects.flatMap(p => p.submittals);
    expect(machines.length).toBeGreaterThanOrEqual(15);
  });

  it('includes many distinct vendors (not one contractor)', () => {
    const vendors = new Set(projects.flatMap(p => p.submittals).map(s => s.vendor));
    expect(vendors.size).toBeGreaterThanOrEqual(6);
  });

  it('contains one hero machine with a full Rev 0->1->2 arc ending at Code 1', () => {
    const hero = projects.flatMap(p => p.submittals).find(s => s.revisions.length >= 3);
    expect(hero).toBeDefined();
    expect(submittalStatusCode(hero!)).toBe('1');
    const last = hero!.revisions[hero!.revisions.length - 1];
    expect(last.result.seniorEngineerResult.revision_comparison).toBeDefined();
  });

  it('every revision has a valid status code (1-4)', () => {
    for (const p of projects)
      for (const s of p.submittals)
        for (const r of s.revisions)
          expect(['1', '2', '3', '4']).toContain(r.result.seniorEngineerResult.status_code);
  });

  // Guards the on-screen status rule: Critical => Code 3; else any open comment =>
  // Code 2; else Code 1. (A Code 3 with zero Critical findings previously slipped
  // through and rendered a self-contradictory justification.)
  it('every revision status code is consistent with its severity counts', () => {
    for (const p of projects)
      for (const s of p.submittals)
        for (const r of s.revisions) {
          const sr = r.result.seniorEngineerResult;
          if (sr.status_code === '4') continue;
          const { critical, major, minor } = sr.total_findings;
          const expected = critical > 0 ? '3' : (major + minor > 0 ? '2' : '1');
          expect(sr.status_code).toBe(expected);
        }
  });

  it('seeds four per-agent reports + senior meta on every reviewed revision', () => {
    for (const p of projects)
      for (const s of p.submittals)
        for (const r of s.revisions) {
          expect(r.result.agentReports).toHaveLength(4);
          expect(r.result.seniorMeta?.durationMs).toBeGreaterThan(0);
        }
  });
});
