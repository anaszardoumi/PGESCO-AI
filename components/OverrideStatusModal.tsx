'use client';

import { useEffect, useState } from 'react';
import { StatusOverride } from '@/lib/types';
import { getStatusMeta } from '@/lib/statusCodes';

interface OverrideStatusModalProps {
  open: boolean;
  onClose: () => void;
  /** The AI's original status code for this revision (the audit baseline). */
  aiStatusCode: string;
  /** Existing override, when editing one rather than creating it. */
  currentOverride?: StatusOverride;
  /** Persist the override. The parent writes it to storage. */
  onSave: (override: StatusOverride) => void;
  /** Drop the override and revert to the AI decision (only when one exists). */
  onRevert: () => void;
}

const CODES = ['1', '2', '3', '4'];

export default function OverrideStatusModal({
  open, onClose, aiStatusCode, currentOverride, onSave, onRevert,
}: OverrideStatusModalProps) {
  const [code, setCode] = useState<string>(aiStatusCode);
  const [reason, setReason] = useState<string>('');
  const [error, setError] = useState<string>('');

  // Reset the form each time the modal opens, seeded from any existing override.
  useEffect(() => {
    if (!open) return;
    setCode(currentOverride?.status_code ?? aiStatusCode);
    setReason(currentOverride?.reason ?? '');
    setError('');
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, aiStatusCode, currentOverride, onClose]);

  if (!open) return null;

  const ai = getStatusMeta(aiStatusCode);

  function handleSave() {
    const trimmed = reason.trim();
    if (!trimmed) { setError('A written reason is required to override the AI decision.'); return; }
    onSave({
      status_code: code,
      reason: trimmed,
      overridden_at: new Date().toISOString(),
      // Preserve the original AI baseline even when editing an existing override.
      original_status_code: currentOverride?.original_status_code ?? aiStatusCode,
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-ink/40 backdrop-blur-sm" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby="override-title" className="relative w-full max-w-lg bg-panel rounded-lg border border-hairline shadow-2xl overflow-hidden">
        <div className="px-6 py-5 border-b border-hairline flex items-start justify-between">
          <div>
            <p className="text-[12px] font-medium text-accent">Engineer override</p>
            <h2 id="override-title" className="text-[17px] font-semibold text-ink mt-0.5">{currentOverride ? 'Edit status override' : 'Override status code'}</h2>
            <p className="text-ink-muted text-[13px] mt-1">Manually set the status code and record why. The AI review is kept for the audit trail.</p>
          </div>
          <button onClick={onClose} className="text-ink-ghost hover:text-ink-soft transition-colors mt-0.5" aria-label="Close">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[70vh] overflow-y-auto">
          {/* AI baseline */}
          <div className="flex items-center gap-3 text-[12.5px] text-ink-muted">
            <span className="text-ink-faint">AI decision:</span>
            <span className={`inline-flex items-center gap-1.5 rounded-md border font-medium px-2 py-[2px] text-[11.5px] ${ai.chipBorder} ${ai.chipBg} ${ai.chipText}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${ai.dotClass}`} />
              Code {ai.code} · {ai.shortLabel}
            </span>
          </div>

          {/* Code picker */}
          <div>
            <label className="block text-[11px] font-medium text-ink-muted mb-2">Override to</label>
            <div className="grid grid-cols-4 gap-2.5">
              {CODES.map(c => {
                const m = getStatusMeta(c);
                const selected = code === c;
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCode(c)}
                    className={`flex flex-col items-center gap-1 rounded-md border px-2 py-2.5 transition-colors ${
                      selected ? `${m.chipBorder} ${m.chipBg}` : 'border-hairline hover:bg-line/40'
                    }`}
                  >
                    <span className={`font-mono text-[18px] font-semibold leading-none ${selected ? m.chipText : 'text-ink-soft'}`}>{c}</span>
                    <span className={`text-[10px] font-medium text-center leading-tight ${selected ? m.chipText : 'text-ink-faint'}`}>{m.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Reason */}
          <div>
            <label htmlFor="override-reason" className="block text-[11px] font-medium text-ink-muted mb-1.5">
              Reason for override <span className="text-status-reject">*</span>
            </label>
            <textarea
              id="override-reason"
              autoFocus
              rows={4}
              value={reason}
              onChange={e => { setReason(e.target.value); setError(''); }}
              placeholder="e.g. Vendor clarification received by email confirming the deviation is acceptable for this project — accepted by lead engineer."
              className={`w-full px-3 py-2.5 text-sm bg-panel border rounded-md outline-none transition-colors resize-y leading-relaxed ${
                error ? 'border-status-reject/50 bg-status-reject/[0.03]' : 'border-hairline focus:border-accent'
              }`}
            />
            {error && <p className="text-xs text-status-reject mt-1">{error}</p>}
            <p className="text-[11px] text-ink-faint mt-1">Recorded with the date and shown on the review and exported PDF.</p>
          </div>
        </div>

        <div className="px-6 py-4 bg-paper border-t border-hairline flex items-center justify-between gap-3">
          <div>
            {currentOverride && (
              <button onClick={onRevert} className="px-3 py-2 text-[13px] text-status-reject hover:text-status-reject/80 font-medium transition-colors">
                Revert to AI decision
              </button>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button onClick={onClose} className="px-4 py-2 text-sm text-ink-muted hover:text-ink font-medium transition-colors">Cancel</button>
            <button onClick={handleSave} className="inline-flex items-center gap-2 rounded-md bg-navy-700 px-3.5 py-2 text-[13px] font-medium text-[#F1F4F6] hover:bg-navy transition-colors">
              {currentOverride ? 'Update override' : 'Save override'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
