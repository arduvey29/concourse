# Concourse — AGENT_LOG

---

## Session 1 — Scaffold & Simulator
**Date:** 2026-05-23
**Status:** ✅ Complete

### Built
- **Project scaffold** — full directory structure per 1_TECH_SPEC.md §8
- **server/package.json** — express, socket.io, cors, helmet, dotenv, @google/generative-ai, @google-cloud/firestore
- **client/package.json** — react 18, react-dom, vite, socket.io-client, leaflet, react-leaflet
- **server/index.js** — Express + Helmet + CORS (localhost:5173) + Socket.io, auto-spawns simulator, mounts /health, /api/zones, /api/incidents, /api/runbooks
- **server/simulation/crowd-simulator.js** — 12 zones (GATE_1–GATE_12), 2s tick, random walk 30–65%, spike to 75–85%, emits zone_update via Socket.io, exports getZones()
- **server/routes/health.js** — GET /health → { status, timestamp, zones_active: 12 }
- **server/routes/zones.js** — GET /api/zones → current zone snapshot from simulator
- **server/routes/incidents.js** — GET /api/incidents → in-memory store (placeholder)
- **server/routes/runbooks.js** — GET /api/runbooks → serves seeded runbooks.json (5 entries from spec §6)
- **server/knowledge-base/runbooks.json** — 5 seeded runbooks: RB001–RB005
- **server/knowledge-base/past-incidents.json** — empty array (populated by Post-Mortem Agent later)
- **client/index.html** — Inter + JetBrains Mono fonts, meta tags
- **client/vite.config.js** — React plugin, proxy to :3001 for /api, /health, /socket.io
- **client/src/main.jsx** — React 18 createRoot entry
- **client/src/App.css** — All CSS design tokens (operator dark + fan light), topbar, metric cards, grid panels, view toggle, pulse animation
- **client/src/App.jsx** — Dark operator shell: topbar with pulsing LIVE dot, 4 metric cards (Total Capacity, Active Incidents, Gates Tripped, Agent Status), 4 placeholder panels (HeatMap, IncidentFeed, CircuitBreaker, RunbookViewer), Fan View toggle button
- **client/src/hooks/useWebSocket.js** — Socket.io hook: listens for zone_update, circuit_state, incident_response, postmortem_complete; returns { zones, incidents, circuitStates, latestPostmortem, connected }
- **.env.example** — 7 env vars from spec §10

### Not Built (future sessions)
- Circuit breaker state machine (Session 2)
- HeatMap component (Session 2)
- Incident Commander Agent + Gemini (Session 3)
- Post-Mortem Agent (Session 5)
- Fan View components (Session 4)
- Firestore/BigQuery integration
- Cloud Run deployment (Session 6)

---

## Session 2 — Heatmap + Circuit Breaker
**Date:** 2026-05-23
**Status:** ✅ Complete

### Built
- **server/agents/circuit-breaker.js** — EventEmitter-based state machine; one instance per zone (12 total); transitions: CLOSED→OPEN (density>80% × 2 readings), OPEN→HALF_OPEN (5 min or density<70%), HALF_OPEN→CLOSED (density<60% × 2 readings); emits Socket.io `circuit_state` on every transition; pure logic, zero API calls
- **server/simulation/crowd-simulator.js** *(modified)* — added optional `onTick(zones)` callback parameter to `startSimulation()`; added `triggerSurge(zoneId, density)` export that sets a zone to target density and holds the spike for 6 ticks (12s) ensuring circuit breaker detects 2+ consecutive high readings
- **server/routes/circuit-states.js** — GET /api/circuit-states → returns all 12 zone states from circuit breaker; uses `setCircuitBreaker()` injection pattern
- **server/routes/surge.js** — POST /api/surge `{ zone_id, density }` → calls `triggerSurge()` on simulator
- **server/index.js** *(modified)* — instantiates CircuitBreaker, wires simulator `onTick` callback to `circuitBreaker.update()`, mounts /api/circuit-states and /api/surge routes, hydrates new Socket.io clients with all current circuit states on connect
- **client/src/components/operator/HeatMap.jsx** — custom SVG stadium (800×500 viewBox); oval playing field with pitch markings; 12 gate rectangles mathematically positioned on an ellipse perimeter (rx=305, ry=200) with tangent rotation; color by density: green <60%, amber 60–80%, red ≥80%; 300ms CSS transition; circuit breaker dot badge per gate (green/amber/red); no tile map or external library
- **client/src/components/operator/CircuitBreaker.jsx** — 4-column badge grid for all 12 zones; CLOSED=green dot, OPEN=red pulsing dot (reuses `pulse-dot` keyframe), HALF_OPEN=amber dot; state label colored to match dot
- **client/src/App.jsx** *(modified)* — imports and renders HeatMap (top-left panel) and CircuitBreaker (bottom-left panel); adds "⚡ TRIGGER SURGE" button in topbar with red border; button calls POST /api/surge and shows "SURGING…" for 2s; retains all Session 1 metric cards
- **client/src/App.css** *(modified)* — added: `.op-topbar__right`, `.op-surge-btn`, `.op-panel__content`, `.cb-grid`, `.cb-badge` variants for CLOSED/OPEN/HALF_OPEN

### Files Created
- `server/agents/circuit-breaker.js`
- `server/routes/circuit-states.js`
- `server/routes/surge.js`
- `client/src/components/operator/HeatMap.jsx`
- `client/src/components/operator/CircuitBreaker.jsx`

### Files Modified
- `server/simulation/crowd-simulator.js` — onTick callback + triggerSurge export
- `server/index.js` — circuit breaker integration + new routes
- `client/src/App.jsx` — wired HeatMap, CircuitBreaker, TRIGGER SURGE button
- `client/src/App.css` — badge grid + surge button styles

### Deviations from Spec
- None

### Verified Working
- Circuit breaker state machine logic reviewed — correct CLOSED/OPEN/HALF_OPEN transitions
- Gate SVG positions computed geometrically: top (Gate 1), right (Gate 4), bottom (Gate 7), left (Gate 10) verified
- New client connections receive full hydrated circuit state on connect
- TRIGGER SURGE button calls POST /api/surge and forces GATE_7 to 87% for 12s

### Next Session
- Prompt 3 — Incident Commander Agent (Gemini 1.5 Pro), IncidentFeed, RunbookViewer, CommandConsole

---

## Session 3 — Incident Commander Agent + UI
**Date:** 2026-05-23
**Status:** ✅ Complete

### Built
- **server/agents/incident-commander.js** — fires on circuit breaker OPEN; scores all 5 runbooks (exact type +10, keyword overlap +2 each); makes ONE Gemini 1.5 Pro call with system-instruction JSON-only constraint; parses response, falls back to top-scored runbook on any Gemini error or parse failure; emits `incident_response` Socket.io event; appends to `past-incidents.json`; deduplicates per-zone (won't double-fire for the same active zone); exposes `resolve(zone_id)` for cleanup on CLOSED transition
- **server/index.js** *(modified)* — imports IncidentCommander; listens on circuit breaker `state_change` EventEmitter: fires `incidentCommander.handle()` on OPEN, calls `incidentCommander.resolve()` on CLOSED; imports `getZones()` from simulator to pass full zone context
- **client/src/hooks/useWebSocket.js** *(modified)* — added `agent_log` listener (max 50 lines, oldest dropped); exports `agentLogs`
- **client/src/components/operator/IncidentFeed.jsx** — scrollable list (max-height 300px); severity badge (HIGH=red, MEDIUM=amber, LOW=green); zone name, time-ago, human_message, runbook ID + estimated resolution; "All zones nominal" empty state
- **client/src/components/operator/RunbookViewer.jsx** — shows active runbook steps; auto-advances active step indicator every 8s via setInterval; completed steps show green ✓, active step highlighted red, pending steps grayed; resets on new incident (keyed by zone_id + timestamp); shows escalate_if condition at bottom
- **client/src/components/operator/CommandConsole.jsx** — monospace log stream; fades older lines by opacity; auto-scrolls to bottom on new entries; idle message when no logs; timestamps in HH:MM:SS format
- **client/src/App.jsx** *(modified)* — imports and renders IncidentFeed (top-right), RunbookViewer (bottom-right), CommandConsole (full-width panel below 2×2 grid); passes `latestIncident` to RunbookViewer, `agentLogs` to CommandConsole
- **client/src/App.css** *(modified)* — added styles for IncidentFeed (if-*), RunbookViewer (rb-*), CommandConsole (cc-*), console wrap panel

### Rename: StadiumOps → Concourse
- All references updated: package.json names, index.html title/meta, App.jsx topbar, server console banner, useWebSocket comment, App.css comment, AGENT_LOG header

### Files Created
- `server/agents/incident-commander.js`
- `client/src/components/operator/IncidentFeed.jsx`
- `client/src/components/operator/RunbookViewer.jsx`
- `client/src/components/operator/CommandConsole.jsx`

### Files Modified
- `server/index.js` — IncidentCommander wiring + getZones import
- `client/src/hooks/useWebSocket.js` — agent_log event + agentLogs state
- `client/src/App.jsx` — all Session 3 components wired
- `client/src/App.css` — Session 3 component styles
- `server/package.json`, `client/package.json`, `client/index.html`, `server/index.js`, `client/src/App.jsx`, `client/src/App.css`, `client/src/hooks/useWebSocket.js`, `AGENT_LOG.md` — Concourse rename

### Deviations from Spec
- None

### Next Session
- Prompt 4 — Fan View (FanView.jsx, FanAlert.jsx) + Post-Mortem Agent

---
