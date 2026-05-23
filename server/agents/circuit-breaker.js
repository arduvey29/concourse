/**
 * Circuit Breaker — pure state machine, zero Gemini calls.
 *
 * Transitions:
 *   CLOSED     → OPEN:      density > 80% for 2 consecutive readings
 *   OPEN       → HALF_OPEN: 5 min elapsed (150 ticks @ 2s) OR density < 70%
 *   HALF_OPEN  → CLOSED:    density < 60% for 2 consecutive readings
 *
 * Emits Socket.io 'circuit_state' on every state transition.
 */

const { EventEmitter } = require('events');

const FIVE_MIN_TICKS = 150; // 150 × 2s = 5 minutes

const ZONE_IDS = Array.from({ length: 12 }, (_, i) => `GATE_${i + 1}`);

class CircuitBreaker extends EventEmitter {
  constructor(io) {
    super();
    this.io = io;
    this.states = {};
    ZONE_IDS.forEach((id) => {
      this.states[id] = {
        zone_id: id,
        state: 'CLOSED',
        consecutive_high: 0,
        consecutive_low: 0,
        ticks_open: 0,
      };
    });
  }

  update(zones) {
    zones.forEach((zone) => {
      const breaker = this.states[zone.id];
      if (!breaker) return;

      const prev = breaker.state;
      this._transition(breaker, zone.density);

      if (breaker.state !== prev) {
        const event = {
          type: 'circuit_state',
          zone_id: zone.id,
          state: breaker.state,
          density: zone.density,
          timestamp: new Date().toISOString(),
        };
        this.io.emit('circuit_state', event);
        console.log(
          `[Circuit] ${zone.id}: ${prev} → ${breaker.state} @ ${zone.density.toFixed(1)}%`
        );
        this.emit('state_change', event);
      }
    });
  }

  _transition(breaker, density) {
    switch (breaker.state) {
      case 'CLOSED':
        if (density > 80) {
          breaker.consecutive_high++;
          breaker.consecutive_low = 0;
          if (breaker.consecutive_high >= 2) {
            breaker.state = 'OPEN';
            breaker.consecutive_high = 0;
            breaker.ticks_open = 0;
          }
        } else {
          breaker.consecutive_high = 0;
        }
        break;

      case 'OPEN':
        breaker.ticks_open++;
        if (density < 70 || breaker.ticks_open >= FIVE_MIN_TICKS) {
          breaker.state = 'HALF_OPEN';
          breaker.ticks_open = 0;
          breaker.consecutive_low = 0;
        }
        break;

      case 'HALF_OPEN':
        if (density < 60) {
          breaker.consecutive_low++;
          if (breaker.consecutive_low >= 2) {
            breaker.state = 'CLOSED';
            breaker.consecutive_low = 0;
          }
        } else {
          breaker.consecutive_low = 0;
          if (density > 80) {
            breaker.state = 'OPEN';
            breaker.ticks_open = 0;
          }
        }
        break;
    }
  }

  getCircuitStates() {
    return Object.values(this.states).map(({ zone_id, state, density }) => ({
      zone_id,
      state,
      density,
    }));
  }
}

module.exports = CircuitBreaker;
