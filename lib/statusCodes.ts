// Single source of truth for PGESCO submittal status codes (1–4).
// Refined "engineering instrument" palette: status is shown as a bordered mono
// chip with a small colour dot — never a candy pill. Render everywhere via
// getStatusMeta / the <StatusPill> component.

export interface StatusMeta {
  code: string;
  /** Full status text, e.g. "Work May Proceed". */
  text: string;
  /** Short label for compact chips, e.g. "Approved". */
  shortLabel: string;
  /** Label used on the dashboard card, e.g. "Code 1 — Approved". */
  cardLabel: string;
  /** Stamp label on the formal review, e.g. "CODE 1". */
  badgeLabel: string;
  /** Tailwind bg class for the small status dot. */
  dotClass: string;
  /** Tailwind text colour class for chip text. */
  chipText: string;
  /** Tailwind border class for the chip. */
  chipBorder: string;
  /** Tailwind subtle bg class for the chip. */
  chipBg: string;
  /** Solid bg class for the review stamp / accent rail. */
  solidBg: string;
}

const STATUS_META: Record<string, StatusMeta> = {
  '1': {
    code: '1', text: 'Work May Proceed', shortLabel: 'Approved', cardLabel: 'Code 1 — Approved', badgeLabel: 'CODE 1',
    dotClass: 'bg-status-ok', chipText: 'text-status-ok', chipBorder: 'border-status-ok/30', chipBg: 'bg-status-ok/[0.06]', solidBg: 'bg-status-ok',
  },
  '2': {
    code: '2', text: 'Revise and Resubmit', shortLabel: 'Revise & Resubmit', cardLabel: 'Code 2 — Revise & Resubmit', badgeLabel: 'CODE 2',
    dotClass: 'bg-status-revise', chipText: 'text-status-revise', chipBorder: 'border-status-revise/30', chipBg: 'bg-status-revise/[0.07]', solidBg: 'bg-status-revise',
  },
  '3': {
    code: '3', text: 'Rejected', shortLabel: 'Rejected', cardLabel: 'Code 3 — Rejected', badgeLabel: 'CODE 3',
    dotClass: 'bg-status-reject', chipText: 'text-status-reject', chipBorder: 'border-status-reject/30', chipBg: 'bg-status-reject/[0.06]', solidBg: 'bg-status-reject',
  },
  '4': {
    code: '4', text: 'Review Not Required', shortLabel: 'Review Not Required', cardLabel: 'Code 4 — Review Not Required', badgeLabel: 'CODE 4',
    dotClass: 'bg-status-info', chipText: 'text-status-info', chipBorder: 'border-status-info/30', chipBg: 'bg-status-info/[0.06]', solidBg: 'bg-status-info',
  },
};

export function getStatusMeta(code: string): StatusMeta {
  return STATUS_META[code] ?? {
    ...STATUS_META['4'],
    code,
    text: `Code ${code}`,
    shortLabel: `Code ${code}`,
    cardLabel: `Code ${code}`,
    badgeLabel: `CODE ${code}`,
  };
}
