import { Submittal, Revision, EquipmentType } from './types';

// ─── Equipment catalogue ──────────────────────────────────────────────────────
// Light per-type metadata used for icons and at-a-glance context in the Equipment
// Register. The applicable standards are indicative (the AI does the real work).

export interface EquipmentMeta {
  /** Short emoji-free key used to pick an icon in the UI. */
  icon: 'cable' | 'transformer' | 'switchgear' | 'busduct' | 'battery' | 'protection' | 'motor' | 'generic';
  typicalStandards: string;
}

export const EQUIPMENT_META: Record<EquipmentType, EquipmentMeta> = {
  'Power Cable': { icon: 'cable', typicalStandards: 'IEC 60228, IEC 60502' },
  'Power Transformer': { icon: 'transformer', typicalStandards: 'IEC 60076' },
  'Switchgear': { icon: 'switchgear', typicalStandards: 'IEC 62271' },
  'Isolated Phase Bus Duct': { icon: 'busduct', typicalStandards: 'IEEE C37.23, IEEE C37.24' },
  'UPS & Battery': { icon: 'battery', typicalStandards: 'IEC 62040, IEC 60896' },
  'Protection System': { icon: 'protection', typicalStandards: 'IEC 60255' },
  'Motor': { icon: 'motor', typicalStandards: 'IEC 60034' },
  'Other': { icon: 'generic', typicalStandards: '—' },
};

export function equipmentMeta(type: string): EquipmentMeta {
  return EQUIPMENT_META[type as EquipmentType] ?? EQUIPMENT_META['Other'];
}

// ─── Revision / status helpers ────────────────────────────────────────────────

/** The most recent revision of a submittal, or null if none submitted yet. */
export function latestRevision(submittal: Submittal): Revision | null {
  if (submittal.revisions.length === 0) return null;
  return submittal.revisions[submittal.revisions.length - 1];
}

/**
 * A revision's effective status code: a human override takes precedence over the
 * AI's verdict. Use this everywhere a status is displayed so an override
 * propagates consistently (pills, cards, history, analytics).
 */
export function effectiveStatusCode(revision: Revision): string {
  return revision.override?.status_code ?? revision.result.seniorEngineerResult.status_code;
}

/** True when an engineer has manually overridden this revision's AI status code. */
export function isOverridden(revision: Revision): boolean {
  return revision.override != null;
}

/**
 * A submittal's current status code, derived from its latest revision (honouring
 * any engineer override). Returns null when nothing has been submitted yet.
 */
export function submittalStatusCode(submittal: Submittal): string | null {
  const rev = latestRevision(submittal);
  return rev ? effectiveStatusCode(rev) : null;
}

/** True once the submittal has reached Code 1 (fully approved). */
export function isApproved(submittal: Submittal): boolean {
  return submittalStatusCode(submittal) === '1';
}

/** Default next revision label based on existing revision count (Rev 0, Rev 1…). */
export function nextRevisionLabel(submittal: Submittal): string {
  return `Rev ${submittal.revisions.length}`;
}

/** Aggregate status counts across a project's submittals, for dashboards. */
export function statusBreakdown(submittals: Submittal[]): {
  total: number;
  approved: number;   // Code 1
  inReview: number;   // Code 2/3 (open, needs revision)
  notSubmitted: number;
} {
  let approved = 0;
  let inReview = 0;
  let notSubmitted = 0;
  for (const s of submittals) {
    const code = submittalStatusCode(s);
    if (code === null) notSubmitted++;
    else if (code === '1' || code === '4') approved++;
    else inReview++;
  }
  return { total: submittals.length, approved, inReview, notSubmitted };
}
