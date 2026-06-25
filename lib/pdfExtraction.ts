// Per-page PDF extraction + scan/legibility assessment.
//
// The text extractor only reads a PDF's text layer. Scanned pages — drawings,
// signed/handwritten appendix forms — yield no text, so a naive "is there any
// text?" check lets a *partially* scanned submittal through and the reviewer
// agents then report the unreadable pages as "not submitted". This module
// surfaces exactly which pages could not be read so the route can tell the model
// to treat them as unverified rather than missing.

/** A page reduced to its readable-character count. */
export interface PageText {
  num: number;
  chars: number;
}

export interface ExtractionAssessment {
  pageCount: number;
  readablePages: number;
  /** 1-based page numbers whose text layer was empty/near-empty (likely scanned). */
  unreadablePages: number[];
  status: 'ok' | 'partial' | 'unreadable';
}

// A real text page yields hundreds of characters; a scanned page yields ~0. A
// low threshold catches scanned pages without flagging genuinely sparse ones.
const MIN_READABLE_CHARS = 20;

/** Reduce pdf-parse's per-page `{num,text}` to trimmed character counts. */
export function toPageTexts(pages: { num: number; text: string }[]): PageText[] {
  return pages.map(p => ({ num: p.num, chars: (p.text ?? '').trim().length }));
}

/** Classify how much of the document was actually machine-readable. */
export function assessExtraction(pages: PageText[]): ExtractionAssessment {
  const pageCount = pages.length;
  const unreadablePages = pages.filter(p => p.chars < MIN_READABLE_CHARS).map(p => p.num);
  const readablePages = pageCount - unreadablePages.length;
  const status: ExtractionAssessment['status'] =
    readablePages === 0 ? 'unreadable' : unreadablePages.length > 0 ? 'partial' : 'ok';
  return { pageCount, readablePages, unreadablePages, status };
}

/**
 * The note injected into the model's input for a partially-scanned document so
 * it never reports unreadable pages as missing or escalates them to Code 3.
 * Empty string when extraction is fully ok.
 */
export function buildExtractionNote(label: string, a: ExtractionAssessment): string {
  if (a.status === 'ok') return '';
  const list = a.unreadablePages.join(', ');
  return `[EXTRACTION NOTE — ${label}] Page(s) ${list} of the ${label} contained no machine-readable text (scanned images, drawings, or signed/handwritten forms) and could NOT be read. Do NOT report the contents of those pages as missing, absent, or "not submitted" — they may well be present in the file. Where a required item would normally appear on those pages, record it as "submitted but not machine-verifiable — vendor to provide a legible text-based copy", not as a deficiency. An item that is merely unverifiable for this reason must not be rated Critical and must not, on its own, drive a Code 3 (Rejected) status.`;
}

/**
 * The note injected when scanned/handwritten pages have been read by a Claude
 * vision pass and their transcription appended to the document text. Tells the
 * model to treat the transcription as the authoritative content of those pages
 * (so a previously-"missing" item that now appears there counts as provided),
 * while flagging that transcribed values may carry minor reading errors.
 */
export function buildTranscriptionNote(label: string, pages: number[]): string {
  if (pages.length === 0) return '';
  const list = pages.join(', ');
  return `[TRANSCRIPTION NOTE — ${label}] Page(s) ${list} of the ${label} were scanned images (drawings, or signed/handwritten forms) with no machine-readable text, and have been read by a vision pass and transcribed into the section titled "VISION TRANSCRIPTION OF SCANNED PAGES" within the ${label} text. Treat that transcription as the authoritative content of those pages: do NOT report their contents as missing, and if a required item — or an item a previous revision flagged as missing — appears in the transcription, count it as provided. Transcribed values may contain minor reading errors, so do not raise a Critical finding solely on the basis of a transcribed value; where exactness matters, ask the vendor to confirm the value instead.`;
}

/**
 * Extract a PDF into its concatenated text plus per-page character counts.
 * Thin I/O wrapper over pdf-parse; throws a friendly error on parse failure so
 * the caller can return a normal error response.
 */
export async function extractPdfPages(buffer: Buffer): Promise<{ text: string; pages: PageText[] }> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { PDFParse } = require('pdf-parse');
    const parser = new PDFParse({ data: new Uint8Array(buffer) });
    try {
      const result = await parser.getText();
      const raw = (result.pages ?? []) as { num: number; text: string }[];
      return { text: result.text || '', pages: toPageTexts(raw) };
    } finally {
      await parser.destroy();
    }
  } catch (error) {
    console.error('PDF parsing error:', error);
    throw new Error('Failed to extract text from PDF. Please ensure the file is a valid PDF document.');
  }
}
