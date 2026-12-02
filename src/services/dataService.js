import { supabase, isSupabaseConfigured, getOrCreateDeviceId } from '../lib/supabase';
import { offsetCoordinate } from '../lib/geo';

const STORAGE_KEYS = {
  potholes: 'roadpulse_potholes_v1',
  accidents: 'roadpulse_accidents_v1',
  contact: 'roadpulse_emergency_contact_v1',
  settings: 'roadpulse_system_settings_v1',
};

export const DEFAULT_COORDS = { lat: 23.0225, lng: 72.5714 }; // Ahmedabad / customizable via GPS

export const DEFAULT_SETTINGS = {
  default_warning_radius_m: 280,
  critical_alert_radius_m: 90,
  default_speed_limit_kmh: 25,
  accident_g_threshold: 3.2,
  enable_voice_alerts: true,
};

export const DEFAULT_CONTACT = {
  driver_name: 'Alex Driver',
  primary_name: 'Emergency Contact',
  primary_phone: '+91 98765 43210',
  primary_relation: 'Family',
  primary_email: '',
  secondary_name: '',
  secondary_phone: '',
  auto_sos_countdown_sec: 15,
  impact_threshold_g: 3.2,
};

function createSeedPotholes(centerLat = DEFAULT_COORDS.lat, centerLng = DEFAULT_COORDS.lng) {
  const templates = [
    {
      title: 'Deep Asphalt Crater — Ashram Rd',
      road_name: 'Ashram Road (Northbound)',
      bearing: 18,
      dist: 170,
      severity: 'critical',
      status: 'active',
      recommended_speed_kmh: 15,
      depth_cm: 14.5,
      diameter_cm: 92,
      lane_info: 'Left & Center Lane',
      warning_radius_m: 320,
      description: 'Severe sunken crater causing sudden braking. Sharp edge on outer lane.',
    },
    {
      title: 'Utility Trench Collapse',
      road_name: 'CG Road Junction',
      bearing: 42,
      dist: 360,
      severity: 'severe',
      status: 'verified',
      recommended_speed_kmh: 20,
      depth_cm: 10.0,
      diameter_cm: 68,
      lane_info: 'Right Lane',
      warning_radius_m: 280,
      description: 'Unpatched stormwater trench depression across right turning lane.',
    },
    {
      title: 'Clustered Surface Breakup',
      road_name: 'Riverfront West Promenade',
      bearing: 110,
      dist: 240,
      severity: 'moderate',
      status: 'active',
      recommended_speed_kmh: 30,
      depth_cm: 6.5,
      diameter_cm: 48,
      lane_info: 'Center Lane',
      warning_radius_m: 240,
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
      description: tpl.description,
      photo_url: '',
      reported_by: 'admin',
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
    window.dispatchEvent(new CustomEvent('roadpulse-storage-sync', { detail: { key } }));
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

// ---------------- POTHOLES API ----------------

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

// ---------------- ACCIDENT / SOS API ----------------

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

export async function reportAccident(payload) {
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
    driver_name: payload.driver_name || 'RoadPulse Driver',
    dispatch_notes: payload.dispatch_notes || '',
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
      triggered_at: now,
      updated_at: now,
    };
    const current = readLocal(STORAGE_KEYS.accidents, []);
    writeLocal(STORAGE_KEYS.accidents, [savedRecord, ...current]);
  }

  // Optional webhook dispatch if configured via Vite env
  const webhookUrl = import.meta.env.VITE_SOS_WEBHOOK_URL?.trim();
  if (webhookUrl) {
    try {
      await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'ROADPULSE_ACCIDENT_SOS',
          ...savedRecord,
          google_maps_url: `https://maps.google.com/?q=${savedRecord.latitude},${savedRecord.longitude}`,
        }),
      });
    } catch {
      // Do not fail SOS logging if webhook endpoint is unreachable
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

// ---------------- EMERGENCY CONTACT API ----------------

export async function getEmergencyContact() {
  const local = readLocal(STORAGE_KEYS.contact, DEFAULT_CONTACT);
  if (isSupabaseConfigured && supabase) {
    try {
      const deviceId = getOrCreateDeviceId();
      const { data } = await supabase
        .from('emergency_contacts')
        .select('*')
        .eq('device_id', deviceId)
        .maybeSingle();
      if (data) {
        writeLocal(STORAGE_KEYS.contact, data);
        return data;
      }
    } catch {
      return local;
    }
  }
  return local;
}

export async function saveEmergencyContact(contact) {
  const merged = { ...DEFAULT_CONTACT, ...contact };
  writeLocal(STORAGE_KEYS.contact, merged);

  if (isSupabaseConfigured && supabase) {
    const deviceId = getOrCreateDeviceId();
    const { error } = await supabase.from('emergency_contacts').upsert(
      {
        device_id: deviceId,
        driver_name: merged.driver_name,
        primary_name: merged.primary_name,
        primary_phone: merged.primary_phone,
        primary_relation: merged.primary_relation,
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

// ---------------- REALTIME SUBSCRIPTIONS ----------------

export function subscribeToPotholes(onChange) {
  if (isSupabaseConfigured && supabase) {
    const channel = supabase
      .channel('public:potholes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'potholes' }, () => {
        onChange();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }

  const handleStorage = (e) => {
    if (!e.key || e.key === STORAGE_KEYS.potholes) onChange();
  };
  const handleCustom = (e) => {
    if (e.detail?.key === STORAGE_KEYS.potholes) onChange();
  };
  window.addEventListener('storage', handleStorage);
  window.addEventListener('roadpulse-storage-sync', handleCustom);
  return () => {
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener('roadpulse-storage-sync', handleCustom);
  };
}

export function subscribeToAccidents(onChange) {
  if (isSupabaseConfigured && supabase) {
    const channel = supabase
      .channel('public:accident_events')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'accident_events' }, () => {
        onChange();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }

  const handleStorage = (e) => {
    if (!e.key || e.key === STORAGE_KEYS.accidents) onChange();
  };
  const handleCustom = (e) => {
    if (e.detail?.key === STORAGE_KEYS.accidents) onChange();
  };
  window.addEventListener('storage', handleStorage);
  window.addEventListener('roadpulse-storage-sync', handleCustom);
  return () => {
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener('roadpulse-storage-sync', handleCustom);
  };
}
