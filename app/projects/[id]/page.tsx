'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import AppShell from '@/components/AppShell';
import EquipmentIcon from '@/components/EquipmentIcon';
import StatusPill from '@/components/StatusPill';
import AddSubmittalModal from '@/components/AddSubmittalModal';
import { Project, Submittal } from '@/lib/types';
import { getProject, saveProject, upsertSubmittal, deleteSubmittal } from '@/lib/storage';
import { latestRevision, submittalStatusCode, statusBreakdown } from '@/lib/equipment';
import { deleteFile } from '@/lib/fileStore';

type StatusFilter = 'all' | 'approved' | 'review' | 'pending';

function ProjectSidebarContext({ project }: { project: Project }) {
  const b = statusBreakdown(project.submittals);
  return (
    <div className="space-y-3.5">
      <Link href="/" className="flex items-center gap-2 text-[#8A96A0] hover:text-[#C6D0D8] text-[12px] transition-colors">
        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
        All projects
      </Link>
      <div className="px-1">
        <p className="text-[11px] font-medium text-[#6E7A85]">Current project</p>
        <p className="text-[#E6ECF0] text-[12.5px] font-medium leading-snug line-clamp-2 mt-1.5">{project.name}</p>
        <p className="font-mono text-[11px] text-[#8A96A0] mt-1">{project.contractNumber}</p>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {[['Approved', b.approved, '#6EE7A8'], ['Review', b.inReview, '#E5C07B'], ['Pending', b.notSubmitted, '#9AA6B0']].map(([label, value, color]) => (
          <div key={label as string} className="bg-white/[0.05] rounded-md py-2 text-center">
            <p className="font-mono text-[15px] font-medium tnum" style={{ color: color as string }}>{String(value).padStart(2, '0')}</p>
            <p className="text-[9.5px] text-[#7E8A95] mt-0.5">{label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function ProjectPage() {
  const params = useParams();
  const projectId = params.id as string;

  const [project, setProject] = useState<Project | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  useEffect(() => {
    const p = getProject(projectId);
    if (!p) { setNotFound(true); return; }
    setProject(p);
  }, [projectId]);

  function handleAddSubmittal(submittal: Submittal) {
    if (!project) return;
    const updated = upsertSubmittal(project, submittal);
    saveProject(updated);
    setProject(updated);
    setShowAdd(false);
  }

  async function handleDeleteSubmittal(s: Submittal) {
    if (!project) return;
    if (!confirm(`Delete submittal ${s.documentNumber} and all its revisions?`)) return;
    if (s.specFile) { try { await deleteFile(s.specFile.id); } catch { /* ignore */ } }
    for (const r of s.revisions) { try { await deleteFile(r.dataSheetFile.id); } catch { /* ignore */ } }
    const updated = deleteSubmittal(project, s.id);
    saveProject(updated);
    setProject(updated);
  }

  const filtered = useMemo(() => {
    if (!project) return [];
    return project.submittals.filter(s => {
      const code = submittalStatusCode(s);
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'approved' && (code === '1' || code === '4')) ||
        (statusFilter === 'review' && (code === '2' || code === '3')) ||
        (statusFilter === 'pending' && code === null);
      const q = query.trim().toLowerCase();
      const matchesQuery = !q ||
        s.documentNumber.toLowerCase().includes(q) || s.vendor.toLowerCase().includes(q) ||
        s.equipmentType.toLowerCase().includes(q) || (s.tag ?? '').toLowerCase().includes(q) ||
        s.responsibleEngineer.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [project, statusFilter, query]);

  if (notFound) {
    return (
      <AppShell active="project">
        <div className="p-8 text-center py-24">
          <h1 className="text-xl font-semibold text-ink mb-2">Project not found</h1>
          <Link href="/" className="text-sm text-accent font-medium hover:underline">Back to projects</Link>
        </div>
      </AppShell>
    );
  }
  if (!project) {
    return (
      <AppShell active="project">
        <div className="min-h-[60vh] flex items-center justify-center">
          <svg className="w-7 h-7 text-ink-ghost animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>
        </div>
      </AppShell>
    );
  }

  const b = statusBreakdown(project.submittals);
  const filterTabs: { key: StatusFilter; label: string }[] = [
    { key: 'all', label: 'All' }, { key: 'approved', label: 'Approved' }, { key: 'review', label: 'In Review' }, { key: 'pending', label: 'Pending' },
  ];

  return (
    <AppShell
      active="project"
      sidebarContext={<ProjectSidebarContext project={project} />}
      header={
        <div className="px-8 py-4">
          <nav className="flex items-center gap-2 text-[12px] text-ink-faint mb-1.5">
            <Link href="/" className="hover:text-accent">Projects</Link>
            <span className="text-ink-ghost">/</span>
            <span className="text-ink-muted truncate max-w-md">{project.name}</span>
          </nav>
          <div className="flex items-center justify-between gap-4">
            <h1 className="text-[18px] font-semibold text-ink leading-tight truncate">{project.name}</h1>
            <span className="text-[12.5px] text-ink-muted flex-shrink-0">Contract <span className="font-mono text-ink-soft">{project.contractNumber}</span></span>
          </div>
        </div>
      }
    >
      <div className="p-8 space-y-6">
        {/* Project meta strip */}
        <div className="flex items-stretch rounded-lg border border-hairline bg-panel overflow-hidden">
          {[['Owner', project.ownerName, false], ['Contractor', project.contractorName, false], ['Contract no.', project.contractNumber, true], ['Department', 'Electrical', false]].map(([k, v, mono], i) => (
            <div key={k as string} className={`flex-1 min-w-0 px-5 py-4 ${i > 0 ? 'border-l border-line' : ''}`}>
              <p className="text-[11px] font-medium text-ink-faint">{k}</p>
              <p className={`text-[13px] font-medium text-ink-soft mt-1 truncate ${mono ? 'font-mono' : ''}`}>{v}</p>
            </div>
          ))}
        </div>

        {/* Equipment Register */}
        <div className="bg-panel rounded-lg border border-hairline overflow-hidden">
          <div className="px-6 py-3.5 border-b border-line flex items-center justify-between gap-4 flex-wrap">
            <div>
              <span className="text-[13px] font-semibold text-ink-soft">Equipment register</span>
              <p className="text-[12px] text-ink-faint mt-0.5">{b.total} machine{b.total !== 1 ? 's' : ''} · {b.approved} approved · {b.inReview} in review · {b.notSubmitted} pending</p>
            </div>
            <button onClick={() => setShowAdd(true)} className="inline-flex items-center gap-2 rounded-md bg-navy-700 px-3.5 py-2 text-[13px] font-medium text-white hover:bg-navy transition-colors">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
              Add equipment
            </button>
          </div>

          {project.submittals.length > 0 && (
            <div className="px-6 py-3 border-b border-line bg-paper/60 flex items-center gap-3 flex-wrap">
              <div className="relative flex-1 min-w-[200px]">
                <svg className="w-4 h-4 text-ink-ghost absolute left-3 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
                <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search document no., vendor, type, tag, engineer"
                  className="w-full pl-9 pr-3 py-2 text-sm bg-panel border border-hairline rounded-md outline-none focus:border-accent transition-colors" />
              </div>
              <div className="flex items-center gap-1 bg-panel border border-hairline rounded-md p-1">
                {filterTabs.map(f => (
                  <button key={f.key} onClick={() => setStatusFilter(f.key)}
                    className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${statusFilter === f.key ? 'bg-navy-700 text-white' : 'text-ink-muted hover:text-ink-soft'}`}>
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {project.submittals.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <div className="w-12 h-12 mx-auto rounded-lg border border-hairline bg-paper flex items-center justify-center mb-4">
                <svg className="w-6 h-6 text-ink-ghost" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.4} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2" /></svg>
              </div>
              <h3 className="text-sm font-semibold text-ink-soft mb-1">No equipment registered yet</h3>
              <p className="text-[12.5px] text-ink-muted mb-5 max-w-sm mx-auto leading-relaxed">Add the first machine — a cable, transformer, switchgear or bus duct — to track it through its revision lifecycle.</p>
              <button onClick={() => setShowAdd(true)} className="inline-flex items-center rounded-md bg-navy-700 px-4 py-2 text-[13px] font-medium text-white hover:bg-navy transition-colors">Add equipment</button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-ink-muted">No machines match your search.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-line text-left">
                    {['Equipment', 'Vendor', 'Discipline', 'Spec', 'Rev', 'Status', 'Engineer'].map((h, i) => (
                      <th key={h} className={`py-2.5 text-[11px] font-medium text-ink-faint ${i === 0 ? 'pl-6 pr-4' : i === 3 || i === 4 ? 'px-4 text-center' : 'px-4'}`}>{h}</th>
                    ))}
                    <th className="pr-6" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {filtered.map(s => {
                    const rev = latestRevision(s);
                    const code = submittalStatusCode(s);
                    return (
                      <tr key={s.id} className="group hover:bg-line/40 transition-colors">
                        <td className="pl-6 pr-4 py-3">
                          <Link href={`/projects/${project.id}/submittals/${s.id}`} className="flex items-center gap-3">
                            <span className="w-8 h-8 rounded-md border border-hairline bg-paper text-ink-muted flex items-center justify-center flex-shrink-0">
                              <EquipmentIcon type={s.equipmentType} className="w-4 h-4" />
                            </span>
                            <span className="min-w-0">
                              <p className="font-mono text-[12.5px] text-ink truncate group-hover:text-accent transition-colors">{s.documentNumber}</p>
                              <p className="text-[11.5px] text-ink-faint truncate">{s.equipmentType}{s.tag ? ` · ${s.tag}` : ''}</p>
                            </span>
                          </Link>
                        </td>
                        <td className="px-4 py-3 text-ink-muted text-[12.5px]">{s.vendor}</td>
                        <td className="px-4 py-3">
                          <span className="text-[11.5px] text-ink-muted border border-hairline bg-paper px-2 py-0.5 rounded">{s.discipline}</span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          {s.specFile ? (
                            <span title="Specification loaded" className="inline-flex w-5 h-5 items-center justify-center text-status-ok"><svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" /></svg></span>
                          ) : (
                            <span title="No specification yet" className="inline-flex w-5 h-5 items-center justify-center text-status-revise"><svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg></span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center font-mono text-[12.5px] text-ink-soft tnum">{rev ? rev.revisionLabel.replace('Rev ', '') : '—'}</td>
                        <td className="px-4 py-3"><StatusPill code={code} size="xs" /></td>
                        <td className="px-4 py-3 text-[12.5px] text-ink-muted">{s.responsibleEngineer}</td>
                        <td className="pr-6 py-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Link href={`/projects/${project.id}/submittals/${s.id}`} className="opacity-0 group-hover:opacity-100 text-[12px] font-medium text-accent hover:underline transition-opacity px-2">Open</Link>
                            <button onClick={() => handleDeleteSubmittal(s)} className="w-7 h-7 flex items-center justify-center text-ink-ghost hover:text-status-reject transition-colors" aria-label="Delete submittal">
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <AddSubmittalModal open={showAdd} onClose={() => setShowAdd(false)} onCreate={handleAddSubmittal} />
    </AppShell>
  );
}
