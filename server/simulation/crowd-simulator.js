/**
 * Crowd Simulator — 12-zone stadium simulation
 * 
 * Each zone has: id, name, density (0-100), velocity (low/medium/high), adjacentZones[]
 * Random walks density every 2s with small increments for realistic movement.
 * Keeps most zones 30–65% (normal), occasionally spikes one to 75–85% (demo realism).
 * Emits 'zone_update' Socket.io event every 2 seconds with full zones array.
 */

const ZONE_ADJACENCY = {
  GATE_1:  ['GATE_2', 'GATE_12'],
  GATE_2:  ['GATE_1', 'GATE_3'],
  GATE_3:  ['GATE_2', 'GATE_4'],
  GATE_4:  ['GATE_3', 'GATE_5'],
  GATE_5:  ['GATE_4', 'GATE_6'],
  GATE_6:  ['GATE_5', 'GATE_7'],
  GATE_7:  ['GATE_6', 'GATE_8'],
  GATE_8:  ['GATE_7', 'GATE_9'],
  GATE_9:  ['GATE_8', 'GATE_10'],
  GATE_10: ['GATE_9', 'GATE_11'],
  GATE_11: ['GATE_10', 'GATE_12'],
  GATE_12: ['GATE_11', 'GATE_1'],
};

let zones = Object.keys(ZONE_ADJACENCY).map((id, index) => ({
  id,
  name: `Gate ${index + 1}`,
  density: Math.floor(Math.random() * 30) + 35, // start 35–65%
  velocity: 'medium',
  adjacentZones: ZONE_ADJACENCY[id],
}));

let simulationInterval = null;
let spikeTarget = null;
let spikeTicksRemaining = 0;
const weatherSurges = new Map(); // zone_id -> { targetDensity, ticksRemaining }

/**
 * Classify velocity based on how fast density is changing
 */
function classifyVelocity(delta) {
  const abs = Math.abs(delta);
  if (abs <= 2) return 'low';
  if (abs <= 5) return 'medium';
  return 'high';
}

/**
 * Random walk a single zone's density with small realistic increments
 */
function walkDensity(zone) {
  // Weather surge holds zone near target density for a fixed number of ticks
  if (weatherSurges.has(zone.id)) {
    const surge = weatherSurges.get(zone.id);
    const push = (Math.random() - 0.2) * 3; // biased upward
    zone.density = Math.min(surge.targetDensity + 3, Math.max(surge.targetDensity - 4, zone.density + push));
    zone.density = Math.round(zone.density * 10) / 10;
    zone.velocity = 'high';
    surge.ticksRemaining--;
    if (surge.ticksRemaining <= 0) weatherSurges.delete(zone.id);
    return;
  }

  // Normal random walk: ±1 to ±4
  const delta = (Math.random() - 0.5) * 8; // range roughly -4 to +4
  let newDensity = zone.density + delta;

  // Gravity toward 30–65 range for non-spike zones
  if (zone.id !== spikeTarget) {
    if (newDensity > 65) newDensity -= Math.random() * 3;
    if (newDensity < 30) newDensity += Math.random() * 3;
  }

  newDensity = Math.max(5, Math.min(100, newDensity));
  const roundedDelta = newDensity - zone.density;

  zone.density = Math.round(newDensity * 10) / 10;
  zone.velocity = classifyVelocity(roundedDelta);
}

/**
 * Occasionally spike one zone to 75–85% for demo realism
 */
function maybeSpike() {
  if (spikeTicksRemaining > 0) {
    spikeTicksRemaining--;
    const target = zones.find(z => z.id === spikeTarget);
    if (target) {
      // Push density upward toward 75–85
      const push = Math.random() * 4 + 1;
      target.density = Math.min(88, target.density + push);
      target.density = Math.round(target.density * 10) / 10;
      target.velocity = 'high';
    }
    if (spikeTicksRemaining === 0) spikeTarget = null;
    return;
  }

  // ~8% chance per tick to start a spike (avg every ~25 ticks = 50 seconds)
  if (Math.random() < 0.08) {
    const randomIndex = Math.floor(Math.random() * zones.length);
    spikeTarget = zones[randomIndex].id;
    spikeTicksRemaining = Math.floor(Math.random() * 5) + 3; // 3–7 ticks (6–14 seconds)
  }
}

/**
 * Single simulation tick
 */
function tick() {
  maybeSpike();
  zones.forEach(walkDensity);
}

/**
 * Start the simulation loop. Emits 'zone_update' via Socket.io every 2s.
 * @param {import('socket.io').Server} io — Socket.io server instance
 * @param {Function} [onTick] — optional callback called with zones snapshot after each tick
 */
function startSimulation(io, onTick) {
  if (simulationInterval) return; // already running

  console.log('[Simulator] Started — 12 zones, 2s tick');

  simulationInterval = setInterval(() => {
    tick();
    const snapshot = getZones();
    io.emit('zone_update', snapshot);
    if (onTick) onTick(snapshot);
  }, 2000);
}

/**
 * Force a zone to surge density (demo trigger).
 * Locks the zone at the given density for `ticks` iterations
 * so the circuit breaker detects 2+ consecutive high readings.
 * @param {string} zoneId
 * @param {number} [density=87]
 */
function triggerSurge(zoneId, density = 87) {
  const zone = zones.find((z) => z.id === zoneId);
  if (!zone) return;
  zone.density = density;
  zone.velocity = 'high';
  spikeTarget = zoneId;
  spikeTicksRemaining = 6; // 6 × 2s = 12s, enough for 2 OPEN readings
  console.log(`[Simulator] Surge triggered on ${zoneId} at ${density}%`);
}

/**
 * Trigger a weather-type crowd surge across multiple zones simultaneously.
 * Holds each zone near the target density for ~20 seconds.
 */
function triggerWeather(zoneIds, density = 76, eventType = 'heavy_rain') {
  zoneIds.forEach((zoneId) => {
    const zone = zones.find((z) => z.id === zoneId);
    if (zone) {
      zone.density = density;
      zone.velocity = 'high';
      weatherSurges.set(zoneId, { targetDensity: density, ticksRemaining: 10 }); // 20s at 2s/tick
    }
  });
  console.log(`[Simulator] Weather '${eventType}' on zones: ${zoneIds.join(', ')} at ${density}%`);
}

/**
 * Stop the simulation (for cleanup)
 */
function stopSimulation() {
  if (simulationInterval) {
    clearInterval(simulationInterval);
    simulationInterval = null;
    console.log('[Simulator] Stopped');
  }
}

/**
 * Get current snapshot of all zones
 * @returns {Array} Deep copy of zones array
 */
function getZones() {
  return zones.map(z => ({ ...z, adjacentZones: [...z.adjacentZones] }));
}

module.exports = { startSimulation, stopSimulation, getZones, triggerSurge, triggerWeather };
