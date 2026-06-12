'use client';

import Link from 'next/link';
import { Project } from '@/lib/types';
import { statusBreakdown } from '@/lib/equipment';

interface ProjectCardProps {
  project: Project;
  onDelete: (id: string) => void;
}

export default function ProjectCard({ project, onDelete }: ProjectCardProps) {
  const date = new Date(project.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const b = statusBreakdown(project.submittals);
  const withSpec = project.submittals.filter(s => s.specFile).length;
  const pct = (n: number) => (b.total ? (n / b.total) * 100 : 0);

  return (
    <Link
      href={`/projects/${project.id}`}
      className="group block bg-panel rounded-lg border border-hairline hover:border-ink-ghost transition-colors duration-150 overflow-hidden"
    >
      {/* Top bar: contract no. (mono) + item count */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-line">
        <span className="font-mono text-[12.5px] text-ink-soft">{project.contractNumber}</span>
        <div className="flex items-center gap-3">
          <span className="text-[12px] text-ink-faint">{b.total} item{b.total !== 1 ? 's' : ''}</span>
          <button
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); onDelete(project.id); }}
            className="w-6 h-6 flex items-center justify-center text-ink-ghost hover:text-status-reject transition-colors"
            title="Delete project"
            aria-label="Delete project"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
          </button>
        </div>
      </div>

      <div className="px-[18px] py-4">
        <h3 className="font-semibold text-ink text-[15px] leading-snug line-clamp-2 mb-4">{project.name}</h3>

        {/* Owner / Contractor */}
        <div className="grid grid-cols-2 gap-4 mb-4">
          {[['Owner', project.ownerName], ['Contractor', project.contractorName]].map(([k, v]) => (
            <div key={k} className="min-w-0">
              <p className="text-[11px] font-medium text-ink-faint">{k}</p>
              <p className="text-[12.5px] text-ink-soft truncate mt-0.5">{v}</p>
            </div>
          ))}
        </div>

        {/* Progress meter */}
        <div className="mb-4">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[12px] text-ink-muted">Progress</span>
            <span className="text-[12px] text-ink-faint"><span className="font-mono">{b.approved}/{b.total}</span> approved</span>
          </div>
          <div className="flex h-[5px] w-full overflow-hidden rounded-full bg-line">
            <div className="bg-status-ok" style={{ width: `${pct(b.approved)}%` }} />
            <div className="bg-status-revise" style={{ width: `${pct(b.inReview)}%` }} />
            <div className="bg-[#DDDCD4]" style={{ width: `${pct(b.notSubmitted)}%` }} />
          </div>
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-line">
          <span className="text-[11.5px] text-ink-muted">
            {b.total > 0 ? <><span className="font-mono">{withSpec}/{b.total}</span> spec&rsquo;d</> : 'No items'}
          </span>
          <span className="text-[11.5px] text-ink-faint">{date}</span>
        </div>
      </div>
    </Link>
  );
}
