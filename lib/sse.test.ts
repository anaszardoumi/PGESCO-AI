import { describe, it, expect } from 'vitest';
import { encodeSSE, createSSEDecoder, ReviewStreamEvent } from './sse';

describe('encodeSSE', () => {
  it('emits a named SSE frame with JSON data and a blank-line terminator', () => {
    const frame = encodeSSE({ type: 'agent_start', agent: 'Standards Agent' });
    expect(frame).toBe(
      'event: agent_start\ndata: {"type":"agent_start","agent":"Standards Agent"}\n\n'
    );
  });
});

describe('createSSEDecoder', () => {
  it('parses a single complete frame', () => {
    const decode = createSSEDecoder();
    const events = decode(encodeSSE({ type: 'done' }));
    expect(events).toEqual([{ type: 'done' }]);
  });

  it('parses multiple frames in one chunk', () => {
    const decode = createSSEDecoder();
    const report = { name: 'Standards Agent', contributed: true, summary: 'ok', findings: [], durationMs: 1200, tokensIn: 9000, tokensOut: 300 };
    const chunk =
      encodeSSE({ type: 'agent_start', agent: 'Standards Agent' }) +
      encodeSSE({ type: 'agent_done', agent: 'Standards Agent', report });
    const events = decode(chunk);
    expect(events).toHaveLength(2);
    expect(events[0]).toEqual({ type: 'agent_start', agent: 'Standards Agent' });
    expect(events[1]).toEqual({ type: 'agent_done', agent: 'Standards Agent', report });
  });

  it('buffers a frame split across two chunks and emits it once complete', () => {
    const decode = createSSEDecoder();
    const full = encodeSSE({ type: 'senior_start' });
    const cut = Math.floor(full.length / 2);
    expect(decode(full.slice(0, cut))).toEqual([]);
    expect(decode(full.slice(cut))).toEqual([{ type: 'senior_start' }]);
  });

  it('round-trips an arbitrary event union value', () => {
    const decode = createSSEDecoder();
    const ev: ReviewStreamEvent = {
      type: 'agent_done',
      agent: 'Past Experience Agent',
      report: {
        name: 'Past Experience Agent',
        contributed: false,
        reason: 'No past reference for this equipment type.',
        summary: 'No past reference for this equipment type.',
        findings: [],
        durationMs: 800,
        tokensIn: 8200,
        tokensOut: 120,
      },
    };
    expect(decode(encodeSSE(ev))).toEqual([ev]);
  });
});
