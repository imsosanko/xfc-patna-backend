const crypto = require('crypto');

/**
 * Normalizes a URL — for duplicate detection
 * - lowercase
 * - protocol remove (https://, http://)
 * - www remove
 * - trailing slash remove
 * - tracking params remove (utm_*, ref, s, t)
 */
const normalizeUrl = (url) => {
  try {
    let normalized = url.trim().toLowerCase();
    
    // Remove the protocol
    normalized = normalized.replace(/^https?:\/\//, '');
    normalized = normalized.replace(/^www\./, '');
    
    // Remove the trailing slash
    normalized = normalized.replace(/\/$/, '');
    
    // Remove tracking params
    const [base, query] = normalized.split('?');
    if (query) {
      const params = new URLSearchParams(query);
      const trackingParams = [
        'utm_source', 'utm_medium', 'utm_campaign', 
        'utm_content', 'utm_term', 'ref', 's', 't'
      ];
      trackingParams.forEach(p => params.delete(p));
      
      const cleanQuery = params.toString();
      normalized = cleanQuery ? `${base}?${cleanQuery}` : base;
    }
    
    return normalized;
  } catch {
    return url.trim().toLowerCase();
  }
};

/**
 * Creates a SHA-256 hash of the URL
 * This hash is used for the database unique constraint
 */
const getUrlHash = (url) => {
  return crypto
    .createHash('sha256')
    .update(normalizeUrl(url))
    .digest('hex');
};

/**
 * Auto-detects the platform from the URL
 */
const detectPlatform = (url) => {
  const lower = url.toLowerCase();
  
  if (lower.includes('x.com') || lower.includes('twitter.com')) return 'X';
  if (lower.includes('instagram.com')) return 'Instagram';
  if (lower.includes('facebook.com')) return 'Facebook';
  
  // ✅ NEW: Telegram (handles Channel, Group, Profile and Message)
  if (lower.includes('t.me') || lower.includes('telegram.me') || lower.includes('telegram.org')) {
    return 'Telegram';
  }
  
  return 'Other';
};

/**
 * Checks whether the URL is valid
 */
const isValidUrl = (url) => {
  try {
    new URL(url.startsWith('http') ? url : `https://${url}`);
    return true;
  } catch {
    return false;
  }
};

module.exports = { 
  normalizeUrl, 
  getUrlHash, 
  detectPlatform, 
  isValidUrl 
};