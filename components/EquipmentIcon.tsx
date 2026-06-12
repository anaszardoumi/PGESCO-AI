'use client';

import { equipmentMeta } from '@/lib/equipment';

// Single inline-SVG glyph per equipment family. Keeps the Equipment Register and
// submittal header visually scannable at scale (thousands of machines).
const PATHS: Record<string, JSX.Element> = {
  cable: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M4 7c4 0 4 10 8 10s4-10 8-10M4 7a2 2 0 100-4 2 2 0 000 4zm16 10a2 2 0 100 4 2 2 0 000-4z" />,
  transformer: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M7 8V6a2 2 0 012-2h6a2 2 0 012 2v2m0 8v2a2 2 0 01-2 2H9a2 2 0 01-2-2v-2m-3-4h3m10 0h3M9 10v4m6-4v4" />,
  switchgear: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M4 4h16v16H4zM4 9h16M9 4v5m6 11v-5m-3 0h.01M9 15h.01M15 15h.01" />,
  busduct: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M3 8h18v8H3zM7 8v8m5-8v8m5-8v8" />,
  battery: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M3 8h13a2 2 0 012 2v4a2 2 0 01-2 2H3zM21 11v2M7 12h4m-2-2v4" />,
  protection: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3zm0 6v3m0 3h.01" />,
  motor: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M5 8h9a2 2 0 012 2v4a2 2 0 01-2 2H5zM16 11h3l2-2v6l-2-2h-3M9 12h.01" />,
  generic: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />,
};

export default function EquipmentIcon({ type, className = 'w-5 h-5' }: { type: string; className?: string }) {
  const meta = equipmentMeta(type);
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      {PATHS[meta.icon] ?? PATHS.generic}
    </svg>
  );
}
