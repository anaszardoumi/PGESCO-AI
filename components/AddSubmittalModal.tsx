'use client';

import { useEffect, useState } from 'react';
import { Submittal, EquipmentType, Discipline, EQUIPMENT_TYPES, DISCIPLINES } from '@/lib/types';
import { uid } from '@/lib/storage';

interface AddSubmittalModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (submittal: Submittal) => void;
}

interface FormState {
  documentNumber: string;
  equipmentType: EquipmentType;
  vendor: string;
  discipline: Discipline;
  tag: string;
  responsibleEngineer: string;
}

const empty: FormState = {
  documentNumber: '',
  equipmentType: 'Power Cable',
  vendor: '',
  discipline: 'Electrical',
  tag: '',
  responsibleEngineer: '',
};

export default function AddSubmittalModal({ open, onClose, onCreate }: AddSubmittalModalProps) {
  const [form, setForm] = useState<FormState>(empty);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});

  useEffect(() => {
    if (!open) return;
    setForm(empty);
    setErrors({});
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open) return null;

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm(f => ({ ...f, [key]: value }));
    setErrors(e => ({ ...e, [key]: '' }));
  };

  function handleSubmit() {
    const e: Partial<Record<keyof FormState, string>> = {};
    if (!form.documentNumber.trim()) e.documentNumber = 'Document number is required';
    if (!form.vendor.trim()) e.vendor = 'Vendor is required';
    if (!form.responsibleEngineer.trim()) e.responsibleEngineer = 'Responsible engineer is required';
    setErrors(e);
    if (Object.keys(e).length > 0) return;

    const submittal: Submittal = {
      id: uid('sub'),
      documentNumber: form.documentNumber.trim(),
      equipmentType: form.equipmentType,
      discipline: form.discipline,
      vendor: form.vendor.trim(),
      tag: form.tag.trim() || undefined,
      responsibleEngineer: form.responsibleEngineer.trim(),
      createdAt: new Date().toISOString(),
      revisions: [],
    };
    onCreate(submittal);
  }

  const inputClass = (field: keyof FormState) =>
    `w-full px-3 py-2.5 text-sm bg-panel border rounded-md outline-none transition-colors ${
      errors[field] ? 'border-status-reject/50 bg-status-reject/[0.03]' : 'border-hairline focus:border-accent'
    }`;
  const selectClass = 'w-full px-3 py-2.5 text-sm bg-panel border border-hairline rounded-md outline-none focus:border-accent transition-colors';
  const labelClass = 'block text-[11px] font-medium text-ink-muted mb-1.5';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-ink/40 backdrop-blur-sm" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby="add-submittal-title" className="relative w-full max-w-lg bg-panel rounded-lg border border-hairline shadow-2xl overflow-hidden">
        <div className="px-6 py-5 border-b border-hairline flex items-start justify-between">
          <div>
            <p className="text-[12px] font-medium text-accent">Add equipment</p>
            <h2 id="add-submittal-title" className="text-[17px] font-semibold text-ink mt-0.5">Register equipment submittal</h2>
            <p className="text-ink-muted text-[13px] mt-1">A new machine tracked through its revision lifecycle.</p>
          </div>
          <button onClick={onClose} className="text-ink-ghost hover:text-ink-soft transition-colors mt-0.5" aria-label="Close">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
          <div>
            <label htmlFor="sub-docnum" className={labelClass}>Document Number <span className="text-status-reject">*</span></label>
            <input id="sub-docnum" type="text" autoFocus placeholder="e.g. 10083A-9-V1G-EBB3-00003"
              value={form.documentNumber} onChange={e => set('documentNumber', e.target.value)} className={`${inputClass('documentNumber')} font-mono`} />
            {errors.documentNumber && <p className="text-xs text-status-reject mt-1">{errors.documentNumber}</p>}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="sub-type" className={labelClass}>Equipment Type</label>
              <select id="sub-type" value={form.equipmentType} onChange={e => set('equipmentType', e.target.value as EquipmentType)} className={selectClass}>
                {EQUIPMENT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="sub-disc" className={labelClass}>Discipline</label>
              <select id="sub-disc" value={form.discipline} onChange={e => set('discipline', e.target.value as Discipline)} className={selectClass}>
                {DISCIPLINES.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="sub-vendor" className={labelClass}>Vendor <span className="text-status-reject">*</span></label>
              <input id="sub-vendor" type="text" placeholder="e.g. Alfa Standard S.p.A."
                value={form.vendor} onChange={e => set('vendor', e.target.value)} className={inputClass('vendor')} />
              {errors.vendor && <p className="text-xs text-status-reject mt-1">{errors.vendor}</p>}
            </div>
            <div>
              <label htmlFor="sub-tag" className={labelClass}>Tag <span className="text-ink-ghost normal-case">(optional)</span></label>
              <input id="sub-tag" type="text" placeholder="e.g. EBB3"
                value={form.tag} onChange={e => set('tag', e.target.value)} className={`${inputClass('tag')} font-mono`} />
            </div>
          </div>

          <div>
            <label htmlFor="sub-eng" className={labelClass}>Responsible Engineer <span className="text-status-reject">*</span></label>
            <input id="sub-eng" type="text" placeholder="e.g. M. Hassan"
              value={form.responsibleEngineer} onChange={e => set('responsibleEngineer', e.target.value)} className={inputClass('responsibleEngineer')} />
            {errors.responsibleEngineer && <p className="text-xs text-status-reject mt-1">{errors.responsibleEngineer}</p>}
            <p className="text-[11px] text-ink-faint mt-1">Owns this package across all its revisions.</p>
          </div>
        </div>

        <div className="px-6 py-4 bg-paper border-t border-hairline flex items-center justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 text-sm text-ink-muted hover:text-ink font-medium transition-colors">Cancel</button>
          <button onClick={handleSubmit} className="inline-flex items-center gap-2 rounded-md bg-navy-700 px-3.5 py-2 text-[13px] font-medium text-[#F1F4F6] hover:bg-navy transition-colors">Add equipment</button>
        </div>
      </div>
    </div>
  );
}
