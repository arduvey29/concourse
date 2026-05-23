const express = require('express');
const router = express.Router();
const { getZones } = require('../simulation/crowd-simulator');

router.get('/', (req, res) => {
  res.json(getZones());
});

module.exports = router;
