const express = require('express');
const router = express.Router();

// In-memory incident store — replaced by Firestore in later sessions
let incidents = [];

router.get('/', (req, res) => {
  res.json(incidents);
});

module.exports = router;
