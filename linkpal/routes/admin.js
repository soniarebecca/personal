const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireAdmin } = require('../middleware/auth');

router.use(requireAdmin);

router.get('/', (req, res) => {
  const userStats = db.users.getStats();
  const allUsers = db.users.getAll();
  const allPages = db.pages.getAll();
  const globalStats = db.analytics.getGlobalStats(30);

  res.render('admin', {
    title: 'Admin Panel',
    userStats,
    users: allUsers,
    pages: allPages,
    globalStats
  });
});

module.exports = router;
