import { NextRequest, NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { extractPdfPages, assessExtraction, buildExtractionNote, buildTranscriptionNote } from '@/lib/pdfExtraction';
import {
  STANDARDS_AGENT_SYSTEM_PROMPT, STANDARDS_AGENT_TOOL,
  PGESCO_AGENT_SYSTEM_PROMPT, PGESCO_AGENT_TOOL,
  SPEC_AGENT_SYSTEM_PROMPT, SPEC_AGENT_TOOL,
  PAST_EXPERIENCE_AGENT_SYSTEM_PROMPT, PAST_EXPERIENCE_AGENT_TOOL,
  SENIOR_ENGINEER_SYSTEM_PROMPT, SENIOR_ENGINEER_TOOL,
  buildSpecialistUserContent,
  buildSeniorEngineerUserMessage,
} from '@/lib/prompts';
import {
  StandardsAgentResult,
  PGESCOAgentResult,
  SpecAgentResult,
  PastExperienceAgentResult,
  SeniorEngineerResult,
  FormalComment,
  AgentStatus,
  AgentReport,
  AgentFinding,
  AgentMeta,
  PreviousRevisionContext,
} from '@/lib/types';
import { encodeSSE, ReviewStreamEvent } from '@/lib/sse';
import { sanitizeSeniorSeverities } from '@/lib/severity';

interface SubmittalInfo {
  documentNumber: string;
  equipmentType: string;
  vendor: string;
  revisionLabel: string;
}

// Outer ceiling. The TYPED path is specialists(110) + senior(180) = 290 < 300.
// The SCANNED path adds the vision pass before them (vision 60 + 110 + 180 ≈ 350
// worst case), so the ceiling is raised to give that exceptional path headroom.
// (On a local demo maxDuration is advisory; the real limit is the client abort,
// raised to match in the submittal page.)
export const maxDuration = 800;
export const runtime = 'nodejs'; // pdf-parse + the Anthropic SDK need the Node runtime; streaming uses a ReadableStream.

// Generous, consistent timeout budget so nothing fails mid-demo. Specialists run
// in parallel; the senior runs after. Worst case: vision(90) + specialists(150
// parallel) + senior(240) + extraction ≈ 500s — comfortably under maxDuration(800)
// and the client abort(600s). These ceilings are safety nets; a typical run is
// 2-4 min. Every call overrides the SDK timeout per-request, so the global below
// only needs to sit above the largest single call.
const AGENT_TIMEOUT_MS = 210_000;        // specialists (Haiku). The Spec agent reads the full ~155K MR and is the
                                         // slow one — it hit the old 150s ceiling. 210s gives it room; still fits
                                         // specialists(210 parallel) + senior(240) + vision(90) under the 600s client abort.
const SENIOR_TIMEOUT_MS = 240_000;       // senior synthesis of a large, comprehensive review
const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, timeout: 260_000 });

const MODEL = 'claude-sonnet-4-6';     // Senior Engineer synthesis — best reasoning
const FAST_MODEL = 'claude-haiku-4-5'; // Specialist passes — fast & cheap, run in parallel
const SENIOR_MAX_TOKENS = 24000;       // generous headroom so even a large comment sheet + full revision
                                       // comparison never truncates mid-JSON (model max is 64K; the 240s
                                       // timeout bounds runaway generation well before this cap is reached).

// Vision transcription of scanned/handwritten pages. When a data sheet has pages
// with no text layer (photographed/handwritten), we send the PDF to a vision pass
// that reads those pages so the comparison sees their content instead of "missing".
// Best-effort and fully guarded: any failure (no key, oversize, timeout) returns
// '' and the pipeline falls back to the safe "submitted but not verifiable" note.
const VISION_MODEL = FAST_MODEL;          // Haiku 4.5 reads typed + handwritten scans well, fast & cheap
const VISION_MAX_TOKENS = 16000;          // headroom to transcribe many scanned pages without truncating
const VISION_TIMEOUT_MS = 90_000;         // room to read a multi-page scanned appendix without timing out
const VISION_MAX_PDF_BYTES = 20 * 1024 * 1024; // base64 of this stays under the API's 32 MB document limit
const VISION_MAX_PAGES = 100;                  // the API's per-document page limit

const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

function validatePdf(file: unknown, label: string): string | null {
  if (!(file instanceof File)) return `${label} is required.`;
  if (file.size === 0) return `${label} is empty.`;
  if (file.size > MAX_FILE_BYTES) return `${label} exceeds the 25 MB size limit.`;
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (!isPdf) return `${label} must be a PDF file.`;
  return null;
}

// ─── Fallbacks for any agent that errors ─────────────────────────────────────
function fallbackStandardsAgent(reason: string): StandardsAgentResult {
  return { agent: 'Standards Agent', contributed: false, no_contribution_reason: reason, applicable_standards: [], findings: [], standards_summary: '' };
}
function fallbackPGESCOAgent(reason: string): PGESCOAgentResult {
  return { agent: 'PGESCO Knowledge Agent', contributed: false, no_contribution_reason: reason, findings: [], pgesco_summary: '' };
}
function fallbackSpecAgent(reason: string): SpecAgentResult {
  // equipment_type_matches defaults true so an agent *error* never raises a false
  // "check the equipment type" warning — only a deliberate mismatch verdict does.
  return { agent: 'Specification Compliance Agent', contributed: false, no_contribution_reason: reason, equipment_type_matches: true, spec_document_identified: '', findings: [], spec_summary: '' };
}
function fallbackPastAgent(reason: string): PastExperienceAgentResult {
  return { agent: 'Past Experience Agent', contributed: false, no_contribution_reason: reason, reference_documents: [], findings: [], experience_summary: '' };
}

function buildFallbackSeniorEngineer(
  standards: StandardsAgentResult,
  pgesco: PGESCOAgentResult,
  spec: SpecAgentResult,
  past: PastExperienceAgentResult,
  projectInfo: { projectName: string; contractNumber: string; ownerName: string; contractorName: string },
  submittalInfo?: SubmittalInfo
): SeniorEngineerResult {
  const comments: FormalComment[] = [];
  let n = 1;

  // Keep the section grouping + terse one-liners even on the deterministic
  // fallback path, so a synthesis failure degrades in the same visual style as a
  // live review (reference carries the requirement; no verbose action block).
  // The deterministic aggregator cannot apply the live Senior's VERIFY-BEFORE-YOU-
  // REJECT gate, so it cannot trust a specialist "Critical" (it may be a misread
  // or unverifiable value). It therefore DEMOTES every Critical to Major here and
  // never rejects — under-escalating is safe; a real Code 3 only comes from the
  // live Senior's reasoning.
  const capSeverity = (s: 'Critical' | 'Major' | 'Minor'): 'Critical' | 'Major' | 'Minor' => (s === 'Critical' ? 'Major' : s);
  for (const f of standards.findings) {
    comments.push({ comment_number: n++, category: 'Technical', section: 'Tests & Inspections', severity: capSeverity(f.severity), location: f.parameter, reference: f.standard_reference, comment_text: f.comment });
  }
  for (const f of pgesco.findings) {
    comments.push({ comment_number: n++, category: 'Procedural', section: 'General', severity: capSeverity(f.severity), location: f.parameter, comment_text: f.comment });
  }
  for (const f of spec.findings) {
    comments.push({ comment_number: n++, category: 'Technical', section: 'Design Data', severity: capSeverity(f.severity), location: f.parameter, comment_text: f.comment });
  }
  // Only carry Past Experience findings when that agent actually contributed —
  // when gated off (non-bus-duct equipment) it must not reach the rendered sheet.
  if (past.contributed) {
    for (const f of past.findings) {
      comments.push({ comment_number: n++, category: 'Technical', section: 'Design Data', severity: capSeverity(f.severity), location: f.parameter, comment_text: f.comment });
    }
  }

  const critical = 0; // demoted above — the safety net never asserts a Critical
  const major = comments.filter(c => c.severity === 'Major').length;
  const minor = comments.filter(c => c.severity === 'Minor').length;

  // Caps at Code 2: the deterministic fallback never rejects (Code 3).
  let status_code = '1';
  let status_code_text = 'Work May Proceed';
  if (major > 0 || minor > 0) { status_code = '2'; status_code_text = 'Revise and Resubmit'; }

  return {
    document_info: { equipment_type: submittalInfo?.equipmentType ?? '', vendor: submittalInfo?.vendor ?? '', document_number: submittalInfo?.documentNumber ?? '', revision: submittalInfo?.revisionLabel ?? '', date: new Date().toISOString().split('T')[0], project: projectInfo.projectName, contract_number: projectInfo.contractNumber },
    executive_summary: `Review compiled directly from specialist agent findings. ${critical} critical, ${major} major, and ${minor} minor findings identified. Note: Senior Engineer synthesis was unavailable; findings are listed as reported by each specialist agent.`,
    agents_contributed: [
      { agent_name: 'Standards Agent', contributed: standards.contributed, reason: standards.no_contribution_reason },
      { agent_name: 'PGESCO Knowledge Agent', contributed: pgesco.contributed, reason: pgesco.no_contribution_reason },
      { agent_name: 'Specification Compliance Agent', contributed: spec.contributed, reason: spec.no_contribution_reason },
      { agent_name: 'Past Experience Agent', contributed: past.contributed, reason: past.no_contribution_reason },
    ],
    formal_comments: comments,
    status_code,
    status_code_text,
    status_code_justification: `Determined from ${critical} critical, ${major} major, and ${minor} minor findings across all specialist agents.`,
    total_findings: { critical, major, minor },
  };
}

interface AgentCallResult<T> {
  data: T | null;
  durationMs: number;
  tokensIn: number;
  tokensOut: number;
}

// ─── Single agent call: forces a schema-valid tool call and returns its input,
//     plus wall-clock duration and token usage for the live pipeline view. ──────
async function callAgent<T>(
  systemPrompt: string,
  userContent: string | Anthropic.ContentBlockParam[],
  tool: Anthropic.Tool,
  agentName: string,
  maxTokens = 64000, // headroom so a forced tool call is never truncated mid-JSON
  model = FAST_MODEL,
  timeoutMs = AGENT_TIMEOUT_MS
): Promise<AgentCallResult<T>> {
  const startedAt = Date.now();
  // We STREAM the response rather than awaiting a single non-streaming create().
  // A forced tool call can produce a large JSON (esp. the Senior synthesis of a
  // content-rich revision review); a non-streaming request gets abandoned by the
  // HTTP timeout before that JSON finishes, which truncated the output or tripped
  // the race. Streaming + finalMessage() lets the model finish, and our own
  // AbortController bounds the wall clock. The per-request timeout override is
  // required: the client default (120s) would otherwise abort the Senior's
  // longer budget early.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    console.log(`[${agentName}] Starting (model: ${model}, maxTokens: ${maxTokens}, timeout: ${timeoutMs / 1000}s)...`);
    const stream = client.messages.stream(
      {
        model,
        max_tokens: maxTokens,
        system: systemPrompt,
        tools: [tool],
        tool_choice: { type: 'tool', name: tool.name },
        messages: [{ role: 'user', content: userContent }],
      },
      { signal: controller.signal, timeout: timeoutMs + 15_000 }
    );
    const message = await stream.finalMessage();

    const u = message.usage;
    // Total prompt tokens = uncached + cache-read + cache-write (all real input work).
    const tokensIn = u ? (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) : 0;
    const tokensOut = u?.output_tokens ?? 0;
    if (u) {
      console.log(`[${agentName}] usage: in=${u.input_tokens} cache_read=${u.cache_read_input_tokens ?? 0} cache_write=${u.cache_creation_input_tokens ?? 0} out=${u.output_tokens} stop=${message.stop_reason}`);
    }

    const toolUse = message.content.find(
      (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use' && b.name === tool.name
    );
    if (!toolUse) {
      console.error(`[${agentName}] No tool_use block in response (stop_reason: ${message.stop_reason})`);
      return { data: null, durationMs: Date.now() - startedAt, tokensIn, tokensOut };
    }
    if (message.stop_reason === 'max_tokens') {
      // Output hit the cap — the tool JSON is likely truncated. Treat as a failure
      // so the caller falls back rather than persisting a half-built review.
      console.error(`[${agentName}] Hit max_tokens (${maxTokens}); tool JSON truncated — discarding`);
      return { data: null, durationMs: Date.now() - startedAt, tokensIn, tokensOut };
    }
    console.log(`[${agentName}] SUCCESS`);
    return { data: toolUse.input as T, durationMs: Date.now() - startedAt, tokensIn, tokensOut };
  } catch (err) {
    console.error(`[${agentName}] FAILED:`, err);
    return { data: null, durationMs: Date.now() - startedAt, tokensIn: 0, tokensOut: 0 };
  } finally {
    clearTimeout(timer);
  }
}

// ─── Vision transcription of scanned pages ───────────────────────────────────
// Sends the whole PDF as a base64 document block (Claude reads it page-by-page,
// including OCR/vision on image-only pages) and asks for a faithful transcription
// of the listed scanned pages. Returns the transcription text, or '' on any
// failure so the caller can fall back to the safe "unverifiable" note.
async function transcribeScannedPages(
  pdfBuffer: Buffer,
  label: string,
  pageNums: number[],
  pageCount: number
): Promise<string> {
  if (pageNums.length === 0) return '';
  if (pdfBuffer.byteLength > VISION_MAX_PDF_BYTES || pageCount > VISION_MAX_PAGES) {
    console.warn(`[Vision] Skipping transcription of ${label}: ${pdfBuffer.byteLength} bytes / ${pageCount} pages exceeds limits`);
    return '';
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), VISION_TIMEOUT_MS);
  try {
    const list = pageNums.join(', ');
    const prompt = `This PDF is the ${label}. Page(s) ${list} are scanned images (drawings, or signed/handwritten forms) with no machine-readable text layer. Transcribe ALL content on those page(s) into clear plain text: every field/parameter name, its value and units, and any handwritten notes or red engineer markups. Preserve every number exactly. Group your output under "Page N:" headers, one per transcribed page. If something is genuinely illegible, write [illegible] rather than guessing. Do not summarise, interpret, or add commentary — output only the transcription of those page(s).`;
    const content: Anthropic.ContentBlockParam[] = [
      { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdfBuffer.toString('base64') } },
      { type: 'text', text: prompt },
    ];
    console.log(`[Vision] Transcribing ${label} pages ${list} (model: ${VISION_MODEL})...`);
    const stream = client.messages.stream(
      { model: VISION_MODEL, max_tokens: VISION_MAX_TOKENS, messages: [{ role: 'user', content }] },
      { signal: controller.signal, timeout: VISION_TIMEOUT_MS + 15_000 }
    );
    const message = await stream.finalMessage();
    const text = message.content
      .filter((b): b is Anthropic.TextBlock => b.type === 'text')
      .map(b => b.text)
      .join('\n')
      .trim();
    console.log(`[Vision] ${label}: transcribed ${text.length} chars (stop=${message.stop_reason})`);
    return text;
  } catch (err) {
    console.error(`[Vision] Transcription of ${label} FAILED (continuing with safe note):`, err);
    return '';
  } finally {
    clearTimeout(timer);
  }
}

// ─── Normalise each specialist's typed findings into the shared display shape ──
const join = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ');

function summarise(provided: string | undefined, count: number, domain: string): string {
  if (provided && provided.trim()) return provided.trim();
  return count
    ? `Identified ${count} deviation${count !== 1 ? 's' : ''} in the ${domain} review.`
    : `Reviewed the data sheet against ${domain}; no deviations identified.`;
}

function standardsToReport(r: StandardsAgentResult): { summary: string; findings: AgentFinding[] } {
  return {
    summary: summarise(r.standards_summary, r.findings.length, 'applicable IEEE/IEC standards'),
    findings: r.findings.map(f => ({
      label: f.parameter, severity: f.severity, text: f.comment,
      detail: join(f.standard_reference, f.standard_requirement && `requires ${f.standard_requirement}`, f.submitted_value && `submitted ${f.submitted_value}`),
    })),
  };
}
function pgescoToReport(r: PGESCOAgentResult): { summary: string; findings: AgentFinding[] } {
  return {
    summary: summarise(r.pgesco_summary, r.findings.length, 'PGESCO review rules'),
    findings: r.findings.map(f => ({
      label: f.parameter, severity: f.severity, text: f.comment,
      detail: join(f.issue, f.pgesco_requirement),
    })),
  };
}
function specToReport(r: SpecAgentResult): { summary: string; findings: AgentFinding[] } {
  return {
    summary: summarise(r.spec_summary, r.findings.length, 'the specification extract'),
    findings: r.findings.map(f => ({
      label: f.parameter, severity: f.severity, text: f.comment,
      detail: join(f.spec_requirement && `spec: ${f.spec_requirement}`, f.submitted_value && `submitted: ${f.submitted_value}`, f.compliant ? 'compliant' : 'non-compliant'),
    })),
  };
}
function pastToReport(r: PastExperienceAgentResult): { summary: string; findings: AgentFinding[] } {
  return {
    summary: summarise(r.experience_summary, r.findings.length, 'previously approved submittals'),
    findings: r.findings.map(f => ({
      label: f.parameter, severity: f.severity, text: f.comment,
      detail: join(f.past_approved_value && `previously approved: ${f.past_approved_value}`, f.submitted_value && `submitted: ${f.submitted_value}`, f.deviation),
    })),
  };
}

export async function POST(request: NextRequest) {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: 'Could not read the upload. Please try again.' }, { status: 400 });
  }

  const projectName = (formData.get('projectName') as string) ?? '';
  const contractNumber = (formData.get('contractNumber') as string) ?? '';
  const ownerName = (formData.get('ownerName') as string) ?? '';
  const contractorName = (formData.get('contractorName') as string) ?? '';
  const specFile = formData.get('specFile');
  const dataSheetFile = formData.get('dataSheetFile');

  // Submittal (machine) metadata + optional previous-revision context.
  const submittalInfo: SubmittalInfo = {
    documentNumber: (formData.get('documentNumber') as string) ?? '',
    equipmentType: (formData.get('equipmentType') as string) ?? '',
    vendor: (formData.get('vendor') as string) ?? '',
    revisionLabel: (formData.get('revisionLabel') as string) ?? 'Rev 0',
  };
  let previousRevision: PreviousRevisionContext | null = null;
  const previousRaw = formData.get('previousRevision');
  if (typeof previousRaw === 'string' && previousRaw.trim()) {
    try { previousRevision = JSON.parse(previousRaw) as PreviousRevisionContext; } catch { previousRevision = null; }
  }

  // ── Validate uploads server-side (before the stream opens, so the client can
  //    show a normal error response and never sees a half-open stream). ──────
  const specError = validatePdf(specFile, 'Specification file');
  const dataError = validatePdf(dataSheetFile, 'Data sheet file');
  if (specError || dataError) {
    return NextResponse.json({ error: specError || dataError }, { status: 400 });
  }
  const spec = specFile as File;
  const dataSheet = dataSheetFile as File;

  let specContent: string;
  let dataSheetContent: string;
  let extractionNote = '';
  try {
    const [specBuffer, dataSheetBuffer] = await Promise.all([
      spec.arrayBuffer().then(b => Buffer.from(b)),
      dataSheet.arrayBuffer().then(b => Buffer.from(b)),
    ]);
    const [specExtract, dataExtract] = await Promise.all([
      extractPdfPages(specBuffer),
      extractPdfPages(dataSheetBuffer),
    ]);
    specContent = specExtract.text;
    dataSheetContent = dataExtract.text;

    // Per-page legibility. A fully image-only PDF is rejected; a *partially*
    // scanned one (e.g. a data sheet whose appendix/drawing pages are scans)
    // proceeds, but we attach a note so the agents treat the unreadable pages as
    // unverified rather than reporting them as "not submitted".
    const specAssess = assessExtraction(specExtract.pages);
    const dataAssess = assessExtraction(dataExtract.pages);
    if (specAssess.status === 'unreadable' || dataAssess.status === 'unreadable') {
      const which = specAssess.status === 'unreadable' ? 'specification' : 'vendor data sheet';
      return NextResponse.json(
        { error: `The ${which} PDF has no machine-readable text — it appears to be scanned/image-only. Please upload a text-based PDF (or one with an OCR text layer).` },
        { status: 422 }
      );
    }

    // When the data sheet has scanned/handwritten pages, read them with a vision
    // pass so the comparison sees their actual content. On success we prepend the
    // transcription and switch to the transcription note; on any failure we keep
    // the safe "submitted but not machine-verifiable" note so nothing breaks.
    let dataNote: string;
    if (dataAssess.status === 'partial') {
      const transcription = await transcribeScannedPages(
        dataSheetBuffer, 'vendor data sheet', dataAssess.unreadablePages, dataAssess.pageCount
      );
      if (transcription) {
        // Prepend the transcription: the per-document char cap in
        // buildSpecialistUserContent could otherwise truncate it away if the
        // machine-readable text already fills the budget, and the note tells the
        // model to trust it as authoritative — so it must never be the part cut.
        const pagesList = dataAssess.unreadablePages.join(', ');
        dataSheetContent = `=== VISION TRANSCRIPTION OF SCANNED PAGES (pages ${pagesList}) ===\n${transcription}\n\n=== MACHINE-READABLE DATA SHEET TEXT ===\n${dataSheetContent}`;
        dataNote = buildTranscriptionNote('vendor data sheet', dataAssess.unreadablePages);
      } else {
        dataNote = buildExtractionNote('vendor data sheet', dataAssess);
      }
    } else {
      dataNote = buildExtractionNote('vendor data sheet', dataAssess);
    }
    extractionNote = [
      dataNote,
      buildExtractionNote('specification extract', specAssess),
    ].filter(Boolean).join('\n\n');
  } catch (err) {
    console.error('PDF extraction failed:', err);
    return NextResponse.json({ error: 'Could not read the uploaded PDFs. Please try again with valid PDF files.' }, { status: 422 });
  }

  // Does the submittal already carry the PGESCO standard cover page? The marker is
  // the PGESCo engineer header ("Power Generation Engineering and Services Company"),
  // which appears on every PGESCO cover and never on the vendor's proprietary (Alfa)
  // cover. CRITICAL: that designation is rendered as a stacked logo, so pdf-parse
  // splits it across separate lines ("POWER GENERATION\nENGINEERING\nAND SERVICES
  // COMPANY"); a space-literal regex therefore MISSED it and the backstop wrongly
  // injected a "use the PGESCO cover" comment on Rev 1/Rev 2 that DO carry the cover.
  // Fix: collapse whitespace before matching, and also accept the Egyptian Electricity
  // Holding Company owner block, which extracts cleanly on the same cover page.
  // Used to drop that comment when the cover is present and add it when it is absent.
  const coverText = dataSheetContent.replace(/\s+/g, ' ');
  const hasPgescoCover =
    /power generation engineering (and|&) services/i.test(coverText) ||
    /egyptian electricity holding company/i.test(coverText);

  const projectInfo = { projectName, contractNumber, ownerName, contractorName };
  const { specBlock, contextBlock } = buildSpecialistUserContent(specContent, dataSheetContent, projectInfo, extractionNote, submittalInfo.equipmentType);

  // The spec block is large and identical across every submittal reviewed
  // against this spec, so it carries the cache breakpoint. The per-submittal
  // context (data sheet) follows it uncached. Repeat reviews of the same spec
  // read the spec from cache instead of re-billing it at full price.
  const specialistContent: Anthropic.ContentBlockParam[] = [
    { type: 'text', text: specBlock, cache_control: { type: 'ephemeral' } },
    { type: 'text', text: contextBlock },
  ];

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      // Guard every enqueue: once the client disconnects (its abort/timeout) or the
      // route hits maxDuration, the controller is closed and enqueue throws
      // ERR_INVALID_STATE. Stop emitting instead of crashing the handler.
      let streamClosed = false;
      const send = (event: ReviewStreamEvent) => {
        if (streamClosed) return;
        try {
          controller.enqueue(encoder.encode(encodeSSE(event)));
        } catch {
          streamClosed = true;
        }
      };

      try {
        // ── Run all 4 specialist agents in parallel. Each agent emits an
        //    `agent_start` immediately and an `agent_done` carrying its real
        //    contributed/not-applicable status the moment its call settles —
        //    so the four cards light up and resolve independently, live. ────
        const runSpecialist = async <T extends { contributed: boolean; no_contribution_reason?: string }>(
          name: string,
          systemPrompt: string,
          tool: Anthropic.Tool,
          fallback: (reason: string) => T,
          toReport: (r: T) => { summary: string; findings: AgentFinding[] }
        ): Promise<{ result: T; report: AgentReport }> => {
          send({ type: 'agent_start', agent: name });
          const call = await callAgent<T>(systemPrompt, specialistContent, tool, name);
          const resolved = call.data ?? fallback('Agent encountered an error during processing');
          const mapped = toReport(resolved);
          const report: AgentReport = {
            name,
            contributed: resolved.contributed,
            reason: resolved.no_contribution_reason,
            summary: resolved.contributed ? mapped.summary : (resolved.no_contribution_reason ?? mapped.summary),
            findings: resolved.contributed ? mapped.findings : [],
            durationMs: call.durationMs,
            tokensIn: call.tokensIn,
            tokensOut: call.tokensOut,
          };
          send({ type: 'agent_done', agent: name, report });
          return { result: resolved, report };
        };

        const [standards, pgesco, spec, past] = await Promise.all([
          runSpecialist<StandardsAgentResult>('Standards Agent', STANDARDS_AGENT_SYSTEM_PROMPT, STANDARDS_AGENT_TOOL, fallbackStandardsAgent, standardsToReport),
          runSpecialist<PGESCOAgentResult>('PGESCO Knowledge Agent', PGESCO_AGENT_SYSTEM_PROMPT, PGESCO_AGENT_TOOL, fallbackPGESCOAgent, pgescoToReport),
          runSpecialist<SpecAgentResult>('Specification Compliance Agent', SPEC_AGENT_SYSTEM_PROMPT, SPEC_AGENT_TOOL, fallbackSpecAgent, specToReport),
          runSpecialist<PastExperienceAgentResult>('Past Experience Agent', PAST_EXPERIENCE_AGENT_SYSTEM_PROMPT, PAST_EXPERIENCE_AGENT_TOOL, fallbackPastAgent, pastToReport),
        ]);
        const standardsResult = standards.result;
        const pgescoResult = pgesco.result;
        const specResult = spec.result;
        const pastResult = past.result;
        const agentReports: AgentReport[] = [standards.report, pgesco.report, spec.report, past.report];

        const agentStatuses: AgentStatus[] = [
          { name: 'Standards Agent', contributed: standardsResult.contributed, reason: standardsResult.no_contribution_reason },
          { name: 'PGESCO Knowledge Agent', contributed: pgescoResult.contributed, reason: pgescoResult.no_contribution_reason },
          { name: 'Specification Compliance Agent', contributed: specResult.contributed, reason: specResult.no_contribution_reason },
          { name: 'Past Experience Agent', contributed: pastResult.contributed, reason: pastResult.no_contribution_reason },
        ];

        // ── Senior Engineer synthesis (Sonnet), single streamed attempt ──────
        send({ type: 'senior_start' });
        const seniorUserMessage = buildSeniorEngineerUserMessage(
          { standards: standardsResult, pgesco: pgescoResult, spec: specResult, pastExperience: pastResult },
          projectInfo,
          submittalInfo,
          previousRevision,
          extractionNote
        );

        // Single streamed attempt with a generous budget. A blind retry on
        // timeout only re-incurred the same long generation from scratch and
        // pushed the route past its 300s ceiling, so on failure we fall straight
        // back to the deterministic builder instead.
        const seniorCall = await callAgent<SeniorEngineerResult>(
          SENIOR_ENGINEER_SYSTEM_PROMPT, seniorUserMessage, SENIOR_ENGINEER_TOOL, 'Senior Engineer', SENIOR_MAX_TOKENS, MODEL, SENIOR_TIMEOUT_MS
        );

        const seniorResult = sanitizeSeniorSeverities(
          seniorCall.data ?? buildFallbackSeniorEngineer(standardsResult, pgescoResult, specResult, pastResult, projectInfo, submittalInfo),
          { hasPgescoCover }
        );
        const seniorMeta: AgentMeta = { durationMs: seniorCall.durationMs, tokensIn: seniorCall.tokensIn, tokensOut: seniorCall.tokensOut };

        // Equipment-type mismatch notice: when the selected type doesn't match the
        // uploaded spec/data sheet, the Spec + Past-Experience agents deliberately
        // stand down — surface a clear "check the equipment type" banner so the
        // engineer fixes the label rather than wondering why two agents are blank.
        if (specResult.equipment_type_matches === false) {
          const detected = specResult.detected_equipment_type?.trim();
          const entered = submittalInfo.equipmentType || 'the selected type';
          seniorResult.equipment_notice = `Check the equipment type: this submittal is registered as "${entered}", but the uploaded specification and data sheet appear to be for ${detected || 'a different equipment type'}. The specification-compliance and past-experience checks were skipped because of this mismatch — correct the equipment type and re-run for a full review.`;
        }

        // Identical payload shape to the old JSON response — the client builds
        // the same Revision from it, so all storage code is unchanged. The added
        // agentReports/seniorMeta carry per-agent findings + timing for the
        // pipeline view; persisted alongside the revision.
        send({
          type: 'result',
          result: { seniorEngineerResult: seniorResult, agentStatuses, agentReports, seniorMeta },
          dataSheetName: dataSheet.name,
          dataSheetSize: dataSheet.size,
        });
        send({ type: 'done' });
      } catch (error) {
        console.error('Review API error:', error);
        const message = error instanceof Error ? error.message : 'An unexpected error occurred';
        send({ type: 'error', message });
      } finally {
        streamClosed = true;
        try { controller.close(); } catch { /* already closed by an upstream abort */ }
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no', // disable proxy buffering so frames flush immediately
    },
  });
}
