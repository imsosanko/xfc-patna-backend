const crypto = require('crypto');

// ═══════════════════════════════════════════
// ROTATING QR TOKEN
// The token changes every 30 seconds, so a photo of the QR
// becomes useless shortly after it is shared with someone.
// ═══════════════════════════════════════════
const STEP_SECONDS = 30;
const TOKEN_LENGTH = 10;
const ACCEPTED_WINDOWS_BACK = 2; // current + previous 2 (~90 sec)

const secretFor = (meetupId) =>
  `${process.env.JWT_SECRET || 'xfc-qr-fallback'}:qr:${meetupId}`;

const windowIndex = (now = Date.now()) => Math.floor(now / 1000 / STEP_SECONDS);

const tokenForWindow = (meetupId, w) =>
  crypto
    .createHmac('sha256', secretFor(meetupId))
    .update(String(w))
    .digest('hex')
    .slice(0, TOKEN_LENGTH);

const generateToken = (meetupId, now = Date.now()) =>
  tokenForWindow(String(meetupId), windowIndex(now));

const verifyToken = (meetupId, token, now = Date.now()) => {
  const given = String(token || '').toLowerCase();
  if (given.length !== TOKEN_LENGTH) return false;
  const w = windowIndex(now);
  for (let i = 0; i <= ACCEPTED_WINDOWS_BACK; i++) {
    const expected = tokenForWindow(String(meetupId), w - i);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(given))) return true;
  }
  return false;
};

const secondsLeft = (now = Date.now()) =>
  STEP_SECONDS - (Math.floor(now / 1000) % STEP_SECONDS);

const buildPayload = (meetupId, now = Date.now()) =>
  `XFC1|${meetupId}|${generateToken(meetupId, now)}`;

module.exports = { STEP_SECONDS, TOKEN_LENGTH, generateToken, verifyToken, secondsLeft, buildPayload };
