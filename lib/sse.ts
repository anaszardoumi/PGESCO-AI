import { MultiAgentReviewResult, AgentReport } from './types';

// ─── The wire contract between /api/review and the client ─────────────────────
// One discriminated union, shared by the server (encode) and client (decode), so
// the streaming protocol can never drift between the two ends.
export type ReviewStreamEvent =
  | { type: 'agent_start'; agent: string }
  | { type: 'agent_done'; agent: string; report: AgentReport }
  | { type: 'senior_start' }
  | { type: 'result'; result: MultiAgentReviewResult; dataSheetName: string; dataSheetSize: number }
  | { type: 'error'; message: string }
  | { type: 'done' };

// ─── Server side: encode one event as a single SSE frame ──────────────────────
// `event:` carries the discriminant; `data:` carries the full JSON; the blank
// line terminates the frame (per the SSE spec).
export function encodeSSE(event: ReviewStreamEvent): string {
  return `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
}

// ─── Client side: a stateful decoder that tolerates partial chunks ────────────
// fetch() streams arbitrary byte boundaries — a frame can arrive split across two
// reads, or several frames can arrive in one read. The decoder buffers text and
// only emits whole frames (terminated by a blank line). It reads the JSON `data:`
// line and ignores the `event:` line (the JSON already carries `type`).
export function createSSEDecoder(): (chunk: string) => ReviewStreamEvent[] {
  let buffer = '';
  return (chunk: string): ReviewStreamEvent[] => {
    buffer += chunk;
    const events: ReviewStreamEvent[] = [];
    let sep = buffer.indexOf('\n\n');
    while (sep !== -1) {
      const frame = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      const dataLine = frame.split('\n').find(l => l.startsWith('data:'));
      if (dataLine) {
        const json = dataLine.slice('data:'.length).trim();
        try {
          events.push(JSON.parse(json) as ReviewStreamEvent);
        } catch {
          /* ignore a malformed frame rather than throw mid-stream */
        }
      }
      sep = buffer.indexOf('\n\n');
    }
    return events;
  };
}
