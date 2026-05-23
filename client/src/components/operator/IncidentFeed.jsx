function severityClass(severity) {
  if (severity === 'HIGH') return 'if-badge--high';
  if (severity === 'MEDIUM') return 'if-badge--medium';
  return 'if-badge--low';
}

function timeAgo(iso) {
  const diff = Math.floor((Date.now() - new Date(iso)) / 1000);
  if (diff < 60) return `${diff}s ago`;
  return `${Math.floor(diff / 60)}m ago`;
}

export default function IncidentFeed({ incidents }) {
  if (!incidents.length) {
    return (
      <div className="if-empty">
        <span className="if-empty__icon">✓</span>
        <span>All zones nominal</span>
      </div>
    );
  }

  return (
    <div className="if-list">
      {incidents.map((inc, i) => (
        <div key={`${inc.zone_id}-${inc.timestamp}-${i}`} className="if-item">
          <div className="if-item__header">
            <span className={`if-badge ${severityClass(inc.severity)}`}>
              {inc.severity}
            </span>
            <span className="if-item__zone">{inc.zone_id?.replace('_', ' ')}</span>
            <span className="if-item__time">{timeAgo(inc.timestamp)}</span>
          </div>
          <p className="if-item__message">{inc.human_message}</p>
          {inc.runbook_id && (
            <span className="if-item__runbook">{inc.runbook_id} · est. {inc.estimated_resolution}</span>
          )}
        </div>
      ))}
    </div>
  );
}
