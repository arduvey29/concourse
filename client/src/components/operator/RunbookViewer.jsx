import { useState, useEffect } from 'react';

export default function RunbookViewer({ incident }) {
  const [activeStep, setActiveStep] = useState(0);

  // Advance through steps every 8 seconds while an incident is active
  useEffect(() => {
    if (!incident) {
      setActiveStep(0);
      return;
    }
    setActiveStep(0);
    const total = incident.runbook_steps?.length || 0;
    if (total <= 1) return;

    const interval = setInterval(() => {
      setActiveStep((prev) => {
        if (prev >= total - 1) {
          clearInterval(interval);
          return prev;
        }
        return prev + 1;
      });
    }, 8000);

    return () => clearInterval(interval);
  }, [incident?.zone_id, incident?.timestamp]);

  if (!incident) {
    return (
      <div className="rb-empty">
        <span>No active runbook</span>
      </div>
    );
  }

  const steps = incident.runbook_steps || [];

  return (
    <div className="rb-viewer">
      <div className="rb-header">
        <span className="rb-id">{incident.runbook_id}</span>
        <span className="rb-status">executing</span>
      </div>

      <div className="rb-steps">
        {steps.map((step, i) => {
          const isDone = i < activeStep;
          const isActive = i === activeStep;
          return (
            <div
              key={i}
              className={`rb-step ${isDone ? 'rb-step--done' : ''} ${isActive ? 'rb-step--active' : ''}`}
            >
              <span className="rb-step__num">
                {isDone ? '✓' : `${i + 1}`}
              </span>
              <span className="rb-step__text">{step}</span>
            </div>
          );
        })}
      </div>

      {incident.escalate_if && (
        <div className="rb-escalate">
          Escalate if: {incident.escalate_if}
        </div>
      )}
    </div>
  );
}
