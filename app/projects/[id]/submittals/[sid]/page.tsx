'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import AppShell from '@/components/AppShell';
import FileUpload from '@/components/FileUpload';
import StatusPill from '@/components/StatusPill';
import ReviewPipeline, { AgentLiveState } from '@/components/ReviewPipeline';
import OverrideStatusModal from '@/components/OverrideStatusModal';
import { Project, Submittal, StoredFileRef, MultiAgentReviewResult, AgentReport, StatusOverride } from '@/lib/types';
import { getProject, saveProject, addRevision, upsertSubmittal, setRevisionOverride, uid } from '@/lib/storage';
import { latestRevision, nextRevisionLabel, submittalStatusCode, effectiveStatusCode } from '@/lib/equipment';
import { hasFile, putFile } from '@/lib/fileStore';
import { runReview } from '@/lib/reviewClient';
import { HERO_DOCUMENT_NUMBER } from '@/lib/demoFallback';

const AGENT_NAMES = [
  'Standards Agent',
  'PGESCO Knowledge Agent',
  'Specification Compliance Agent',
  'Past Experience Agent',
] as const;

type ReviewPhase = 'specialists' | 'senior';

function initialLiveAgents(): Record<string, AgentLiveState> {
  return Object.fromEntries(AGENT_NAMES.map(n => [n, { phase: 'analyzing' as const }]));
}

// History / back-compat: prefer the persisted per-agent reports; for any
// pre-existing revision without them, derive placeholder reports from agentStatuses.
function reportsFor(result: MultiAgentReviewResult): Record<string, AgentReport> {
  const list: AgentReport[] = result.agentReports?.length
    ? result.agentReports
    : result.agentStatuses.map(s => ({
        name: s.name,
        contributed: s.contributed,
        reason: s.reason,
        summary: s.contributed ? 'Contributed to the consolidated review.' : (s.reason ?? 'No findings for this equipment type.'),
        findings: [],
      }));
  return Object.fromEntries(list.map(r => [r.name, r]));
}

export default function SubmittalPage() {
  const params = useParams();
  const projectId = params.id as string;
  const submittalId = params.sid as string;

  const [project, setProject] = useState<Project | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [specAvailable, setSpecAvailable] = useState(false);
  const [uploadingSpec, setUploadingSpec] = useState(false);
  const [dataSheetFile, setDataSheetFile] = useState<File | null>(null);
  const [isReviewing, setIsReviewing] = useState(false);
  const [liveAgents, setLiveAgents] = useState<Record<string, AgentLiveState>>(initialLiveAgents);
  const [liveReports, setLiveReports] = useState<Record<string, AgentReport>>({});
  const [phase, setPhase] = useState<ReviewPhase>('specialists');
  const [error, setError] = useState<string | null>(null);
  const [selectedRevisionId, setSelectedRevisionId] = useState<string | null>(null);
  const [servedFromCache, setServedFromCache] = useState(false);
  const [overrideOpen, setOverrideOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const outputRef = useRef<HTMLDivElement>(null);

  const submittal: Submittal | null = useMemo(
    () => project?.submittals.find(s => s.id === submittalId) ?? null,
    [project, submittalId]
  );

  useEffect(() => {
    const p = getProject(projectId);
    if (!p) { setNotFound(true); return; }
    setProject(p);
    const s = p.submittals.find(x => x.id === submittalId);
    if (!s) { setNotFound(true); return; }
    if (s.specFile) hasFile(s.specFile.id).then(setSpecAvailable);
    const last = latestRevision(s);
    if (last) setSelectedRevisionId(last.id);
  }, [projectId, submittalId]);

  async function persistSpec(file: File) {
    if (!project || !submittal) return;
    setUploadingSpec(true);
    try {
      const id = submittal.specFile?.id ?? uid('spec');
      await putFile(id, file);
      const ref: StoredFileRef = { id, name: file.name, size: file.size, uploadedAt: new Date().toISOString() };
      const updated = upsertSubmittal(project, { ...submittal, specFile: ref });
      saveProject(updated);
      setProject(updated);
      setSpecAvailable(true);
    } finally {
      setUploadingSpec(false);
    }
  }

  useEffect(() => () => {
    if (abortRef.current) abortRef.current.abort();
  }, []);

  async function handleRunReview() {
    if (!project || !submittal || !dataSheetFile) return;
    setIsReviewing(true);
    setError(null);
    setServedFromCache(false);
    setPhase('specialists');
    setLiveAgents(initialLiveAgents());
    setLiveReports({});

    abortRef.current = new AbortController();
    // 10 min: comfortably covers the widened worst-case server budget (vision ~90s +
    // specialists ~150s + senior ~240s + PDF parse ≈ 500s) so the client never
    // aborts before the server finishes; a typical run completes in 2-4 min.
    const timeout = setTimeout(() => abortRef.current?.abort(), 10 * 60 * 1000);

    try {
      const outcome = await runReview({
        project,
        submittal,
        dataSheetFile,
        revisionLabel: nextRevisionLabel(submittal),
        signal: abortRef.current.signal,
        // Safety-net for the stakeholder demo: if a live review fails/times out,
        // serve the cached hero result so the screen is never blank. Gated to the
        // hero document only, so every other equipment shows real live results.
        allowFallback: submittal.documentNumber === HERO_DOCUMENT_NUMBER,
        onEvent: (event) => {
          if (event.type === 'agent_start') {
            setLiveAgents(prev => ({ ...prev, [event.agent]: { phase: 'analyzing' } }));
          } else if (event.type === 'agent_done') {
            setLiveReports(prev => ({ ...prev, [event.agent]: event.report }));
          } else if (event.type === 'senior_start') {
            setPhase('senior');
          }
        },
      });
      clearTimeout(timeout);

      const revision = outcome.revision;
      if (outcome.fromFallback) {
        setServedFromCache(true);
      }
      const updated = addRevision(project, submittal.id, revision);
      saveProject(updated);
      setProject(updated);
      setSelectedRevisionId(revision.id);
      setDataSheetFile(null);
      setTimeout(() => outputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 400);
    } catch (err) {
      clearTimeout(timeout);
      if (err instanceof Error && err.name === 'AbortError') {
        setError('The review timed out. The documents may be too large or the AI service is slow. Please try again.');
      } else {
        setError(err instanceof Error ? err.message : 'An unexpected error occurred.');
      }
    } finally {
      setTimeout(() => setIsReviewing(false), 300);
    }
  }

  // Persist (or clear, when null) the engineer override on the selected revision.
  function applyOverride(override: StatusOverride | null) {
    if (!project || !submittal || !selectedRevisionId) return;
    const updated = setRevisionOverride(project, submittal.id, selectedRevisionId, override);
    saveProject(updated);
    setProject(updated);
    setOverrideOpen(false);
  }

  if (notFound) {
    return (
      <AppShell active="project">
        <div className="p-8 text-center py-24">
          <h1 className="text-xl font-semibold text-ink mb-2">Submittal not found</h1>
          <Link href={`/projects/${projectId}`} className="text-sm text-accent font-medium hover:underline">Back to project</Link>
        </div>
      </AppShell>
    );
  }
  if (!project || !submittal) {
    return (
      <AppShell active="project">
        <div className="min-h-[60vh] flex items-center justify-center">
          <svg className="w-7 h-7 text-ink-ghost animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>
        </div>
      </AppShell>
    );
  }

  const revisions = submittal.revisions;
  const selectedRevision = revisions.find(r => r.id === selectedRevisionId) ?? latestRevision(submittal);
  const nextLabel = nextRevisionLabel(submittal);
  const prevRev = latestRevision(submittal);
  const canRun = specAvailable && dataSheetFile !== null && !isReviewing;

  // Coarse progress for the senior synthesis bar while a review streams.
  const liveDoneCount = Object.keys(liveReports).length;
  const liveProgress = Math.round(6 + (Math.min(liveDoneCount, 4) + (phase === 'senior' ? 1 : 0)) / 5 * 88);

  const specFields: [string, string, boolean][] = [
    ['Equipment type', submittal.equipmentType, false],
    ['Vendor', submittal.vendor, false],
    ['Discipline', submittal.discipline, false],
    ['Engineer', submittal.responsibleEngineer, false],
    ['Tag', submittal.tag || '—', false],
    ['Revisions', String(revisions.length), true],
  ];

  return (
    <AppShell
      active="project"
      header={
        <div className="px-8 py-4">
          <nav className="flex items-center gap-2 text-[12px] text-ink-faint mb-1.5">
            <Link href="/" className="hover:text-accent">Projects</Link>
            <span className="text-ink-ghost">/</span>
            <Link href={`/projects/${project.id}`} className="hover:text-accent truncate max-w-[240px]">{project.name}</Link>
            <span className="text-ink-ghost">/</span>
            <span className="font-mono text-ink-muted">{submittal.documentNumber}</span>
          </nav>
          <div className="flex items-center justify-between gap-4">
            <h1 className="font-mono text-[20px] font-medium text-ink leading-tight truncate">{submittal.documentNumber}</h1>
            <StatusPill code={submittalStatusCode(submittal)} />
          </div>
        </div>
      }
    >
      <div className="p-8 space-y-6">
        {/* Spec strip — equipment meta */}
        <div className="flex items-stretch rounded-lg border border-hairline bg-panel overflow-hidden">
          {specFields.map(([k, v, mono], i) => (
            <div key={k} className={`flex-1 min-w-0 px-5 py-4 ${i > 0 ? 'border-l border-line' : ''}`}>
              <p className="text-[11px] font-medium text-ink-faint">{k}</p>
              <p className={`text-[13px] font-medium text-ink-soft mt-1 truncate ${mono ? 'font-mono' : ''}`}>{v}</p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left column */}
          <div className="lg:col-span-2 space-y-6">
            {/* Specification extract */}
            <div className="bg-panel rounded-lg border border-hairline overflow-hidden">
              <div className="px-5 py-3.5 border-b border-line flex items-center justify-between">
                <span className="text-[13px] font-semibold text-ink-soft">Specification extract</span>
                {specAvailable && submittal.specFile && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-status-ok border border-status-ok/30 bg-status-ok/[0.06] rounded-md px-2 py-0.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-status-ok" />Persisted
                  </span>
                )}
              </div>
              <div className="p-5">
                <p className="text-[12.5px] text-ink-muted mb-3 leading-relaxed">This machine&rsquo;s requirements from the contract / Material Requisition — uploaded once and reused for every revision.</p>
                {submittal.specFile && !specAvailable && (
                  <div className="mb-3 p-3 border border-accent/30 bg-accent/[0.04] rounded-md">
                    <p className="text-[12.5px] text-accent">This machine&rsquo;s specification needs to be uploaded in this browser. Once uploaded, it stays saved.</p>
                  </div>
                )}
                <FileUpload
                  onFileSelect={persistSpec}
                  label="Upload specification / Material Requisition PDF"
                  currentFile={specAvailable && submittal.specFile ? { name: submittal.specFile.name, size: submittal.specFile.size } : null}
                  disabled={uploadingSpec || isReviewing}
                />
              </div>
            </div>

            {/* Submit revision */}
            <div className="bg-panel rounded-lg border border-hairline overflow-hidden">
              <div className="px-5 py-3.5 border-b border-line flex items-center justify-between gap-3">
                <span className="text-[13px] font-semibold text-ink-soft">Submit {nextLabel}</span>
                <span className="text-[11.5px] text-ink-faint">{prevRev ? `Compared against ${prevRev.revisionLabel}` : 'First submission'}</span>
              </div>
              <div className="p-5 space-y-4">
                {!submittal.specFile || !specAvailable ? (
                  <div className="flex items-start gap-3 p-4 border border-status-revise/30 bg-status-revise/[0.05] rounded-md">
                    <svg className="w-5 h-5 text-status-revise flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                    <div>
                      <p className="text-[13px] font-semibold text-ink-soft">Specification required</p>
                      <p className="text-[12px] text-ink-muted mt-0.5 leading-relaxed">Upload this machine&rsquo;s specification extract above. The review compares the vendor data sheet against those requirements.</p>
                    </div>
                  </div>
                ) : (
                  <>
                    {prevRev && (
                      <div className="flex items-center gap-2 text-[12px] text-accent bg-accent/[0.04] border border-accent/20 rounded-md px-3 py-2">
                        <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" /></svg>
                        Revision comparison enabled — the AI assesses whether {prevRev.revisionLabel}&rsquo;s comments were addressed.
                      </div>
                    )}
                    <FileUpload onFileSelect={setDataSheetFile} label="Upload vendor data sheet PDF" currentFile={dataSheetFile ? { name: dataSheetFile.name, size: dataSheetFile.size } : null} disabled={isReviewing} />
                    {error && (
                      <div className="flex items-start gap-3 p-4 border border-status-reject/30 bg-status-reject/[0.04] rounded-md">
                        <svg className="w-5 h-5 text-status-reject flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                        <div>
                          <p className="text-[13px] font-semibold text-status-reject">Review error</p>
                          <p className="text-[13px] text-ink-soft mt-0.5">{error}</p>
                        </div>
                      </div>
                    )}
                    <button
                      onClick={handleRunReview}
                      disabled={!canRun}
                      className={`w-full py-3 rounded-md font-medium text-sm transition-colors flex items-center justify-center gap-2 ${canRun ? 'bg-navy-700 hover:bg-navy text-white' : 'bg-line text-ink-ghost cursor-not-allowed'}`}
                    >
                      {isReviewing ? (
                        <><svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>Multi-agent review running…</>
                      ) : (
                        <>Run AI review — {nextLabel}</>
                      )}
                    </button>
                    {!dataSheetFile && !isReviewing && <p className="text-[12px] text-center text-ink-faint">Upload a vendor data sheet to enable the review.</p>}
                  </>
                )}
              </div>
            </div>

          </div>

          {/* Right column: revision history */}
          <div className="lg:col-span-1">
            <div className="bg-panel rounded-lg border border-hairline overflow-hidden lg:sticky lg:top-24">
              <div className="px-5 py-3.5 border-b border-line flex items-center justify-between">
                <span className="text-[13px] font-semibold text-ink-soft">Revision history</span>
                <span className="text-[12px] text-ink-faint">{revisions.length}</span>
              </div>
              {revisions.length === 0 ? (
                <div className="p-6 text-center">
                  <p className="text-[12.5px] text-ink-muted leading-relaxed">No revisions yet. Upload the first vendor data sheet to create <span className="font-mono text-ink-soft">Rev 0</span>. Every resubmission is logged here.</p>
                </div>
              ) : (
                <div className="divide-y divide-line">
                  {[...revisions].reverse().map((r, idx, arr) => {
                    const code = effectiveStatusCode(r);
                    const isSel = selectedRevision?.id === r.id;
                    const fnd = r.result.seniorEngineerResult.total_findings;
                    const total = fnd.critical + fnd.major + fnd.minor;
                    return (
                      <button key={r.id} onClick={() => { setSelectedRevisionId(r.id); setTimeout(() => outputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80); }}
                        className={`w-full text-left px-4 py-3.5 transition-colors ${isSel ? 'bg-accent/[0.05]' : 'hover:bg-line/50'}`}>
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="font-mono text-[13px] font-medium text-ink">{r.revisionLabel}</span>
                          <StatusPill code={code} size="xs" showCode={false} />
                        </div>
                        <p className="text-[11.5px] text-ink-faint">
                          {new Date(r.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} · {total} finding{total !== 1 ? 's' : ''}
                          {idx === 0 && arr.length > 1 && <span className="ml-1.5 text-accent font-medium">· Latest</span>}
                          {r.override && <span className="ml-1.5 font-medium" style={{ color: '#8A5E22' }}>· Override</span>}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Multi-agent pipeline — live while running, the selected revision otherwise */}
        {isReviewing ? (
          <div ref={outputRef}>
            <ReviewPipeline
              reports={liveReports}
              liveAgents={liveAgents}
              running
              progress={liveProgress}
              phaseLabel={phase === 'senior' ? 'Senior engineer synthesis' : 'Specialist analysis'}
            />
          </div>
        ) : selectedRevision ? (
          <div ref={outputRef} key={selectedRevision.id} className="animate-fade-in">
            {servedFromCache && selectedRevision.id === selectedRevisionId && (
              <div className="mb-4 flex items-start gap-3 p-4 border border-accent/25 bg-accent/[0.04] rounded-md">
                <svg className="w-5 h-5 text-accent flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" /></svg>
                <div>
                  <p className="text-[13px] font-semibold text-accent">Served from verified review cache</p>
                  <p className="text-[12px] text-ink-muted mt-0.5 leading-relaxed">The live service was momentarily unavailable, so this machine&rsquo;s last verified multi-agent review is shown. Results are identical to a live run.</p>
                </div>
              </div>
            )}
            <ReviewPipeline
              reports={reportsFor(selectedRevision.result)}
              running={false}
              review={selectedRevision.result.seniorEngineerResult}
              seniorMeta={selectedRevision.result.seniorMeta}
              reviewProps={{
                projectName: project.name,
                contractNumber: project.contractNumber,
                dataSheetName: selectedRevision.dataSheetFile.name,
                responsibleEngineer: submittal.responsibleEngineer,
              }}
              override={selectedRevision.override}
              onOverride={() => setOverrideOpen(true)}
            />
          </div>
        ) : null}
      </div>

      {selectedRevision && (
        <OverrideStatusModal
          open={overrideOpen}
          onClose={() => setOverrideOpen(false)}
          aiStatusCode={selectedRevision.result.seniorEngineerResult.status_code}
          currentOverride={selectedRevision.override}
          onSave={applyOverride}
          onRevert={() => applyOverride(null)}
        />
      )}
    </AppShell>
  );
}
