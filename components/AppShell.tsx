'use client';

import Link from 'next/link';
import { ReactNode } from 'react';

// ─────────────────────────────────────────────────────────────────────────────
// Application shell — flat ink-navy sidebar + paper-white sticky top bar.
// Clean IBM Plex Sans throughout; monospace reserved for technical strings.
// ─────────────────────────────────────────────────────────────────────────────

export type NavKey = 'dashboard' | 'standards' | 'analytics' | 'activity' | 'settings' | 'project';

interface NavItem {
  key: NavKey;
  label: string;
  href: string;
  icon: ReactNode;
  comingSoon?: boolean;
}

const NAV: NavItem[] = [
  {
    key: 'dashboard',
    label: 'Projects',
    href: '/',
    icon: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M3.5 5.5h7v6h-7zM13.5 5.5h7v4h-7zM13.5 12.5h7v6h-7zM3.5 14.5h7v4h-7z" />,
  },
  {
    key: 'standards',
    label: 'Standards Library',
    href: '/standards',
    comingSoon: true,
    icon: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />,
  },
  {
    key: 'analytics',
    label: 'Reports & Analytics',
    href: '/analytics',
    icon: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M5 19V11M10 19V5M15 19v-6M20 19v-9" />,
  },
  {
    key: 'activity',
    label: 'Activity Log',
    href: '/activity',
    comingSoon: true,
    icon: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />,
  },
  {
    key: 'settings',
    label: 'Settings',
    href: '/settings',
    comingSoon: true,
    icon: (
      <>
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
      </>
    ),
  },
];

function SidebarNav({ active }: { active: NavKey }) {
  return (
    <nav className="flex-1 px-3 py-5 overflow-y-auto">
      <p className="px-3 mb-2.5 text-[11px] font-medium text-white/40">Workspace</p>
      <div className="space-y-0.5">
        {NAV.map((item) => {
          const isActive = item.key === active;
          return (
            <Link
              key={item.key}
              href={item.href}
              className={`group relative flex items-center gap-3 rounded-md px-3 py-2 text-[13.5px] transition-colors duration-150 ${
                isActive ? 'bg-white/[0.07] text-white font-medium' : 'text-[#A6B2BC] hover:bg-white/[0.04] hover:text-[#DCE4EA]'
              }`}
            >
              {isActive && <span className="absolute left-0 top-1/2 -translate-y-1/2 -ml-3 h-4 w-[3px] rounded-r-full bg-[#5B9BD8]" />}
              <svg className={`w-[18px] h-[18px] flex-shrink-0 ${isActive ? 'text-[#DCE6EE]' : 'text-[#80909B] group-hover:text-[#C3D0DA]'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                {item.icon}
              </svg>
              <span className="flex-1 truncate">{item.label}</span>
              {item.comingSoon && (
                <span className="text-[10px] font-medium text-white/45 bg-white/[0.06] rounded px-1.5 py-0.5">Soon</span>
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

interface AppShellProps {
  active: NavKey;
  children: ReactNode;
  header?: ReactNode;
  sidebarContext?: ReactNode;
}

export default function AppShell({ active, children, header, sidebarContext }: AppShellProps) {
  return (
    <div className="min-h-screen bg-paper">
      {/* Sidebar */}
      <aside className="w-64 flex-shrink-0 fixed inset-y-0 left-0 flex flex-col bg-navy z-30">
        {/* Brand */}
        <Link href="/" className="px-5 py-[18px] flex items-center gap-3 border-b border-white/10 hover:bg-white/[0.03] transition-colors">
          <span className="w-9 h-9 rounded-md border border-white/20 bg-white/[0.05] flex items-center justify-center">
            <span className="text-white text-[15px] font-semibold leading-none">P</span>
          </span>
          <div className="min-w-0">
            <p className="text-white text-[15px] font-semibold tracking-tight leading-none">PGESCO·AI</p>
            <p className="text-[#8A96A0] text-[11px] mt-1.5 leading-none">Submittal Review System</p>
          </div>
        </Link>

        <SidebarNav active={active} />

        {sidebarContext && <div className="px-3 py-3 border-t border-white/10">{sidebarContext}</div>}

        {/* Footer: system status + user */}
        <div className="border-t border-white/10">
          <div className="px-5 pt-3.5 pb-2 flex items-center gap-2.5">
            <span className="relative flex h-1.5 w-1.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#4FB477] opacity-70" />
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-[#4FB477]" />
            </span>
            <span className="text-[11px] text-[#8A96A0]">Review engine online</span>
          </div>
          <div className="px-4 pb-5 pt-1 flex items-center gap-3">
            <div className="w-9 h-9 rounded-md border border-white/20 bg-white/[0.04] flex items-center justify-center flex-shrink-0">
              <span className="font-mono text-[12px] text-[#D7E0E7]">MH</span>
            </div>
            <div className="min-w-0">
              <p className="text-[#EAF0F4] text-[13px] font-medium truncate leading-tight">M. Hassan</p>
              <p className="text-[#8A96A0] text-[11px] mt-0.5 truncate leading-tight">Responsible Engineer</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main column */}
      <div className="pl-64 min-h-screen flex flex-col">
        {header && (
          <header className="sticky top-0 z-20 bg-panel/95 backdrop-blur border-b border-hairline">
            {header}
          </header>
        )}
        <main className="flex-1">{children}</main>
      </div>
    </div>
  );
}
