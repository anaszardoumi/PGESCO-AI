'use client';

import { useState } from 'react';
import { AgentReport, AgentFinding, AgentMeta, SeniorEngineerResult, StatusOverride } from '@/lib/types';
import StatusPill from './StatusPill';
import ReviewOutput from './ReviewOutput';

// Per-agent live phase while a review is streaming.
export type AgentLivePhase = 'idle' | 'analyzing' | 'contributed' | 'not_applicable';
export interface AgentLiveState {
  phase: AgentLivePhase;
  reason?: string;
}

// Names MUST match the server's agent_start/agent_done events and the machine page.
const AGENTS = [
  { name: 'Standards Agent', sub: 'IEEE & IEC standards', model: 'haiku-4-5' },
  { name: 'PGESCO Knowledge Agent', sub: 'PGESCO review experience', model: 'haiku-4-5' },
  { name: 'Specification Compliance Agent', sub: 'Specification extract', model: 'haiku-4-5' },
  { name: 'Past Experience Agent', sub: 'Historical records', model: 'haiku-4-5' },
];

const PHASE_COLOR: Record<AgentLivePhase, string> = {
  analyzing: '#2C6AD1',
  contributed: '#2E7D52',
  not_applicable: '#9C9B93',
  idle: '#C9C8C0',
};
const PHASE_LABEL: Record<AgentLivePhase, string> = {
  analyzing: 'Analyzing',
  contributed: 'Contributed',
  not_applicable: 'Not applicable',
  idle: 'Queued',
};
const SEV_HEX: Record<string, string> = { Critical: '#9F3E33', Major: '#A9742A', Minor: '#3E6FA8' };

function fmtTokens(n: number): string {
  if (n >= 10_000) return `${Math.round(n / 1000)}k`;
  if (n >= 1_000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}
function metaShort(m: AgentMeta): string | null {
  if (!m.durationMs) return null;
  const secs = (m.durationMs / 1000).toFixed(1);
  const tok = (m.tokensIn ?? 0) + (m.tokensOut ?? 0);
  return tok ? `${secs}s · ${fmtTokens(tok)} tok` : `${secs}s`;
}
function metaLong(m: AgentMeta, model: string): string | null {
  if (!m.durationMs) return null;
  const secs = (m.durationMs / 1000).toFixed(1);
  return `${secs}s · ${(m.tokensIn ?? 0).toLocaleString()} in / ${(m.tokensOut ?? 0).toLocaleString()} out · ${model}`;
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg aria-hidden="true" className={`w-4 h-4 text-ink-ghost flex-shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
    </svg>
  );
}

function Pulse({ color }: { color: string }) {
  return (
    <span aria-hidden="true" className="relative flex h-1.5 w-1.5">
      <span className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-60" style={{ background: color }} />
      <span className="relative inline-flex rounded-full h-1.5 w-1.5" style={{ background: color }} />
    </span>
  );
}

function FindingRow({ f }: { f: AgentFinding }) {
  const sev = SEV_HEX[f.severity] ?? '#6B6A62';
  return (
    <div className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
      <span className="w-1.5 h-1.5 rounded-full mt-[6px] flex-shrink-0" style={{ background: sev }} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[12.5px] font-medium text-ink-soft truncate">{f.label}</span>
          <span className="text-[11px] font-medium flex-shrink-0" style={{ color: sev }}>{f.severity}</span>
        </div>
        <p className="text-[12.5px] text-ink-muted leading-relaxed mt-0.5">{f.text}</p>
        {f.detail && <p className="font-mono text-[11px] text-ink-faint mt-1 leading-snug">{f.detail}</p>}
      </div>
    </div>
  );
}

interface ReviewPipelineProps {
  /** Reports keyed by agent name. Live: accumulates as agents finish. History: all four. */
  reports: Record<string, AgentReport>;
  /** Live phases for agents that haven't reported yet (running only). */
  liveAgents?: Record<string, AgentLiveState>;
  running: boolean;
  /** 0–100 for the senior progress bar while running. */
  progress?: number;
  phaseLabel?: string;
  /** The final review (history / completed). When present, the Senior row shows it. */
  review?: SeniorEngineerResult | null;
  seniorMeta?: AgentMeta;
  reviewProps?: { projectName: string; contractNumber: string; dataSheetName: string; responsibleEngineer?: string };
  /** Human override of the selected revision's status code, when one exists. */
  override?: StatusOverride;
  /** Opens the override modal (history view only). When omitted, no override button. */
  onOverride?: () => void;
}

export default function ReviewPipeline({
  reports, liveAgents, running, progress = 0, phaseLabel, review, seniorMeta, reviewProps, override, onOverride,
}: ReviewPipelineProps) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [seniorOpen, setSeniorOpen] = useState(true);

  function phaseFor(name: string): AgentLivePhase {
    const r = reports[name];
    if (r) return r.contributed ? 'contributed' : 'not_applicable';
    return liveAgents?.[name]?.phase ?? 'idle';
  }

  const phases = AGENTS.map(a => phaseFor(a.name));
  const doneCount = phases.filter(p => p === 'contributed' || p === 'not_applicable').length;
  const contributedCount = phases.filter(p => p === 'contributed').length;

  const seniorDone = !!review;
  const seniorRunning = running && !seniorDone;
  const seniorActive = seniorRunning && !!phaseLabel?.includes('Senior');
  const code = override?.status_code ?? review?.status_code ?? null;

  return (
    <div className="bg-panel rounded-lg border border-hairline overflow-hidden">
      {/* Run header */}
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-line gap-3">
        <div className="flex items-baseline gap-2 min-w-0">
          <span className="text-[13px] font-semibold text-ink-soft">Multi-agent review</span>
          <span className="text-[11.5px] text-ink-faint truncate hidden sm:inline">· 4 specialists + senior engineer</span>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {running ? <Pulse color="#2C6AD1" /> : <span className="w-1.5 h-1.5 rounded-full bg-status-ok" />}
          <span className="text-[12px] font-medium" style={{ color: running ? '#2C6AD1' : '#2E7D52' }}>
            {running ? `Running · ${doneCount} of 4 reported` : `Completed · ${contributedCount} of 4 contributed`}
          </span>
        </div>
      </div>

      {/* Specialist rows — collapsed by default */}
      {AGENTS.map((agent, i) => {
        const phase = phaseFor(agent.name);
        const report = reports[agent.name];
        const col = PHASE_COLOR[phase];
        const isOpen = !!open[agent.name];
        const short = report ? metaShort(report) : null;
        const findingCount = report?.contributed ? report.findings.length : 0;
        return (
          <div key={agent.name} className="border-b border-line">
            <button
              onClick={() => setOpen(o => ({ ...o, [agent.name]: !o[agent.name] }))}
              aria-expanded={isOpen}
              className="w-full flex items-center gap-3.5 px-5 py-3.5 text-left hover:bg-line/40 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-steel/50"
            >
              <span className="font-mono text-[12px] text-ink-ghost w-5 flex-shrink-0 tnum">{String(i + 1).padStart(2, '0')}</span>
              <span aria-hidden="true" className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: col }} />
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] font-semibold text-ink-soft leading-tight truncate">{agent.name}</span>
                <span className="block text-[11.5px] text-ink-faint truncate">{agent.sub}</span>
              </span>
              {findingCount > 0 && (
                <span className="font-mono text-[11px] text-ink-faint flex-shrink-0 hidden md:inline tnum">{findingCount} finding{findingCount !== 1 ? 's' : ''}</span>
              )}
              {short && <span className="font-mono text-[11px] text-ink-faint flex-shrink-0 hidden lg:inline tnum">{short}</span>}
              <span className="flex items-center gap-1.5 flex-shrink-0">
                {phase === 'analyzing' && <Pulse color={col} />}
                <span className="text-[11px] font-medium w-[82px] text-right" style={{ color: col }}>{PHASE_LABEL[phase]}</span>
              </span>
              <Chevron open={isOpen} />
            </button>

            {isOpen && (
              <div className="px-5 pb-4 pt-0.5 bg-paper/50 border-t border-line/70">
                {report ? (
                  <>
                    <p className="text-[12.5px] text-ink-muted leading-relaxed pt-3">{report.summary}</p>
                    {report.contributed && report.findings.length > 0 && (
                      <div className="mt-3 divide-y divide-line border-t border-line">
                        {report.findings.map((f, fi) => <FindingRow key={fi} f={f} />)}
                      </div>
                    )}
                    {metaLong(report, agent.model) && (
                      <p className="font-mono text-[10.5px] text-ink-ghost mt-3 tnum">{metaLong(report, agent.model)}</p>
                    )}
                  </>
                ) : (
                  <p className="text-[12.5px] text-ink-faint pt-3">
                    {phase === 'analyzing' ? 'Analyzing the data sheet against this agent’s domain…' : 'Queued — waiting to start.'}
                  </p>
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* Senior Engineer row — expanded by default; holds the final coded review */}
      <div>
        <button
          onClick={() => setSeniorOpen(v => !v)}
          aria-expanded={seniorOpen}
          className="w-full flex items-center gap-3.5 px-5 py-4 text-left bg-paper/60 hover:bg-line/40 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-steel/50"
        >
          <span aria-hidden="true" className="w-7 h-7 rounded-md bg-navy text-white flex items-center justify-center flex-shrink-0">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-semibold text-ink leading-tight">Senior Engineer</span>
            <span className="block text-[11.5px] text-ink-faint truncate">
              {seniorDone ? 'Consolidated review & status decision' : seniorActive ? 'Synthesizing the four specialist reports…' : 'Awaiting the specialist reports'}
            </span>
          </span>
          {seniorDone && seniorMeta && metaShort(seniorMeta) && (
            <span className="font-mono text-[11px] text-ink-faint flex-shrink-0 hidden lg:inline tnum">{metaShort(seniorMeta)}</span>
          )}
          {seniorActive && <Pulse color="#2C6AD1" />}
          {code && <StatusPill code={code} size="xs" />}
          <Chevron open={seniorOpen} />
        </button>

        {seniorOpen && (
          <div className="border-t border-line">
            {seniorDone && review && reviewProps ? (
              <div className="p-5">
                <ReviewOutput
                  embedded
                  result={review}
                  projectName={reviewProps.projectName}
                  contractNumber={reviewProps.contractNumber}
                  dataSheetName={reviewProps.dataSheetName}
                  responsibleEngineer={reviewProps.responsibleEngineer}
                  override={override}
                  onOverride={onOverride}
                />
                {seniorMeta && metaLong(seniorMeta, 'sonnet-4-6') && (
                  <p className="font-mono text-[10.5px] text-ink-ghost mt-4 text-center tnum">{metaLong(seniorMeta, 'sonnet-4-6')}</p>
                )}
              </div>
            ) : (
              <div className="p-6">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-[13px] font-semibold text-accent">{phaseLabel ?? 'Specialist analysis'}</span>
                  <span className="font-mono text-[16px] font-medium text-accent tnum">{progress}%</span>
                </div>
                <p className="text-[13px] text-ink-muted leading-relaxed mb-4 max-w-2xl">
                  {seniorActive
                    ? 'Consolidating the four specialist findings into a single coded engineering review with numbered comments and a formal status decision.'
                    : `${doneCount} of 4 specialist agents have reported. Each evaluates the data sheet against its own domain — standards, PGESCO experience, the specification, and historical records.`}
                </p>
                <div className="h-1 rounded-full bg-line overflow-hidden">
                  <div className="h-full rounded-full bg-accent transition-all duration-700" style={{ width: `${progress}%` }} />
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
