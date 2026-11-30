const MonthlyScore = require('../models/MonthlyScore');
const MeetupAttendance = require('../models/MeetupAttendance');
const User = require('../models/User');
const notificationService = require('./notification.service');
const { formatDateIST } = require('./points.service');

// ═══════════════════════════════════════════
// MEETUP BADGES (kitni meetups me physically aaye)
// ═══════════════════════════════════════════
const MEETUP_BADGES = [
  { count: 1, code: 'FIRST_MEETUP', title: 'First Meetup', emoji: '🎟️' },
  { count: 3, code: 'MEETUP_REGULAR', title: 'Meetup Regular', emoji: '🤝' },
  { count: 5, code: 'MEETUP_HERO', title: 'Meetup Hero', emoji: '🦸' },
  { count: 10, code: 'MEETUP_LEGEND', title: 'Meetup Legend', emoji: '🏆' },
];

// Member ke monthly score me meetup points add (+) ya minus (-) karo
const addMeetupScore = async (memberId, delta, when = new Date()) => {
  if (!delta) return;
  const month = formatDateIST(when).substring(0, 7);
  let score = await MonthlyScore.findOne({ member_id: memberId, month });
  if (!score) {
    score = await MonthlyScore.create({
      member_id: memberId,
      month,
      total_points: 0,
      regular_points: 0,
      special_points: 0,
      meetup_points: 0,
      manual_adjustments: 0,
    });
  }
  score.total_points = Math.max(0, (score.total_points || 0) + delta);
  score.meetup_points = Math.max(0, (score.meetup_points || 0) + delta);
  await score.save();
};

// Attendance ke baad naye badges check karo (kabhi error nahi fenkta)
const checkMeetupBadges = async (memberId) => {
  try {
    const count = await MeetupAttendance.countDocuments({
      member_id: memberId,
      attendance_status: 'PRESENT',
    });
    const user = await User.findById(memberId).select('telegram_id meetup_badges');
    if (!user) return [];

    const have = new Set((user.meetup_badges || []).map((b) => b.code));
    const earned = MEETUP_BADGES.filter((b) => count >= b.count && !have.has(b.code));
    if (!earned.length) return [];

    await User.updateOne(
      { _id: memberId },
      {
        $push: {
          meetup_badges: {
            $each: earned.map((b) => ({
              code: b.code,
              title: b.title,
              emoji: b.emoji,
              meetup_count: b.count,
              earned_at: new Date(),
            })),
          },
        },
      }
    );

    for (const b of earned) {
      await notificationService.sendNotification({
        memberId,
        telegramId: user.telegram_id,
        type: 'SYSTEM',
        title: `${b.emoji} New Badge: ${b.title}`,
        message:
          `${b.emoji} *New Badge Unlocked!*\n\n*${b.title}*\n` +
          `You have attended ${b.count} XFC meetup${b.count > 1 ? 's' : ''}. Keep showing up! 🧡`,
        data: { badge: b.code },
      });
    }
    return earned;
  } catch (error) {
    console.error('checkMeetupBadges error:', error.message);
    return [];
  }
};

module.exports = { MEETUP_BADGES, addMeetupScore, checkMeetupBadges };
