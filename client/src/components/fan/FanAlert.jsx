export default function FanAlert({
  zone,
  human_message = 'Your gate area is a little busier than usual. Please follow staff directions to the nearest available exit.',
  alternative_gate = 'North Exit',
  wait_minutes = 3,
}) {
  const destination = alternative_gate || 'North Exit';

  return (
    <div className="fan-alert-card">
      <div className="fan-alert-card__header">
        <span className="fan-alert-card__icon">⚠</span>
        <span className="fan-alert-card__title">Your gate is busy right now</span>
      </div>

      <p className="fan-alert-card__body">{human_message}</p>

      <button className="fan-cta-btn">
        Take me to Gate {destination}
      </button>

      <p className="fan-alert-card__sub">
        {wait_minutes} min walk · Opens in Google Maps
      </p>
    </div>
  );
}

