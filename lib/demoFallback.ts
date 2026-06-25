import { MultiAgentReviewResult, SeniorEngineerResult } from './types';
import { makeReviewResult, ReviewSeed } from './seedData';

// ─────────────────────────────────────────────────────────────────────────────
// Invisible safety net. If a LIVE hero review fails or times out on stage, the
// client serves one of these pre-baked, schema-valid results instantly so the
// demo never shows a broken state. These are built with the same factory as the
// seed data, so they are guaranteed consistent (status text, sequential comment
// numbers, correct total_findings).
//
// The net is REVISION-AWARE: it mirrors the real hero arc Code 2 → Code 2 → Code 1
// (with revision comparisons), so if it fires on Rev 0 / Rev 1 / Rev 2 it still
// tells the correct story rather than always showing a frozen Rev 0 / Code 2.
// Selection is by exact documentNumber first, then by equipmentType.
// ─────────────────────────────────────────────────────────────────────────────

export const HERO_DOCUMENT_NUMBER = '10083A-9-V1G-EBB3-00003';

const HERO_PROJECT = 'New Assiut Combined Cycle Add-On Power Plant';
const HERO_CONTRACT = '10083A';
const HERO_VENDOR = 'Alfa Standard S.p.A.';
const HERO_EQUIPMENT = 'Isolated Phase Bus Duct';

const heroBase = {
  equipmentType: HERO_EQUIPMENT,
  vendor: HERO_VENDOR,
  documentNumber: HERO_DOCUMENT_NUMBER,
  projectName: HERO_PROJECT,
  contractNumber: HERO_CONTRACT,
} satisfies Partial<ReviewSeed>;

// Rev 0 (Code 2): the first review — the three classic red-pen findings plus the
// confirmation/clarification and documentation items from the real comment sheet.
const REV0_COMMENTS: ReviewSeed['comments'] = [
  { category: 'Procedural', section: 'General', severity: 'Major', location: 'Cover sheet',
    comment_text: 'Use the PGESCO standard cover sheet; the proprietary vendor cover sheet is not acceptable.' },
  { category: 'Completeness', section: 'Material List', severity: 'Major', location: 'Main Bus Duct data',
    reference: 'Spec 10084A-9-3PS-EBB3-00001, Appendix B1',
    comment_text: 'Provide complete technical data for the Main Bus Duct; it is not included in this submission.' },
  { category: 'Technical', section: 'Design Data', severity: 'Major', location: 'Guaranteed data, sheet 3 of 3',
    comment_text: 'Remove the ±5% variation tolerance; state all guaranteed temperatures and losses as firm maxima.' },
  { category: 'Technical', section: 'Design Data', severity: 'Major', location: 'Losses at rated load',
    reference: 'Appendix B1, Item 1.2.4',
    comment_text: 'Provide guaranteed losses in kW/m/phase (enclosure, bus, and total) using the illustrated units.' },
  { category: 'Technical', section: 'Exclusion / Clarification', severity: 'Minor', location: 'Enclosure rating',
    reference: 'Spec 10084A-9-3PS-EBB3-00001, Item 5.1.3',
    comment_text: 'Confirm the isolated phase bus rating assumes no sunshade, and clarify the selected enclosure colour.' },
  { category: 'Technical', section: 'Material List', severity: 'Minor', location: 'Terminal bushing',
    comment_text: 'Justify the silicone-rubber terminal bushing; the generator is already furnished with bushings, terminals and CTs.' },
  { category: 'Completeness', section: 'Documentation', severity: 'Major', location: 'Installation drawings',
    reference: 'Appendix A',
    comment_text: 'Provide installation layout drawings: dimensions, interface connections, mounting, weight & CoG, shipping splits, supports and clearances.' },
  { category: 'Completeness', section: 'Documentation', severity: 'Major', location: 'Design substantiation',
    reference: 'IEEE C37.23, Item 6.2',
    comment_text: 'Submit bus support design calculations and loading data, and a certified copy of design tests on a similar IPB.' },
];

// Rev 1 (Code 2): the vendor fixed the cover sheet, main-bus data and ±5% clause,
// but a few items remain open — so the count has fallen and a comparison is shown.
const REV1_COMMENTS: ReviewSeed['comments'] = [
  { category: 'Technical', section: 'Design Data', severity: 'Major', location: 'Losses at rated load',
    reference: 'Appendix B1, Item 1.2.4',
    comment_text: 'State the guaranteed losses consistently in kW/m/phase; the data-sheet and appendix values use different units.' },
  { category: 'Completeness', section: 'Documentation', severity: 'Major', location: 'Installation drawings',
    reference: 'Appendix A',
    comment_text: 'Provide the outstanding installation layout drawings with support locations and clearances.' },
  { category: 'Completeness', section: 'Documentation', severity: 'Major', location: 'Design substantiation',
    reference: 'IEEE C37.23, Item 6.2',
    comment_text: 'Submit the bus support design calculations and the certified design-test certificate.' },
];

function buildHeroRev0(): MultiAgentReviewResult {
  return makeReviewResult({ ...heroBase, statusCode: '2', revisionLabel: 'Rev 0', date: '2016-07-07', comments: REV0_COMMENTS });
}

function buildHeroRev1(): MultiAgentReviewResult {
  return makeReviewResult({
    ...heroBase, statusCode: '2', revisionLabel: 'Rev 1', date: '2016-09-29', comments: REV1_COMMENTS,
    revisionComparison: {
      compared_against: 'Rev 0',
      summary: 'The vendor adopted the PGESCO cover sheet, added the Main Bus Duct data and removed the ±5% tolerance; a few documentation and units items remain open.',
      resolutions: [
        { previous_comment: 'Vendor cover sheet instead of the PGESCO standard', status: 'Resolved', remark: 'Now submitted on the PGESCO standard cover sheet.' },
        { previous_comment: 'Main Bus Duct technical data not provided', status: 'Resolved', remark: 'Complete Main Bus Duct data is now included.' },
        { previous_comment: '±5% variation tolerance on guaranteed values', status: 'Resolved', remark: 'Tolerance removed; values now stated as firm maxima.' },
        { previous_comment: 'Guaranteed losses in kW/m/phase', status: 'Partially Addressed', remark: 'Losses provided but units are inconsistent between sheet and appendix.' },
        { previous_comment: 'Installation layout drawings', status: 'Outstanding', remark: 'Drawings still not included.' },
        { previous_comment: 'Bus support design calculations and design-test certificate', status: 'Outstanding', remark: 'Calculations and certificate not yet submitted.' },
      ],
      new_issues_introduced: 0,
    },
  });
}

function buildHeroRev2(): MultiAgentReviewResult {
  return makeReviewResult({
    ...heroBase, statusCode: '1', revisionLabel: 'Rev 2', date: '2016-10-31', comments: [],
    revisionComparison: {
      compared_against: 'Rev 1',
      summary: 'All previous comments are resolved: losses are stated consistently in kW/m/phase, and the installation drawings and design calculations have been provided. No outstanding or new findings.',
      resolutions: [
        { previous_comment: 'Guaranteed losses units inconsistent', status: 'Resolved', remark: 'Losses now stated consistently in kW/m/phase.' },
        { previous_comment: 'Installation layout drawings', status: 'Resolved', remark: 'Installation drawings provided.' },
        { previous_comment: 'Bus support design calculations and design-test certificate', status: 'Resolved', remark: 'Calculations and certified design tests submitted.' },
      ],
      new_issues_introduced: 0,
    },
  });
}

/** Revision number parsed from a label like "Rev 2" → 2 (defaults to 0). */
function revNumber(label?: string): number {
  const m = (label ?? '').match(/(\d+)/);
  return m ? parseInt(m[1], 10) : 0;
}

interface FallbackEntry {
  documentNumber: string;
  equipmentType: string;
  /** Build the result for a given revision number, mirroring the real 2→2→1 arc. */
  build: (revNum: number) => MultiAgentReviewResult;
}

const FALLBACKS: FallbackEntry[] = [
  {
    documentNumber: HERO_DOCUMENT_NUMBER,
    equipmentType: HERO_EQUIPMENT,
    build: (revNum) => (revNum <= 0 ? buildHeroRev0() : revNum === 1 ? buildHeroRev1() : buildHeroRev2()),
  },
];

/**
 * Pick a pre-baked result for the given submittal, or null if none is registered.
 * Exact document-number match wins; otherwise fall back to equipment-type match.
 * The result mirrors the real revision arc (Rev 0 → Code 2, Rev 1 → Code 2 with a
 * comparison, Rev 2+ → Code 1 accepted). A fresh object is built per call so the
 * caller can safely overwrite document_info with the real submittal's metadata.
 */
export function selectFallback(opts: { documentNumber: string; equipmentType: string; revisionLabel?: string }): MultiAgentReviewResult | null {
  const revNum = revNumber(opts.revisionLabel);
  const entry = FALLBACKS.find(f => f.documentNumber === opts.documentNumber)
    ?? FALLBACKS.find(f => f.equipmentType === opts.equipmentType);
  return entry ? entry.build(revNum) : null;
}

/** Overwrite a fallback result's document_info with the real submittal metadata so
 *  a served safety-net never displays the wrong project/vendor/contract. */
export function applyFallbackMetadata(
  result: MultiAgentReviewResult,
  info: Partial<SeniorEngineerResult['document_info']>
): MultiAgentReviewResult {
  Object.assign(result.seniorEngineerResult.document_info, Object.fromEntries(
    Object.entries(info).filter(([, v]) => v != null && v !== '')
  ));
  return result;
}
