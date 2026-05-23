const express = require('express');
const router = express.Router();
const { triggerSurge } = require('../simulation/crowd-simulator');

router.post('/', (req, res) => {
  const { zone_id = 'GATE_7', density = 87 } = req.body;
  triggerSurge(zone_id, density);
  res.json({ ok: true, zone_id, density });
});

module.exports = router;
