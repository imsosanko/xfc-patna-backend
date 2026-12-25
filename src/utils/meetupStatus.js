const Meetup = require('../models/Meetup');

// ═══════════════════════════════════════════
// AUTO STATUS SYNC (based on time)
// PUBLISHED -> ONGOING -> COMPLETED
// DRAFT and CANCELLED are never touched
// ═══════════════════════════════════════════
const syncMeetupStatuses = async () => {
  const now = new Date();
  // if there is no end_time, treat it as COMPLETED 3 hours after the start
  const fallbackCutoff = new Date(now.getTime() - 3 * 60 * 60 * 1000);

  // 1) COMPLETED: end time nikal gaya
  await Meetup.updateMany(
    {
      status: { $in: ['PUBLISHED', 'ONGOING'] },
      $or: [
        { end_time: { $ne: null, $lte: now } },
        { end_time: null, date: { $lte: fallbackCutoff } },
      ],
    },
    { $set: { status: 'COMPLETED' } }
  );

  // 2) ONGOING: started and not ended yet
  await Meetup.updateMany(
    {
      status: 'PUBLISHED',
      date: { $lte: now },
      $or: [{ end_time: null }, { end_time: { $gt: now } }],
    },
    { $set: { status: 'ONGOING' } }
  );
};

module.exports = { syncMeetupStatuses };
