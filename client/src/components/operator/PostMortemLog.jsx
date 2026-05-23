export default function PostMortemLog({ postmortems, runbookCount }) {
  return (
    <>
      <div className="pm-header">
        Knowledge base: {runbookCount} runbooks | {postmortems.length} past incidents
      </div>

      {postmortems.length === 0 ? (
        <div className="pm-empty">No incidents resolved yet</div>
      ) : (
        <div className="pm-list">
          {postmortems.map((pm) => (
            <div key={pm.incident_id} className="pm-item">
              <div className="pm-item__zone">
                {pm.zone} &mdash; {pm.duration_minutes} min
              </div>
              <div className="pm-item__runbook">Runbook: {pm.runbook_used}</div>
              <p className="pm-item__lesson">{pm.lessons_learned}</p>
              {pm.new_runbook_suggested === true && (
                <span className="pm-item__badge">+ Runbook learned</span>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
