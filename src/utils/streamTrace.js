/**
 * Structured playback/seek trace (enabled with ?debug=1).
 * Console: copyStreamTraceReport(), dumpStreamTrace()
 */
import { isAppDebugEnabled } from './appDebug';
import { streamDebug } from './streamDebug';

const MAX_EVENTS = 4000;
const events = [];
let seekGeneration = 0;
let activeSeek = null;

function monoMs() {
  return typeof performance !== 'undefined' ? Math.round(performance.now()) : 0;
}

function pushEvent(type, data = {}) {
  if (!isAppDebugEnabled()) return;
  const entry = {
    t: monoMs(),
    iso: new Date().toISOString(),
    seekGen: seekGeneration,
    type,
    ...data,
  };
  events.push(entry);
  if (events.length > MAX_EVENTS) {
    events.splice(0, events.length - MAX_EVENTS);
  }
}

export function beginSeekTrace(targetTimeSec, extras) {
  if (!isAppDebugEnabled()) return seekGeneration;
  seekGeneration += 1;
  activeSeek = {
    gen: seekGeneration,
    targetTimeSec,
    t0: monoMs(),
    firstProgress: null,
    seekedAt: null,
    canplayAt: null,
    waitingCount: 0,
  };
  pushEvent('seek.begin', { targetTimeSec, ...extras });
  streamDebug('trace', 'seek.begin', { seekGen: seekGeneration, targetTimeSec, ...extras });
  return seekGeneration;
}

export function noteSeekTrace(type, data) {
  if (!isAppDebugEnabled()) return;
  pushEvent(type, data);
  if (activeSeek && activeSeek.gen === seekGeneration) {
    if (type === 'video.seeked') activeSeek.seekedAt = monoMs();
    if (type === 'video.canplay') activeSeek.canplayAt = monoMs();
    if (type === 'video.waiting') activeSeek.waitingCount += 1;
    if (type === 'video.progress' && activeSeek.firstProgress == null) {
      activeSeek.firstProgress = monoMs();
    }
    if (type === 'seek.end' || type === 'video.canplay') {
      const summary = {
        seekGen: activeSeek.gen,
        targetTimeSec: activeSeek.targetTimeSec,
        totalMs: monoMs() - activeSeek.t0,
        toSeekedMs: activeSeek.seekedAt != null ? activeSeek.seekedAt - activeSeek.t0 : null,
        toCanplayMs: activeSeek.canplayAt != null ? activeSeek.canplayAt - activeSeek.t0 : null,
        toFirstProgressMs:
          activeSeek.firstProgress != null ? activeSeek.firstProgress - activeSeek.t0 : null,
        waitingCount: activeSeek.waitingCount,
        ...data,
      };
      streamDebug('trace', 'seek.summary', summary);
      pushEvent('seek.summary', summary);
      activeSeek = null;
    }
  }
}

export function tracePartRequest(phase, detail) {
  if (!isAppDebugEnabled()) return;
  pushEvent(`part.${phase}`, detail);
}

export function traceRangeResponse(detail) {
  if (!isAppDebugEnabled()) return;
  pushEvent('sw.range206', detail);
}

function percentile(sorted, p) {
  if (!sorted.length) return null;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

function summarizeParts(filterType) {
  const matching = events.filter((e) => e.type === filterType && typeof e.ms === 'number');
  const ms = matching.map((e) => e.ms).sort((a, b) => a - b);
  return {
    count: ms.length,
    min: ms[0] ?? null,
    p50: percentile(ms, 50),
    p95: percentile(ms, 95),
    max: ms[ms.length - 1] ?? null,
    avg: ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : null,
  };
}

export function buildStreamTraceReport() {
  const seeks = events.filter((e) => e.type === 'seek.summary');
  const seekTotals = seeks.map((e) => e.totalMs).filter(Number.isFinite).sort((a, b) => a - b);
  const partOk = summarizeParts('part.done');
  const partSkipped = events.filter((e) => e.type === 'part.skipped').length;
  const slotWaits = events.filter((e) => e.type === 'part.slot-wait');
  const cancels = events.filter((e) => e.type === 'part.cancel').length;
  const waiting = events.filter((e) => e.type === 'video.waiting').length;
  return {
    eventCount: events.length,
    seekGeneration,
    seeks: {
      count: seeks.length,
      totalMs: {
        p50: percentile(seekTotals, 50),
        p95: percentile(seekTotals, 95),
        max: seekTotals[seekTotals.length - 1] ?? null,
      },
      last: seeks.slice(-5),
    },
    parts: partOk,
    partSkipped,
    slotWait: {
      count: slotWaits.length,
      last: slotWaits.slice(-5),
    },
    cancels,
    videoWaiting: waiting,
    tail: events.slice(-40),
  };
}

export function installStreamTraceHelpers() {
  if (typeof window === 'undefined') return;
  window.dumpStreamTrace = () => console.table(events.slice(-100));
  window.copyStreamTraceReport = () => {
    const report = buildStreamTraceReport();
    const text = JSON.stringify(report, null, 2);
    console.log('[STREAM_TRACE]', text);
    return text;
  };
  window.getStreamTraceEvents = () => events.slice();
}