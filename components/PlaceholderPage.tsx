'use client';

import { ReactNode } from 'react';
import AppShell, { NavKey } from './AppShell';

interface FeaturePreview {
  title: string;
  description: string;
}

interface PlaceholderPageProps {
  active: NavKey;
  eyebrow: string;
  title: string;
  description: string;
  icon: ReactNode;
  features: FeaturePreview[];
}

// Polished "on the roadmap" scaffold so secondary destinations read as a real,
// planned platform rather than dead links.
export default function PlaceholderPage({ active, eyebrow, title, description, icon, features }: PlaceholderPageProps) {
  return (
    <AppShell
      active={active}
      header={
        <div className="px-8 py-5 flex items-center justify-between">
          <div>
            <p className="text-[12px] font-medium text-accent">{eyebrow}</p>
            <h1 className="text-[20px] font-semibold text-ink leading-tight mt-1">{title}</h1>
          </div>
          <span className="text-[11px] font-medium text-status-revise border border-status-revise/30 bg-status-revise/[0.06] px-2.5 py-1 rounded-md">On the roadmap</span>
        </div>
      }
    >
      <div className="p-8 max-w-5xl">
        {/* Hero */}
        <div className="rounded-lg bg-navy overflow-hidden px-8 py-10">
          <span className="w-12 h-12 rounded-md border border-white/15 bg-white/[0.05] flex items-center justify-center mb-5">
            <svg className="w-6 h-6 text-[#C6D0D8]" fill="none" stroke="currentColor" viewBox="0 0 24 24">{icon}</svg>
          </span>
          <h2 className="text-2xl font-semibold text-[#F1F4F6] mb-2.5">{title}</h2>
          <p className="text-[#9AA6B0] max-w-xl leading-relaxed text-[14px]">{description}</p>
        </div>

        {/* Feature preview list */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-5">
          {features.map((f) => (
            <div key={f.title} className="bg-panel rounded-lg border border-hairline p-5 flex items-start gap-3">
              <span className="w-6 h-6 rounded-md border border-hairline bg-paper flex items-center justify-center flex-shrink-0 mt-0.5">
                <svg className="w-3.5 h-3.5 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
              </span>
              <div>
                <h3 className="text-[13.5px] font-semibold text-ink-soft">{f.title}</h3>
                <p className="text-xs text-ink-muted mt-1 leading-relaxed">{f.description}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
