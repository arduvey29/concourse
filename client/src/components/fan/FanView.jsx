import { useState, useEffect } from 'react';
import FanAlert from './FanAlert';

export default function FanView({ zones, circuitStates, incidents }) {
  const [currentTime, setCurrentTime] = useState(
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      );
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  // Find first OPEN circuit breaker zone
  const openZone = Object.values(circuitStates).find((s) => s.state === 'OPEN');

  // Find matching incident for the open zone
  const matchingIncident = openZone
    ? incidents.find((i) => i.zone_id === openZone.zone_id)
    : null;

  const humanMessage = matchingIncident?.human_message
    || 'Your gate area is a little busier than usual. Please follow staff directions to the nearest available exit.';

  return (
    <div className="fan-shell">
      <div className="fan-phone">

        {/* ── Status Bar ── */}
        <div className="fan-status-bar">
          <span className="fan-status-bar__time">{currentTime}</span>
          <span className="fan-status-bar__signal">●●●○ WiFi</span>
        </div>

        {/* ── Hero Section ── */}
        <div className="fan-hero">
          <span className="fan-hero__label">IPL 2026 · Match 47</span>
          <h1 className="fan-hero__teams">RCB vs CSK</h1>
          <p className="fan-hero__venue">M. Chinnaswamy Stadium, Bengaluru</p>
        </div>

        {/* ── Alert / Clear Section ── */}
        {openZone ? (
          <div style={{ padding: '16px' }}>
            <FanAlert
              zone={openZone.zone_id}
              human_message={humanMessage}
              alternative_gate="North Exit"
              wait_minutes={3}
            />
          </div>
        ) : (
          <div className="fan-clear">
            <span className="fan-clear__check">✓</span>
            <span className="fan-clear__text">All clear — enjoy the match!</span>
          </div>
        )}

        {/* ── Info Cards ── */}
        <div className="fan-info-cards">
          <div className="fan-info-card">
            <span className="fan-info-card__icon">💺</span>
            <span className="fan-info-card__label">Your Seat</span>
            <span className="fan-info-card__value">K·23</span>
            <span className="fan-info-card__sub">North Stand</span>
          </div>
          <div className="fan-info-card">
            <span className="fan-info-card__icon">🍟</span>
            <span className="fan-info-card__label">Nearest Food</span>
            <span className="fan-info-card__value">2 min</span>
            <span className="fan-info-card__sub">Stall F</span>
          </div>
        </div>

        {/* ── Live Score Ticker ── */}
        <div className="fan-ticker">
          <span className="fan-ticker__dot">●</span>
          <span className="fan-ticker__text">
            RCB 142/4 · 16.3 ov · Target 178
          </span>
        </div>

      </div>
    </div>
  );
}
