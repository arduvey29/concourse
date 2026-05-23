const express = require('express');
const router = express.Router();

let _circuitBreaker = null;

function setCircuitBreaker(cb) {
  _circuitBreaker = cb;
}

router.get('/', (req, res) => {
  if (!_circuitBreaker) return res.json([]);
  res.json(_circuitBreaker.getCircuitStates());
});

module.exports = router;
module.exports.setCircuitBreaker = setCircuitBreaker;
