const Meetup = require('../models/Meetup');
const MeetupRSVP = require('../models/MeetupRSVP');
const notificationService = require('./notification.service');

// Registered (INTERESTED) members jinhe Telegram message bhej sakte hain
const getRSVPMembers = async (meetupId) => {
  const rsvps = await MeetupRSVP.find({
    meetup_id: meetupId,
    rsvp_status: 'INTERESTED',
  }).populate('member_id', 'first_name telegram_id notification_preferences status');

  return rsvps.filter(
    (r) =>
      r.member_id &&
      r.member_id.telegram_id &&
      r.member_id.status === 'ACTIVE' &&
      r.member_id.notification_preferences?.meetup_reminders !== false
  );
};

const sendToAll = async (meetup, title, message) => {
  const rsvps = await getRSVPMembers(meetup._id);
  let sent = 0;
  for (const r of rsvps) {
    const res = await notificationService.sendNotification({
      memberId: r.member_id._id,
      telegramId: r.member_id.telegram_id,
      type: 'MEETUP_REMINDER',
      title,
      message: message(r.member_id),
      data: { meetup_id: meetup._id },
    });
    if (res?.success) sent++;
  }
  return sent;
};

// Admin ne Attendance ON kiya
const notifyAttendanceOpen = async (meetup) =>
  sendToAll(meetup, '✅ Attendance is OPEN', (m) =>
    `✅ *Attendance is OPEN!*\n\nHi ${m.first_name}, check-in for *${meetup.title}* has started.\n\n` +
    `📍 ${meetup.venue}\n\nOpen the app → *Meetups* → tap *Check In Now* (you must be at the venue).`
  );

// Admin ne QR ON kiya
const notifyQrOpen = async (meetup) =>
  sendToAll(meetup, '📷 QR Check-in is OPEN', (m) =>
    `📷 *QR Check-in is OPEN!*\n\nHi ${m.first_name}, scan the QR shown by the admin at *${meetup.title}*.\n\n` +
    `Open the app → *Meetups* → tap *Scan QR Code*.`
  );

const formatDeadline = (d) =>
  new Date(d).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

// X / Instagram link deadline se ~2 ghante pehle, jinhone link nahi diya unhe yaad dilao
// (ek deadline par ek hi baar; deadline badli to dobara chalega)
const sendLinksDeadlineReminders = async () => {
  const now = new Date();
  const soon = new Date(now.getTime() + 2 * 60 * 60 * 1000);

  const meetups = await Meetup.find({
    status: { $in: ['PUBLISHED', 'ONGOING', 'COMPLETED'] },
    submission_deadline: { $gt: now, $lte: soon },
  });

  let total = 0;
  for (const meetup of meetups) {
    const sentFor = meetup.links_reminder_sent_for;
    if (sentFor && +new Date(sentFor) === +new Date(meetup.submission_deadline)) continue;

    const rsvps = await getRSVPMembers(meetup._id);
    for (const r of rsvps) {
      const full = await MeetupRSVP.findById(r._id).select('x_status instagram_status');
      const needX = !full || ['NOT_SUBMITTED', 'REJECTED'].includes(full.x_status || 'NOT_SUBMITTED');
      const needIg = !full || ['NOT_SUBMITTED', 'REJECTED'].includes(full.instagram_status || 'NOT_SUBMITTED');
      if (!needX && !needIg) continue;

      const missing = [needX ? 'X' : null, needIg ? 'Instagram' : null].filter(Boolean).join(' + ');
      await notificationService.sendNotification({
        memberId: r.member_id._id,
        telegramId: r.member_id.telegram_id,
        type: 'MEETUP_REMINDER',
        title: '⏰ Links deadline soon',
        message:
          `⏰ *Links deadline is close!*\n\nHi ${r.member_id.first_name}, you have not submitted your ` +
          `*${missing}* link for *${meetup.title}*.\n\nSubmit before *${formatDeadline(meetup.submission_deadline)}* ` +
          `in the app → *Meetups*.`,
        data: { meetup_id: meetup._id },
      });
      total++;
    }

    meetup.links_reminder_sent_for = meetup.submission_deadline;
    await meetup.save();
  }
  return total;
};

module.exports = { notifyAttendanceOpen, notifyQrOpen, sendLinksDeadlineReminders };
