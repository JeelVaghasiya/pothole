import { supabase, isSupabaseConfigured, getOrCreateDeviceId } from '../lib/supabase';
import { offsetCoordinate } from '../lib/geo';

const STORAGE_KEYS = {
  potholes: 'roadkavach_potholes_v2',
  accidents: 'roadkavach_accidents_v2',
  contactsByUser: 'roadkavach_emergency_contacts_v3',
  settings: 'roadkavach_system_settings_v2',
  session: 'roadkavach_user_session_v3',
  users: 'roadkavach_users_v3',
  shieldLinks: 'roadkavach_shield_links_v2',
};

export const ADMIN_EMAIL = (import.meta.env.VITE_ADMIN_EMAIL || 'admin@roadkavach.in').trim().toLowerCase();
const ADMIN_PASSWORD = (import.meta.env.VITE_ADMIN_PASSWORD || 'RoadKavachAdmin@2026').trim();

export const DEFAULT_COORDS = { lat: 23.0225, lng: 72.5714 };

export const DEFAULT_SETTINGS = {
  default_warning_radius_m: 280,
  critical_alert_radius_m: 100,
  default_speed_limit_kmh: 25,
  accident_g_threshold: 3.2,
  enable_voice_alerts: true,
};

export const EMPTY_CONTACT = {
  driver_name: '',
  primary_name: '',
  primary_phone: '',
  primary_relation: 'Family',
  primary_email: '',
  secondary_name: '',
  secondary_phone: '',
  auto_sos_countdown_sec: 15,
  impact_threshold_g: 3.2,
};

export const DEFAULT_CONTACT = EMPTY_CONTACT;

function createSeedPotholes(centerLat = DEFAULT_COORDS.lat, centerLng = DEFAULT_COORDS.lng) {
  const templates = [
    {
      title: 'Deep Asphalt Crater — Ashram Rd',
      road_name: 'Ashram Road (Northbound)',
      bearing: 18,
      dist: 85,
      severity: 'critical',
      status: 'active',
      recommended_speed_kmh: 15,
      depth_cm: 14.5,
      diameter_cm: 92,
      lane_info: 'Left & Center Lane',
      warning_radius_m: 320,
      source_type: 'driver_complaint',
      reporter_name: 'Aarav Patel',
      description: 'Severe sunken crater inside 100m urban junction causing sudden braking.',
    },
    {
      title: 'Utility Trench Collapse',
      road_name: 'CG Road Junction',
      bearing: 42,
      dist: 260,
      severity: 'severe',
      status: 'verified',
      recommended_speed_kmh: 20,
      depth_cm: 10.0,
      diameter_cm: 68,
      lane_info: 'Right Lane',
      warning_radius_m: 280,
      source_type: 'driver_complaint',
      reporter_name: 'Rohan Mehta',
      description: 'Unpatched stormwater trench depression across right turning lane.',
    },
    {
      title: 'Clustered Surface Breakup',
      road_name: 'Riverfront West Promenade',
      bearing: 110,
      dist: 210,
      severity: 'moderate',
      status: 'active',
      recommended_speed_kmh: 30,
      depth_cm: 6.5,
      diameter_cm: 48,
      lane_info: 'Center Lane',
      warning_radius_m: 240,
      source_type: 'admin_entry',
      reporter_name: 'Civic Inspection',
      description: 'Multiple shallow potholes in a 12-meter stretch.',
    },
    {
      title: 'Bridge Expansion Joint Gap',
      road_name: 'Ellisbridge Approach',
      bearing: 235,
      dist: 410,
      severity: 'severe',
      status: 'repair_scheduled',
      recommended_speed_kmh: 20,
      depth_cm: 9.2,
      diameter_cm: 55,
      lane_info: 'All Lanes',
      warning_radius_m: 300,
      source_type: 'driver_complaint',
      reporter_name: 'Sneha Shah',
      description: 'Exposed steel joint and broken concrete lip before bridge deck.',
    },
    {
      title: 'Minor Edge Erosion',
      road_name: 'Navrangpura Cross Rd',
      bearing: 305,
      dist: 290,
      severity: 'low',
      status: 'resolved',
      recommended_speed_kmh: 40,
      depth_cm: 3.0,
      diameter_cm: 28,
      lane_info: 'Shoulder',
      warning_radius_m: 180,
      source_type: 'driver_complaint',
      reporter_name: 'Kiran Verma',
      description: 'Cold-mix patch completed by road maintenance crew.',
    },
  ];

  const now = new Date().toISOString();
  return templates.map((tpl, idx) => {
    const coords = offsetCoordinate(centerLat, centerLng, tpl.dist, tpl.bearing);
    return {
      id: `seed-${idx + 1}-${Math.round(centerLat * 1000)}`,
      title: tpl.title,
      road_name: tpl.road_name,
      latitude: coords.lat,
      longitude: coords.lng,
      severity: tpl.severity,
      status: tpl.status,
      recommended_speed_kmh: tpl.recommended_speed_kmh,
      depth_cm: tpl.depth_cm,
      diameter_cm: tpl.diameter_cm,
      lane_info: tpl.lane_info,
      warning_radius_m: tpl.warning_radius_m,
      source_type: tpl.source_type,
      reporter_name: tpl.reporter_name,
      reporter_phone: '',
      description: tpl.description,
      photo_url: '',
      reported_by: tpl.source_type === 'driver_complaint' ? 'driver' : 'admin',
      hit_count: idx === 0 ? 14 : idx === 1 ? 8 : 3,
      created_at: now,
      updated_at: now,
    };
  });
}

function readLocal(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeLocal(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent('roadkavach-storage-sync', { detail: { key } }));
  } catch {
    // Ignore storage quota errors
  }
}

function ensureLocalPotholesInitialized() {
  const existing = readLocal(STORAGE_KEYS.potholes, null);
  if (Array.isArray(existing) && existing.length > 0) return existing;
  const seeded = createSeedPotholes(DEFAULT_COORDS.lat, DEFAULT_COORDS.lng);
  writeLocal(STORAGE_KEYS.potholes, seeded);
  return seeded;
}

export function generateVerificationCode() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

async function hashPassword(email, password) {
  const input = `roadkavach:${email.trim().toLowerCase()}:${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const buf = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return btoa(unescape(encodeURIComponent(input)));
}

function stripSensitive(user) {
  if (!user) return null;
  const { password_hash, ...safe } = user;
  return safe;
}

// ---------------- SINGLE UNIFIED AUTH & ADMIN ROLE MANAGEMENT ----------------

export function getSavedUserSession() {
  return readLocal(STORAGE_KEYS.session, null);
}

export async function registerRegularUser({
  account_type = 'driver',
  full_name,
  email,
  phone = '',
  password,
  vehicle_info = '',
  blood_group = '',
  service_type = '',
  station_name = '',
  sos_contact_name = '',
  sos_contact_phone = '',
  sos_relation = 'Family',
  location_sharing_enabled = true,
  sms_permission_enabled = true,
}) {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Enter a valid email address.');
  }
  if (!password || password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }
  if (cleanEmail === ADMIN_EMAIL) {
    throw new Error('This email is reserved for the system administrator. Use Sign In instead.');
  }

  const isEsv = account_type === 'esv';
  const cleanPhone = (phone || '').trim();
  const cleanName = (full_name || '').trim() || cleanEmail.split('@')[0];
  const cleanService = (service_type || '').trim();
  const cleanStation = (station_name || '').trim() || cleanService;
  const passwordHash = await hashPassword(cleanEmail, password);

  const profileRow = {
    account_key: cleanEmail,
    role: isEsv ? 'emergency_services' : 'driver',
    full_name: cleanName,
    email: cleanEmail,
    phone: cleanPhone,
    vehicle_info: (vehicle_info || '').trim(),
    blood_group: isEsv ? '' : (blood_group || '').trim(),
    station_name: isEsv ? cleanStation : '',
    service_type: isEsv ? cleanService : '',
    location_sharing_enabled: Boolean(location_sharing_enabled),
    sms_permission_enabled: Boolean(sms_permission_enabled),
    password_hash: passwordHash,
  };

  let createdSession = null;

  if (isSupabaseConfigured && supabase) {
    const { data: existing, error: checkErr } = await supabase
      .from('user_profiles')
      .select('account_key')
      .eq('account_key', cleanEmail)
      .maybeSingle();

    if (checkErr) throw checkErr;
    if (existing) {
      throw new Error('An account with this email already exists. Please sign in.');
    }

    const { data, error } = await supabase
      .from('user_profiles')
      .insert([profileRow])
      .select()
      .single();

    if (error) throw error;
    createdSession = { ...stripSensitive(data), signed_in_at: new Date().toISOString() };
  } else {
    const localUsers = readLocal(STORAGE_KEYS.users, []);
    if (localUsers.some((u) => u.account_key === cleanEmail)) {
      throw new Error('An account with this email already exists. Please sign in.');
    }
    const created = {
      id: `usr-${Date.now()}`,
      ...profileRow,
      created_at: new Date().toISOString(),
    };
    writeLocal(STORAGE_KEYS.users, [created, ...localUsers]);
    createdSession = { ...stripSensitive(created), signed_in_at: new Date().toISOString() };
  }

  // Persist the user's real SOS emergency contact scoped to their account
  if (!isEsv && ((sos_contact_name || '').trim() || (sos_contact_phone || '').trim())) {
    await saveEmergencyContact(
      {
        driver_name: cleanName,
        primary_name: (sos_contact_name || '').trim(),
        primary_phone: (sos_contact_phone || '').trim(),
        primary_relation: (sos_relation || '').trim() || 'Family',
      },
      cleanEmail
    );
  }

  writeLocal(STORAGE_KEYS.session, createdSession);
  return createdSession;
}

export async function loginUnified({ email, password }) {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail || !password) {
    throw new Error('Enter both email and password.');
  }

  // 1. Single Admin login check
  if (cleanEmail === ADMIN_EMAIL) {
    if (password !== ADMIN_PASSWORD) {
      throw new Error('Incorrect administrator password.');
    }
    const adminSession = {
      id: 'super-admin',
      account_key: ADMIN_EMAIL,
      role: 'gov_admin',
      is_super_admin: true,
      full_name: 'Government Admin',
      email: ADMIN_EMAIL,
      phone: '',
      location_sharing_enabled: true,
      sms_permission_enabled: true,
      signed_in_at: new Date().toISOString(),
    };
    writeLocal(STORAGE_KEYS.session, adminSession);
    return adminSession;
  }

  // 2. Regular user lookup (inherits whatever role Admin assigned)
  const passwordHash = await hashPassword(cleanEmail, password);

  if (isSupabaseConfigured && supabase) {
    const { data: user, error } = await supabase
      .from('user_profiles')
      .select('*')
      .eq('account_key', cleanEmail)
      .maybeSingle();

    if (error) throw error;
    if (!user) {
      throw new Error('No account found for this email. Create an account first.');
    }
    if (user.password_hash && user.password_hash !== passwordHash) {
      throw new Error('Incorrect password.');
    }
    const safeSession = { ...stripSensitive(user), signed_in_at: new Date().toISOString() };
    writeLocal(STORAGE_KEYS.session, safeSession);
    return safeSession;
  }

  const localUsers = readLocal(STORAGE_KEYS.users, []);
  const user = localUsers.find((u) => u.account_key === cleanEmail);
  if (!user) {
    throw new Error('No account found for this email. Create an account first.');
  }
  if (user.password_hash && user.password_hash !== passwordHash) {
    throw new Error('Incorrect password.');
  }
  const safeSession = { ...stripSensitive(user), signed_in_at: new Date().toISOString() };
  writeLocal(STORAGE_KEYS.session, safeSession);
  return safeSession;
}

export async function refreshCurrentUserSession() {
  const current = getSavedUserSession();
  if (!current || current.is_super_admin || !current.account_key) return current;

  if (isSupabaseConfigured && supabase) {
    try {
      const { data } = await supabase
        .from('user_profiles')
        .select('*')
        .eq('account_key', current.account_key)
        .maybeSingle();
      if (data) {
        const merged = { ...current, ...stripSensitive(data) };
        writeLocal(STORAGE_KEYS.session, merged);
        return merged;
      }
    } catch {
      return current;
    }
  } else {
    const localUsers = readLocal(STORAGE_KEYS.users, []);
    const found = localUsers.find((u) => u.account_key === current.account_key);
    if (found) {
      const merged = { ...current, ...stripSensitive(found) };
      writeLocal(STORAGE_KEYS.session, merged);
      return merged;
    }
  }
  return current;
}

export async function fetchAllUsers() {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('user_profiles')
      .select('id, account_key, role, full_name, email, phone, vehicle_info, blood_group, station_name, service_type, created_at, updated_at')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  }
  return readLocal(STORAGE_KEYS.users, []).map(stripSensitive);
}

export async function updateUserRoleByAdmin(accountKey, nextRole, extraFields = {}) {
  const allowed = ['driver', 'gov_admin', 'emergency_services'];
  if (!allowed.includes(nextRole)) {
    throw new Error('Invalid role selection.');
  }

  const updates = {
    role: nextRole,
    ...(extraFields.station_name !== undefined ? { station_name: extraFields.station_name } : {}),
  };

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('user_profiles')
      .update(updates)
      .eq('account_key', accountKey)
      .select('id, account_key, role, full_name, email, phone, vehicle_info, blood_group, station_name, service_type, created_at, updated_at')
      .single();
    if (error) throw error;
    return data;
  }

  const localUsers = readLocal(STORAGE_KEYS.users, []);
  let updated = null;
  const nextUsers = localUsers.map((u) => {
    if (u.account_key === accountKey) {
      updated = { ...u, ...updates, updated_at: new Date().toISOString() };
      return updated;
    }
    return u;
  });
  writeLocal(STORAGE_KEYS.users, nextUsers);
  return stripSensitive(updated);
}

export async function updateCurrentUserProfile(updates) {
  const current = getSavedUserSession() || {};
  const merged = { ...current, ...updates, updated_at: new Date().toISOString() };

  if (isSupabaseConfigured && supabase && merged.account_key && !merged.is_super_admin) {
    const { error } = await supabase
      .from('user_profiles')
      .update({
        full_name: merged.full_name || 'Driver',
        phone: merged.phone || '',
        vehicle_info: merged.vehicle_info || '',
        blood_group: merged.blood_group || '',
        station_name: merged.station_name || '',
        location_sharing_enabled: Boolean(merged.location_sharing_enabled),
        sms_permission_enabled: Boolean(merged.sms_permission_enabled),
      })
      .eq('account_key', merged.account_key);
    if (error) throw error;
  } else if (!merged.is_super_admin && merged.account_key) {
    const localUsers = readLocal(STORAGE_KEYS.users, []);
    writeLocal(
      STORAGE_KEYS.users,
      localUsers.map((u) => (u.account_key === merged.account_key ? { ...u, ...updates } : u))
    );
  }

  writeLocal(STORAGE_KEYS.session, merged);
  return merged;
}

export function signOutUserSession() {
  localStorage.removeItem(STORAGE_KEYS.session);
  window.dispatchEvent(new CustomEvent('roadkavach-storage-sync', { detail: { key: STORAGE_KEYS.session } }));
}

// ---------------- POTHOLES & COMPLAINTS API ----------------

export async function fetchPotholes() {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('potholes')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  }
  return ensureLocalPotholesInitialized();
}

export async function createPothole(payload) {
  const cleanPayload = {
    title: payload.title.trim(),
    road_name: (payload.road_name || 'Unnamed Road').trim(),
    latitude: Number(payload.latitude),
    longitude: Number(payload.longitude),
    severity: payload.severity || 'moderate',
    status: payload.status || 'active',
    recommended_speed_kmh: Number(payload.recommended_speed_kmh) || 25,
    depth_cm: Number(payload.depth_cm) || 6.0,
    diameter_cm: Number(payload.diameter_cm) || 40.0,
    lane_info: payload.lane_info || 'Center Lane',
    warning_radius_m: Number(payload.warning_radius_m) || 250,
    description: payload.description || '',
    photo_url: payload.photo_url || '',
    reported_by: payload.reported_by || 'admin',
    source_type: payload.source_type || 'admin_entry',
    reporter_name: payload.reporter_name || '',
    reporter_phone: payload.reporter_phone || '',
  };

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.from('potholes').insert([cleanPayload]).select().single();
    if (error) throw error;
    return data;
  }

  const now = new Date().toISOString();
  const record = {
    id:
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `ph-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    hit_count: 0,
    ...cleanPayload,
    created_at: now,
    updated_at: now,
  };
  const current = ensureLocalPotholesInitialized();
  const next = [record, ...current];
  writeLocal(STORAGE_KEYS.potholes, next);
  return record;
}

export async function updatePothole(id, updates) {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.from('potholes').update(updates).eq('id', id).select().single();
    if (error) throw error;
    return data;
  }

  const current = ensureLocalPotholesInitialized();
  const now = new Date().toISOString();
  let updatedRecord = null;
  const next = current.map((item) => {
    if (item.id === id) {
      updatedRecord = { ...item, ...updates, updated_at: now };
      return updatedRecord;
    }
    return item;
  });
  writeLocal(STORAGE_KEYS.potholes, next);
  return updatedRecord;
}

export async function deletePothole(id) {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('potholes').delete().eq('id', id);
    if (error) throw error;
    return true;
  }
  const current = ensureLocalPotholesInitialized();
  writeLocal(
    STORAGE_KEYS.potholes,
    current.filter((item) => item.id !== id)
  );
  return true;
}

export async function seedPotholesAroundLocation(lat, lng) {
  const newSeeds = createSeedPotholes(lat, lng).map((p, idx) => ({
    ...p,
    id: `local-${Date.now()}-${idx}`,
    title: `${p.title.split('—')[0].trim()} (Zone #${idx + 1})`,
  }));

  if (isSupabaseConfigured && supabase) {
    const insertRows = newSeeds.map(({ id, created_at, updated_at, hit_count, ...rest }) => rest);
    const { data, error } = await supabase.from('potholes').insert(insertRows).select();
    if (error) throw error;
    return data;
  }

  const current = ensureLocalPotholesInitialized();
  const next = [...newSeeds, ...current];
  writeLocal(STORAGE_KEYS.potholes, next);
  return newSeeds;
}

// ---------------- ACCIDENT / SOS / VERIFICATION CODE API ----------------

export async function fetchAccidents() {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('accident_events')
      .select('*')
      .order('triggered_at', { ascending: false });
    if (error) throw error;
    return data || [];
  }
  return readLocal(STORAGE_KEYS.accidents, []);
}

export async function fetchAccidentById(id) {
  const cleanId = String(id || '').trim();
  if (!cleanId) return null;

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('accident_events')
      .select('*')
      .eq('id', cleanId)
      .maybeSingle();
    if (!error && data) return data;
  }

  const local = readLocal(STORAGE_KEYS.accidents, []);
  return local.find((ev) => String(ev.id) === cleanId) || null;
}

export async function reportAccident(payload) {
  const verificationCode = payload.verification_code || generateVerificationCode();
  const recordPayload = {
    latitude: Number(payload.latitude),
    longitude: Number(payload.longitude),
    impact_g_force: Number(payload.impact_g_force || 0),
    speed_before_kmh: Number(payload.speed_before_kmh || 0),
    detection_source: payload.detection_source || 'accelerometer',
    status: payload.status || 'active_sos',
    emergency_contact_name: payload.emergency_contact_name || 'Emergency Contact',
    emergency_contact_phone: payload.emergency_contact_phone || '112',
    emergency_contact_email: payload.emergency_contact_email || '',
    driver_name: payload.driver_name || 'RoadKavach Driver',
    dispatch_notes: payload.dispatch_notes || '',
    verification_code: verificationCode,
    shield_verified: Boolean(payload.shield_verified),
    emergency_requested: payload.emergency_requested ?? true,
    assigned_unit: payload.assigned_unit || '',
  };

  let savedRecord = null;

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.from('accident_events').insert([recordPayload]).select().single();
    if (error) throw error;
    savedRecord = data;
  } else {
    const now = new Date().toISOString();
    savedRecord = {
      id:
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `acc-${Date.now()}`,
      ...recordPayload,
      shield_verified_at: null,
      triggered_at: now,
      updated_at: now,
    };
    const current = readLocal(STORAGE_KEYS.accidents, []);
    writeLocal(STORAGE_KEYS.accidents, [savedRecord, ...current]);
  }

  const webhookUrl = import.meta.env.VITE_SOS_WEBHOOK_URL?.trim();
  const origin =
    typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
  const trackingUrl = origin ? `${origin}/track/${savedRecord.id}` : '';
  if (webhookUrl) {
    try {
      await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'ROADKAVACH_ACCIDENT_SOS',
          ...savedRecord,
          tracking_url: trackingUrl,
          alert_text: `Looks like ${savedRecord.driver_name || 'Driver'} has probably been in a crash. You can track them here: ${trackingUrl}`,
          google_maps_url: `https://maps.google.com/?q=${savedRecord.latitude},${savedRecord.longitude}`,
        }),
      });
    } catch {
      // Ignore unreachable webhook
    }
  }

  return savedRecord;
}

export async function updateAccidentStatus(id, updates) {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('accident_events')
      .update(updates)
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const current = readLocal(STORAGE_KEYS.accidents, []);
  const now = new Date().toISOString();
  let updated = null;
  const next = current.map((ev) => {
    if (ev.id === id) {
      updated = { ...ev, ...updates, updated_at: now };
      return updated;
    }
    return ev;
  });
  writeLocal(STORAGE_KEYS.accidents, next);
  return updated;
}

export async function verifyShieldIncidentCode(code, customCoords = null) {
  const cleanCode = String(code || '').trim();
  if (!cleanCode) throw new Error('Enter the verification code received on your emergency contact alert.');

  const events = await fetchAccidents();
  const match = events.find(
    (ev) =>
      String(ev.verification_code).trim() === cleanCode &&
      ev.status !== 'resolved' &&
      ev.status !== 'false_alarm'
  );

  if (!match) {
    throw new Error('Invalid or expired verification code. Check active incident code and try again.');
  }

  const updates = {
    shield_verified: true,
    shield_verified_at: new Date().toISOString(),
    emergency_requested: true,
    status: match.status === 'active_sos' ? 'acknowledged' : match.status,
    ...(customCoords?.lat != null && customCoords?.lng != null
      ? { latitude: Number(customCoords.lat), longitude: Number(customCoords.lng) }
      : {}),
    dispatch_notes: `${match.dispatch_notes ? `${match.dispatch_notes} | ` : ''}Shield code ${cleanCode} verified and shared with Emergency Services.`,
  };

  return updateAccidentStatus(match.id, updates);
}

export async function acceptEmergencyDispatch(accidentId, unitName = 'EMS Rapid Unit 108') {
  const events = await fetchAccidents();
  const target = events.find((e) => e.id === accidentId);
  if (!target) throw new Error('Incident not found.');
  return updateAccidentStatus(accidentId, {
    status: 'dispatched',
    assigned_unit: unitName,
    emergency_requested: true,
    shield_verified: true,
    dispatch_notes: `${target.dispatch_notes ? `${target.dispatch_notes} | ` : ''}Auto-received SOS accepted by ${unitName}. Rescue unit en route.`,
  });
}

export async function verifyEmergencyDispatchPin(accidentId, enteredPin, unitName = 'EMS Rapid Unit 108') {
  const events = await fetchAccidents();
  const target = events.find((e) => e.id === accidentId);
  if (!target) throw new Error('Incident not found.');
  if (String(target.verification_code).trim() !== String(enteredPin || '').trim()) {
    throw new Error('Verification PIN mismatch. Check the 4-digit incident code.');
  }
  return updateAccidentStatus(accidentId, {
    status: 'dispatched',
    assigned_unit: unitName,
    emergency_requested: true,
    dispatch_notes: `${target.dispatch_notes ? `${target.dispatch_notes} | ` : ''}PIN verified by ${unitName}. Rescue unit en route.`,
  });
}

// ---------------- SHIELD MUTUAL LINKS ----------------

export async function fetchIncomingShieldLinks(phone) {
  const targetDigits = String(phone || '').replace(/\D/g, '');
  const norm = targetDigits.length >= 10 ? targetDigits.slice(-10) : targetDigits;
  if (!norm) return [];

  const localAll = readLocal(STORAGE_KEYS.shieldLinks, []);
  const filterMatch = (rows) =>
    (rows || []).filter((l) => {
      const d = String(l.contact_phone || '').replace(/\D/g, '');
      const lNorm = d.length >= 10 ? d.slice(-10) : d;
      return lNorm.length >= 6 && lNorm === norm;
    });

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('shield_links')
        .select('*')
        .order('created_at', { ascending: false });
      if (!error && data) return filterMatch(data);
    } catch {
      // Fallback to local
    }
  }
  return filterMatch(localAll);
}

export async function fetchShieldLinks(accountKey = null) {
  const ownerKey = contactOwnerKey(accountKey);
  const allLocal = readLocal(STORAGE_KEYS.shieldLinks, []);
  const scopedLocal = allLocal.filter((l) => l.owner_device_id === ownerKey);

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('shield_links')
        .select('*')
        .eq('owner_device_id', ownerKey)
        .order('created_at', { ascending: false });
      if (!error && data) return data;
    } catch {
      // Fallback to local
    }
  }
  return scopedLocal;
}

export async function saveShieldLink(link, accountKey = null) {
  const ownerKey = contactOwnerKey(accountKey);
  const payload = {
    owner_device_id: ownerKey,
    owner_name: (link.owner_name || 'Driver').trim(),
    owner_phone: (link.owner_phone || '').trim(),
    contact_name: (link.contact_name || '').trim(),
    contact_phone: (link.contact_phone || '').trim(),
    shared_lat: link.shared_lat != null && link.shared_lat !== '' ? Number(link.shared_lat) : null,
    shared_lng: link.shared_lng != null && link.shared_lng !== '' ? Number(link.shared_lng) : null,
    mutual_confirmed: true,
  };

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.from('shield_links').insert([payload]).select().single();
    if (error) throw error;
    return data;
  }

  const record = {
    id: `sh-${Date.now()}`,
    ...payload,
    created_at: new Date().toISOString(),
  };
  const current = readLocal(STORAGE_KEYS.shieldLinks, []);
  writeLocal(STORAGE_KEYS.shieldLinks, [record, ...current]);
  return record;
}

// ---------------- EMERGENCY CONTACT API ----------------

function contactOwnerKey(accountKey = null) {
  const clean = (accountKey || getSavedUserSession()?.account_key || '').trim().toLowerCase();
  return clean ? `user:${clean}` : getOrCreateDeviceId();
}

export async function getEmergencyContact(accountKey = null) {
  const ownerKey = contactOwnerKey(accountKey);
  const allLocal = readLocal(STORAGE_KEYS.contactsByUser, {});
  const local = allLocal[ownerKey]
    ? { ...EMPTY_CONTACT, ...allLocal[ownerKey] }
    : { ...EMPTY_CONTACT };

  if (isSupabaseConfigured && supabase) {
    try {
      const { data } = await supabase
        .from('emergency_contacts')
        .select('*')
        .eq('device_id', ownerKey)
        .maybeSingle();
      if (data) {
        writeLocal(STORAGE_KEYS.contactsByUser, { ...allLocal, [ownerKey]: data });
        return { ...EMPTY_CONTACT, ...data };
      }
    } catch {
      return local;
    }
  }
  return local;
}

export async function saveEmergencyContact(contact, accountKey = null) {
  const ownerKey = contactOwnerKey(accountKey);
  const merged = { ...EMPTY_CONTACT, ...contact };

  if (isSupabaseConfigured && supabase && (merged.primary_name || merged.primary_phone)) {
    const { error } = await supabase.from('emergency_contacts').upsert(
      {
        device_id: ownerKey,
        driver_name: merged.driver_name || 'Driver',
        primary_name: merged.primary_name || 'Emergency Contact',
        primary_phone: merged.primary_phone || '112',
        primary_relation: merged.primary_relation || 'Family',
        primary_email: merged.primary_email || '',
        secondary_name: merged.secondary_name || '',
        secondary_phone: merged.secondary_phone || '',
        auto_sos_countdown_sec: Number(merged.auto_sos_countdown_sec) || 15,
        impact_threshold_g: Number(merged.impact_threshold_g) || 3.2,
      },
      { onConflict: 'device_id' }
    );
    if (error) throw error;
  }

  const allLocal = readLocal(STORAGE_KEYS.contactsByUser, {});
  writeLocal(STORAGE_KEYS.contactsByUser, { ...allLocal, [ownerKey]: merged });
  return merged;
}

// ---------------- SYSTEM SETTINGS API ----------------

export async function getSystemSettings() {
  const local = readLocal(STORAGE_KEYS.settings, DEFAULT_SETTINGS);
  if (isSupabaseConfigured && supabase) {
    try {
      const { data } = await supabase.from('system_settings').select('*').eq('id', 1).maybeSingle();
      if (data) return { ...DEFAULT_SETTINGS, ...data };
    } catch {
      return local;
    }
  }
  return local;
}

export async function saveSystemSettings(settings) {
  const merged = { ...DEFAULT_SETTINGS, ...settings };
  writeLocal(STORAGE_KEYS.settings, merged);
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('system_settings').upsert({ id: 1, ...merged });
    if (error) throw error;
  }
  return merged;
}

// ---------------- REALTIME SUBSCRIPTIONS & FOREGROUND SYNC ----------------

function createTableSubscription(tableName, storageKey, onChange) {
  if (isSupabaseConfigured && supabase) {
    const channelName = `public:${tableName}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`;
    const channel = supabase
      .channel(channelName)
      .on('postgres_changes', { event: '*', schema: 'public', table: tableName }, () => {
        onChange();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }

  const handleStorage = (e) => {
    if (!e.key || e.key === storageKey) onChange();
  };
  const handleCustom = (e) => {
    if (e.detail?.key === storageKey) onChange();
  };
  window.addEventListener('storage', handleStorage);
  window.addEventListener('roadkavach-storage-sync', handleCustom);
  return () => {
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener('roadkavach-storage-sync', handleCustom);
  };
}

export function subscribeToPotholes(onChange) {
  return createTableSubscription('potholes', STORAGE_KEYS.potholes, onChange);
}

export function subscribeToAccidents(onChange) {
  return createTableSubscription('accident_events', STORAGE_KEYS.accidents, onChange);
}

export function subscribeToUserProfiles(onChange) {
  return createTableSubscription('user_profiles', STORAGE_KEYS.users, onChange);
}

export function subscribeToShieldLinks(onChange) {
  return createTableSubscription('shield_links', STORAGE_KEYS.shieldLinks, onChange);
}

/**
 * Keeps dashboards live across devices when mobile browsers wake from background
 * or recover from temporary WebSocket drops.
 */
export function startBackgroundSync(syncFn, intervalMs = 10000) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};

  const handleResume = () => {
    if (document.visibilityState === 'visible') syncFn();
  };
  const handleOnline = () => syncFn();

  window.addEventListener('focus', handleResume);
  window.addEventListener('online', handleOnline);
  document.addEventListener('visibilitychange', handleResume);

  const timerId = window.setInterval(() => {
    if (document.visibilityState === 'visible') syncFn();
  }, intervalMs);

  return () => {
    window.removeEventListener('focus', handleResume);
    window.removeEventListener('online', handleOnline);
    document.removeEventListener('visibilitychange', handleResume);
    window.clearInterval(timerId);
  };
}
