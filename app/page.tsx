'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import AppShell from '@/components/AppShell';
import ProjectCard from '@/components/ProjectCard';
import { Project } from '@/lib/types';
import { getProjects, saveProject, deleteProject, uid } from '@/lib/storage';
import { statusBreakdown } from '@/lib/equipment';
import { loadDemoData, resetDemoData } from '@/lib/demoControls';

interface CreateProjectForm {
  name: string;
  contractNumber: string;
  ownerName: string;
  contractorName: string;
}

const emptyForm: CreateProjectForm = { name: '', contractNumber: '', ownerName: '', contractorName: '' };

function Metric({ value, label, color, index }: { value: number; label: string; color: string; index: number }) {
  return (
    <div className={`flex-1 px-6 py-5 ${index > 0 ? 'border-l border-line' : ''}`}>
      <div className="flex items-center gap-2.5">
        <span className="w-[3px] h-6 rounded-sm" style={{ background: color }} />
        <span className="font-mono text-[28px] font-medium text-ink leading-none tnum">{String(value).padStart(2, '0')}</span>
      </div>
      <p className="text-[12px] font-medium text-ink-muted mt-2.5">{label}</p>
    </div>
  );
}

export default function Dashboard() {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState<CreateProjectForm>(emptyForm);
  const [errors, setErrors] = useState<Partial<CreateProjectForm>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    setProjects(getProjects());
  }, []);

  useEffect(() => {
    if (!showModal) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') handleCloseModal(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showModal]);

  function validate(): boolean {
    const e: Partial<CreateProjectForm> = {};
    if (!form.name.trim()) e.name = 'Project name is required';
    if (!form.contractNumber.trim()) e.contractNumber = 'Contract number is required';
    if (!form.ownerName.trim()) e.ownerName = 'Owner name is required';
    if (!form.contractorName.trim()) e.contractorName = 'Contractor name is required';
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function handleCreate() {
    if (!validate()) return;
    setIsSubmitting(true);
    const newProject: Project = {
      id: uid('proj'),
      name: form.name.trim(),
      contractNumber: form.contractNumber.trim(),
      ownerName: form.ownerName.trim(),
      contractorName: form.contractorName.trim(),
      createdAt: new Date().toISOString(),
      submittals: [],
    };
    saveProject(newProject);
    setProjects(getProjects());
    setShowModal(false);
    setForm(emptyForm);
    setErrors({});
    setIsSubmitting(false);
    router.push(`/projects/${newProject.id}`);
  }

  function handleDelete(id: string) {
    if (!confirm('Delete this project? All its equipment submittals and reviews will be lost.')) return;
    deleteProject(id);
    setProjects(getProjects());
  }

  function handleCloseModal() {
    setShowModal(false);
    setForm(emptyForm);
    setErrors({});
  }

  function handleLoadDemo() {
    if (projects.length > 0 && !confirm('Load the demo portfolio? This replaces the current projects.')) return;
    loadDemoData();
    setProjects(getProjects());
  }

  async function handleResetDemo() {
    if (!confirm('Reset and clear all demo data?')) return;
    await resetDemoData();
    setProjects(getProjects());
  }

  const inputClass = (field: keyof CreateProjectForm) =>
    `w-full px-3 py-2.5 text-sm bg-panel border rounded-md outline-none transition-colors ${
      errors[field] ? 'border-status-reject/50 bg-status-reject/[0.03]' : 'border-hairline focus:border-accent'
    }`;
  const labelClass = 'block text-[11px] font-medium text-ink-muted mb-1.5';

  const totalMachines = projects.reduce((s, p) => s + p.submittals.length, 0);
  const allBreakdown = statusBreakdown(projects.flatMap(p => p.submittals));
  const filtered = projects.filter(p =>
    !query.trim() ||
    p.name.toLowerCase().includes(query.toLowerCase()) ||
    p.contractNumber.toLowerCase().includes(query.toLowerCase()) ||
    p.ownerName.toLowerCase().includes(query.toLowerCase())
  );

  const ghostBtn = 'inline-flex items-center gap-2 rounded-md border border-hairline bg-panel px-3.5 py-2 text-[13px] font-medium text-ink-soft hover:bg-line transition-colors';
  const solidBtn = 'inline-flex items-center gap-2 rounded-md bg-navy-700 px-3.5 py-2 text-[13px] font-medium text-white hover:bg-navy transition-colors';

  return (
    <AppShell
      active="dashboard"
      header={
        <div className="px-8 py-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-[12px] font-medium text-accent">Electrical Department</p>
            <h1 className="text-[20px] font-semibold text-ink leading-tight mt-1">Projects</h1>
          </div>
          <div className="flex items-center gap-2.5">
            {projects.length === 0 ? (
              <button onClick={handleLoadDemo} className={ghostBtn}>
                <svg className="w-4 h-4 text-ink-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                Load demo data
              </button>
            ) : (
              <button onClick={handleResetDemo} className="px-3 py-2 text-[13px] font-medium text-ink-muted hover:text-status-reject transition-colors">Reset</button>
            )}
            <button onClick={() => setShowModal(true)} className={solidBtn}>
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
              New project
            </button>
          </div>
        </div>
      }
    >
      <div className="p-8">
        {/* Metrics strip */}
        <div className="flex items-stretch rounded-lg border border-hairline bg-panel overflow-hidden mb-7">
          <Metric index={0} value={projects.length} label="Active projects" color="#21557E" />
          <Metric index={1} value={totalMachines} label="Equipment submittals" color="#5C5B54" />
          <Metric index={2} value={allBreakdown.approved} label="Approved · Code 1" color="#2E7D52" />
          <Metric index={3} value={allBreakdown.inReview} label="In review" color="#A9742A" />
        </div>

        {/* Toolbar */}
        {projects.length > 0 && (
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-baseline gap-2.5">
              <h2 className="text-[15px] font-semibold text-ink">All projects</h2>
              <span className="text-[13px] text-ink-faint">{filtered.length}</span>
            </div>
            <div className="relative">
              <svg className="w-4 h-4 text-ink-ghost absolute left-3 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
              <input
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Search projects"
                className="w-60 pl-9 pr-3 py-2 text-sm bg-panel border border-hairline rounded-md outline-none focus:border-accent transition-colors"
              />
            </div>
          </div>
        )}

        {/* Grid / empty */}
        {projects.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="w-14 h-14 rounded-lg border border-hairline bg-panel flex items-center justify-center mb-5">
              <svg className="w-7 h-7 text-ink-ghost" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.4} d="M3.5 5.5h7v6h-7zM13.5 5.5h7v4h-7zM13.5 12.5h7v6h-7zM3.5 14.5h7v4h-7z" /></svg>
            </div>
            <h2 className="text-lg font-semibold text-ink mb-2">No projects yet</h2>
            <p className="text-ink-muted text-sm mb-6 max-w-sm leading-relaxed">Load the demo portfolio to explore the platform, or create a project and review its equipment against the specification.</p>
            <div className="flex items-center gap-3">
              <button onClick={handleLoadDemo} className={ghostBtn}>Load demo data</button>
              <button onClick={() => setShowModal(true)} className={solidBtn}>Create project</button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {filtered.map(p => <ProjectCard key={p.id} project={p} onDelete={handleDelete} />)}
          </div>
        )}
      </div>

      {/* Create modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-ink/40 backdrop-blur-sm" onClick={handleCloseModal} />
          <div role="dialog" aria-modal="true" aria-labelledby="create-project-title" className="relative w-full max-w-lg bg-panel rounded-lg border border-hairline shadow-2xl overflow-hidden">
            <div className="px-6 py-5 border-b border-hairline flex items-start justify-between">
              <div>
                <p className="text-[12px] font-medium text-accent">New project</p>
                <h2 id="create-project-title" className="text-[17px] font-semibold text-ink mt-0.5">Create project</h2>
                <p className="text-ink-muted text-[13px] mt-1">Enter the contract information to get started.</p>
              </div>
              <button onClick={handleCloseModal} className="text-ink-ghost hover:text-ink-soft transition-colors mt-0.5" aria-label="Close">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label htmlFor="proj-name" className={labelClass}>Project name <span className="text-status-reject">*</span></label>
                <input id="proj-name" type="text" autoFocus placeholder="e.g. New Assiut Combined Cycle Add-On Power Plant"
                  value={form.name} onChange={e => { setForm(f => ({ ...f, name: e.target.value })); setErrors(er => ({ ...er, name: '' })); }} className={inputClass('name')} />
                {errors.name && <p className="text-xs text-status-reject mt-1">{errors.name}</p>}
              </div>
              <div>
                <label htmlFor="proj-contract" className={labelClass}>Contract number <span className="text-status-reject">*</span></label>
                <input id="proj-contract" type="text" placeholder="e.g. 10083A"
                  value={form.contractNumber} onChange={e => { setForm(f => ({ ...f, contractNumber: e.target.value })); setErrors(er => ({ ...er, contractNumber: '' })); }} className={`${inputClass('contractNumber')} font-mono`} />
                {errors.contractNumber && <p className="text-xs text-status-reject mt-1">{errors.contractNumber}</p>}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="proj-owner" className={labelClass}>Owner <span className="text-status-reject">*</span></label>
                  <input id="proj-owner" type="text" placeholder="e.g. EEHC"
                    value={form.ownerName} onChange={e => { setForm(f => ({ ...f, ownerName: e.target.value })); setErrors(er => ({ ...er, ownerName: '' })); }} className={inputClass('ownerName')} />
                  {errors.ownerName && <p className="text-xs text-status-reject mt-1">{errors.ownerName}</p>}
                </div>
                <div>
                  <label htmlFor="proj-contractor" className={labelClass}>Contractor <span className="text-status-reject">*</span></label>
                  <input id="proj-contractor" type="text" placeholder="e.g. Orascom Construction"
                    value={form.contractorName} onChange={e => { setForm(f => ({ ...f, contractorName: e.target.value })); setErrors(er => ({ ...er, contractorName: '' })); }} className={inputClass('contractorName')} />
                  {errors.contractorName && <p className="text-xs text-status-reject mt-1">{errors.contractorName}</p>}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-paper border-t border-hairline flex items-center justify-end gap-3">
              <button onClick={handleCloseModal} className="px-4 py-2 text-sm text-ink-muted hover:text-ink font-medium transition-colors">Cancel</button>
              <button onClick={handleCreate} disabled={isSubmitting} className={`${solidBtn} disabled:opacity-60`}>
                {isSubmitting ? 'Creating…' : 'Create project'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
