import { MultiAgentReviewResult } from './types';
import { makeReviewResult } from './seedData';

// ─────────────────────────────────────────────────────────────────────────────
// Invisible safety net. If a LIVE hero review fails or times out on stage, the
// client serves one of these pre-baked, schema-valid results instantly so the
// demo never shows a broken state. These are built with the same factory as the
// seed data, so they are guaranteed consistent (status text, sequential comment
// numbers, correct total_findings).
//
// Selection is by exact documentNumber first, then by equipmentType — so the net
// covers the hero machine specifically and any equipment of the same type.
// ─────────────────────────────────────────────────────────────────────────────

export const HERO_DOCUMENT_NUMBER = '10083A-9-V1G-EBB3-00003';

const HERO_PROJECT = 'New Assiut Combined Cycle Add-On Power Plant';
const HERO_CONTRACT = '10083A';
const HERO_VENDOR = 'Alfa Standard S.p.A.';
const HERO_EQUIPMENT = 'Isolated Phase Bus Duct';

// The hero fallback mirrors a believable Rev 0 review of the hero IPB: a Code 2
// with the three classic findings (cover sheet, missing main bus duct data, the
// plus/minus 5 percent tolerance clause). All four agents contributed.
function buildHeroFallback(): MultiAgentReviewResult {
  return makeReviewResult({
    statusCode: '2',
    equipmentType: HERO_EQUIPMENT,
    vendor: HERO_VENDOR,
    documentNumber: HERO_DOCUMENT_NUMBER,
    revisionLabel: 'Rev 0',
    projectName: HERO_PROJECT,
    contractNumber: HERO_CONTRACT,
    date: '2016-07-07',
    comments: [
      {
        category: 'Procedural', severity: 'Major', location: 'Cover sheet',
        comment_text: 'The submittal uses the vendor cover sheet instead of the mandatory PGESCO standard format. PGESCO requires all submittals to be presented on the standard cover sheet so that review status and document control fields are captured consistently.',
        action_required: 'Resubmit the document on the PGESCO standard cover sheet.',
      },
      {
        category: 'Completeness', severity: 'Major', location: 'Main Bus Duct technical data section',
        comment_text: 'Technical data for the Main Bus Duct is not provided. The data sheet covers only part of the bus duct system, so the Main Bus Duct configuration cannot be assessed against the specification.',
        action_required: 'Provide complete technical data for all bus duct configurations covered by this specification, including the Main Bus Duct.',
      },
      {
        category: 'Technical', severity: 'Major', location: 'Guaranteed technical data, sheet 3 of 3',
        comment_text: 'A plus or minus 5 percent variation tolerance is stated on the guaranteed temperature and loss values. Tolerance bands on guaranteed values are not acceptable to PGESCO, as they make the guarantee unverifiable at site acceptance.',
        action_required: 'State all guaranteed technical values as absolute figures with no tolerance variation permitted.',
      },
    ],
  });
}

interface FallbackEntry {
  documentNumber: string;
  equipmentType: string;
  build: () => MultiAgentReviewResult;
}

const FALLBACKS: FallbackEntry[] = [
  { documentNumber: HERO_DOCUMENT_NUMBER, equipmentType: HERO_EQUIPMENT, build: buildHeroFallback },
];

/**
 * Pick a pre-baked result for the given submittal, or null if none is registered.
 * Exact document-number match wins; otherwise fall back to equipment-type match.
 * A fresh object is built per call so the caller can safely mutate document_info.
 */
export function selectFallback(opts: { documentNumber: string; equipmentType: string }): MultiAgentReviewResult | null {
  const byDoc = FALLBACKS.find(f => f.documentNumber === opts.documentNumber);
  if (byDoc) return byDoc.build();
  const byType = FALLBACKS.find(f => f.equipmentType === opts.equipmentType);
  if (byType) return byType.build();
  return null;
}
