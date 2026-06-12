import { NextRequest, NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { extractTextFromPDF } from '@/lib/pdfParser';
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

interface SubmittalInfo {
  documentNumber: string;
  equipmentType: string;
  vendor: string;
  revisionLabel: string;
}

export const maxDuration = 300;
export const runtime = 'nodejs'; // pdf-parse + the Anthropic SDK need the Node runtime; streaming uses a ReadableStream.

// One timeout budget, layered consistently: each agent call is raced against
// AGENT_TIMEOUT_MS; the SDK client timeout sits just above it; the route's
// maxDuration (300s) is the outer ceiling.
const AGENT_TIMEOUT_MS = 110_000;
const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, timeout: 120_000 });

const MODEL = 'claude-sonnet-4-6';     // Senior Engineer synthesis — best reasoning
const FAST_MODEL = 'claude-haiku-4-5'; // Specialist passes — fast & cheap, run in parallel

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
  return { agent: 'Specification Compliance Agent', contributed: false, no_contribution_reason: reason, spec_document_identified: '', findings: [], spec_summary: '' };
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

  for (const f of standards.findings) {
    comments.push({ comment_number: n++, category: 'Technical', severity: f.severity, location: f.standard_reference || f.parameter, comment_text: f.comment, action_required: `Comply with ${f.standard_reference}: ${f.standard_requirement}` });
  }
  for (const f of pgesco.findings) {
    comments.push({ comment_number: n++, category: 'Procedural', severity: f.severity, location: f.parameter, comment_text: f.comment, action_required: f.pgesco_requirement });
  }
  for (const f of spec.findings) {
    comments.push({ comment_number: n++, category: 'Technical', severity: f.severity, location: f.parameter, comment_text: f.comment, action_required: `Revise to meet specification requirement: ${f.spec_requirement}` });
  }
  for (const f of past.findings) {
    comments.push({ comment_number: n++, category: 'Technical', severity: f.severity, location: f.parameter, comment_text: f.comment, action_required: `Align with previously approved value: ${f.past_approved_value}` });
  }

  const critical = comments.filter(c => c.severity === 'Critical').length;
  const major = comments.filter(c => c.severity === 'Major').length;
  const minor = comments.filter(c => c.severity === 'Minor').length;

  let status_code = '1';
  let status_code_text = 'Work May Proceed';
  if (critical > 0) { status_code = '3'; status_code_text = 'Rejected'; }
  else if (major > 0 || minor > 0) { status_code = '2'; status_code_text = 'Revise and Resubmit'; }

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
  model = FAST_MODEL
): Promise<AgentCallResult<T>> {
  const startedAt = Date.now();
  try {
    console.log(`[${agentName}] Starting (model: ${model}, maxTokens: ${maxTokens})...`);
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`${agentName} timed out after ${AGENT_TIMEOUT_MS / 1000}s`)), AGENT_TIMEOUT_MS)
    );
    const message = await Promise.race([
      client.messages.create({
        model,
        max_tokens: maxTokens,
        system: systemPrompt,
        tools: [tool],
        tool_choice: { type: 'tool', name: tool.name },
        messages: [{ role: 'user', content: userContent }],
      }),
      timeoutPromise,
    ]);

    const u = message.usage;
    // Total prompt tokens = uncached + cache-read + cache-write (all real input work).
    const tokensIn = u ? (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) : 0;
    const tokensOut = u?.output_tokens ?? 0;
    if (u) {
      console.log(`[${agentName}] usage: in=${u.input_tokens} cache_read=${u.cache_read_input_tokens ?? 0} cache_write=${u.cache_creation_input_tokens ?? 0} out=${u.output_tokens}`);
    }

    const toolUse = message.content.find(
      (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use' && b.name === tool.name
    );
    if (!toolUse) {
      console.error(`[${agentName}] No tool_use block in response (stop_reason: ${message.stop_reason})`);
      return { data: null, durationMs: Date.now() - startedAt, tokensIn, tokensOut };
    }
    console.log(`[${agentName}] SUCCESS`);
    return { data: toolUse.input as T, durationMs: Date.now() - startedAt, tokensIn, tokensOut };
  } catch (err) {
    console.error(`[${agentName}] FAILED:`, err);
    return { data: null, durationMs: Date.now() - startedAt, tokensIn: 0, tokensOut: 0 };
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
  try {
    const [specBuffer, dataSheetBuffer] = await Promise.all([
      spec.arrayBuffer().then(b => Buffer.from(b)),
      dataSheet.arrayBuffer().then(b => Buffer.from(b)),
    ]);
    [specContent, dataSheetContent] = await Promise.all([
      extractTextFromPDF(specBuffer),
      extractTextFromPDF(dataSheetBuffer),
    ]);
  } catch (err) {
    console.error('PDF extraction failed:', err);
    return NextResponse.json({ error: 'Could not read the uploaded PDFs. Please try again with valid PDF files.' }, { status: 422 });
  }

  if (!specContent.trim() || !dataSheetContent.trim()) {
    return NextResponse.json(
      { error: 'Could not read text from one of the PDFs. Scanned/image-only PDFs are not supported — please upload text-based PDF files.' },
      { status: 422 }
    );
  }

  const projectInfo = { projectName, contractNumber, ownerName, contractorName };
  const { specBlock, contextBlock } = buildSpecialistUserContent(specContent, dataSheetContent, projectInfo);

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
      const send = (event: ReviewStreamEvent) => controller.enqueue(encoder.encode(encodeSSE(event)));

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

        // ── Senior Engineer synthesis (Sonnet) with one automatic retry ──────
        send({ type: 'senior_start' });
        const seniorUserMessage = buildSeniorEngineerUserMessage(
          { standards: standardsResult, pgesco: pgescoResult, spec: specResult, pastExperience: pastResult },
          projectInfo,
          submittalInfo,
          previousRevision
        );

        let seniorCall = await callAgent<SeniorEngineerResult>(
          SENIOR_ENGINEER_SYSTEM_PROMPT, seniorUserMessage, SENIOR_ENGINEER_TOOL, 'Senior Engineer', 8000, MODEL
        );
        if (!seniorCall.data) {
          console.log('[Senior Engineer] First attempt failed, retrying...');
          seniorCall = await callAgent<SeniorEngineerResult>(
            SENIOR_ENGINEER_SYSTEM_PROMPT, seniorUserMessage, SENIOR_ENGINEER_TOOL, 'Senior Engineer (retry)', 8000, MODEL
          );
        }

        const seniorResult = seniorCall.data ?? buildFallbackSeniorEngineer(standardsResult, pgescoResult, specResult, pastResult, projectInfo, submittalInfo);
        const seniorMeta: AgentMeta = { durationMs: seniorCall.durationMs, tokensIn: seniorCall.tokensIn, tokensOut: seniorCall.tokensOut };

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
        controller.close();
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
