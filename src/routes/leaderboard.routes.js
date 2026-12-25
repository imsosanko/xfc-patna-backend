const express = require('express');
const router = express.Router();
const { protect } = require('../middlewares/telegramAuth');
const { getLeaderboard } = require('../controllers/leaderboard.controller');

/**
 * GET /api/leaderboard
 * Fetch the leaderboard (with month/filter)
 */
router.get('/', protect, getLeaderboard);

module.exports = router;