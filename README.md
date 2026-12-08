# CPU Scheduling Simulator

Operating Systems Final Project — a web app that simulates **FCFS**, **SJF**, **Priority** and **Round Robin** CPU scheduling, draws a Gantt chart, and computes CT, TAT and WT for every process. All times are in milliseconds (ms).

**Live demo:** https://pongg3.github.io/CPU-Scheduler-Simulator-/

---

## 1. How to Run

- **Online:** open the live demo link above.
- **Offline:** download the project and double-click `index.html`. No installation or internet needed.

**How to use it**

1. Enter or edit the processes (Arrival Time, Burst Time, Priority).
2. Pick an algorithm. For Round Robin, enter the Time Quantum.
3. Click **Run Simulation**.

| Button | What it does |
|---|---|
| Load example… | Loads a ready-made example (the test cases in Section 4) |
| Random | Fills the table with random processes |
| + Add Process | Adds a new row (IDs P1, P2, P3… are assigned automatically) |
| × | Removes that process |
| Run Simulation | Validates the inputs and shows the Gantt chart and results |
| Compare All | Runs all four algorithms and compares their AWT and ATAT |
| Reset | Restores the 6 default processes |
| Clear | Removes all processes |

**Under the Gantt chart and results**

| Control | What it does |
|---|---|
| ◀ Prev / Next ▶ | Shows the Gantt chart one block at a time, with the ready queue at that moment |
| ▶ Play / ❚❚ Pause | Plays the steps automatically |
| Show All | Shows the whole chart again |
| Show working | Shows the calculation under each value, e.g. `TAT = 23 − 1 = 22` |
| Execution trace | Lists every scheduling decision in order |

---

## 2. Algorithms

| Algorithm | Type | Picks next |
|---|---|---|
| FCFS | Non-preemptive | Earliest Arrival Time |
| SJF | Non-preemptive | Smallest Burst Time among arrived processes |
| Priority | Non-preemptive | Smallest priority number (1 = highest) among arrived processes |
| Round Robin | Preemptive | Front of the ready queue, runs for up to TQ ms |

**Rules used**

- **Ties (FCFS, SJF, Priority):** earlier Arrival Time wins, then lower Process ID (P1 before P2).
- **Round Robin:** if a process is not finished after its quantum, it goes to the back of the queue. Processes that arrive at or before that moment join the queue **first**.
- **CPU Idle:** if no process has arrived yet, the CPU waits until the next arrival. This is shown as **IDLE** on the Gantt chart.

**Formulas**

| Term | Formula |
|---|---|
| CT (Completion Time) | Time the process finishes |
| TAT (Turnaround Time) | CT − AT |
| WT (Waiting Time) | TAT − BT |
| TWT / AWT | Sum of WT / (TWT ÷ number of processes) |
| TTAT / ATAT | Sum of TAT / (TTAT ÷ number of processes) |

---

## 3. Manual Validation (Default Data)

| Process | AT | BT | Priority |
|---|---|---|---|
| P1 | 0 | 15 | 3 |
| P2 | 1 | 8 | 2 |
| P3 | 2 | 6 | 1 |
| P4 | 3 | 10 | 4 |
| P5 | 4 | 12 | 5 |
| P6 | 6 | 7 | 2 |

We calculated each algorithm by hand and compared it with the simulator. **All results matched.**

### FCFS

Gantt: `P1 0–15 | P2 15–23 | P3 23–29 | P4 29–39 | P5 39–51 | P6 51–58`

| Process | CT | TAT = CT − AT | WT = TAT − BT |
|---|---|---|---|
| P1 | 15 | 15 − 0 = 15 | 15 − 15 = 0 |
| P2 | 23 | 23 − 1 = 22 | 22 − 8 = 14 |
| P3 | 29 | 29 − 2 = 27 | 27 − 6 = 21 |
| P4 | 39 | 39 − 3 = 36 | 36 − 10 = 26 |
| P5 | 51 | 51 − 4 = 47 | 47 − 12 = 35 |
| P6 | 58 | 58 − 6 = 52 | 52 − 7 = 45 |

TWT = 141.00 ms · **AWT = 23.50 ms** · TTAT = 199.00 ms · **ATAT = 33.17 ms**

### SJF

At t = 0 only P1 has arrived, so it runs to 15. Then the shortest burst is picked each time: P3 (6), P6 (7), P2 (8), P4 (10), P5 (12).

Gantt: `P1 0–15 | P3 15–21 | P6 21–28 | P2 28–36 | P4 36–46 | P5 46–58`

| Process | CT | TAT | WT |
|---|---|---|---|
| P1 | 15 | 15 | 0 |
| P2 | 36 | 35 | 27 |
| P3 | 21 | 19 | 13 |
| P4 | 46 | 43 | 33 |
| P5 | 58 | 54 | 42 |
| P6 | 28 | 22 | 15 |

TWT = 130.00 ms · **AWT = 21.67 ms** · TTAT = 188.00 ms · **ATAT = 31.33 ms**

### Priority

P1 runs first (only one arrived). Then P3 (priority 1), then P2 and P6 (both priority 2 — P2 arrived first), then P4 (4), P5 (5).

Gantt: `P1 0–15 | P3 15–21 | P2 21–29 | P6 29–36 | P4 36–46 | P5 46–58`

| Process | CT | TAT | WT |
|---|---|---|---|
| P1 | 15 | 15 | 0 |
| P2 | 29 | 28 | 20 |
| P3 | 21 | 19 | 13 |
| P4 | 46 | 43 | 33 |
| P5 | 58 | 54 | 42 |
| P6 | 36 | 30 | 23 |

TWT = 131.00 ms · **AWT = 21.83 ms** · TTAT = 189.00 ms · **ATAT = 31.50 ms**

### Round Robin (TQ = 4 ms)

| Time | Runs | Queue after |
|---|---|---|
| 0–4 | P1 (11 left) | P2, P3, P4, P5, P1 ← P5 arrives at 4, joins **before** P1 |
| 4–8 | P2 (4 left) | P3, P4, P5, P1, P6, P2 ← P6 arrived at 6 |
| 8–12 | P3 (2 left) | P4, P5, P1, P6, P2, P3 |
| 12–16 | P4 (6 left) | P5, P1, P6, P2, P3, P4 |
| 16–20 | P5 (8 left) | P1, P6, P2, P3, P4, P5 |
| 20–24 | P1 (7 left) | P6, P2, P3, P4, P5, P1 |
| 24–28 | P6 (3 left) | P2, P3, P4, P5, P1, P6 |
| 28–32 | P2 ✔ done | P3, P4, P5, P1, P6 |
| 32–34 | P3 ✔ done | P4, P5, P1, P6 |
| 34–38 | P4 (2 left) | P5, P1, P6, P4 |
| 38–42 | P5 (4 left) | P1, P6, P4, P5 |
| 42–46 | P1 (3 left) | P6, P4, P5, P1 |
| 46–49 | P6 ✔ done | P4, P5, P1 |
| 49–51 | P4 ✔ done | P5, P1 |
| 51–55 | P5 ✔ done | P1 |
| 55–58 | P1 ✔ done | — |

| Process | CT | TAT | WT |
|---|---|---|---|
| P1 | 58 | 58 | 43 |
| P2 | 32 | 31 | 23 |
| P3 | 34 | 32 | 26 |
| P4 | 51 | 48 | 38 |
| P5 | 55 | 51 | 39 |
| P6 | 49 | 43 | 36 |

TWT = 205.00 ms · **AWT = 34.17 ms** · TTAT = 263.00 ms · **ATAT = 43.83 ms**

### Comparison

| Algorithm | AWT (ms) | ATAT (ms) |
|---|---|---|
| FCFS | 23.50 | 33.17 |
| SJF | **21.67** | **31.33** |
| Priority | 21.83 | 31.50 |
| Round Robin (TQ = 4) | 34.17 | 43.83 |

SJF gives the lowest average waiting time for this data set.

---

## 4. Test Cases

| # | Test | Input | Expected result | Pass |
|---|---|---|---|---|
| 1 | Default data | 6 default processes, all 4 algorithms | Matches Section 3 | ✅ |
| 2 | CPU idle | FCFS: P1 (AT 3, BT 2), P2 (AT 8, BT 3) | `IDLE 0–3 \| P1 3–5 \| IDLE 5–8 \| P2 8–11`, AWT 0.00 | ✅ |
| 3 | Tie-break (SJF) | P1 (0, 5), P2 (1, 3), P3 (1, 3) | P1 → P2 → P3 (same BT and AT, lower ID first), AWT 3.67 | ✅ |
| 4 | Tie-break (Priority) | Same as #3, P2 and P3 both priority 1 | P1 → P2 → P3, AWT 3.67 | ✅ |
| 5 | RR arrival at quantum end | Default data, TQ = 4 | P5 (arrives at 4) joins queue before P1 | ✅ |
| 6 | Single process | RR, TQ 4: P1 (AT 2, BT 10) | `IDLE 0–2 \| P1 2–6 \| P1 6–10 \| P1 10–12`, CT 12, WT 0 | ✅ |
| 7 | Decimal times | FCFS: P1 (0, 2.5), P2 (1, 1.5) | CT 2.50 / 4.00, WT 0.00 / 1.50, AWT 0.75 | ✅ |
| 8 | Negative Arrival Time | AT = −1 | Cell turns red, "Arrival Time must be a number ≥ 0" | ✅ |
| 9 | Zero / text Burst Time | BT = 0 or "abc" | Cell turns red, "Burst Time must be a number > 0" | ✅ |
| 10 | Invalid Priority | Priority = 0 or 1.5 | Cell turns red, "Priority must be a whole number ≥ 1" | ✅ |
| 11 | Invalid Time Quantum | TQ = 0 or 2.5 (Round Robin) | Field turns red, "Time Quantum must be a whole number ≥ 1" | ✅ |
| 12 | Add / remove rows | Remove P2 from 6 processes | Remaining rows renumber to P1–P5 | ✅ |
| 13 | Compare All | Default data, TQ = 4 | FCFS 23.50, SJF 21.67, Priority 21.83, RR 34.17 AWT; SJF highlighted as lowest | ✅ |

Tests 1–11 can be loaded in one click from the **Load example…** menu.

---

## 5. Project Files

| File | Purpose |
|---|---|
| `index.html` | Page layout: input table, controls, Gantt chart, results |
| `styles.css` | Dark theme styling |
| `app.js` | All logic (sections below) |

**`app.js` sections**

1. **Default data** — the 6 sample processes and the example presets
2. **Utilities** — formatting and the tie-break rule
3. **Validation** — `validateInputs()`
4. **Algorithms** — `simulateFCFS()`, `simulateSJF()`, `simulatePriority()`, `simulateRoundRobin()`
5. **Metrics** — `calculateMetrics()` (CT, TAT, WT, totals, averages) and `compareAlgorithms()`
6. **Rendering** — `renderGantt()`, `renderPlayback()`, `renderResults()`, `renderComparison()`, `renderTrace()`
7. **Controller** — button events, `runSimulation()` and `runComparison()`

Tip: open **Execution trace** under the results to see every scheduling decision step by step.
