'use client';

import { getStatusMeta } from '@/lib/statusCodes';

// Status as a refined bordered chip with a colour dot. Clean sans, sentence case.
// `code === null` ⇒ nothing submitted yet.
export default function StatusPill({ code, size = 'sm', showCode = true }: { code: string | null; size?: 'sm' | 'xs'; showCode?: boolean }) {
  const pad = size === 'xs' ? 'px-2 py-[2px] text-[10.5px]' : 'px-2.5 py-[3px] text-[11.5px]';

  if (code === null) {
    return (
      <span className={`inline-flex items-center gap-1.5 rounded-md border border-hairline bg-paper font-medium text-ink-faint ${pad}`}>
        <span className="w-1.5 h-1.5 rounded-full bg-ink-ghost" />
        Not submitted
      </span>
    );
  }

  const m = getStatusMeta(code);
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md border font-medium ${m.chipBorder} ${m.chipBg} ${m.chipText} ${pad}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${m.dotClass}`} />
      {showCode ? `Code ${m.code} · ${m.shortLabel}` : m.shortLabel}
    </span>
  );
}
