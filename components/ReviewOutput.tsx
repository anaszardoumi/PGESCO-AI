'use client';

import { useRef } from 'react';
import { SeniorEngineerResult, FormalComment, CommentResolution, StatusOverride } from '@/lib/types';
import { getStatusMeta } from '@/lib/statusCodes';

interface ReviewOutputProps {
  result: SeniorEngineerResult;
  projectName: string;
  contractNumber: string;
  dataSheetName: string;
  responsibleEngineer?: string;
  /** When rendered inside the pipeline's Senior Engineer row, the row supplies the
   *  title, so we drop the standalone "Formal engineering review" header. */
  embedded?: boolean;
  /** Human override of the AI status code, when one exists. */
  override?: StatusOverride;
  /** Opens the override modal. When omitted, the override button is hidden. */
  onOverride?: () => void;
}

const OVERRIDE_HEX = { c: '#8A5E22', bg: '#FBF6EB', bd: '#E6D4AC' };
const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const STATUS_HEX: Record<string, { c: string; bg: string; bd: string }> = {
  '1': { c: '#2E7D52', bg: '#F0F4F0', bd: '#CFE0D3' },
  '2': { c: '#A9742A', bg: '#FBF6EB', bd: '#E6D4AC' },
  '3': { c: '#9F3E33', bg: '#FBF0EE', bd: '#E6C7C1' },
  '4': { c: '#6B6A62', bg: '#F2F1EC', bd: '#DFDED7' },
};
const SEV_HEX: Record<string, string> = { Critical: '#9F3E33', Major: '#A9742A', Minor: '#3E6FA8' };

function resolutionColor(status: CommentResolution['status']): string {
  if (status === 'Resolved') return '#2E7D52';
  if (status === 'Partially Addressed') return '#A9742A';
  return '#9F3E33';
}

// Canonical PGESCO comment-sheet section order. Comments are grouped under these
// headings (like the real review sheet); unknown sections fall in after these,
// in first-appearance order. Matching is case-insensitive and treats "&"/"and"
// and "/" spacing as equivalent.
const SECTION_ORDER = [
  'Scope', 'Exclusion / Clarification', 'Material List', 'Tests & Inspections',
  'Design Data', 'Documentation', 'General', 'Procedural', 'Completeness', 'Technical',
];
const normSection = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/\s*\/\s*/g, ' / ').replace(/\s+/g, ' ').trim();
const sectionRank = (s: string) => {
  const n = normSection(s);
  const i = SECTION_ORDER.findIndex(o => normSection(o) === n);
  return i === -1 ? SECTION_ORDER.length : i;
};
const sectionOf = (c: FormalComment) => (c.section?.trim() || c.category);
const sevRank = (s: string) => (s === 'Critical' ? 0 : s === 'Major' ? 1 : 2);

/** Group comments by section in canonical order; within a section, by severity. */
function groupBySection(comments: FormalComment[]): { section: string; items: FormalComment[] }[] {
  const groups = new Map<string, FormalComment[]>();
  for (const c of comments) {
    const key = sectionOf(c);
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(c);
  }
  return Array.from(groups.entries())
    .sort((a, b) => sectionRank(a[0]) - sectionRank(b[0]))
    .map(([section, items]) => ({ section, items: items.sort((x, y) => sevRank(x.severity) - sevRank(y.severity)) }));
}

function CommentItem({ comment }: { comment: FormalComment }) {
  const sev = SEV_HEX[comment.severity] ?? '#6B6A62';
  return (
    <div className="flex items-start gap-3 px-5 py-2.5">
      <span className="font-mono text-[11.5px] text-ink-ghost mt-[2px] w-5 flex-shrink-0 text-right">{String(comment.comment_number).padStart(2, '0')}</span>
      <span className="w-1.5 h-1.5 rounded-full mt-[7px] flex-shrink-0" style={{ background: sev }} title={comment.severity} />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] text-ink-soft leading-snug">{comment.comment_text}</p>
        {(comment.reference || comment.location) && (
          <p className="font-mono text-[11px] text-ink-faint mt-1 leading-snug">
            {[comment.reference, comment.location].filter(Boolean).join('  ·  ')}
          </p>
        )}
      </div>
      <span className="text-[11px] font-medium flex-shrink-0 mt-[1px]" style={{ color: sev }}>{comment.severity}</span>
    </div>
  );
}

export default function ReviewOutput({ result, projectName, contractNumber, dataSheetName, responsibleEngineer, embedded = false, override, onOverride }: ReviewOutputProps) {
  const outputRef = useRef<HTMLDivElement>(null);
  // Effective code = human override (if any) over the AI verdict. The banner shows
  // the effective decision; the AI's original is kept visible for the audit trail.
  const effectiveCode = override?.status_code ?? result.status_code;
  const effectiveText = override ? getStatusMeta(effectiveCode).text : result.status_code_text;
  const st = STATUS_HEX[effectiveCode] ?? STATUS_HEX['4'];
  const aiSt = STATUS_HEX[result.status_code] ?? STATUS_HEX['4'];
  const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const rc = result.revision_comparison;
  const f = result.total_findings;

  const grouped = groupBySection(result.formal_comments);

  // Generates a proper, paginated, text-based PDF (selectable text, small file
  // size, clean page breaks) — not a screenshot of the DOM.
  const handleDownload = async () => {
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 15;
    const contentW = pageW - margin * 2;
    let y = margin;

    type RGB = [number, number, number];
    const INKC: RGB = [25, 25, 23];
    const NAVY: RGB = [19, 32, 43];
    const ACCENT: RGB = [33, 85, 126];
    const GRAY: RGB = [117, 116, 108];
    const setText = (c: RGB) => doc.setTextColor(c[0], c[1], c[2]);
    const setFill = (c: RGB) => doc.setFillColor(c[0], c[1], c[2]);
    const setDraw = (c: RGB) => doc.setDrawColor(c[0], c[1], c[2]);
    const statusRGB = (code: string): RGB =>
      code === '1' ? [46, 125, 82] : code === '2' ? [169, 116, 42] : code === '3' ? [159, 62, 51] : [107, 106, 98];
    const sevRGB = (s: string): RGB =>
      s === 'Critical' ? [159, 62, 51] : s === 'Major' ? [169, 116, 42] : [62, 111, 168];

    const ensureSpace = (h: number) => {
      if (y + h > pageH - margin) { doc.addPage(); y = margin; }
    };
    const paragraph = (text: string, size = 10, color: RGB = INKC, font = 'normal', gap = 2.5) => {
      doc.setFont('helvetica', font);
      doc.setFontSize(size);
      setText(color);
      const lineH = size * 0.42;
      for (const line of doc.splitTextToSize(text || '—', contentW)) {
        ensureSpace(lineH);
        doc.text(line, margin, y);
        y += lineH;
      }
      y += gap;
    };
    const heading = (t: string) => {
      ensureSpace(11);
      y += 2;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      setText(ACCENT);
      doc.text(t, margin, y);
      y += 1.5;
      setDraw([230, 229, 223]);
      doc.setLineWidth(0.3);
      doc.line(margin, y, margin + contentW, y);
      y += 5;
    };

    // ── Title bar ──────────────────────────────────────────────────────────
    setFill(NAVY);
    doc.rect(0, 0, pageW, 22, 'F');
    setText([255, 255, 255]);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text('PGESCO·AI', margin, 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text('Submittal Review System', margin, 16.5);
    doc.setFont('courier', 'normal');
    doc.setFontSize(8);
    doc.text(today, pageW - margin, 11, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.text('Power Generation Engineering & Services Co.', pageW - margin, 16.5, { align: 'right' });
    y = 30;

    // ── Status banner ─────────────────────────────────────────────────────
    setDraw([230, 229, 223]); doc.setLineWidth(0.3);
    doc.rect(margin, y, contentW, 14);
    setFill(statusRGB(effectiveCode));
    doc.rect(margin, y, 1.5, 14, 'F');
    setText(statusRGB(effectiveCode));
    doc.setFont('courier', 'bold');
    doc.setFontSize(13);
    doc.text(`CODE ${effectiveCode}`, margin + 5, y + 9);
    setText(INKC);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(effectiveText, margin + 32, y + 9);
    doc.setFont('courier', 'normal');
    doc.setFontSize(8);
    setText(GRAY);
    doc.text(`${f.critical} Critical   ${f.major} Major   ${f.minor} Minor`, pageW - margin - 4, y + 9, { align: 'right' });
    y += 20;

    // ── Engineer override notice ──────────────────────────────────────────
    if (override) {
      const AMBER: RGB = [138, 94, 34];
      setDraw([230, 212, 172]); doc.setLineWidth(0.3);
      setFill([251, 246, 235]);
      doc.rect(margin, y, contentW, 7, 'FD');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); setText(AMBER);
      doc.text('ENGINEER OVERRIDE', margin + 4, y + 4.7);
      doc.setFont('courier', 'normal'); doc.setFontSize(8); setText(GRAY);
      doc.text(`AI: Code ${override.original_status_code}  →  Code ${effectiveCode}   ·   ${fmtDate(override.overridden_at)}`, pageW - margin - 4, y + 4.7, { align: 'right' });
      y += 11;
      paragraph(`Reason for override: ${override.reason}`, 9.5, INKC, 'normal', 4);
    }

    // ── Document information grid ──────────────────────────────────────────
    const info: [string, string][] = [
      ['Equipment Type', result.document_info.equipment_type || '—'],
      ['Vendor', result.document_info.vendor || '—'],
      ['Document No.', result.document_info.document_number || '—'],
      ['Revision', result.document_info.revision || '—'],
      ['Document Date', result.document_info.date || '—'],
      ['Project', result.document_info.project || projectName],
      ['Contract No.', result.document_info.contract_number || contractNumber],
      ['Responsible Engineer', responsibleEngineer || '—'],
      ['Data Sheet', dataSheetName],
    ];
    const colW = contentW / 2;
    for (let i = 0; i < info.length; i++) {
      const col = i % 2;
      if (col === 0) ensureSpace(10);
      const x = margin + col * colW;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      setText(GRAY);
      doc.text(info[i][0], x, y);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      setText(INKC);
      doc.text(doc.splitTextToSize(info[i][1], colW - 4)[0] ?? '—', x, y + 4);
      if (col === 1 || i === info.length - 1) y += 10;
    }

    // ── Executive summary ─────────────────────────────────────────────────
    heading('Executive Summary');
    paragraph(result.executive_summary, 10, INKC, 'normal', 4);

    // ── Revision comparison ───────────────────────────────────────────────
    if (result.revision_comparison) {
      const rcv = result.revision_comparison;
      heading(`Revision Comparison (vs ${rcv.compared_against})`);
      paragraph(rcv.summary, 10, INKC, 'normal', 3);
      for (const res of rcv.resolutions) {
        ensureSpace(8);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        const col: RGB = res.status === 'Resolved' ? [46, 125, 82] : res.status === 'Partially Addressed' ? [169, 116, 42] : [159, 62, 51];
        setText(col);
        doc.text(`[${res.status}]`, margin, y);
        doc.setFont('helvetica', 'normal');
        setText(INKC);
        for (const l of doc.splitTextToSize(res.previous_comment, contentW - 38)) {
          doc.text(l, margin + 38, y);
          y += 3.8;
        }
        if (res.remark) {
          doc.setFont('helvetica', 'italic');
          doc.setFontSize(7.5);
          setText(GRAY);
          for (const l of doc.splitTextToSize(res.remark, contentW - 38)) {
            ensureSpace(3.4);
            doc.text(l, margin + 38, y);
            y += 3.4;
          }
        }
        y += 2;
      }
      if (rcv.new_issues_introduced > 0) {
        paragraph(`${rcv.new_issues_introduced} new issue(s) were introduced in this revision.`, 9, [159, 62, 51], 'bold', 4);
      }
    }

    // ── Formal comments — grouped by section, terse one-liners ─────────────
    heading(`Formal Engineering Comments (${result.formal_comments.length})`);
    if (result.formal_comments.length === 0) {
      paragraph('No comments issued. The submitted document is fully compliant with all applicable requirements.', 10, [46, 125, 82], 'normal', 4);
    } else {
      const indent = margin + 7;
      for (const { section, items } of grouped) {
        ensureSpace(10);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        setText(NAVY);
        // Clamp + right-align the count so a long custom section name wraps in the
        // exported PDF instead of overrunning the margin.
        doc.setFont('courier', 'normal'); doc.setFontSize(8); setText(GRAY);
        doc.text(String(items.length), margin + contentW, y, { align: 'right' });
        doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); setText(NAVY);
        for (const l of doc.splitTextToSize(section.toUpperCase(), contentW - 10)) {
          doc.text(l, margin, y);
          y += 4.2;
        }
        y += 1;
        for (const c of items) {
          ensureSpace(9);
          doc.setFont('courier', 'bold'); doc.setFontSize(9); setText(NAVY);
          doc.text(String(c.comment_number).padStart(2, '0'), margin, y);
          doc.setFont('helvetica', 'bold'); doc.setFontSize(8); setText(sevRGB(c.severity));
          doc.text(c.severity, margin + contentW, y, { align: 'right' });
          doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); setText(INKC);
          for (const l of doc.splitTextToSize(c.comment_text, contentW - 7 - 16)) {
            ensureSpace(4.2);
            doc.text(l, indent, y);
            y += 4.2;
          }
          const ref = [c.reference, c.location].filter(Boolean).join('   ·   ');
          if (ref) {
            doc.setFont('courier', 'normal'); doc.setFontSize(7.5); setText(GRAY);
            for (const l of doc.splitTextToSize(ref, contentW - 7)) {
              ensureSpace(3.3);
              doc.text(l, indent, y);
              y += 3.3;
            }
          }
          y += 2.5;
        }
        y += 1.5;
      }
    }

    // ── Status justification ──────────────────────────────────────────────
    heading('Status Justification');
    paragraph(result.status_code_justification, 10, INKC, 'normal', 4);

    // ── Footers ───────────────────────────────────────────────────────────
    const pages = doc.getNumberOfPages();
    for (let p = 1; p <= pages; p++) {
      doc.setPage(p);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      setText(GRAY);
      doc.text(`Generated by PGESCO·AI Multi-Agent Review  ·  ${today}`, margin, pageH - 8);
      doc.setFont('courier', 'normal');
      doc.text(`Page ${p} / ${pages}`, pageW - margin, pageH - 8, { align: 'right' });
    }

    doc.save(`PGESCO-Review-${contractNumber}-${dataSheetName.replace(/\.pdf$/i, '')}.pdf`);
  };

  const di = result.document_info;
  const infoRows: [string, string, boolean][][] = [
    [['Equipment type', di.equipment_type || '—', false], ['Vendor', di.vendor || '—', false], ['Document no.', di.document_number || '—', true], ['Revision', di.revision || '—', true]],
    [['Document date', di.date || '—', true], ['Project', di.project || projectName, false], ['Contract no.', di.contract_number || contractNumber, true], ['Responsible engineer', responsibleEngineer || '—', false]],
  ];

  return (
    <div>
      {/* Toolbar */}
      <div className={`flex items-center mb-4 gap-3 ${embedded ? 'justify-end' : 'justify-between'}`}>
        {!embedded && <h2 className="text-[16px] font-semibold text-ink">Formal engineering review</h2>}
        <div className="flex items-center gap-2.5">
          {onOverride && (
            <button onClick={onOverride} className="inline-flex items-center gap-2 rounded-md border border-hairline bg-panel px-3.5 py-2 text-[13px] font-medium text-ink-soft hover:bg-line/40 transition-colors">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
              {override ? 'Edit override' : 'Override status'}
            </button>
          )}
          <button onClick={handleDownload} className="inline-flex items-center gap-2 rounded-md bg-navy-700 px-3.5 py-2 text-[13px] font-medium text-white hover:bg-navy transition-colors">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
            Download review
          </button>
        </div>
      </div>

      <div ref={outputRef} className="space-y-4">
        {/* Equipment-type mismatch notice */}
        {result.equipment_notice && (
          <div className="flex items-start gap-3 rounded-lg border px-5 py-4" style={{ borderColor: '#E6D4AC', background: '#FBF6EB' }}>
            <svg className="w-5 h-5 flex-shrink-0 mt-[1px]" fill="none" stroke="#A9742A" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 9v3.75m0 3.75h.008M10.34 3.94l-7.1 12.3A1.5 1.5 0 004.54 18.5h14.92a1.5 1.5 0 001.3-2.26l-7.1-12.3a1.5 1.5 0 00-2.6 0z" /></svg>
            <div>
              <p className="text-[12.5px] font-semibold" style={{ color: '#8A5E22' }}>Check the equipment type</p>
              <p className="text-[12.5px] mt-0.5 leading-relaxed" style={{ color: '#7A5A2A' }}>{result.equipment_notice}</p>
            </div>
          </div>
        )}

        {/* Status banner */}
        <div className="bg-panel rounded-lg border border-hairline overflow-hidden flex items-stretch">
          <div className="w-1 flex-shrink-0" style={{ background: st.c }} />
          <div className="flex-1 flex items-center justify-between gap-4 px-6 py-5 flex-wrap">
            <div className="flex items-center gap-5">
              <div className="w-16 h-[58px] rounded-md flex flex-col items-center justify-center flex-shrink-0" style={{ border: `1.5px solid ${st.bd}`, background: st.bg }}>
                <span className="font-mono text-[26px] font-semibold leading-none" style={{ color: st.c }}>{String(effectiveCode).padStart(2, '0')}</span>
                <span className="text-[9px] font-medium tracking-wide mt-0.5" style={{ color: st.c, opacity: 0.8 }}>CODE</span>
              </div>
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <p className="text-[18px] font-semibold text-ink">{effectiveText}</p>
                  {override && (
                    <span className="inline-flex items-center gap-1.5 rounded-md border px-2 py-[2px] text-[10.5px] font-medium" style={{ borderColor: OVERRIDE_HEX.bd, background: OVERRIDE_HEX.bg, color: OVERRIDE_HEX.c }}>
                      <span className="w-1.5 h-1.5 rounded-full" style={{ background: OVERRIDE_HEX.c }} />
                      Engineer override
                    </span>
                  )}
                </div>
                {override ? (
                  <p className="text-[12px] text-ink-faint mt-1.5">
                    AI assigned <span className="font-medium line-through" style={{ color: aiSt.c }}>Code {result.status_code}</span> · manually set to Code {effectiveCode}
                  </p>
                ) : (
                  <div className="flex items-center gap-4 mt-2">
                    {([['Critical', f.critical, '#9F3E33'], ['Major', f.major, '#A9742A'], ['Minor', f.minor, '#3E6FA8']] as [string, number, string][]).map(([label, n, c]) => (
                      <span key={label} className="flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full" style={{ background: n > 0 ? c : '#CBCAC2' }} />
                        <span className="text-[12px]" style={{ color: n > 0 ? '#5A5952' : '#A8A79E' }}><span className="font-mono">{n}</span> {label}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="text-right">
              <p className="text-[11.5px] text-ink-faint">{override ? `Overridden ${fmtDate(override.overridden_at)}` : `Issued ${today}`}</p>
              <p className="text-[11.5px] text-ink-ghost mt-0.5">{override ? 'Engineer override' : 'PGESCO·AI review system'}</p>
            </div>
          </div>
        </div>

        {/* Engineer override reason */}
        {override && (
          <div className="rounded-lg border overflow-hidden flex items-stretch" style={{ borderColor: OVERRIDE_HEX.bd, background: OVERRIDE_HEX.bg }}>
            <div className="w-1 flex-shrink-0" style={{ background: OVERRIDE_HEX.c }} />
            <div className="flex-1 px-6 py-4">
              <div className="flex items-center gap-2.5 mb-1.5">
                <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke={OVERRIDE_HEX.c} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                <span className="text-[13px] font-semibold" style={{ color: OVERRIDE_HEX.c }}>Reason for override</span>
              </div>
              <p className="text-[13px] leading-relaxed" style={{ color: '#6B5A2A' }}>{override.reason}</p>
            </div>
          </div>
        )}

        {/* Document info */}
        <div className="bg-panel rounded-lg border border-hairline overflow-hidden">
          {infoRows.map((row, ri) => (
            <div key={ri} className={`flex items-stretch ${ri > 0 ? 'border-t border-line' : ''}`}>
              {row.map(([k, v, mono], ci) => (
                <div key={k} className={`flex-1 min-w-0 px-[18px] py-3.5 ${ci > 0 ? 'border-l border-line' : ''}`}>
                  <p className="text-[11px] font-medium text-ink-faint">{k}</p>
                  <p className={`text-[12.5px] font-medium text-ink-soft mt-1 truncate ${mono ? 'font-mono' : ''}`}>{v}</p>
                </div>
              ))}
            </div>
          ))}
        </div>

        {/* Executive summary */}
        <div className="bg-panel rounded-lg border border-hairline p-5">
          <div className="flex items-center gap-2.5 mb-2.5">
            <span className="w-[3px] h-3.5 rounded-sm bg-accent" />
            <span className="text-[13px] font-semibold text-ink-soft">Executive summary</span>
          </div>
          <p className="text-[13px] text-ink-soft leading-relaxed">{result.executive_summary}</p>
        </div>

        {/* Revision comparison */}
        {rc && (
          <div className="bg-panel rounded-lg border border-hairline overflow-hidden">
            <div className="px-5 py-3.5 border-b border-line flex items-center justify-between">
              <span className="text-[13px] font-semibold text-ink-soft">Revision comparison <span className="text-ink-faint font-normal">· vs {rc.compared_against}</span></span>
              {rc.new_issues_introduced > 0 && (
                <span className="text-[11px] font-medium text-status-reject border border-status-reject/30 bg-status-reject/[0.06] rounded-md px-2 py-0.5">{rc.new_issues_introduced} new</span>
              )}
            </div>
            <div className="p-5 space-y-3">
              <p className="text-[13px] text-ink-soft leading-relaxed">{rc.summary}</p>
              {rc.resolutions.length > 0 && (
                <div className="divide-y divide-line border-t border-line">
                  {rc.resolutions.map((res, i) => (
                    <div key={i} className="flex items-start gap-3 py-2.5">
                      <span className="text-[11.5px] font-medium mt-[2px] flex-shrink-0 w-[130px]" style={{ color: resolutionColor(res.status) }}>{res.status}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-[12.5px] text-ink-soft">{res.previous_comment}</p>
                        {res.remark && <p className="text-[11.5px] text-ink-faint mt-0.5">{res.remark}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Formal comments */}
        <div className="bg-panel rounded-lg border border-hairline overflow-hidden">
          <div className="px-5 py-3.5 border-b border-line flex items-center justify-between">
            <span className="text-[13px] font-semibold text-ink-soft">Formal comments</span>
            <span className="text-[12px] text-ink-faint">{result.formal_comments.length} issued</span>
          </div>
          {result.formal_comments.length === 0 ? (
            <div className="flex items-center gap-3 p-5">
              <span className="w-1.5 h-1.5 rounded-full bg-status-ok" />
              <p className="text-[13px] text-ink-soft">No comments issued — the document is fully compliant with all applicable requirements.</p>
            </div>
          ) : (
            <div className="divide-y divide-line">
              {grouped.map(({ section, items }) => (
                <div key={section}>
                  <div className="flex items-center justify-between gap-3 px-5 py-2 bg-paper/60 border-b border-line/70">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-faint">{section}</span>
                    <span className="font-mono text-[11px] text-ink-ghost">{items.length}</span>
                  </div>
                  <div className="divide-y divide-line/70">
                    {items.map(c => <CommentItem key={c.comment_number} comment={c} />)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Status justification — always the AI's reasoning for its own code */}
        <div className="bg-panel rounded-lg border border-hairline overflow-hidden flex items-stretch">
          <div className="w-1 flex-shrink-0" style={{ background: aiSt.c }} />
          <div className="flex-1 px-6 py-5">
            <div className="flex items-center gap-2.5 mb-2.5">
              <span className="font-mono text-[12px] font-medium" style={{ color: aiSt.c }}>Code {result.status_code}</span>
              <span className="w-[3px] h-[3px] rounded-full bg-ink-ghost" />
              <span className="text-[13px] font-semibold text-ink-soft">{override ? 'AI status justification' : 'Status justification'}</span>
            </div>
            <p className="text-[13px] text-ink-soft leading-relaxed">{result.status_code_justification}</p>
          </div>
        </div>

        {/* Footer */}
        <p className="text-center text-[11.5px] text-ink-ghost pt-2">
          Generated by PGESCO·AI Multi-Agent Review · {today} · for engineering evaluation
        </p>
      </div>
    </div>
  );
}
