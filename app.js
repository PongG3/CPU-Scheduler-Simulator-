/* =========================================================================
 * CPU Scheduling Simulator — app.js
 * -------------------------------------------------------------------------
 * All times are in milliseconds (ms).
 *
 * File map (read top to bottom during a demo):
 *   1. Constants, default data & example presets
 *   2. Small utilities (formatting, tie-breaking, random numbers)
 *   3. Validation                      -> validateInputs()
 *   4. Scheduling algorithms           -> simulateFCFS(), simulateSJF(),
 *                                         simulatePriority(), simulateRoundRobin()
 *   5. Metric calculations             -> calculateMetrics(), compareAlgorithms()
 *   6. Rendering (DOM)                 -> renderProcessTable(), renderGantt(),
 *                                         renderPlayback(), renderResults(),
 *                                         renderComparison(), renderTrace()
 *   7. Controller & event wiring       -> runSimulation(), runComparison(), init()
 *
 * Every simulator returns the same shape:
 *   {
 *     segments: [{
 *       pid: 'P1' | 'IDLE',  start: Number,  end: Number,
 *       waiting: ['P3', ...],   // ready queue when this block started
 *       note: 'short reason'    // why this block happened (used by playback)
 *     }, ...],
 *     trace: ['human-readable step', ...]
 *   }
 * The Gantt chart, playback and metrics are computed only from `segments`,
 * so all four algorithms share the same rendering and math code.
 * ========================================================================= */

'use strict';

/* =========================================================================
 * 1. CONSTANTS, DEFAULT DATA & EXAMPLE PRESETS
 * ========================================================================= */

/** The 6 default processes. Process IDs (P1..Pn) come from the row order. */
const DEFAULT_PROCESSES = [
  { at: 0, bt: 15, pr: 3 },  // P1
  { at: 1, bt: 8,  pr: 2 },  // P2
  { at: 2, bt: 6,  pr: 1 },  // P3
  { at: 3, bt: 10, pr: 4 },  // P4
  { at: 4, bt: 12, pr: 5 },  // P5
  { at: 6, bt: 7,  pr: 2 },  // P6
];

const DEFAULT_TQ = 4;

/**
 * Ready-made examples for the "Load example" menu.
 * They match the test cases in README.md, so each one can be shown live.
 */
const PRESETS = [
  { key: 'default',  label: 'Default (6 processes)',            algorithm: 'FCFS',     tq: 4, rows: DEFAULT_PROCESSES },
  { key: 'idle',     label: 'CPU idle gaps',                    algorithm: 'FCFS',     tq: 4, rows: [{ at: 3, bt: 2, pr: 1 }, { at: 8, bt: 3, pr: 1 }] },
  { key: 'tieSJF',   label: 'Tie-breaking (SJF)',               algorithm: 'SJF',      tq: 4, rows: [{ at: 0, bt: 5, pr: 2 }, { at: 1, bt: 3, pr: 1 }, { at: 1, bt: 3, pr: 1 }] },
  { key: 'tiePri',   label: 'Tie-breaking (Priority)',          algorithm: 'PRIORITY', tq: 4, rows: [{ at: 0, bt: 5, pr: 2 }, { at: 1, bt: 3, pr: 1 }, { at: 1, bt: 3, pr: 1 }] },
  { key: 'rrEdge',   label: 'RR: arrival at quantum end',       algorithm: 'RR',       tq: 4, rows: DEFAULT_PROCESSES },
  { key: 'single',   label: 'Single process (RR)',              algorithm: 'RR',       tq: 4, rows: [{ at: 2, bt: 10, pr: 1 }] },
  { key: 'decimal',  label: 'Decimal times',                    algorithm: 'FCFS',     tq: 4, rows: [{ at: 0, bt: 2.5, pr: 1 }, { at: 1, bt: 1.5, pr: 1 }] },
  { key: 'invalid',  label: 'Invalid inputs (validation demo)', algorithm: 'RR',       tq: 0, rows: [{ at: -1, bt: 0, pr: 1.5 }, { at: 2, bt: 5, pr: 0 }] },
];

/** The four algorithms, in the order used by "Compare All". */
const ALGORITHMS = [
  { key: 'FCFS',     label: 'FCFS' },
  { key: 'SJF',      label: 'SJF' },
  { key: 'PRIORITY', label: 'Priority' },
  { key: 'RR',       label: 'Round Robin' },
];

const ALGORITHM_LABELS = {
  FCFS: 'FCFS',
  SJF: 'SJF (Non-preemptive)',
  PRIORITY: 'Priority (Non-preemptive)',
  RR: 'Round Robin',
};

/** Ranges used by the "Random" button. */
const RANDOM_LIMITS = { defaultCount: 6, maxAT: 10, maxBT: 15, maxPriority: 5 };

/** Minimum width of one Gantt block in px (chart scrolls only if there are many blocks). */
const MIN_SEGMENT_PX = 56;

/** Time between steps when the Gantt chart playback is playing (real ms). */
const PLAY_INTERVAL = 900;

/** Tolerance for floating-point comparisons when decimals are used. */
const EPS = 1e-9;

/** Process colors, assigned by process index (P1 = first color, ...). */
const PALETTE = [
  '#5b9bff', '#f5a524', '#3ecf8e', '#f472b6', '#a78bfa', '#2dd4bf',
  '#fb7185', '#facc15', '#38bdf8', '#fb923c', '#a3e635', '#818cf8',
];

/* =========================================================================
 * 2. UTILITIES
 * ========================================================================= */

/** Removes floating-point noise, e.g. 0.1 + 0.2 -> 0.3. */
const roundTime = (x) => Math.round(x * 1e6) / 1e6;

/** Two-decimal formatting used for every computed metric. */
const fmt2 = (x) => x.toFixed(2);

/** Compact time label: "15" or "2.50". */
const fmtTime = (x) => (Number.isInteger(x) ? String(x) : x.toFixed(2));

/** "P3" -> 3 */
const pidNumber = (id) => Number(id.slice(1));

/** Row index 0 -> "P1" */
const makePid = (index) => `P${index + 1}`;

/** Color for a process ID; the idle segment has its own CSS style. */
const colorOf = (pid) => PALETTE[(pidNumber(pid) - 1) % PALETTE.length];

/** Random whole number from min to max (both included). */
const randomInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

/**
 * Shared tie-breaker for FCFS, SJF and Priority:
 * earlier Arrival Time first, then lower Process ID (P1 before P2).
 */
function tieBreak(a, b) {
  return (a.at - b.at) || (pidNumber(a.id) - pidNumber(b.id));
}

/** Formats a list of processes as "[P1, P2, P3]" for the trace. */
const listIds = (list) => `[${list.map((p) => p.id).join(', ')}]`;

/* =========================================================================
 * 3. VALIDATION
 * ========================================================================= */

/** Parses an input string to a number; returns NaN for blank / non-numeric input. */
function parseNumber(raw) {
  const text = String(raw ?? '').trim();
  if (text === '') return NaN;
  const n = Number(text);
  return Number.isFinite(n) ? n : NaN;
}

/**
 * Validates every row (and the Time Quantum for Round Robin).
 *
 * Rules:
 *   AT       : number >= 0
 *   BT       : number > 0
 *   Priority : whole number >= 1   (1 = highest priority)
 *   TQ (RR)  : whole number >= 1
 *
 * @param {Array<{at:string,bt:string,pr:string}>} rows  raw table values
 * @param {string} algorithm                             'FCFS' | 'SJF' | 'PRIORITY' | 'RR'
 * @param {string} rawTQ                                 raw Time Quantum value
 * @returns {{valid:boolean, processes:Array, tq:number|null, errors:Array}}
 */
function validateInputs(rows, algorithm, rawTQ) {
  const errors = [];
  const processes = [];

  rows.forEach((row, i) => {
    const id = makePid(i);
    const at = parseNumber(row.at);
    const bt = parseNumber(row.bt);
    const pr = parseNumber(row.pr);

    if (Number.isNaN(at) || at < 0) {
      errors.push({ row: i, field: 'at', message: `${id}: Arrival Time must be a number ≥ 0.` });
    }
    if (Number.isNaN(bt) || bt <= 0) {
      errors.push({ row: i, field: 'bt', message: `${id}: Burst Time must be a number > 0.` });
    }
    if (!Number.isInteger(pr) || pr < 1) {
      errors.push({ row: i, field: 'pr', message: `${id}: Priority must be a whole number ≥ 1.` });
    }
    processes.push({ id, at, bt, pr });
  });

  let tq = null;
  if (algorithm === 'RR') {
    tq = parseNumber(rawTQ);
    if (!Number.isInteger(tq) || tq < 1) {
      errors.push({ row: null, field: 'tq', message: 'Time Quantum must be a whole number ≥ 1.' });
    }
  }

  return { valid: errors.length === 0, processes, tq, errors };
}

/* =========================================================================
 * 4. SCHEDULING ALGORITHMS
 * ========================================================================= */

/**
 * Generic NON-PREEMPTIVE scheduler used by FCFS, SJF and Priority.
 * The three algorithms differ only in how they rank the ready processes,
 * so each passes its own `compare` function.
 *
 * Loop:
 *   1. Ready set = processes not yet run with AT <= currentTime.
 *   2. If the ready set is empty, the CPU is idle until the next arrival:
 *      record an IDLE segment and jump currentTime forward.
 *   3. Otherwise sort the ready set with `compare`, run the first process
 *      to completion (non-preemptive), and advance currentTime by its BT.
 */
function simulateNonPreemptive(processes, compare, ruleText) {
  const notStarted = [...processes];
  const segments = [];
  const trace = [];
  let currentTime = 0;

  while (notStarted.length > 0) {
    const ready = notStarted.filter((p) => p.at <= currentTime + EPS);

    // --- CPU idle: nothing has arrived yet ---
    if (ready.length === 0) {
      const nextArrival = Math.min(...notStarted.map((p) => p.at));
      segments.push({
        pid: 'IDLE', start: currentTime, end: nextArrival,
        waiting: [], note: 'no process has arrived yet',
      });
      trace.push(`${fmtTime(currentTime)}–${fmtTime(nextArrival)} ms: CPU idle (no process has arrived).`);
      currentTime = nextArrival;
      continue;
    }

    // --- Pick the best ready process and run it to completion ---
    ready.sort(compare);
    const chosen = ready[0];
    const start = currentTime;
    currentTime = roundTime(currentTime + chosen.bt);

    segments.push({
      pid: chosen.id, start, end: currentTime,
      waiting: ready.slice(1).map((p) => p.id),
      note: `${ruleText}, runs to completion`,
    });
    trace.push(
      `t = ${fmtTime(start)} ms: ready ${listIds(ready)} → ${chosen.id} (${ruleText}) ` +
      `runs ${fmtTime(start)}–${fmtTime(currentTime)} ms.`
    );

    notStarted.splice(notStarted.indexOf(chosen), 1);
  }

  return { segments, trace };
}

/**
 * FCFS — First-Come, First-Served (non-preemptive).
 * Rank: earliest AT, then lower PID.
 */
function simulateFCFS(processes) {
  return simulateNonPreemptive(processes, tieBreak, 'earliest arrival');
}

/**
 * SJF — Shortest Job First (non-preemptive).
 * Rank: smallest BT, then earliest AT, then lower PID.
 */
function simulateSJF(processes) {
  const compare = (a, b) => (a.bt - b.bt) || tieBreak(a, b);
  return simulateNonPreemptive(processes, compare, 'shortest burst');
}

/**
 * Priority (non-preemptive). 1 = highest priority (smaller number wins).
 * Rank: smallest priority number, then earliest AT, then lower PID.
 */
function simulatePriority(processes) {
  const compare = (a, b) => (a.pr - b.pr) || tieBreak(a, b);
  return simulateNonPreemptive(processes, compare, 'highest priority');
}

/**
 * Round Robin (preemptive) with Time Quantum `tq`.
 *
 * Loop:
 *   1. Take the process at the front of the ready queue.
 *   2. Run it for min(tq, remaining burst).
 *   3. Advance currentTime, then FIRST admit every new arrival with
 *      AT <= currentTime (including arrivals exactly at the boundary),
 *      and ONLY THEN put the preempted process at the back of the queue.
 *   4. If the queue is empty but processes are still to arrive,
 *      record an IDLE segment until the next arrival.
 */
function simulateRoundRobin(processes, tq) {
  // Processes that have not yet entered the ready queue, in arrival order.
  const incoming = [...processes].sort(tieBreak);
  const remaining = new Map(processes.map((p) => [p.id, p.bt]));
  const readyQueue = [];
  const segments = [];
  const trace = [];
  let currentTime = 0;
  let finished = 0;

  /** Moves every process with AT <= time from `incoming` into the ready queue. */
  const admitArrivals = (time) => {
    const admitted = [];
    while (incoming.length > 0 && incoming[0].at <= time + EPS) {
      const p = incoming.shift();
      readyQueue.push(p);
      admitted.push(p);
    }
    return admitted;
  };

  const first = admitArrivals(currentTime);
  if (first.length) trace.push(`t = 0 ms: arrived ${listIds(first)}. Queue ${listIds(readyQueue)}.`);

  while (finished < processes.length) {
    // --- CPU idle: queue empty, wait for the next arrival ---
    if (readyQueue.length === 0) {
      const nextArrival = incoming[0].at;
      segments.push({
        pid: 'IDLE', start: currentTime, end: nextArrival,
        waiting: [], note: 'ready queue is empty',
      });
      trace.push(`${fmtTime(currentTime)}–${fmtTime(nextArrival)} ms: CPU idle (ready queue empty).`);
      currentTime = nextArrival;
      const arrived = admitArrivals(currentTime);
      trace.push(`t = ${fmtTime(currentTime)} ms: arrived ${listIds(arrived)}. Queue ${listIds(readyQueue)}.`);
      continue;
    }

    // --- Run the front process for up to one quantum ---
    const current = readyQueue.shift();
    const waitingAtStart = readyQueue.map((p) => p.id);
    const runFor = Math.min(tq, remaining.get(current.id));
    const start = currentTime;
    currentTime = roundTime(currentTime + runFor);
    const left = roundTime(remaining.get(current.id) - runFor);
    remaining.set(current.id, left);

    // --- Boundary rule: new arrivals join BEFORE the preempted process ---
    const arrived = admitArrivals(currentTime);
    let note = `t = ${fmtTime(start)} ms: ${current.id} runs ${fmtTime(start)}–${fmtTime(currentTime)} ms`;
    if (arrived.length) note += `; arrived ${listIds(arrived)}`;

    if (left > EPS) {
      readyQueue.push(current);
      note += `; ${current.id} has ${fmtTime(left)} ms left → requeued`;
    } else {
      finished += 1;
      note += `; ${current.id} finished`;
    }
    trace.push(`${note}. Queue ${listIds(readyQueue)}.`);

    segments.push({
      pid: current.id, start, end: currentTime,
      waiting: waitingAtStart,
      note: left > EPS ? `${fmtTime(left)} ms left → back of the queue` : 'finished',
    });
  }

  return { segments, trace };
}

/** Dispatches to the selected algorithm. */
function simulate(algorithm, processes, tq) {
  switch (algorithm) {
    case 'FCFS':     return simulateFCFS(processes);
    case 'SJF':      return simulateSJF(processes);
    case 'PRIORITY': return simulatePriority(processes);
    case 'RR':       return simulateRoundRobin(processes, tq);
    default: throw new Error(`Unknown algorithm: ${algorithm}`);
  }
}

/* =========================================================================
 * 5. METRIC CALCULATIONS
 * ========================================================================= */

/**
 * Computes per-process and summary metrics from the Gantt segments.
 *
 *   CT   = end time of the process's LAST segment
 *   TAT  = CT − AT
 *   WT   = TAT − BT
 *   TWT  = Σ WT          AWT  = TWT  / n
 *   TTAT = Σ TAT         ATAT = TTAT / n
 */
function calculateMetrics(processes, segments) {
  const rows = processes.map((p) => {
    const own = segments.filter((s) => s.pid === p.id);
    const last = own[own.length - 1];
    const ct = last.end;
    const tat = roundTime(ct - p.at);
    const wt = roundTime(tat - p.bt);
    return { ...p, ct, lastStart: last.start, tat, wt };
  });

  const n = rows.length;
  const twt = roundTime(rows.reduce((sum, r) => sum + r.wt, 0));
  const ttat = roundTime(rows.reduce((sum, r) => sum + r.tat, 0));

  return { rows, n, twt, awt: twt / n, ttat, atat: ttat / n };
}

/**
 * "Compare All": runs all four algorithms on the same processes
 * and returns the metrics of each one.
 */
function compareAlgorithms(processes, tq) {
  return ALGORITHMS.map(({ key, label }) => {
    const { segments } = simulate(key, processes, tq);
    return {
      key,
      label: key === 'RR' ? `${label} (TQ = ${tq} ms)` : label,
      metrics: calculateMetrics(processes, segments),
    };
  });
}

/* =========================================================================
 * 6. RENDERING (DOM)
 * ========================================================================= */

const $ = (id) => document.getElementById(id);

/** Builds the editable process table from the current state. */
function renderProcessTable(rows) {
  const body = $('process-body');
  body.innerHTML = '';

  rows.forEach((row, i) => {
    const id = makePid(i);
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><span class="pid"><span class="swatch" style="background:${colorOf(id)}"></span>${id}</span></td>
      <td><input type="number" min="0" step="any" data-row="${i}" data-field="at" aria-label="${id} arrival time"></td>
      <td><input type="number" min="0" step="any" data-row="${i}" data-field="bt" aria-label="${id} burst time"></td>
      <td><input type="number" min="1" step="1"   data-row="${i}" data-field="pr" aria-label="${id} priority"></td>
      <td class="col-action"><button class="btn-icon" type="button" data-remove="${i}" title="Remove ${id}" aria-label="Remove ${id}">×</button></td>`;
    // Set values via the DOM (not the HTML string) so user text is never parsed as markup.
    tr.querySelector('[data-field="at"]').value = row.at;
    tr.querySelector('[data-field="bt"]').value = row.bt;
    tr.querySelector('[data-field="pr"]').value = row.pr;
    body.appendChild(tr);
  });
}

/** Highlights invalid inputs and lists the error messages. */
function renderValidation(errors) {
  document.querySelectorAll('input.invalid').forEach((el) => el.classList.remove('invalid'));

  errors.forEach((err) => {
    const selector = err.field === 'tq'
      ? '#tq'
      : `input[data-row="${err.row}"][data-field="${err.field}"]`;
    const el = document.querySelector(selector);
    if (el) el.classList.add('invalid');
  });

  const box = $('error-box');
  if (errors.length === 0) {
    box.hidden = true;
    box.innerHTML = '';
    return;
  }
  const list = document.createElement('ul');
  errors.forEach((err) => {
    const li = document.createElement('li');
    li.textContent = err.message;
    list.appendChild(li);
  });
  box.innerHTML = '';
  box.appendChild(list);
  box.hidden = false;
}

/* ---------- Gantt chart ---------- */

/**
 * Playback state for the Gantt chart.
 *   allMode = true  -> every block is shown (normal view)
 *   allMode = false -> only blocks 1..step are shown; block `step` is highlighted
 */
const playback = { segments: [], step: 1, allMode: true, timer: null };

/**
 * Draws the Gantt chart.
 * Every block has the SAME width, whatever its duration; the duration is
 * shown as a label inside the block. Time markers sit on every block
 * boundary: boundary i is at i / numberOfBlocks of the chart width.
 */
function renderGantt(segments) {
  const container = $('gantt');
  container.innerHTML = '';

  const count = segments.length;

  const inner = document.createElement('div');
  inner.className = 'gantt-inner';
  inner.style.minWidth = `${count * MIN_SEGMENT_PX + 24}px`;

  // --- Bar of segments ---
  const bar = document.createElement('div');
  bar.className = 'gantt-bar';
  segments.forEach((seg) => {
    const duration = roundTime(seg.end - seg.start);
    const isIdle = seg.pid === 'IDLE';
    const el = document.createElement('div');
    el.className = `gantt-seg${isIdle ? ' idle' : ''}`;
    el.style.flex = '1 1 0px';   // equal width for every block
    if (!isIdle) el.style.background = colorOf(seg.pid);
    el.title = `${isIdle ? 'CPU Idle' : seg.pid}: ${fmtTime(seg.start)}–${fmtTime(seg.end)} ms (${fmtTime(duration)} ms)`;
    el.innerHTML = `<span class="seg-label">${seg.pid}</span><span class="seg-dur">${fmtTime(duration)} ms</span>`;
    bar.appendChild(el);
  });

  // --- Time axis: one marker at every boundary (0 and every segment end) ---
  const axis = document.createElement('div');
  axis.className = 'gantt-axis';
  const times = [segments[0].start, ...segments.map((s) => s.end)];
  times.forEach((t, i) => {
    const tick = document.createElement('span');
    tick.className = 'tick';
    tick.style.left = `${(i / count) * 100}%`;
    tick.textContent = fmtTime(t);
    axis.appendChild(tick);
  });

  const unit = document.createElement('div');
  unit.className = 'gantt-unit';
  unit.textContent = 'time (ms)';

  inner.append(bar, axis, unit);
  container.appendChild(inner);

  // Start in "show all" mode every time a new chart is drawn.
  stopPlayback();
  playback.segments = segments;
  playback.step = 1;
  playback.allMode = true;
  renderPlayback();
}

/**
 * Applies the playback state to the chart: hides future blocks,
 * highlights the current block and explains it in the step bar.
 */
function renderPlayback() {
  const { segments, step, allMode } = playback;
  const n = segments.length;
  const visible = allMode ? n : step;

  document.querySelectorAll('#gantt .gantt-seg').forEach((el, i) => {
    el.classList.toggle('future', i >= visible);
    el.classList.toggle('current', !allMode && i === step - 1);
  });
  // Tick i marks the START of block i (tick n is the final end time).
  document.querySelectorAll('#gantt .tick').forEach((el, i) => {
    el.classList.toggle('future', i > visible);
  });

  const info = $('step-info');
  if (allMode) {
    info.innerHTML = `All <strong>${n}</strong> blocks shown. Use <strong>Next</strong> or <strong>Play</strong> to go through them one by one.`;
  } else {
    const s = segments[step - 1];
    const what = s.pid === 'IDLE'
      ? `<strong>CPU idle</strong> (${s.note})`
      : `<strong>${s.pid}</strong> runs ${fmtTime(roundTime(s.end - s.start))} ms (${s.note})`;
    const queue = s.waiting.length ? s.waiting.join(', ') : 'empty';
    info.innerHTML =
      `<strong>Step ${step} / ${n}</strong> · ${fmtTime(s.start)}–${fmtTime(s.end)} ms · ${what}` +
      ` · Ready queue: <strong>${queue}</strong>`;
  }

  $('prev-btn').disabled = allMode || step <= 1;
  $('next-btn').disabled = !allMode && step >= n;
  $('all-btn').disabled = allMode;
  $('play-btn').textContent = playback.timer ? '❚❚ Pause' : '▶ Play';
}

/** Shows only blocks 1..step. */
function goToStep(step) {
  playback.allMode = false;
  playback.step = Math.max(1, Math.min(step, playback.segments.length));
  renderPlayback();
}

function stopPlayback() {
  clearInterval(playback.timer);
  playback.timer = null;
}

/** Play / Pause: adds one block every PLAY_INTERVAL ms. */
function togglePlay() {
  if (playback.timer) {
    stopPlayback();
    renderPlayback();
    return;
  }
  const n = playback.segments.length;
  if (playback.allMode || playback.step >= n) goToStep(1);
  playback.timer = setInterval(() => {
    if (playback.step >= n) {
      stopPlayback();
      renderPlayback();
      return;
    }
    goToStep(playback.step + 1);
  }, PLAY_INTERVAL);
  renderPlayback();
}

/* ---------- Results ---------- */

/**
 * Fills the per-process results table and the four summary metrics.
 * Every value also carries a hidden "working" line (e.g. "23 − 1")
 * that is shown when the "Show working" toggle is on.
 */
function renderResults(metrics) {
  const ms = '<span class="unit">ms</span>';
  const work = (text) => `<span class="working">${text}</span>`;

  $('results-body').innerHTML = metrics.rows.map((r) => `
    <tr>
      <td><span class="pid"><span class="swatch" style="background:${colorOf(r.id)}"></span>${r.id}</span></td>
      <td>${fmt2(r.at)} ${ms}</td>
      <td>${fmt2(r.bt)} ${ms}</td>
      <td>${r.pr}</td>
      <td>${fmt2(r.ct)} ${ms}${work(`last block ${fmtTime(r.lastStart)}–${fmtTime(r.ct)}`)}</td>
      <td>${fmt2(r.tat)} ${ms}${work(`${fmtTime(r.ct)} − ${fmtTime(r.at)} = ${fmtTime(r.tat)}`)}</td>
      <td>${fmt2(r.wt)} ${ms}${work(`${fmtTime(r.tat)} − ${fmtTime(r.bt)} = ${fmtTime(r.wt)}`)}</td>
    </tr>`).join('');

  $('results-foot').innerHTML = `
    <tr>
      <td>Total</td><td></td><td></td><td></td><td></td>
      <td>${fmt2(metrics.ttat)} ${ms}</td>
      <td>${fmt2(metrics.twt)} ${ms}</td>
    </tr>`;

  const sumOf = (key) => metrics.rows.map((r) => fmtTime(r[key])).join(' + ');

  const metric = (label, value, working, highlight) => `
    <div class="metric${highlight ? ' highlight' : ''}">
      <div class="metric-label">${label}</div>
      <div class="metric-value">${fmt2(value)}<span class="unit">ms</span></div>
      ${work(working)}
    </div>`;

  $('summary').innerHTML =
    metric('Total Waiting Time (TWT)', metrics.twt, `${sumOf('wt')}`) +
    metric('Average Waiting Time (AWT)', metrics.awt, `${fmt2(metrics.twt)} ÷ ${metrics.n}`, true) +
    metric('Total Turnaround Time (TTAT)', metrics.ttat, `${sumOf('tat')}`) +
    metric('Average Turnaround Time (ATAT)', metrics.atat, `${fmt2(metrics.ttat)} ÷ ${metrics.n}`, true);
}

/** Lists the step-by-step decisions taken by the scheduler. */
function renderTrace(trace) {
  const list = $('trace-list');
  list.innerHTML = '';
  trace.forEach((line) => {
    const li = document.createElement('li');
    li.textContent = line;
    list.appendChild(li);
  });
}

/* ---------- Compare All ---------- */

/**
 * Shows the comparison table and bar chart.
 * The lowest AWT and ATAT are highlighted (ties are all highlighted).
 */
function renderComparison(results) {
  const awts = results.map((r) => r.metrics.awt);
  const atats = results.map((r) => r.metrics.atat);
  const bestAWT = Math.min(...awts);
  const bestATAT = Math.min(...atats);
  const isBest = (value, best) => Math.abs(value - best) < EPS;
  const namesWith = (key, best) => results.filter((r) => isBest(r.metrics[key], best)).map((r) => r.label).join(', ');
  const ms = '<span class="unit">ms</span>';

  $('compare-best').innerHTML =
    `Lowest AWT: <strong>${namesWith('awt', bestAWT)}</strong> (${fmt2(bestAWT)} ms) &nbsp;·&nbsp; ` +
    `Lowest ATAT: <strong>${namesWith('atat', bestATAT)}</strong> (${fmt2(bestATAT)} ms)`;

  $('compare-body').innerHTML = results.map(({ label, metrics: m }) => `
    <tr>
      <td><strong>${label}</strong></td>
      <td>${fmt2(m.twt)} ${ms}</td>
      <td class="${isBest(m.awt, bestAWT) ? 'best' : ''}">${fmt2(m.awt)} ${ms}</td>
      <td>${fmt2(m.ttat)} ${ms}</td>
      <td class="${isBest(m.atat, bestATAT) ? 'best' : ''}">${fmt2(m.atat)} ${ms}</td>
    </tr>`).join('');

  // Bar lengths are relative to the largest value in the chart.
  const max = Math.max(...awts, ...atats) || 1;
  const bar = (cls, value) =>
    `<div class="chart-bar ${cls}" style="width:${(value / max) * 100}%">${fmt2(value)}</div>`;

  $('compare-chart').innerHTML = results.map(({ label, metrics: m }) => `
    <div class="chart-row">
      <div class="chart-label">${label}</div>
      <div class="chart-bars">${bar('awt', m.awt)}${bar('atat', m.atat)}</div>
    </div>`).join('');
}

/* ---------- Visibility helpers ---------- */

/** Shows the placeholder message only when no result card is visible. */
function updatePlaceholder(message) {
  const nothingShown = $('output').hidden && $('compare-card').hidden;
  $('placeholder').hidden = !nothingShown;
  if (message) $('placeholder').textContent = message;
}

function hideAllResults(message) {
  stopPlayback();
  $('output').hidden = true;
  $('compare-card').hidden = true;
  updatePlaceholder(message);
}

/* =========================================================================
 * 7. CONTROLLER & EVENT WIRING
 * ========================================================================= */

/** Single source of truth for the UI. Table values are kept as raw strings. */
const state = {
  rows: [],
  algorithm: 'FCFS',
  tq: String(DEFAULT_TQ),
};

const IDLE_MESSAGE = 'Click “Run Simulation” to see the Gantt chart and results, or “Compare All” to compare the four algorithms.';
const EMPTY_MESSAGE = 'Add at least one process to run a simulation.';
const INVALID_MESSAGE = 'Fix the highlighted inputs to see the results.';

/**
 * Validates → simulates → computes metrics → renders.
 * Runs ONLY when the user clicks "Run Simulation".
 */
function runSimulation() {
  if (state.rows.length === 0) {
    renderValidation([]);
    hideAllResults(EMPTY_MESSAGE);
    return;
  }

  const { valid, processes, tq, errors } = validateInputs(state.rows, state.algorithm, state.tq);
  renderValidation(errors);
  if (!valid) {
    hideAllResults(INVALID_MESSAGE);
    return;
  }

  const { segments, trace } = simulate(state.algorithm, processes, tq);
  const metrics = calculateMetrics(processes, segments);

  $('algo-tag').textContent = state.algorithm === 'RR'
    ? `${ALGORITHM_LABELS.RR} · TQ = ${tq} ms`
    : ALGORITHM_LABELS[state.algorithm];

  renderGantt(segments);
  renderResults(metrics);
  renderTrace(trace);
  $('output').hidden = false;
  updatePlaceholder();
}

/**
 * "Compare All": runs all four algorithms on the current processes.
 * Round Robin uses the Time Quantum field, so TQ is always validated here.
 */
function runComparison() {
  if (state.rows.length === 0) {
    renderValidation([]);
    hideAllResults(EMPTY_MESSAGE);
    return;
  }

  const { valid, processes, tq, errors } = validateInputs(state.rows, 'RR', state.tq);
  if (state.algorithm !== 'RR') {
    errors.forEach((e) => {
      if (e.field === 'tq') e.message += ' Select Round Robin to edit it (Compare All uses it for Round Robin).';
    });
  }
  renderValidation(errors);
  if (!valid) {
    hideAllResults(INVALID_MESSAGE);
    return;
  }

  renderComparison(compareAlgorithms(processes, tq));
  $('compare-card').hidden = false;
  updatePlaceholder();
  $('compare-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/**
 * Called whenever an input, the algorithm or the process list changes.
 * Old results no longer match the inputs, so they are hidden until the
 * user clicks "Run Simulation" or "Compare All" again.
 */
function clearResults() {
  renderValidation([]);
  hideAllResults(IDLE_MESSAGE);
}

/** Shows the Time Quantum field only for Round Robin. */
function syncTQVisibility() {
  const isRR = state.algorithm === 'RR';
  $('tq-field').hidden = !isRR;
  $('tq').disabled = !isRR;
}

/** Loads one of the PRESETS (also used by Reset with the default preset). */
function loadPreset(preset) {
  state.rows = preset.rows.map((p) => ({ at: String(p.at), bt: String(p.bt), pr: String(p.pr) }));
  state.algorithm = preset.algorithm;
  state.tq = String(preset.tq);
  $('algorithm').value = state.algorithm;
  $('tq').value = state.tq;
  syncTQVisibility();
  renderProcessTable(state.rows);
  clearResults();
}

/** Fills the table with random processes (keeps the current number of rows). */
function generateRandomProcesses() {
  const count = state.rows.length || RANDOM_LIMITS.defaultCount;
  state.rows = Array.from({ length: count }, () => ({
    at: String(randomInt(0, RANDOM_LIMITS.maxAT)),
    bt: String(randomInt(1, RANDOM_LIMITS.maxBT)),
    pr: String(randomInt(1, RANDOM_LIMITS.maxPriority)),
  }));
  renderProcessTable(state.rows);
  clearResults();
}

function init() {
  const body = $('process-body');

  // Fill the "Load example" menu from PRESETS.
  PRESETS.forEach((p) => $('preset').add(new Option(p.label, p.key)));

  // Typing in any cell updates state; results wait for "Run Simulation".
  body.addEventListener('input', (e) => {
    const { row, field } = e.target.dataset;
    if (row === undefined) return;
    state.rows[Number(row)][field] = e.target.value;
    clearResults();
  });

  // Remove a row; IDs are re-assigned automatically from row order.
  body.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove]');
    if (!btn) return;
    state.rows.splice(Number(btn.dataset.remove), 1);
    renderProcessTable(state.rows);
    clearResults();
  });

  $('add-btn').addEventListener('click', () => {
    state.rows.push({ at: '', bt: '', pr: '' });
    renderProcessTable(state.rows);
    body.querySelector(`input[data-row="${state.rows.length - 1}"][data-field="at"]`).focus();
    clearResults();
  });

  $('preset').addEventListener('change', (e) => {
    const preset = PRESETS.find((p) => p.key === e.target.value);
    if (preset) loadPreset(preset);
    e.target.value = '';   // back to "Load example…" so the same example can be picked again
  });

  $('random-btn').addEventListener('click', generateRandomProcesses);

  $('algorithm').addEventListener('change', (e) => {
    state.algorithm = e.target.value;
    syncTQVisibility();
    clearResults();
  });

  $('tq').addEventListener('input', (e) => {
    state.tq = e.target.value;
    clearResults();
  });

  // The ONLY places a simulation is started.
  $('run-btn').addEventListener('click', runSimulation);
  $('compare-btn').addEventListener('click', runComparison);

  $('reset-btn').addEventListener('click', () => loadPreset(PRESETS[0]));

  $('clear-btn').addEventListener('click', () => {
    state.rows = [];
    renderProcessTable(state.rows);
    clearResults();
  });

  // Gantt chart playback controls.
  $('prev-btn').addEventListener('click', () => { stopPlayback(); goToStep(playback.step - 1); });
  $('next-btn').addEventListener('click', () => {
    stopPlayback();
    goToStep(playback.allMode ? 1 : playback.step + 1);
  });
  $('play-btn').addEventListener('click', togglePlay);
  $('all-btn').addEventListener('click', () => {
    stopPlayback();
    playback.allMode = true;
    renderPlayback();
  });

  // "Show working" toggle only shows/hides the working lines (no re-run needed).
  $('working-toggle').addEventListener('change', (e) => {
    $('results-card').classList.toggle('show-working', e.target.checked);
  });

  loadPreset(PRESETS[0]);
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', init);
}

// Allows the pure logic (sections 3–5) to be unit-tested with Node.js.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    validateInputs, simulateFCFS, simulateSJF, simulatePriority,
    simulateRoundRobin, calculateMetrics, compareAlgorithms,
  };
}
