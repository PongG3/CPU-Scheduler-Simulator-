/* =========================================================================
 * CPU Scheduling Simulator — app.js
 * -------------------------------------------------------------------------
 * All times are in milliseconds (ms).
 *
 * File map (read top to bottom during a demo):
 *   1. Constants & default data
 *   2. Small utilities (formatting, tie-breaking)
 *   3. Validation                      -> validateInputs()
 *   4. Scheduling algorithms           -> simulateFCFS(), simulateSJF(),
 *                                         simulatePriority(), simulateRoundRobin()
 *   5. Metric calculations             -> calculateMetrics()
 *   6. Rendering (DOM)                 -> renderProcessTable(), renderGantt(),
 *                                         renderResults(), renderTrace()
 *   7. Controller & event wiring       -> runSimulation(), init()
 *
 * Every simulator returns the same shape:
 *   {
 *     segments: [{ pid: 'P1' | 'IDLE', start: Number, end: Number }, ...],
 *     trace:    ['human-readable step', ...]
 *   }
 * The Gantt chart and the metrics are computed only from `segments`,
 * so all four algorithms share the same rendering and math code.
 * ========================================================================= */

'use strict';

/* =========================================================================
 * 1. CONSTANTS & DEFAULT DATA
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

const ALGORITHM_LABELS = {
  FCFS: 'FCFS',
  SJF: 'SJF (Non-preemptive)',
  PRIORITY: 'Priority (Non-preemptive)',
  RR: 'Round Robin',
};

/** Minimum width of one Gantt block in px (chart scrolls only if there are many blocks). */
const MIN_SEGMENT_PX = 56;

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

/** Compact time label for the Gantt chart: "15" or "2.50". */
const fmtTime = (x) => (Number.isInteger(x) ? String(x) : x.toFixed(2));

/** "P3" -> 3 */
const pidNumber = (id) => Number(id.slice(1));

/** Row index 0 -> "P1" */
const makePid = (index) => `P${index + 1}`;

/** Color for a process ID; the idle segment has its own CSS style. */
const colorOf = (pid) => PALETTE[(pidNumber(pid) - 1) % PALETTE.length];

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
      segments.push({ pid: 'IDLE', start: currentTime, end: nextArrival });
      trace.push(`${fmtTime(currentTime)}–${fmtTime(nextArrival)} ms: CPU idle (no process has arrived).`);
      currentTime = nextArrival;
      continue;
    }

    // --- Pick the best ready process and run it to completion ---
    ready.sort(compare);
    const chosen = ready[0];
    const start = currentTime;
    currentTime = roundTime(currentTime + chosen.bt);

    segments.push({ pid: chosen.id, start, end: currentTime });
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
      segments.push({ pid: 'IDLE', start: currentTime, end: nextArrival });
      trace.push(`${fmtTime(currentTime)}–${fmtTime(nextArrival)} ms: CPU idle (ready queue empty).`);
      currentTime = nextArrival;
      const arrived = admitArrivals(currentTime);
      trace.push(`t = ${fmtTime(currentTime)} ms: arrived ${listIds(arrived)}. Queue ${listIds(readyQueue)}.`);
      continue;
    }

    // --- Run the front process for up to one quantum ---
    const current = readyQueue.shift();
    const runFor = Math.min(tq, remaining.get(current.id));
    const start = currentTime;
    currentTime = roundTime(currentTime + runFor);
    const left = roundTime(remaining.get(current.id) - runFor);
    remaining.set(current.id, left);
    segments.push({ pid: current.id, start, end: currentTime });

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
    const ct = Math.max(...segments.filter((s) => s.pid === p.id).map((s) => s.end));
    const tat = roundTime(ct - p.at);
    const wt = roundTime(tat - p.bt);
    return { ...p, ct, tat, wt };
  });

  const n = rows.length;
  const twt = roundTime(rows.reduce((sum, r) => sum + r.wt, 0));
  const ttat = roundTime(rows.reduce((sum, r) => sum + r.tat, 0));

  return { rows, twt, awt: twt / n, ttat, atat: ttat / n };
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
}

/** Fills the per-process results table and the four summary metrics. */
function renderResults(metrics) {
  const ms = '<span class="unit">ms</span>';

  $('results-body').innerHTML = metrics.rows.map((r) => `
    <tr>
      <td><span class="pid"><span class="swatch" style="background:${colorOf(r.id)}"></span>${r.id}</span></td>
      <td>${fmt2(r.at)} ${ms}</td>
      <td>${fmt2(r.bt)} ${ms}</td>
      <td>${r.pr}</td>
      <td>${fmt2(r.ct)} ${ms}</td>
      <td>${fmt2(r.tat)} ${ms}</td>
      <td>${fmt2(r.wt)} ${ms}</td>
    </tr>`).join('');

  $('results-foot').innerHTML = `
    <tr>
      <td>Total</td><td></td><td></td><td></td><td></td>
      <td>${fmt2(metrics.ttat)} ${ms}</td>
      <td>${fmt2(metrics.twt)} ${ms}</td>
    </tr>`;

  const metric = (label, value, highlight) => `
    <div class="metric${highlight ? ' highlight' : ''}">
      <div class="metric-label">${label}</div>
      <div class="metric-value">${fmt2(value)}<span class="unit">ms</span></div>
    </div>`;

  $('summary').innerHTML =
    metric('Total Waiting Time (TWT)', metrics.twt) +
    metric('Average Waiting Time (AWT)', metrics.awt, true) +
    metric('Total Turnaround Time (TTAT)', metrics.ttat) +
    metric('Average Turnaround Time (ATAT)', metrics.atat, true);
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

/** Shows either the results or a short placeholder message. */
function showOutput(visible, message = '') {
  $('output').hidden = !visible;
  $('placeholder').hidden = visible;
  $('placeholder').textContent = message;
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

const IDLE_MESSAGE = 'Click “Run Simulation” to see the Gantt chart and results.';

/**
 * Validates → simulates → computes metrics → renders.
 * Runs ONLY when the user clicks "Run Simulation".
 */
function runSimulation() {
  if (state.rows.length === 0) {
    renderValidation([]);
    showOutput(false, 'Add at least one process to run a simulation.');
    return;
  }

  const { valid, processes, tq, errors } = validateInputs(state.rows, state.algorithm, state.tq);
  renderValidation(errors);
  if (!valid) {
    showOutput(false, 'Fix the highlighted inputs to see the results.');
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
  showOutput(true);
}

/**
 * Called whenever an input, the algorithm or the process list changes.
 * Old results no longer match the inputs, so they are hidden until the
 * user clicks "Run Simulation" again.
 */
function clearResults() {
  renderValidation([]);
  showOutput(false, IDLE_MESSAGE);
}

/** Shows the Time Quantum field only for Round Robin. */
function syncTQVisibility() {
  const isRR = state.algorithm === 'RR';
  $('tq-field').hidden = !isRR;
  $('tq').disabled = !isRR;
}

function loadDefaults() {
  state.rows = DEFAULT_PROCESSES.map((p) => ({ at: String(p.at), bt: String(p.bt), pr: String(p.pr) }));
  state.algorithm = 'FCFS';
  state.tq = String(DEFAULT_TQ);
  $('algorithm').value = state.algorithm;
  $('tq').value = state.tq;
  syncTQVisibility();
  renderProcessTable(state.rows);
}

function init() {
  const body = $('process-body');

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

  $('algorithm').addEventListener('change', (e) => {
    state.algorithm = e.target.value;
    syncTQVisibility();
    clearResults();
  });

  $('tq').addEventListener('input', (e) => {
    state.tq = e.target.value;
    clearResults();
  });

  // The ONLY place a simulation is started.
  $('run-btn').addEventListener('click', runSimulation);

  $('reset-btn').addEventListener('click', () => {
    loadDefaults();
    clearResults();
  });

  $('clear-btn').addEventListener('click', () => {
    state.rows = [];
    renderProcessTable(state.rows);
    clearResults();
  });

  loadDefaults();
  clearResults();
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', init);
}

// Allows the pure logic (sections 3–5) to be unit-tested with Node.js.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    validateInputs, simulateFCFS, simulateSJF, simulatePriority,
    simulateRoundRobin, calculateMetrics,
  };
}
