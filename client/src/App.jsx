import { useState, useCallback } from 'react';
import useWebSocket from './hooks/useWebSocket';
import HeatMap from './components/operator/HeatMap';
import CircuitBreaker from './components/operator/CircuitBreaker';
import IncidentFeed from './components/operator/IncidentFeed';
import RunbookViewer from './components/operator/RunbookViewer';
import CommandConsole from './components/operator/CommandConsole';

async function postSurge() {
  await fetch('/api/surge', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ zone_id: 'GATE_7', density: 87 }),
  });
}

export default function App() {
  const [isFanView, setIsFanView] = useState(false);
  const [surging, setSurging] = useState(false);
  const { zones, incidents, circuitStates, latestPostmortem, agentLogs, connected } =
    useWebSocket();

  const totalCapacity = zones.length
    ? Math.round(zones.reduce((sum, z) => sum + z.density, 0) / zones.length)
    : 0;
  const activeIncidents = incidents.length;
  const gatesTripped = Object.values(circuitStates).filter(
    (s) => s.state === 'OPEN' || s.state === 'HALF_OPEN'
  ).length;

  const latestIncident = incidents[0] || null;

  const handleSurge = useCallback(async () => {
    setSurging(true);
    await postSurge();
    setTimeout(() => setSurging(false), 2000);
  }, []);

  return (
    <div className="op-shell">
      {/* ── Top Bar ── */}
      <header className="op-topbar">
        <span className="op-topbar__title">Concourse</span>
        <div className="op-topbar__right">
          <button
            className={`op-surge-btn ${surging ? 'op-surge-btn--active' : ''}`}
            onClick={handleSurge}
            disabled={surging}
          >
            {surging ? '⚡ SURGING…' : '⚡ TRIGGER SURGE'}
          </button>
          <span className="op-topbar__live">
            <span className="op-topbar__dot" />
            LIVE · IPL Match 47
          </span>
        </div>
      </header>

      {/* ── Metric Cards ── */}
      <section className="op-metrics">
        <div className="op-metric-card">
          <span className="op-metric-card__label">Total Capacity</span>
          <span className="op-metric-card__value">{totalCapacity}%</span>
        </div>
        <div className="op-metric-card">
          <span className="op-metric-card__label">Active Incidents</span>
          <span className={`op-metric-card__value ${activeIncidents > 0 ? 'op-metric-card__value--danger' : 'op-metric-card__value--success'}`}>
            {activeIncidents}
          </span>
        </div>
        <div className="op-metric-card">
          <span className="op-metric-card__label">Gates Tripped</span>
          <span className={`op-metric-card__value ${gatesTripped > 0 ? 'op-metric-card__value--warning' : 'op-metric-card__value--success'}`}>
            {gatesTripped}
          </span>
        </div>
        <div className="op-metric-card">
          <span className="op-metric-card__label">Agent Status</span>
          <span className={`op-metric-card__value ${connected ? 'op-metric-card__value--success' : 'op-metric-card__value--danger'}`}>
            {connected ? 'ONLINE' : 'OFFLINE'}
          </span>
        </div>
      </section>

      {/* ── Main Grid ── */}
      <main className="op-grid">
        {/* Top-left: Heat Map */}
        <div className="op-panel op-panel--heatmap">
          <div className="op-panel__title">Stadium Heat Map</div>
          <div className="op-panel__content">
            <HeatMap zones={zones} circuitStates={circuitStates} />
          </div>
        </div>

        {/* Top-right: Incident Feed */}
        <div className="op-panel">
          <div className="op-panel__title">Incident Feed</div>
          <div className="op-panel__content op-panel__content--scroll">
            <IncidentFeed incidents={incidents} />
          </div>
        </div>

        {/* Bottom-left: Circuit Breakers */}
        <div className="op-panel">
          <div className="op-panel__title">Circuit Breakers</div>
          <div className="op-panel__content">
            <CircuitBreaker circuitStates={circuitStates} />
          </div>
        </div>

        {/* Bottom-right: Runbook Viewer */}
        <div className="op-panel">
          <div className="op-panel__title">Runbook Viewer</div>
          <div className="op-panel__content">
            <RunbookViewer incident={latestIncident} />
          </div>
        </div>
      </main>

      {/* ── Command Console (full-width, below grid) ── */}
      <section className="op-console-wrap">
        <div className="op-panel op-panel--console">
          <div className="op-panel__title">Command Console</div>
          <div className="op-panel__content">
            <CommandConsole agentLogs={agentLogs} />
          </div>
        </div>
      </section>

      {/* ── View Toggle ── */}
      <button
        className="op-view-toggle"
        onClick={() => setIsFanView(!isFanView)}
      >
        {isFanView ? '← Operator View' : 'Fan View →'}
      </button>
    </div>
  );
}
