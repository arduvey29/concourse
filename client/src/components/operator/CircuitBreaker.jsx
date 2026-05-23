const ZONE_IDS = Array.from({ length: 12 }, (_, i) => `GATE_${i + 1}`);

function stateClass(state) {
  if (state === 'OPEN') return 'cb-badge--open';
  if (state === 'HALF_OPEN') return 'cb-badge--half-open';
  return 'cb-badge--closed';
}

export default function CircuitBreaker({ circuitStates }) {
  return (
    <div className="cb-grid">
      {ZONE_IDS.map((id) => {
        const state = circuitStates[id]?.state || 'CLOSED';
        return (
          <div key={id} className={`cb-badge ${stateClass(state)}`}>
            <span className="cb-badge__dot" />
            <span className="cb-badge__name">{id.replace('_', ' ')}</span>
            <span className="cb-badge__state">{state.replace('_', ' ')}</span>
          </div>
        );
      })}
    </div>
  );
}
