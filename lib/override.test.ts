import { describe, it, expect } from 'vitest';
import { makeReviewResult } from './seedData';
import { effectiveStatusCode, isOverridden, submittalStatusCode } from './equipment';
import { setRevisionOverride } from './storage';
import { Project, Submittal, Revision, StatusOverride } from './types';

function rev(id: string, code: string): Revision {
  return {
    id,
    revisionLabel: id,
    dataSheetFile: { id: `f_${id}`, name: `${id}.pdf`, size: 1, uploadedAt: '2026-01-01T00:00:00.000Z' },
    result: makeReviewResult({
      statusCode: code, equipmentType: 'Switchgear', vendor: 'V', documentNumber: 'D',
      revisionLabel: id, projectName: 'P', contractNumber: 'C', comments: [],
    }),
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

function submittalWith(revisions: Revision[]): Submittal {
  return {
    id: 'sub1', documentNumber: 'D', equipmentType: 'Switchgear', discipline: 'Electrical',
    vendor: 'V', responsibleEngineer: 'Eng', createdAt: '2026-01-01T00:00:00.000Z', revisions,
  };
}

const OVERRIDE: StatusOverride = {
  status_code: '1', reason: 'Vendor clarification accepted by lead engineer', overridden_at: '2026-02-01T00:00:00.000Z', original_status_code: '3',
};

describe('effectiveStatusCode', () => {
  it('returns the AI status code when there is no override', () => {
    expect(effectiveStatusCode(rev('Rev 0', '3'))).toBe('3');
    expect(isOverridden(rev('Rev 0', '3'))).toBe(false);
  });

  it('prefers the human override over the AI status code', () => {
    const r = { ...rev('Rev 0', '3'), override: OVERRIDE };
    expect(effectiveStatusCode(r)).toBe('1');
    expect(isOverridden(r)).toBe(true);
    // The AI result itself is never mutated by the override.
    expect(r.result.seniorEngineerResult.status_code).toBe('3');
  });
});

describe('submittalStatusCode with override', () => {
  it('reflects an override on the latest revision', () => {
    const s = submittalWith([rev('Rev 0', '2'), { ...rev('Rev 1', '3'), override: OVERRIDE }]);
    expect(submittalStatusCode(s)).toBe('1');
  });
});

describe('setRevisionOverride', () => {
  const base: Project = {
    id: 'p1', name: 'P', contractNumber: 'C', ownerName: 'O', contractorName: 'K',
    createdAt: '2026-01-01T00:00:00.000Z', submittals: [submittalWith([rev('Rev 0', '2'), rev('Rev 1', '3')])],
  };

  it('sets the override on the targeted revision only', () => {
    const updated = setRevisionOverride(base, 'sub1', 'Rev 1', OVERRIDE);
    const revs = updated.submittals[0].revisions;
    expect(revs.find(r => r.id === 'Rev 1')!.override).toEqual(OVERRIDE);
    expect(revs.find(r => r.id === 'Rev 0')!.override).toBeUndefined();
    // Original project is not mutated.
    expect(base.submittals[0].revisions[1].override).toBeUndefined();
  });

  it('reverts (removes the override field) when passed null', () => {
    const set = setRevisionOverride(base, 'sub1', 'Rev 1', OVERRIDE);
    const reverted = setRevisionOverride(set, 'sub1', 'Rev 1', null);
    const target = reverted.submittals[0].revisions.find(r => r.id === 'Rev 1')!;
    expect('override' in target).toBe(false);
    expect(submittalStatusCode(reverted.submittals[0])).toBe('3');
  });
});
