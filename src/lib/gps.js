export function requestCurrentGps(options = {}) {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      reject(new Error('Geolocation is not supported in this browser.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: pos.coords.accuracy != null ? Math.round(pos.coords.accuracy) : 20,
          speedKmh:
            pos.coords.speed != null && pos.coords.speed >= 0
              ? Math.round(pos.coords.speed * 3.6 * 10) / 10
              : null,
          heading:
            pos.coords.heading != null && !Number.isNaN(pos.coords.heading)
              ? pos.coords.heading
              : null,
        });
      },
      (err) => {
        if (err?.code === 1) {
          reject(
            new Error(
              'Location permission denied. Allow GPS in browser settings (HTTPS is required on mobile LAN).'
            )
          );
          return;
        }
        if (err?.code === 2) {
          reject(new Error('GPS signal unavailable. Turn on device Location and try again.'));
          return;
        }
        if (err?.code === 3) {
          reject(new Error('GPS request timed out. Move to an open area or tap the map to pin.'));
          return;
        }
        reject(new Error(err?.message || 'Unable to fetch GPS location.'));
      },
      {
        enableHighAccuracy: true,
        timeout: 8000,
        maximumAge: 5000,
        ...options,
      }
    );
  });
}

/**
 * Samples high-accuracy GPS briefly (up to maxWaitMs) and returns the tightest
 * (lowest accuracy-meter) coordinate fix so nearby devices stay aligned cleanly.
 */
export function getBestGpsFix(maxWaitMs = 2800) {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      reject(new Error('Geolocation is not supported in this browser.'));
      return;
    }

    let best = null;
    let settled = false;
    let watchId = null;
    let timer = null;

    const finish = (err = null) => {
      if (settled) return;
      settled = true;
      if (watchId != null) navigator.geolocation.clearWatch(watchId);
      if (timer) clearTimeout(timer);
      if (best) resolve(best);
      else reject(err || new Error('Unable to acquire GPS fix.'));
    };

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const sample = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: pos.coords.accuracy != null ? Math.round(pos.coords.accuracy) : 50,
          speedKmh:
            pos.coords.speed != null && pos.coords.speed >= 0
              ? Math.round(pos.coords.speed * 3.6 * 10) / 10
              : null,
          heading:
            pos.coords.heading != null && !Number.isNaN(pos.coords.heading)
              ? pos.coords.heading
              : null,
        };
        if (!best || sample.accuracy <= best.accuracy) {
          best = sample;
        }
        if (sample.accuracy <= 25) {
          finish();
        }
      },
      (err) => {
        if (!best) finish(err);
      },
      {
        enableHighAccuracy: true,
        maximumAge: 2500,
        timeout: maxWaitMs,
      }
    );

    timer = setTimeout(() => finish(), maxWaitMs);
  });
}
