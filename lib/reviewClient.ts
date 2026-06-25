'use client';

import { Project, Submittal, Revision, MultiAgentReviewResult, PreviousRevisionContext } from './types';
import { getFile, putFile } from './fileStore';
import { uid } from './storage';
import { latestRevision } from './equipment';
import { createSSEDecoder, ReviewStreamEvent } from './sse';
import { selectFallback, applyFallbackMetadata } from './demoFallback';

export interface RunReviewOutcome {
  revision: Revision;
  /** True when the live call failed/timed out and the cached safety net served the result. */
  fromFallback: boolean;
}

// Client-side orchestration of a single review run:
//  1. pull the persisted spec PDF out of IndexedDB,
//  2. build the previous-revision context (for the AI comparison),
//  3. POST everything to /api/review and read the SSE stream,
//  4. persist the data-sheet bytes and return a ready-to-store Revision.
// On any failure, if allowFallback is set and a cached result is registered for
// this machine, resolve with that instead of throwing — the invisible safety net.
export async function runReview(opts: {
  project: Project;
  submittal: Submittal;
  dataSheetFile: File;
  revisionLabel: string;
  signal?: AbortSignal;
  /** Fired for every live SSE frame (agent_start/agent_done/senior_start/...). */
  onEvent?: (event: ReviewStreamEvent) => void;
  /** Opt-in: on failure/timeout, serve a cached known-good result if one exists. */
  allowFallback?: boolean;
}): Promise<RunReviewOutcome> {
  const { project, submittal, dataSheetFile, revisionLabel, signal, onEvent, allowFallback } = opts;

  if (!submittal.specFile) {
    throw new Error('No specification has been uploaded for this machine yet.');
  }

  // Persist the data-sheet bytes and assemble a ready-to-store Revision from a
  // result — used for both the live result and the cached fallback so the saved
  // shape is identical either way.
  async function buildRevision(result: MultiAgentReviewResult): Promise<Revision> {
    const fileId = uid('ds');
    await putFile(fileId, dataSheetFile);
    return {
      id: uid('rev'),
      revisionLabel,
      dataSheetFile: {
        id: fileId,
        name: dataSheetFile.name,
        size: dataSheetFile.size,
        uploadedAt: new Date().toISOString(),
      },
      result,
      createdAt: new Date().toISOString(),
    };
  }

  try {
    const specFile = await getFile(submittal.specFile.id, submittal.specFile.name);
    if (!specFile) {
      throw new Error('The specification file could not be found in storage. Please re-upload it for this machine.');
    }

    // Previous-revision context — drives the "were prior comments addressed?" check.
    const prev = latestRevision(submittal);
    let previousRevision: PreviousRevisionContext | null = null;
    if (prev) {
      const sr = prev.result.seniorEngineerResult;
      previousRevision = {
        revisionLabel: prev.revisionLabel,
        statusCode: sr.status_code,
        comments: sr.formal_comments.map(c => ({
          category: c.category,
          severity: c.severity,
          comment_text: c.comment_text,
        })),
      };
    }

    const formData = new FormData();
    formData.append('projectName', project.name);
    formData.append('contractNumber', project.contractNumber);
    formData.append('ownerName', project.ownerName);
    formData.append('contractorName', project.contractorName);
    formData.append('specFile', specFile);
    formData.append('dataSheetFile', dataSheetFile);
    formData.append('documentNumber', submittal.documentNumber);
    formData.append('equipmentType', submittal.equipmentType);
    formData.append('vendor', submittal.vendor);
    formData.append('revisionLabel', revisionLabel);
    if (previousRevision) formData.append('previousRevision', JSON.stringify(previousRevision));

    const response = await fetch('/api/review', { method: 'POST', body: formData, signal });

    // Pre-stream validation errors come back as normal JSON, not a stream.
    const contentType = response.headers.get('content-type') ?? '';
    if (!response.ok || !contentType.includes('text/event-stream')) {
      let message = 'Review failed. Please try again.';
      try { message = (await response.json()).error || message; } catch { /* keep default */ }
      throw new Error(message);
    }
    if (!response.body) throw new Error('The review stream could not be opened. Please try again.');

    // Read the SSE stream: forward every frame to onEvent, capture the final result.
    const reader = response.body.getReader();
    const textDecoder = new TextDecoder();
    const decodeSSE = createSSEDecoder();
    let result: MultiAgentReviewResult | null = null;
    let streamError: string | null = null;

    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        for (const event of decodeSSE(textDecoder.decode(value, { stream: true }))) {
          onEvent?.(event);
          if (event.type === 'result') result = event.result;
          else if (event.type === 'error') streamError = event.message;
        }
      }
    } finally {
      reader.releaseLock();
    }

    if (streamError) throw new Error(streamError);
    if (!result) throw new Error('The review ended without a result. Please try again.');

    return { revision: await buildRevision(result), fromFallback: false };
  } catch (err) {
    // The invisible safety net: on any failure (network, abort/timeout, stream
    // error, missing spec) serve the cached known-good result if one is
    // registered for this machine and the caller opted in. Otherwise re-throw so
    // the UI shows its normal error state.
    if (allowFallback) {
      const cached = selectFallback({
        documentNumber: submittal.documentNumber,
        equipmentType: submittal.equipmentType,
        revisionLabel,
      });
      if (cached) {
        // Stamp the served safety-net with THIS submittal's real metadata so it can
        // never display another project's identity (the cached arc is generic).
        applyFallbackMetadata(cached, {
          project: project.name,
          contract_number: project.contractNumber,
          vendor: submittal.vendor,
          document_number: submittal.documentNumber,
          equipment_type: submittal.equipmentType,
          revision: revisionLabel,
          date: new Date().toISOString().split('T')[0],
        });
        return { revision: await buildRevision(cached), fromFallback: true };
      }
    }
    throw err;
  }
}
