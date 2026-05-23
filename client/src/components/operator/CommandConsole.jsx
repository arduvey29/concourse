import { useEffect, useRef } from 'react';

export default function CommandConsole({ agentLogs }) {
  const bottomRef = useRef(null);

  useEffect(() => {
    if (agentLogs.length === 0) return;
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [agentLogs]);

  return (
    <div className="cc-console">
      {agentLogs.length === 0 && (
        <span className="cc-idle">{'> Concourse agent ready. Awaiting incident...'}</span>
      )}
      {agentLogs.map((entry, i) => {
        const age = agentLogs.length - 1 - i;
        const opacity = Math.max(0.3, 1 - age * 0.04);
        return (
          <div
            key={`${entry.timestamp}-${i}`}
            className="cc-line"
            style={{ opacity }}
          >
            <span className="cc-line__ts">
              {new Date(entry.timestamp).toLocaleTimeString('en-IN', { hour12: false })}
            </span>
            <span className="cc-line__text">{entry.line}</span>
          </div>
        );
      })}
      <div ref={bottomRef} />
    </div>
  );
}
