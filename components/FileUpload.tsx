'use client';

import { useCallback, useState } from 'react';

interface FileUploadProps {
  onFileSelect: (file: File) => void;
  accept?: string;
  label?: string;
  currentFile?: { name: string; size: number } | null;
  disabled?: boolean;
}

const MAX_BYTES = 25 * 1024 * 1024; // 25 MB — matches the /api/review server limit

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

export default function FileUpload({ onFileSelect, accept = '.pdf', label = 'Upload PDF', currentFile, disabled }: FileUploadProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFile = useCallback((file: File) => {
    if (!file.name.toLowerCase().endsWith('.pdf')) { setError('Please upload a PDF file.'); return; }
    if (file.size === 0) { setError('That file is empty. Please choose a valid PDF.'); return; }
    if (file.size > MAX_BYTES) { setError(`That file is ${formatBytes(file.size)}. The maximum size is 25 MB.`); return; }
    setError(null);
    onFileSelect(file);
  }, [onFileSelect]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (disabled) return;
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }, [handleFile, disabled]);

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
  }, [handleFile]);

  const errorBanner = error && (
    <p className="mt-2 text-xs text-status-reject flex items-center gap-1.5" role="alert">
      <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
      {error}
    </p>
  );

  if (currentFile) {
    return (
      <div>
        <div className="flex items-center gap-3 p-3.5 border border-status-ok/30 bg-status-ok/[0.05] rounded-md">
          <span className="w-8 h-8 rounded-md border border-status-ok/30 bg-status-ok/10 flex items-center justify-center flex-shrink-0">
            <svg className="w-4 h-4 text-status-ok" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-ink-soft truncate">{currentFile.name}</p>
            <p className="text-[11.5px] text-status-ok mt-0.5">{formatBytes(currentFile.size)} · Stored</p>
          </div>
          {!disabled && (
            <label className="flex-shrink-0 text-[11.5px] font-medium text-ink-muted hover:text-accent cursor-pointer">
              Replace
              <input type="file" accept={accept} className="hidden" onChange={handleChange} />
            </label>
          )}
        </div>
        {errorBanner}
      </div>
    );
  }

  return (
    <div>
      <label
        className={`block relative border border-dashed rounded-md p-7 text-center cursor-pointer transition-colors ${
          isDragging ? 'border-accent bg-accent/[0.03]' : 'border-hairline hover:border-accent/60 hover:bg-accent/[0.015]'
        } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
        onDragOver={(e) => { e.preventDefault(); if (!disabled) setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
      >
        <input type="file" accept={accept} className="hidden" onChange={handleChange} disabled={disabled} />
        <div className="flex flex-col items-center gap-2.5">
          <span className="w-10 h-10 rounded-md border border-hairline bg-paper flex items-center justify-center">
            <svg className="w-5 h-5 text-ink-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
          </span>
          <div>
            <p className="text-[13px] font-medium text-ink-soft">{label}</p>
            <p className="text-[11.5px] text-ink-faint mt-1">Drag and drop or browse · PDF · up to 25 MB</p>
          </div>
        </div>
      </label>
      {errorBanner}
    </div>
  );
}
