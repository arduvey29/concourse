const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');

const runbooksPath = path.join(__dirname, '..', 'knowledge-base', 'runbooks.json');

router.get('/', (req, res) => {
  try {
    const data = fs.readFileSync(runbooksPath, 'utf-8');
    res.json(JSON.parse(data));
  } catch (err) {
    res.status(500).json({ error: 'Failed to load runbooks', details: err.message });
  }
});

module.exports = router;
