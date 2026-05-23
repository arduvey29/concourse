require('dotenv').config();

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const helmet = require('helmet');

const { startSimulation } = require('./simulation/crowd-simulator');
const CircuitBreaker = require('./agents/circuit-breaker');

// --- Routes ---
const healthRoute = require('./routes/health');
const zonesRoute = require('./routes/zones');
const incidentsRoute = require('./routes/incidents');
const runbooksRoute = require('./routes/runbooks');
const circuitStatesRoute = require('./routes/circuit-states');
const surgeRoute = require('./routes/surge');

// --- App setup ---
const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: 'http://localhost:5173',
    methods: ['GET', 'POST'],
  },
});

// --- Middleware ---
app.use(helmet());
app.use(cors({ origin: 'http://localhost:5173' }));
app.use(express.json());

// --- Circuit Breaker ---
const circuitBreaker = new CircuitBreaker(io);
circuitStatesRoute.setCircuitBreaker(circuitBreaker);

// --- Mount routes ---
app.use('/health', healthRoute);
app.use('/api/zones', zonesRoute);
app.use('/api/incidents', incidentsRoute);
app.use('/api/runbooks', runbooksRoute);
app.use('/api/circuit-states', circuitStatesRoute);
app.use('/api/surge', surgeRoute);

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
  console.log(`  ║   StadiumOps Server — Port ${PORT}       ║`);
  console.log(`  ╚═══════════════════════════════════════╝\n`);

  // Auto-spawn crowd simulator; pass zones to circuit breaker on every tick
  startSimulation(io, (zones) => {
    circuitBreaker.update(zones);
  });
});

// Export for testing
module.exports = { app, server, io };
