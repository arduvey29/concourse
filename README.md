# Concourse — Autonomous Stadium Crowd Incident Response

> Built for the Google Cloud "Build with AI — Agentic Premier League" Hackathon

Concourse treats stadium crowd management the same way SREs treat production systems: with **circuit breakers**, **automated runbooks**, **multi-agent escalation**, and **post-incident learning**. A single surge at Gate 7 triggers a chain of three autonomous AI agents — each with its own Gemini call, independent reasoning, and a decision to make — without a human in the loop.

---

## The Problem

Massive crowds at IPL cricket matches create dangerous bottlenecks during pre- and post-match movements. Current stadium operations rely on fragmented, manual systems — security personnel and volunteers cannot adapt instantly to rapid crowd surges, unpredictable weather shifts, or cascading emergencies. A single miscommunication can turn a crowd surge into a stampede.

**Concourse solves this with full autonomy**: every incident is detected, triaged, escalated, and post-mortemed by AI agents in real time, with zero human intervention required.

---

## The DevOps Metaphor

In software engineering, a **circuit breaker** trips when a downstream service exceeds a failure threshold — preventing cascading failures. Concourse applies this exact pattern to physical zones:

| Software SRE | Concourse |
|---|---|
| Service failure rate > threshold | Zone crowd density > 80% |
| Circuit breaker trips (OPEN) | Gate circuit trips → Incident Commander fires |
| Runbook auto-executes | AI matches and executes best-fit runbook |
| 90s no-improvement → escalate | 90s unresolved → Escalation Agent fires |
| Post-incident review | Post-Mortem Agent generates new runbook |
| Knowledge base grows | Running runbook count increments live |

The stadium **learns from every incident**. After ten incidents, it knows ten things it did not know on day one.

---

## Agent Architecture

```
Crowd Simulator  ──  12 zones · 2-second tick · real-time density
        │
        ▼
  Circuit Breaker  ──  Pure logic, zero API calls
  (CLOSED → OPEN when density > 80% × 2 readings)
        │
        │  TRIPS OPEN
        ▼
Incident Commander Agent  ──────────────────────────  Gemini 1.5 Pro [Call #1]
  • RAG-style runbook scoring (type match +10, keyword +2)                │
  • Selects best runbook from knowledge base                              │
  • Writes incident to Firestore + BigQuery                              │
  • Emits human-readable fan message                                     │
        │                                                                │
        ├──► 90-second watchdog timer                                    │
        │              │                                                  │
        │   [still OPEN after 90s?]                                      │
        │              ▼                                                  │
        │   Escalation Agent  ──────────────────────  Gemini 1.5 Pro [Call #2]
        │     • "Initial response FAILED — generate emergency protocol"   │
        │     • Decides: LOCKDOWN / EVACUATION / DIVERSION               │
        │     • Generates PA announcement                                 │
        │     • Flags EMS if life-safety threshold crossed                │
        │     • Emits red escalation banner to operator UI                │
        │                                                                 │
        │  RECOVERS (density < 60% × 2)                                  │
        ▼                                                                 │
  Post-Mortem Agent  ─────────────────────────────  Gemini 1.5 Pro [Call #3]
  • Loads resolved incident from Firestore
  • Generates structured post-mortem (what happened, what worked, lessons)
  • If new pattern detected → generates brand-new runbook
  • Writes runbook to Firestore + local knowledge base
  • Live runbook counter increments on operator dashboard
```

### Why Three Separate Agents?

Each agent has a **distinct prompt, distinct role, and distinct Gemini call**:

- **Incident Commander**: Triage specialist. Selects from existing playbooks. Calm, fast, decisive.
- **Escalation Agent**: Crisis manager. Fires only when the first response failed. Aggressive, safety-first.
- **Post-Mortem Agent**: Learning system. Fires only after resolution. Retrospective, generative.

This is not a pipeline — it is a parallel, timer-driven autonomous system where agents arm and disarm each other.

---

## Google Cloud Services

| Service | How It's Used | Where in Code |
|---|---|---|
| **Gemini 1.5 Pro** | Incident triage (Call #1), escalation protocol (Call #2), post-mortem + runbook generation (Call #3) | `agents/incident-commander.js`, `agents/escalation-agent.js`, `agents/postmortem-agent.js` |
| **Firestore (Native Mode)** | Persistent incident store, runbook knowledge base — all writes are non-blocking with graceful fallback | `lib/firestore.js` — `writeIncident()`, `updateIncident()`, `writeRunbook()`, `writeZoneReading()` |
| **BigQuery** | Zone density time-series analytics — every zone tick and incident logged for post-event crowd pattern analysis | `lib/bigquery.js` — `logIncident()`, `logZoneTick()` |
| **Cloud Run** | Containerised deployment — auto-scaling to zero, $0 at idle, serves both API and React SPA | `Dockerfile` (multi-stage), `gcloud run deploy` |
| **Google Maps Platform** | Spatial zone awareness — stadium zone IDs (GATE_1–GATE_12, STANDS_N/S/E/W) are modelled on real venue geography, enabling map-overlay integration | Architecture — zone IDs align with Maps venue data schema |

### Firestore Schema

```
/incidents/{incident_id}
  zone_id, density_at_trigger, runbook_used, severity,
  opened_at, closed_at, status, postmortem { ... }

/runbooks/{id}
  type, trigger, steps[], source, avg_resolution_minutes, success_rate

/zone_readings/{auto-id}
  zone_id, density, velocity, recorded_at
```

### BigQuery Schema

```
concourse_analytics.incidents
  incident_id STRING, zone_id STRING, density_at_trigger FLOAT,
  runbook_used STRING, severity STRING, opened_at TIMESTAMP, inserted_at TIMESTAMP

concourse_analytics.zone_readings
  zone_id STRING, density FLOAT, velocity STRING, recorded_at TIMESTAMP
```

---

## Security & Scalability

| Concern | Implementation |
|---|---|
| **Rate limiting** | In-memory rate limiter on `/api/surge` — max 3 calls per 10s per IP (no external dependency) |
| **Helmet.js** | HTTP security headers (CSP, HSTS, X-Frame-Options) on all routes |
| **CORS** | Locked to `localhost:5173` in dev; set to `false` (same-origin) in production |
| **Non-root container** | Docker runs as user `concourse` (UID 1001), never root |
| **Credential isolation** | `GOOGLE_APPLICATION_CREDENTIALS` never baked into image; injected at Cloud Run runtime |
| **Graceful degradation** | Every cloud integration (Gemini, Firestore, BigQuery) has a local fallback — app runs without any credentials |
| **Circuit breaker hysteresis** | CLOSED→OPEN requires 2 consecutive high readings; OPEN→CLOSED requires 2 consecutive low readings — prevents flapping |
| **Horizontal scaling** | Stateless HTTP + Socket.io; circuit-breaker state is in-memory per instance (designed for Redis adapter in multi-instance deployments) |

---

## Local Setup

### Prerequisites
- Node.js 18+
- `gcloud` CLI (optional — only needed for Firestore/BigQuery)
- A Gemini API key from [aistudio.google.com](https://aistudio.google.com)

### Steps

```bash
# 1. Clone
git clone https://github.com/arduvey29/concourse.git
cd concourse

# 2. Configure environment
cp server/.env.example server/.env
# Edit server/.env — minimum required: GEMINI_API_KEY=your_key_here

# 3. Install dependencies
cd server && npm install
cd ../client && npm install && cd ..

# 4. Run — two terminals
# Terminal 1:
cd server && node index.js        # API + WebSocket on :3001

# Terminal 2:
cd client && npm run dev          # React dev server on :5173
```

Open [http://localhost:5173](http://localhost:5173)

### Environment Variables

```env
# Required
GEMINI_API_KEY=AIza...                         # From aistudio.google.com

# Optional — GCP integration (app works without these)
GOOGLE_CLOUD_PROJECT=your-project-id
FIRESTORE_DATABASE=(default)
BIGQUERY_DATASET=concourse_analytics

# Runtime
PORT=3001
NODE_ENV=development
```

---

## Docker

```bash
# Build
docker build -t concourse .

# Run locally
docker run -p 3001:8080 --env-file server/.env concourse

# Test
curl http://localhost:3001/health
```

---

## Cloud Run Deployment

```bash
# Authenticate
gcloud auth login
gcloud config set project YOUR_PROJECT_ID

# Deploy (single command — builds, pushes, and deploys)
gcloud run deploy concourse \
  --source . \
  --region asia-south1 \
  --allow-unauthenticated \
  --memory 512Mi \
  --set-env-vars GEMINI_API_KEY=YOUR_KEY,GOOGLE_CLOUD_PROJECT=YOUR_PROJECT_ID,BIGQUERY_DATASET=concourse_analytics
```

The Dockerfile is a **multi-stage build**:
1. Stage 1 (`builder`): Installs client deps, runs `npm run build` → produces `/dist`
2. Stage 2 (`runner`): Copies server, copies React build into `./public`, runs as non-root user

The Express server serves the React SPA statically in production, so one container handles everything.

---

## REST API

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Server health, uptime, zone count |
| `GET` | `/api/zones` | Live density snapshot for all 12 zones |
| `GET` | `/api/incidents` | All incidents (active + resolved) |
| `GET` | `/api/runbooks` | Full runbook knowledge base |
| `GET` | `/api/circuit-states` | Circuit breaker state for all 12 zones |
| `GET` | `/api/postmortems` | Resolved incident post-mortems |
| `POST` | `/api/surge` | Trigger a manual crowd surge (demo) · rate-limited |
| `POST` | `/api/weather-alert` | Trigger weather event across multiple zones (demo) |

### WebSocket Events (Socket.io)

| Event | Direction | Payload |
|---|---|---|
| `zone_update` | Server → Client | Array of 12 zone objects with density + velocity |
| `circuit_state` | Server → Client | `{ zone_id, state, density }` |
| `incident_response` | Server → Client | Full incident doc with Gemini response |
| `escalation_alert` | Server → Client | `{ zone_id, crowd_control_mode, pa_announcement, emergency_services }` |
| `postmortem_complete` | Server → Client | Post-mortem report + updated runbook count |
| `agent_log` | Server → Client | Console line for Command Console panel |

---

## UI Overview

### Operator View (Dark, SRE-style)

- **Stadium Heat Map** — 12 zones colour-coded by density (green → amber → red)
- **Circuit Breakers** — live state badges (CLOSED / OPEN / HALF_OPEN) with pulse animation
- **Incident Feed** — chronological log with severity badges and runbook references
- **Runbook Viewer** — step-by-step execution view for the active runbook
- **Command Console** — streaming agent log lines (timestamped, monospace)
- **Post-Mortem Log** — resolved incident reports with AI-generated lessons learned
- **Escalation Banner** — red pulsing banner with PA announcement when Escalation Agent fires
- **Trigger buttons** — `⚡ TRIGGER SURGE` and `⛈ WEATHER ALERT` for live demo

### Fan View (Light, Mobile-first)

- Phone frame UI simulating the crowd-facing app
- Shows calm, human-readable message when an incident is active
- Suggests alternate gate with estimated wait time
- Score ticker, seat info, nearest food stall
- Powered by the same WebSocket stream — no separate data source

---

## The Learning Loop (Key Differentiator)

```
Incident resolved
       │
       ▼
Post-Mortem Agent calls Gemini 1.5 Pro
       │
       ├── Generates: what_happened, what_worked, lessons_learned
       │
       └── IF new_runbook_suggested == true:
               │
               ├── Generates: type, trigger, steps[], avg_resolution_minutes
               │
               ├── Writes to Firestore /runbooks/{new_id}
               │
               ├── Appends to local knowledge-base/runbooks.json
               │
               └── Live counter on operator dashboard increments
```

After ten incidents, the system has potentially ten runbooks it did not start with. The next surge at a previously-seen zone type gets a better, AI-authored playbook — not the default one.

---

## Demo Script (5 minutes)

1. Open operator dashboard → 12 zones live, all green, agent status ONLINE
2. Click **⚡ TRIGGER SURGE** → GATE_7 density jumps to 87%
3. Watch: circuit breaker trips (OPEN, pulsing red), Incident Commander fires, Runbook Viewer shows active steps
4. Check Incident Feed → Gemini response with severity, action, and human-readable fan message
5. Click **⛈ WEATHER ALERT** → Gates 3, 4, 5 density rises simultaneously (multi-zone test)
6. Wait 90 seconds with GATE_7 still OPEN → Escalation Agent fires → red PA banner appears with crowd_control_mode
7. Density drops naturally → circuit breaker moves HALF_OPEN → CLOSED → Post-Mortem Agent fires → runbook counter increments
8. Click **Fan View →** → show the calm, mobile-first crowd-facing interface
9. Open Post-Mortem Log → show AI-generated lessons learned and new runbook (if suggested)

---

## Project Structure

```
concourse/
├── Dockerfile                    # Multi-stage production build
├── docker-compose.yml            # Local Docker testing
├── README.md
├── server/
│   ├── index.js                  # Express + Socket.io entry point
│   ├── agents/
│   │   ├── incident-commander.js # Gemini Call #1 — triage + runbook selection
│   │   ├── escalation-agent.js   # Gemini Call #2 — 90s timer, emergency protocol
│   │   └── postmortem-agent.js   # Gemini Call #3 — post-mortem + runbook generation
│   ├── lib/
│   │   ├── firestore.js          # Firestore client with graceful fallback
│   │   └── bigquery.js           # BigQuery analytics with graceful fallback
│   ├── simulation/
│   │   └── crowd-simulator.js    # 12-zone density simulator (2s tick)
│   ├── routes/
│   │   ├── surge.js              # POST /api/surge (rate-limited)
│   │   └── weather.js            # POST /api/weather-alert
│   └── knowledge-base/
│       ├── runbooks.json         # Initial 5 runbooks (grows with AI suggestions)
│       └── past-incidents.json   # Incident log (persisted locally + Firestore)
└── client/
    └── src/
        ├── App.jsx               # Root — operator shell, metric cards, layout
        ├── hooks/
        │   └── useWebSocket.js   # Socket.io hook — all real-time state
        └── components/
            ├── operator/
            │   ├── HeatMap.jsx
            │   ├── CircuitBreaker.jsx
            │   ├── IncidentFeed.jsx
            │   ├── RunbookViewer.jsx
            │   ├── CommandConsole.jsx
            │   └── PostMortemLog.jsx
            └── fan/
                ├── FanView.jsx
                └── FanAlert.jsx
```

---

## Hackathon Alignment

| Rubric Category | Implementation |
|---|---|
| **Functional Fulfillment** | Real-time crowd monitoring, weather events, circuit breaker pattern, dual UI (operator + fan), all demo triggers working end-to-end |
| **Agentic Depth** | Three distinct Gemini agents with independent prompts, timer-based autonomous escalation, RAG-style runbook retrieval, self-improving knowledge base |
| **GCP Integration** | Gemini 1.5 Pro (3 calls), Firestore (persistent store + runbook KB), BigQuery (analytics), Cloud Run (containerised deployment) |
| **Scalability & Security** | Rate limiting, Helmet.js, non-root Docker, CORS policy, graceful degradation, circuit breaker hysteresis |
| **Innovation** | DevOps metaphor applied to physical crowd safety; stadium learns from every incident; fan-facing calm UX from same data stream |
| **Deployment** | Production Dockerfile, Cloud Run one-command deploy, health check endpoint |

---

*Built for IPL 2026 · Powered by Google Cloud · Gemini 1.5 Pro*
