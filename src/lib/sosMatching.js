export const ACTIVE_SOS_STATUSES = ['active_sos', 'acknowledged', 'dispatched', 'on_scene'];

/**
 * Normalizes Indian / international phone numbers to a canonical comparison key
 * (trailing 10 digits when >= 10 digits exist, else stripped digits).
 */
export function normalizePhoneDigits(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function phonesMatch(a, b) {
  const na = normalizePhoneDigits(a);
  const nb = normalizePhoneDigits(b);
  return na.length >= 6 && na === nb;
}

export function emailsMatch(a, b) {
  const ea = String(a || '').trim().toLowerCase();
  const eb = String(b || '').trim().toLowerCase();
  return Boolean(ea && eb && ea === eb);
}

/**
 * Matches active SOS events that belong to the signed-in family member / emergency contact
 * via emergency contact phone, emergency contact email, or incoming mutual Shield links.
 */
export function findFamilySosAlertsForUser({
  accidents = [],
  session = null,
  incomingShieldLinks = [],
  myOwnSosIds = [],
}) {
  if (!session || !Array.isArray(accidents)) return [];

  const ownSet = new Set((myOwnSosIds || []).map(String));
  const userPhone = normalizePhoneDigits(session.phone);
  const userEmail = String(session.email || '').trim().toLowerCase();

  const linkedOwnerNames = new Set(
    (incomingShieldLinks || [])
      .filter((l) => phonesMatch(l.contact_phone, userPhone))
      .map((l) => String(l.owner_name || '').trim().toLowerCase())
      .filter(Boolean)
  );

  return accidents.filter((ev) => {
    if (!ACTIVE_SOS_STATUSES.includes(ev.status)) return false;
    if (ownSet.has(String(ev.id))) return false;

    const phoneHit = userPhone && phonesMatch(ev.emergency_contact_phone, userPhone);
    const emailHit = userEmail && emailsMatch(ev.emergency_contact_email, userEmail);
    const shieldHit =
      ev.driver_name && linkedOwnerNames.has(String(ev.driver_name).trim().toLowerCase());

    return Boolean(phoneHit || emailHit || shieldHit);
  });
}

export function getStatusLabelForFamily(status) {
  switch (status) {
    case 'active_sos':
      return 'Emergency Services Auto-Notified';
    case 'acknowledged':
      return 'Alert Acknowledged';
    case 'dispatched':
      return 'Rescue Unit Dispatched';
    case 'on_scene':
      return 'Responders On Scene';
    case 'resolved':
      return 'Resolved';
    default:
      return 'Emergency Alert Active';
  }
}

export function buildTrackingUrl(incidentId, origin = null) {
  const base =
    origin ||
    (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');
  const cleanId = String(incidentId || '').trim();
  return cleanId ? `${base}/track/${encodeURIComponent(cleanId)}` : base;
}

export function buildCrashAlertMessage({
  driverName = 'RoadKavach Driver',
  incidentId = '',
  origin = null,
}) {
  const cleanName = String(driverName || 'Driver').trim() || 'Driver';
  const url = incidentId ? buildTrackingUrl(incidentId, origin) : `${origin || ''}/track/live`;
  return `Looks like ${cleanName} has probably been in a crash. You can track them here:\n${url}`;
}
