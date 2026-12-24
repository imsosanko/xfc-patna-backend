const express = require('express');
const router = express.Router();
const { protect } = require('../middlewares/telegramAuth');
const {
  getBadges,
  getProfile,
  createOrUpdateProfile,
  getPointsBreakdown,
  getPointsLedger,
  getDashboard, // ✅ NEW
  getNotificationPreferences,
  updateNotificationPreferences,
} = require('../controllers/member.controller');
const {
  getMyNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  deleteNotification,
} = require('../controllers/notification.controller');
const {
  getActivePopup,
  dismissPopup,
} = require('../controllers/popup.controller');

// ═══════════════════════════════════════════
// PROFILE
// ═══════════════════════════════════════════
router.get('/profile', protect, getProfile);
router.put('/profile', protect, createOrUpdateProfile);

// ═══════════════════════════════════════════
// ✅ NEW: DASHBOARD (month selector + overall)
// ═══════════════════════════════════════════
router.get('/dashboard', protect, getDashboard);

// ═══════════════════════════════════════════
// POINTS
// ═══════════════════════════════════════════
router.get('/points-breakdown', protect, getPointsBreakdown);
router.get('/points-ledger', protect, getPointsLedger);
router.get('/badges', protect, getBadges);

// ═══════════════════════════════════════════
// NOTIFICATION PREFERENCES
// ═══════════════════════════════════════════
router.get('/notification-preferences', protect, getNotificationPreferences);
router.patch('/notification-preferences', protect, updateNotificationPreferences);

// ═══════════════════════════════════════════
// NOTIFICATIONS
// ═══════════════════════════════════════════
router.get('/notifications', protect, getMyNotifications);
router.get('/notifications/unread-count', protect, getUnreadCount);
router.patch('/notifications/read-all', protect, markAllAsRead);
router.patch('/notifications/:id/read', protect, markAsRead);
router.delete('/notifications/:id', protect, deleteNotification);

// ═══════════════════════════════════════════
// POPUP MESSAGES
// ═══════════════════════════════════════════
router.get('/popups/active', protect, getActivePopup);
router.post('/popups/:id/dismiss', protect, dismissPopup);

module.exports = router;