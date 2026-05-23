require('dotenv').config();

const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const helmet = require('helmet');

const { startSimulation, getZones, triggerWeather } = require('./simulation/crowd-simulator');
const CircuitBreaker = require('./agents/circuit-breaker');
const IncidentCommander = require('./agents/incident-commander');
const EscalationAgent = require('./agents/escalation-agent');
const PostmortemAgent = require('./agents/postmortem-agent');

// --- Routes ---
const healthRoute = require('./routes/health');
const zonesRoute = require('./routes/zones');
const incidentsRoute = require('./routes/incidents');
const runbooksRoute = require('./routes/runbooks');
const circuitStatesRoute = require('./routes/circuit-states');
const surgeRoute = require('./routes/surge');
const postmortemsRoute = require('./routes/postmortems');
const { router: weatherRoute, setWeatherTrigger } = require('./routes/weather');

// --- App setup ---
const app = express();
const server = http.createServer(app);
const isProd = process.env.NODE_ENV === 'production';

const io = new Server(server, {
  cors: isProd ? {} : { origin: 'http://localhost:5173', methods: ['GET', 'POST'] },
});

// --- Middleware ---
app.use(helmet());
app.use(cors({ origin: isProd ? false : 'http://localhost:5173' }));
app.use(express.json());

// --- Simple in-memory rate limiter for /api/surge ---
const surgeBucket = new Map();
function surgeLimiter(req, res, next) {
  const key = req.ip || 'default';
  const now = Date.now();
  const calls = (surgeBucket.get(key) || []).filter((t) => now - t < 10000);
  if (calls.length >= 3) {
    return res.status(429).json({ error: 'Too many requests — wait 10 seconds' });
  }
  calls.push(now);
  surgeBucket.set(key, calls);
  next();
}

// --- Agents (wired together) ---
const circuitBreaker = new CircuitBreaker(io);
const escalationAgent = new EscalationAgent(io);
const incidentCommander = new IncidentCommander(io, escalationAgent);
const postmortemAgent = new PostmortemAgent(io);

circuitStatesRoute.setCircuitBreaker(circuitBreaker);

// Wire weather trigger to simulator
setWeatherTrigger((zoneIds, density, type) => {
  triggerWeather(zoneIds, density, type);
  io.emit('agent_log', {
    line: `> [WEATHER] ${type} event — zones affected: ${zoneIds.join(', ')} at ${density}%`,
    timestamp: new Date().toISOString(),
  });
});

// Fire agents on circuit breaker transitions
circuitBreaker.on('state_change', ({ zone_id, state }) => {
  if (state === 'OPEN') {
    const zone = getZones().find((z) => z.id === zone_id);
    if (zone) incidentCommander.handle(zone, getZones());
  }
  if (state === 'CLOSED') {
    incidentCommander.resolve(zone_id);
    postmortemAgent.handle(zone_id);
  }
});

// --- Mount API routes ---
app.use('/health', healthRoute);
app.use('/api/zones', zonesRoute);
app.use('/api/incidents', incidentsRoute);
app.use('/api/runbooks', runbooksRoute);
app.use('/api/circuit-states', circuitStatesRoute);
app.use('/api/surge', surgeLimiter, surgeRoute);
app.use('/api/weather-alert', weatherRoute);
app.use('/api/postmortems', postmortemsRoute);

// --- Serve built React app in production (Cloud Run) ---
if (isProd) {
  const publicDir = path.join(__dirname, 'public');
  app.use(express.static(publicDir));
  app.get('*', (req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });
}

// --- Socket.io connections ---
io.on('connection', (socket) => {
  console.log(`[Socket.io] Client connected: ${socket.id}`);

  // Hydrate new client with current circuit states
  const states = circuitBreaker.getCircuitStates();
  states.forEach(({ zone_id, state, density }) => {
    socket.emit('circuit_state', {
      type: 'circuit_state',
      zone_id,
      state,
      density: density || 0,
      timestamp: new Date().toISOString(),
    });
  });

  socket.on('disconnect', () => {
    console.log(`[Socket.io] Client disconnected: ${socket.id}`);
  });
});

// --- Start server ---
const PORT = process.env.PORT || 3001;

server.listen(PORT, () => {
  console.log(`\n  ╔═══════════════════════════════════════╗`);
  console.log(`  ║   Concourse Server — Port ${PORT}          ║`);
  console.log(`  ╚═══════════════════════════════════════╝\n`);

  startSimulation(io, (zones) => {
    circuitBreaker.update(zones);
  });
});

module.exports = { app, server, io };
