const express = require('express');

const router = express.Router();
let _triggerWeather = null;

function setWeatherTrigger(fn) {
  _triggerWeather = fn;
}

// POST /api/weather-alert
// Body: { type: 'heavy_rain' | 'lightning' | 'heatwave', zones: ['GATE_3', 'GATE_4'] }
router.post('/', (req, res) => {
  const { type = 'heavy_rain', zones = ['GATE_3', 'GATE_4', 'GATE_5'] } = req.body;

  if (!_triggerWeather) {
    return res.status(503).json({ error: 'Weather trigger not initialized' });
  }

  const densityMap = { lightning: 83, heatwave: 79, heavy_rain: 76 };
  const density = densityMap[type] || 76;

  _triggerWeather(zones, density, type);

  res.json({
    status: 'triggered',
    event_type: type,
    affected_zones: zones,
    density_set: density,
    timestamp: new Date().toISOString(),
  });
});

module.exports = { router, setWeatherTrigger };
