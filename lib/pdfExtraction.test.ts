import { describe, it, expect } from 'vitest';
import { toPageTexts, assessExtraction, buildExtractionNote, buildTranscriptionNote } from './pdfExtraction';

describe('toPageTexts', () => {
  it('maps page number and counts trimmed characters', () => {
    expect(toPageTexts([{ num: 1, text: '  hello  ' }])).toEqual([{ num: 1, chars: 5 }]);
  });

  it('treats whitespace-only pages as zero characters', () => {
    expect(toPageTexts([{ num: 3, text: '\n   \t ' }])).toEqual([{ num: 3, chars: 0 }]);
  });
});

describe('assessExtraction', () => {
  it('reports ok when every page has readable text', () => {
    const a = assessExtraction([{ num: 1, chars: 800 }, { num: 2, chars: 600 }]);
    expect(a).toEqual({ pageCount: 2, readablePages: 2, unreadablePages: [], status: 'ok' });
  });

  it('reports partial and lists the unreadable pages when some are scanned/empty', () => {
    // Mirrors the real Rev 1 PDF: data-sheet pages readable, appendix pages 6-10 empty.
    const pages = [1, 2, 3, 4, 5].map(n => ({ num: n, chars: 700 }))
      .concat([6, 7, 8, 9, 10].map(n => ({ num: n, chars: 0 })));
    const a = assessExtraction(pages);
    expect(a.status).toBe('partial');
    expect(a.readablePages).toBe(5);
    expect(a.unreadablePages).toEqual([6, 7, 8, 9, 10]);
  });

  it('reports unreadable when no page has readable text', () => {
    const a = assessExtraction([{ num: 1, chars: 0 }, { num: 2, chars: 3 }]);
    expect(a.status).toBe('unreadable');
    expect(a.readablePages).toBe(0);
    expect(a.unreadablePages).toEqual([1, 2]);
  });

  it('reports unreadable for an empty document', () => {
    const a = assessExtraction([]);
    expect(a).toEqual({ pageCount: 0, readablePages: 0, unreadablePages: [], status: 'unreadable' });
  });

  it('uses a 20-character readability threshold (boundary)', () => {
    const a = assessExtraction([{ num: 1, chars: 19 }, { num: 2, chars: 20 }]);
    expect(a.unreadablePages).toEqual([1]); // 19 unreadable, 20 readable
    expect(a.status).toBe('partial');
  });
});

describe('buildExtractionNote', () => {
  it('returns an empty string when extraction is fully ok', () => {
    expect(buildExtractionNote('vendor data sheet', assessExtraction([{ num: 1, chars: 500 }]))).toBe('');
  });

  it('names the document, lists the unreadable pages, and forbids "missing" / Code 3 escalation', () => {
    const a = assessExtraction(
      [1, 2, 3, 4, 5].map(n => ({ num: n, chars: 700 })).concat([6, 7, 8, 9, 10].map(n => ({ num: n, chars: 0 })))
    );
    const note = buildExtractionNote('vendor data sheet', a);
    expect(note).toContain('vendor data sheet');
    expect(note).toContain('6, 7, 8, 9, 10');
    expect(note).toContain('missing');
    expect(note).toContain('Code 3');
  });
});

describe('buildTranscriptionNote', () => {
  it('returns an empty string when no pages were transcribed', () => {
    expect(buildTranscriptionNote('vendor data sheet', [])).toBe('');
  });

  it('names the document, lists the transcribed pages, and tells the model to treat them as provided', () => {
    const note = buildTranscriptionNote('vendor data sheet', [7, 8, 9, 10]);
    expect(note).toContain('vendor data sheet');
    expect(note).toContain('7, 8, 9, 10');
    expect(note).toContain('VISION TRANSCRIPTION OF SCANNED PAGES');
    expect(note).toContain('count it as provided');
    expect(note).toContain('Critical'); // must warn against escalating on a transcribed value
  });
});
