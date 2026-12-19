const Activity = require('../models/Activity');
const DailySummary = require('../models/DailySummary');
const MonthlyScore = require('../models/MonthlyScore');
const SpecialSubmission = require('../models/SpecialSubmission');
const SpecialActivity = require('../models/SpecialActivity');
const Meetup = require('../models/Meetup');
const MeetupRSVP = require('../models/MeetupRSVP');
const MeetupAttendance = require('../models/MeetupAttendance');
const AuditLog = require('../models/AuditLog');
const { formatDateIST } = require('./points.service');
const { calculateDailyPoints } = require('../jobs/midnightProcessor');

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const dayOf = (d) => formatDateIST(new Date(d));
const monthOf = (d) => dayOf(d).substring(0, 7);

// Regular points ka rule insaani bhasha me
const explainDay = (total, result) => {
  if (!result.valid) {
    return 'All posts were Instagram. At least 1 X or Facebook post is needed, so 0 pts.';
  }
  if (total === 1) return '1 post = 1 pt';
  if (total === 2) return '2 posts = 2 pts';
  return `${total} posts = 3.33 pts (maximum for a day)`;
};

const platformLabel = (a) =>
  [a.platform, a.activity_type].filter(Boolean).join(' • ') || 'Post';

/**
 * Ek member ka ek mahine ka points ledger.
 * Sab kuch pehle se maujood data se banta hai (koi naya data store nahi).
 * Har entry: time, kya tha, link, kitne points, aur counted hai ya nahi.
 */
const buildPointsLedger = async (memberId, month) => {
  const entries = []; // { date, time, kind, title, link, points, status, note }
  const monthEntries = []; // mahine bhar ke (bonus)
  const push = (e) => entries.push({ link: '', note: '', status: 'COUNTED', points: 0, ...e });

  const score = await MonthlyScore.findOne({ member_id: memberId, month }).lean();
  const todayIST = formatDateIST();

  // ───────────── 1) REGULAR (daily activities) ─────────────
  const activities = await Activity.find({ member_id: memberId, month, status: 'APPROVED' })
    .sort({ submitted_at: 1 })
    .lean();
  const summaries = await DailySummary.find({ member_id: memberId, month }).lean();
  const processedDates = new Set(
    summaries.filter((s) => s.processing_status === 'PROCESSED').map((s) => s.date)
  );

  const byDate = {};
  activities.forEach((a) => {
    (byDate[a.date] = byDate[a.date] || []).push(a);
  });

  Object.entries(byDate).forEach(([date, list]) => {
    const result = calculateDailyPoints(list);
    const processed = processedDates.has(date) || date < todayIST;
    const status = processed ? 'COUNTED' : 'PENDING';
    const lastTime = list[list.length - 1].submitted_at;

    push({
      date,
      time: lastTime,
      kind: 'REGULAR_DAY',
      title: `Daily posts (${list.length})`,
      points: result.valid ? result.points : 0,
      status: result.valid ? status : 'COUNTED',
      note:
        explainDay(list.length, result) +
        (status === 'PENDING' && result.valid ? ' • Added to your score at midnight.' : ''),
    });

    list.forEach((a) => {
      push({
        date,
        time: a.submitted_at,
        kind: 'ACTIVITY',
        title: platformLabel(a),
        link: a.url || '',
        points: null, // din ke total me gina jaata hai
        status,
        note: 'Counted in the day total',
      });
    });
  });

  // ───────────── 2) BONUS (poora mahina) ─────────────
  if (score?.bonus_points > 0) {
    monthEntries.push({
      kind: 'BONUS',
      title: 'Full-month bonus',
      points: round2(score.bonus_points),
      status: 'COUNTED',
      note: 'Posted a valid activity on every day of the month.',
    });
  }

  // ───────────── 3) SPECIAL ACTIVITIES ─────────────
  const submissions = await SpecialSubmission.find({ member_id: memberId }).lean();
  if (submissions.length) {
    const acts = await SpecialActivity.find({
      _id: { $in: submissions.map((s) => s.special_activity_id) },
    })
      .select('title count_toward_leaderboard')
      .lean();
    const actMap = Object.fromEntries(acts.map((a) => [String(a._id), a]));

    submissions.forEach((sub) => {
      const act = actMap[String(sub.special_activity_id)];
      (sub.items || []).forEach((item) => {
        if (item.status !== 'APPROVED' || !(item.points > 0) || !item.reviewed_at) return;
        if (monthOf(item.reviewed_at) !== month) return;
        const counts = act ? act.count_toward_leaderboard !== false : true;
        push({
          date: dayOf(item.reviewed_at),
          time: item.reviewed_at,
          kind: 'SPECIAL',
          title: `Special: ${act?.title || 'Special activity'}`,
          link: item.url || '',
          points: round2(item.points),
          status: counts ? 'COUNTED' : 'NOT_COUNTED',
          note: counts ? 'Approved by admin' : 'This special activity does not count toward the leaderboard',
        });
      });
    });
  }

  // ───────────── 4) MEETUPS ─────────────
  const attendances = await MeetupAttendance.find({
    member_id: memberId,
    attendance_status: 'PRESENT',
  }).lean();
  const rsvps = await MeetupRSVP.find({
    member_id: memberId,
    $or: [{ x_status: 'APPROVED' }, { instagram_status: 'APPROVED' }],
  }).lean();

  const meetupIds = [
    ...new Set([...attendances.map((a) => String(a.meetup_id)), ...rsvps.map((r) => String(r.meetup_id))]),
  ];
  const meetups = meetupIds.length
    ? await Meetup.find({ _id: { $in: meetupIds } }).select('title points attendance_weights').lean()
    : [];
  const meetupMap = Object.fromEntries(meetups.map((m) => [String(m._id), m]));

  const methodLabel = { SELF_GPS: 'GPS check-in', SELF_QR: 'QR check-in', ADMIN_MANUAL: 'Marked by admin' };

  attendances.forEach((a) => {
    const when = a.check_in_at || a.createdAt;
    if (!when || monthOf(when) !== month) return;
    const m = meetupMap[String(a.meetup_id)];
    const credited = a.score_credited === true || a.check_in_method === 'ADMIN_MANUAL';
    push({
      date: dayOf(when),
      time: when,
      kind: 'MEETUP_PHYSICAL',
      title: `${m?.title || 'Meetup'} • Physical attendance`,
      points: round2(a.points_awarded || 0),
      status: credited ? 'COUNTED' : 'NOT_CREDITED',
      note: credited
        ? methodLabel[a.check_in_method] || 'Attendance'
        : 'Attended, but these points are not added to the score yet. Admin can fix this.',
    });
  });

  rsvps.forEach((r) => {
    const m = meetupMap[String(r.meetup_id)];
    if (!m) return;
    const weights = m.attendance_weights || {};
    [
      ['x', 'X post', weights.x_link || 25],
      ['instagram', 'Instagram post', weights.instagram || 25],
    ].forEach(([key, label, pct]) => {
      if (r[`${key}_status`] !== 'APPROVED') return;
      const when = r[`${key}_reviewed_at`];
      if (!when || monthOf(when) !== month) return;
      push({
        date: dayOf(when),
        time: when,
        kind: key === 'x' ? 'MEETUP_X' : 'MEETUP_INSTAGRAM',
        title: `${m.title} • ${label}`,
        link: r[`${key}_link`] || '',
        points: round2((m.points * pct) / 100),
        status: 'COUNTED',
        note: 'Link approved by admin',
      });
    });
  });

  // ───────────── 5) ADMIN KE DIYE POINTS ─────────────
  const adjustLogs = await AuditLog.find({
    action: 'ADJUST_POINTS',
    target_id: String(memberId),
  }).lean();
  adjustLogs.forEach((log) => {
    if (!log.timestamp || monthOf(log.timestamp) !== month) return;
    const amount = Number(log.new_value?.amount) || 0;
    if (!amount) return;
    push({
      date: dayOf(log.timestamp),
      time: log.timestamp,
      kind: 'MANUAL',
      title: amount > 0 ? 'Points added by admin' : 'Points removed by admin',
      points: round2(amount),
      status: 'COUNTED',
      note: log.new_value?.reason || '',
    });
  });

  const bulkLogs = await AuditLog.find({
    action: 'BULK_ADJUST_POINTS',
    'new_value.results.id': { $in: [memberId, String(memberId)] },
  }).lean();
  bulkLogs.forEach((log) => {
    const mine = (log.new_value?.results || []).find((r) => String(r.id) === String(memberId));
    if (!mine || mine.skipped || !(Number(mine.bonus) > 0)) return;
    if (!log.timestamp || monthOf(log.timestamp) !== month) return;
    push({
      date: dayOf(log.timestamp),
      time: log.timestamp,
      kind: 'MANUAL',
      title: 'Bonus from admin',
      points: round2(mine.bonus),
      status: 'COUNTED',
      note: log.new_value?.reason || '',
    });
  });

  // ───────────── Din ke hisaab se jodo ─────────────
  const dayMap = {};
  entries.forEach((e) => {
    (dayMap[e.date] = dayMap[e.date] || []).push(e);
  });

  const isMoney = (e) => e.status === 'COUNTED' && typeof e.points === 'number';
  const days = Object.keys(dayMap)
    .sort((a, b) => (a < b ? 1 : -1)) // naya din pehle
    .map((date) => {
      // Din ka saar (REGULAR_DAY) sabse upar, baaki time ke kram me
      const list = dayMap[date].sort((a, b) => {
        const ra = a.kind === 'REGULAR_DAY' ? 0 : 1;
        const rb = b.kind === 'REGULAR_DAY' ? 0 : 1;
        return ra - rb || new Date(a.time) - new Date(b.time);
      });
      const total = round2(list.filter(isMoney).reduce((s, e) => s + e.points, 0));
      const pending = round2(
        list.filter((e) => e.status === 'PENDING' && typeof e.points === 'number').reduce((s, e) => s + e.points, 0)
      );
      return { date, total, pending, entries: list };
    });

  // Pending wale din ke points (REGULAR_DAY) PENDING status me hain, unhe alag se dikhao
  const dayPendingTotal = round2(days.reduce((s, d) => s + d.pending, 0));

  const sumKind = (kinds) =>
    round2(entries.filter((e) => isMoney(e) && kinds.includes(e.kind)).reduce((s, e) => s + e.points, 0));
  const bonus = round2(monthEntries.reduce((s, e) => s + e.points, 0));

  const breakdown = {
    regular: sumKind(['REGULAR_DAY']),
    bonus,
    special: sumKind(['SPECIAL']),
    meetup: sumKind(['MEETUP_PHYSICAL', 'MEETUP_X', 'MEETUP_INSTAGRAM']),
    manual: sumKind(['MANUAL']),
  };
  const ledgerTotal = round2(
    breakdown.regular + breakdown.bonus + breakdown.special + breakdown.meetup + breakdown.manual
  );

  return {
    month,
    score_total: round2(score?.total_points || 0),
    ledger_total: ledgerTotal,
    difference: round2((score?.total_points || 0) - ledgerTotal),
    pending_points: dayPendingTotal,
    breakdown,
    month_entries: monthEntries,
    days,
  };
};

module.exports = { buildPointsLedger };
