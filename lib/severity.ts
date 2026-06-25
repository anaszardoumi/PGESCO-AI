import { SeniorEngineerResult } from './types';

// Deterministic safety net against the one severity the model keeps over-rating:
// a tolerance/variation clause (e.g. "±5%") is a Major commercial non-compliance,
// never a Critical — no specific submitted number is outside a numeric limit. We
// demote any such Critical and recompute the status so a tolerance clause can
// never produce a false Code 3 (Rejected), whatever the model returns.
//
// Narrow by design: the pattern matches only tolerance-clause wording, not a real
// numeric breach (a genuine breach never says "tolerance"/"variation"/"±"/"firm").
export const TOLERANCE_CLAUSE_RX = /(±\s*\d|\+\s*\/\s*-\s*\d|\btolerance\b|\bvariation\b|firm (value|maxima|commitment)|stated as (firm|fixed))/i;

// A genuine Critical breach is asserted definitively ("the rating of 800 A is
// below the required 1100 A"). If a "Critical" instead HEDGES — it asks to confirm
// whether values are transposed, says they "appear to be" another section's, etc.
// — the reviewer is not certain the value even belongs to the breached parameter,
// so it must not drive a rejection. (Catches the "main bus 1100 A vs 13000 A" case
// where 1100 A is really the auxiliary value and the main data is missing.)
export const HEDGED_CRITICAL_RX = /(confirm whether|appears? to be|or confirm|\btranspos|\bmay be\b|\bmight be\b|\bpossibly\b)/i;

// A comment asking the vendor to adopt the PGESCO cover sheet / drop the proprietary
// one. When the PGESCO cover is actually present (caller passes hasPgescoCover), such
// a comment is a false positive and is dropped.
export const PGESCO_COVER_COMMENT_RX = /pgesco.{0,40}cover|cover.{0,40}pgesco|proprietary.{0,40}cover/i;

export interface SanitizeOpts {
  /** True when the submittal already includes the PGESCO standard cover page. */
  hasPgescoCover?: boolean;
}

/** Deterministic safety net on the senior result:
 *  - demote any "Critical" that is really a tolerance/variation clause OR a hedged/
 *    uncertain finding (so it can never be a false Code 3);
 *  - cover sheet: drop a false "use the PGESCO cover" comment when the cover IS
 *    present (hasPgescoCover true), and ADD one when it is absent (false) and the
 *    model missed it.
 *  Then renumber comments, recompute total_findings, and keep the status/prose
 *  coherent. Mutates and returns the same object. */
export function sanitizeSeniorSeverities(sr: SeniorEngineerResult, opts: SanitizeOpts = {}): SeniorEngineerResult {
  let demoted = false;
  for (const c of sr.formal_comments) {
    if (c.severity === 'Critical' && (TOLERANCE_CLAUSE_RX.test(c.comment_text) || HEDGED_CRITICAL_RX.test(c.comment_text))) {
      c.severity = 'Major';
      demoted = true;
    }
  }
  let coverChanged = false;
  if (opts.hasPgescoCover === true) {
    // Cover IS present → drop any false "use the PGESCO cover" comment.
    const kept = sr.formal_comments.filter(c => !PGESCO_COVER_COMMENT_RX.test(c.comment_text));
    if (kept.length !== sr.formal_comments.length) { sr.formal_comments = kept; coverChanged = true; }
  } else if (opts.hasPgescoCover === false) {
    // Cover is ABSENT → ensure the comment exists (the model sometimes misses it
    // because the "Supplier Document Status" stamp sits on the vendor cover too).
    if (!sr.formal_comments.some(c => PGESCO_COVER_COMMENT_RX.test(c.comment_text))) {
      sr.formal_comments.push({
        comment_number: sr.formal_comments.length + 1,
        category: 'Procedural',
        section: 'General',
        severity: 'Major',
        location: 'Cover sheet',
        comment_text: 'Use the PGESCO standard cover sheet; the submittal does not lead with the PGESCO cover page.',
      });
      coverChanged = true;
    }
  }
  if (!demoted && !coverChanged) return sr;

  if (coverChanged) sr.formal_comments.forEach((c, i) => { c.comment_number = i + 1; });
  const critical = sr.formal_comments.filter(c => c.severity === 'Critical').length;
  const major = sr.formal_comments.filter(c => c.severity === 'Major').length;
  const minor = sr.formal_comments.filter(c => c.severity === 'Minor').length;
  sr.total_findings = { critical, major, minor };

  // A submittal that lacks the PGESCO cover cannot be Code 1.
  if (coverChanged && opts.hasPgescoCover === false && sr.status_code === '1') {
    sr.status_code = '2';
    sr.status_code_text = 'Revise and Resubmit';
  }

  if (demoted && sr.status_code === '3' && critical === 0) {
    sr.status_code = major + minor > 0 ? '2' : '1';
    sr.status_code_text = sr.status_code === '2' ? 'Revise and Resubmit' : 'Work May Proceed';
    // Keep the prose from contradicting the recomputed (non-reject) status.
    sr.status_code_justification = `No finding meets the Critical threshold (a confirmed numeric value outside a hard limit); the remaining items are revise-and-resubmit deficiencies, so the status is Code ${sr.status_code}.`;
    sr.executive_summary = sr.executive_summary
      .replace(/\bis rejected\b/gi, 'is returned for revision')
      .replace(/\brejected\b/gi, 'returned for revision')
      .replace(/Code\s*3/g, `Code ${sr.status_code}`);
  }
  return sr;
}
