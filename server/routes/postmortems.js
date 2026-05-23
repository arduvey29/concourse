const express = require('express');
const fs = require('fs');
const path = require('path');

const router = express.Router();
const INCIDENTS_PATH = path.join(__dirname, '../knowledge-base/past-incidents.json');

router.get('/', (req, res) => {
  try {
    const incidents = JSON.parse(fs.readFileSync(INCIDENTS_PATH, 'utf-8'));
    const resolved = incidents.filter((i) => i.status === 'resolved');
    res.json(resolved);
  } catch (err) {
    console.error('[Postmortems] Failed to read incidents:', err.message);
    res.json([]);
  }
});

module.exports = router;
