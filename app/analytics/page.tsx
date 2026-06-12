'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import { Project } from '@/lib/types';
import { getProjects } from '@/lib/storage';
import { submittalStatusCode } from '@/lib/equipment';

// ─── Pure-CSS donut (no chart dependency) ─────────────────────────────────────
function donutBackground(segments: { value: number; color: string }[]): string {
  const total = segments.reduce((a, b) => a + b.value, 0) || 1;
  let acc = 0;
  const stops = segments
    .filter(s => s.value > 0)
    .map(s => {
      const start = (acc / total) * 100;
      acc += s.value;
      const end = (acc / total) * 100;
      return `${s.color} ${start}% ${end}%`;
    });
  return stops.length ? `conic-gradient(${stops.join(', ')})` : 'conic-gradient(#DDDCD4 0% 100%)';
}

function Bar({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  const pct = max ? (value / max) * 100 : 0;
  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[12.5px] text-ink-soft">{label}</span>
        <span className="font-mono text-[11.5px] text-ink-muted tnum">{String(value).padStart(2, '0')}</span>
      </div>
      <div className="h-[6px] bg-line rounded-full overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  );
}

export default function AnalyticsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  useEffect(() => { setProjects(getProjects()); }, []);

  const a = useMemo(() => {
    const submittals = projects.flatMap(p => p.submittals);
    const withRev = submittals.filter(s => s.revisions.length > 0);
    const totalRevisions = submittals.reduce((n, s) => n + s.revisions.length, 0);

    const dist: Record<string, number> = { '1': 0, '2': 0, '3': 0, '4': 0, none: 0 };
    submittals.forEach(s => { const c = submittalStatusCode(s); if (c === null) dist.none++; else dist[c] = (dist[c] ?? 0) + 1; });

    const approvedMachines = submittals.filter(s => submittalStatusCode(s) === '1');
    const approvalRate = withRev.length ? Math.round((dist['1'] / withRev.length) * 100) : 0;
    const avgToApproval = approvedMachines.length
      ? approvedMachines.reduce((n, s) => n + s.revisions.length, 0) / approvedMachines.length : 0;

    const byType: Record<string, number> = {};
    submittals.forEach(s => { byType[s.equipmentType] = (byType[s.equipmentType] ?? 0) + 1; });

    const cat: Record<string, number> = { Completeness: 0, Procedural: 0, Technical: 0 };
    const sev: Record<string, number> = { Critical: 0, Major: 0, Minor: 0 };
    submittals.forEach(s => s.revisions.forEach(r => {
      r.result.seniorEngineerResult.formal_comments.forEach(c => {
        cat[c.category] = (cat[c.category] ?? 0) + 1;
        sev[c.severity] = (sev[c.severity] ?? 0) + 1;
      });
    }));

    return {
      projects: projects.length, machines: submittals.length, totalRevisions, dist, approvalRate, avgToApproval,
      byType, cat, sev, totalComments: Object.values(cat).reduce((x, y) => x + y, 0), hasData: submittals.length > 0,
    };
  }, [projects]);

  const statusSegments = [
    { key: '1', label: 'Code 1 · Approved', value: a.dist['1'], color: '#2E7D52' },
    { key: '2', label: 'Code 2 · Revise', value: a.dist['2'], color: '#A9742A' },
    { key: '3', label: 'Code 3 · Rejected', value: a.dist['3'], color: '#9F3E33' },
    { key: '4', label: 'Code 4 · Info', value: a.dist['4'], color: '#6B6A62' },
    { key: 'none', label: 'Not submitted', value: a.dist.none, color: '#D6D5CC' },
  ];
  const typeEntries = Object.entries(a.byType).sort((x, y) => y[1] - x[1]);
  const maxType = Math.max(1, ...typeEntries.map(e => e[1]));
  const catColors: Record<string, string> = { Completeness: '#6D5BA8', Procedural: '#B5683C', Technical: '#2C7A86' };
  const sevColors: Record<string, string> = { Critical: '#9F3E33', Major: '#A9742A', Minor: '#3E6FA8' };

  const kpis: [string, string, string][] = [
    [`${a.approvalRate}%`, 'Approval rate', '#2E7D52'],
    [String(a.machines).padStart(2, '0'), 'Equipment submittals', '#21557E'],
    [a.avgToApproval ? a.avgToApproval.toFixed(1) : '—', 'Avg revisions / approval', '#5C5B54'],
    [String(a.totalComments).padStart(2, '0'), 'Comments raised', '#A9742A'],
  ];

  const panel = 'bg-panel rounded-lg border border-hairline';

  return (
    <AppShell
      active="analytics"
      header={
        <div className="px-8 py-5 flex items-center justify-between">
          <div>
            <p className="text-[12px] font-medium text-accent">Insights</p>
            <h1 className="text-[20px] font-semibold text-ink leading-tight mt-1">Reports & Analytics</h1>
          </div>
          <span className="text-[12px] text-ink-faint">Live · {a.projects} project{a.projects !== 1 ? 's' : ''}</span>
        </div>
      }
    >
      <div className="p-8 space-y-6">
        {!a.hasData ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="w-14 h-14 rounded-lg border border-hairline bg-panel flex items-center justify-center mb-5">
              <svg className="w-7 h-7 text-ink-ghost" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M5 19V11M10 19V5M15 19v-6M20 19v-9" /></svg>
            </div>
            <h2 className="text-lg font-semibold text-ink mb-2">No analytics yet</h2>
            <p className="text-ink-muted text-sm mb-6 max-w-sm leading-relaxed">Run a few reviews and this dashboard fills with live approval rates, cycle metrics and recurring findings across the portfolio.</p>
            <Link href="/" className="inline-flex items-center rounded-md bg-navy-700 px-4 py-2 text-[13px] font-medium text-white hover:bg-navy transition-colors">Go to projects</Link>
          </div>
        ) : (
          <>
            {/* KPI strip */}
            <div className="flex items-stretch rounded-lg border border-hairline bg-panel overflow-hidden">
              {kpis.map(([value, label, color], i) => (
                <div key={label} className={`flex-1 px-6 py-5 ${i > 0 ? 'border-l border-line' : ''}`}>
                  <div className="flex items-center gap-2.5">
                    <span className="w-[3px] h-6 rounded-sm" style={{ background: color }} />
                    <span className="font-mono text-[28px] font-medium text-ink leading-none tnum">{value}</span>
                  </div>
                  <p className="text-[12px] font-medium text-ink-muted mt-3">{label}</p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Status distribution */}
              <div className={`${panel} p-6`}>
                <p className="text-[13px] font-semibold text-ink-soft mb-1">Status distribution</p>
                <p className="text-[12px] text-ink-faint mb-5">Latest status across {a.machines} machines</p>
                <div className="flex items-center gap-6">
                  <div className="relative w-28 h-28 flex-shrink-0">
                    <div className="w-28 h-28 rounded-full" style={{ background: donutBackground(statusSegments) }} />
                    <div className="absolute inset-[24%] bg-panel rounded-full flex flex-col items-center justify-center">
                      <span className="font-mono text-[20px] font-medium text-ink tnum">{a.machines}</span>
                      <span className="text-[9.5px] text-ink-faint">Machines</span>
                    </div>
                  </div>
                  <div className="flex-1 space-y-2">
                    {statusSegments.map(s => (
                      <div key={s.key} className="flex items-center gap-2 text-[11.5px]">
                        <span className="w-2 h-2 rounded-sm flex-shrink-0" style={{ background: s.color }} />
                        <span className="text-ink-muted flex-1">{s.label}</span>
                        <span className="font-mono text-ink-soft tnum">{String(s.value).padStart(2, '0')}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Equipment by type */}
              <div className={`${panel} p-6`}>
                <p className="text-[13px] font-semibold text-ink-soft mb-1">Equipment by type</p>
                <p className="text-[12px] text-ink-faint mb-5">Registered machines per category</p>
                <div className="space-y-3.5">
                  {typeEntries.length === 0 ? <p className="text-xs text-ink-faint">No equipment registered.</p>
                    : typeEntries.map(([type, n]) => <Bar key={type} label={type} value={n} max={maxType} color="#21557E" />)}
                </div>
              </div>

              {/* Findings */}
              <div className={`${panel} p-6`}>
                <p className="text-[13px] font-semibold text-ink-soft mb-1">Findings breakdown</p>
                <p className="text-[12px] text-ink-faint mb-5">{a.totalComments} comments raised in total</p>
                <p className="text-[11px] font-medium text-ink-faint mb-2.5">By review layer</p>
                <div className="space-y-3 mb-5">
                  {Object.entries(a.cat).map(([c, n]) => <Bar key={c} label={c} value={n} max={Math.max(1, ...Object.values(a.cat))} color={catColors[c]} />)}
                </div>
                <p className="text-[11px] font-medium text-ink-faint mb-2.5">By severity</p>
                <div className="space-y-3">
                  {Object.entries(a.sev).map(([s, n]) => <Bar key={s} label={s} value={n} max={Math.max(1, ...Object.values(a.sev))} color={sevColors[s]} />)}
                </div>
              </div>
            </div>

            {/* Per-project table */}
            <div className={`${panel} overflow-hidden`}>
              <div className="px-6 py-3.5 border-b border-line">
                <span className="text-[13px] font-semibold text-ink-soft">By project</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-line text-left">
                      {['Project', 'Machines', 'Approved', 'In review', 'Pending', 'Reviews'].map((h, i) => (
                        <th key={h} className={`px-4 py-2.5 text-[11px] font-medium text-ink-faint ${i === 0 ? 'pl-6' : 'text-center'}`}>{h}</th>
                      ))}
                      <th />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {projects.map(p => {
                      const subs = p.submittals;
                      const approved = subs.filter(s => { const c = submittalStatusCode(s); return c === '1' || c === '4'; }).length;
                      const review = subs.filter(s => { const c = submittalStatusCode(s); return c === '2' || c === '3'; }).length;
                      const pending = subs.filter(s => submittalStatusCode(s) === null).length;
                      const reviews = subs.reduce((n, s) => n + s.revisions.length, 0);
                      const cell = 'px-4 py-3 text-center font-mono text-[12.5px] tnum';
                      return (
                        <tr key={p.id} className="hover:bg-line/40 transition-colors">
                          <td className="pl-6 pr-4 py-3">
                            <Link href={`/projects/${p.id}`} className="text-[13px] font-medium text-ink-soft hover:text-accent transition-colors">{p.name}</Link>
                            <p className="font-mono text-[11px] text-ink-faint mt-0.5">{p.contractNumber}</p>
                          </td>
                          <td className={`${cell} text-ink-soft`}>{String(subs.length).padStart(2, '0')}</td>
                          <td className={`${cell} text-status-ok`}>{approved ? String(approved).padStart(2, '0') : '—'}</td>
                          <td className={`${cell} text-status-revise`}>{review ? String(review).padStart(2, '0') : '—'}</td>
                          <td className={`${cell} text-ink-faint`}>{pending ? String(pending).padStart(2, '0') : '—'}</td>
                          <td className={`${cell} text-ink-soft`}>{String(reviews).padStart(2, '0')}</td>
                          <td className="px-4 py-3 text-right pr-6">
                            <Link href={`/projects/${p.id}`} className="text-[12px] font-medium text-accent hover:underline">Open</Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <p className="text-center text-[11.5px] text-ink-ghost">Computed live from this browser · cycle-time & deviation clustering arrive with the backend</p>
          </>
        )}
      </div>
    </AppShell>
  );
}
