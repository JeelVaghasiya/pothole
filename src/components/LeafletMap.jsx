import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { SEVERITY_META, STATUS_META, formatDistance } from '../lib/geo';

const TILE_LAYERS = {
  light: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxNativeZoom: 19,
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    overlayUrl: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Imagery &amp; Places',
    maxNativeZoom: 18,
  },
  terrain: {
    url: 'https://tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: 'Map data: &copy; OpenStreetMap, SRTM | Style: &copy; OpenTopoMap',
    maxNativeZoom: 17,
  },
  dark: {
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    maxNativeZoom: 19,
  },
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createPotholeDivIcon(pothole, isPrimaryTarget = false, isSelected = false) {
  const isResolved = pothole.status === 'resolved';
  const meta = SEVERITY_META[pothole.severity] || SEVERITY_META.moderate;
  const color = isResolved ? '#00763a' : meta.badgeHex;
  const size = isPrimaryTarget || isSelected ? 38 : 30;
  const ring = isPrimaryTarget
    ? `<span style="position:absolute;inset:-8px;border-radius:9999px;border:2px solid ${color};opacity:0.75;" class="gps-pulse-ring"></span>`
    : '';

  const iconSvg = isResolved
    ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`
    : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`;

  return L.divIcon({
    className: 'roadpulse-marker',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `
      <div style="position:relative;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;cursor:pointer;">
        ${ring}
        <div style="
          width:${size}px;
          height:${size}px;
          border-radius:9999px;
          background:${color};
          border:2.5px solid #ffffff;
          box-shadow:0 6px 16px rgba(15,23,42,0.35);
          display:flex;
          align-items:center;
          justify-content:center;
          transform:${isSelected ? 'scale(1.12)' : 'scale(1)'};
          transition:transform 160ms ease;
        ">
          ${iconSvg}
        </div>
      </div>
    `,
  });
}

function createUserDivIcon(heading = 0) {
  const rotation = Number.isFinite(heading) ? heading : 0;
  return L.divIcon({
    className: 'roadpulse-user-marker',
    iconSize: [44, 44],
    iconAnchor: [22, 22],
    html: `
      <div style="position:relative;width:44px;height:44px;display:flex;align-items:center;justify-content:center;">
        <span style="position:absolute;inset:2px;border-radius:9999px;background:rgba(37,99,235,0.28);" class="gps-pulse-ring"></span>
        <div style="
          width:26px;height:26px;border-radius:9999px;
          background:#005fa0;border:3px solid #ffffff;
          box-shadow:0 4px 14px rgba(0,95,160,0.5);
          display:flex;align-items:center;justify-content:center;
          transform:rotate(${rotation}deg);
        ">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="white">
            <polygon points="12 2 19 21 12 17 5 21 12 2"/>
          </svg>
        </div>
      </div>
    `,
  });
}

function createDraftDivIcon() {
  return L.divIcon({
    className: 'roadpulse-draft-marker',
    iconSize: [36, 36],
    iconAnchor: [18, 34],
    html: `
      <div style="display:flex;flex-direction:column;align-items:center;cursor:grab;">
        <div style="width:28px;height:28px;border-radius:9999px 9999px 9999px 0;transform:rotate(-45deg);background:#005fa0;border:3px solid #ffffff;box-shadow:0 8px 20px rgba(0,95,160,0.42);display:flex;align-items:center;justify-content:center;">
          <div style="width:8px;height:8px;border-radius:9999px;background:#ffffff;transform:rotate(45deg);"></div>
        </div>
      </div>
    `,
  });
}

function createDestinationDivIcon() {
  return L.divIcon({
    className: 'roadkavach-dest-marker',
    iconSize: [36, 36],
    iconAnchor: [18, 34],
    html: `
      <div style="display:flex;flex-direction:column;align-items:center;">
        <div style="width:28px;height:28px;border-radius:9999px 9999px 9999px 0;transform:rotate(-45deg);background:#00763a;border:3px solid #ffffff;box-shadow:0 8px 20px rgba(0,118,58,0.42);display:flex;align-items:center;justify-content:center;">
          <div style="width:8px;height:8px;border-radius:9999px;background:#ffffff;transform:rotate(45deg);"></div>
        </div>
      </div>
    `,
  });
}

export default function LeafletMap({
  center = [23.0225, 72.5714],
  zoom = 15,
  mapTheme = 'light',
  potholes = [],
  userLocation = null,
  followUser = false,
  primaryHazardId = null,
  selectedPotholeId = null,
  onSelectPothole = null,
  interactiveAddMode = false,
  draftPin = null,
  onMapClick = null,
  onDraftDragEnd = null,
  destination = null,
  routeCoords = null,
  fitRouteKey = null,
  show100mRing = false,
  flyToTarget = null,
  accidentMarkers = [],
  className = '',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const tileLayerRef = useRef(null);
  const overlayLayerRef = useRef(null);
  const potholeLayerRef = useRef(null);
  const userLayerRef = useRef(null);
  const draftLayerRef = useRef(null);
  const destLayerRef = useRef(null);
  const accidentLayerRef = useRef(null);
  const routeLineRef = useRef(null);
  const navLineOuterRef = useRef(null);
  const navLineRef = useRef(null);
  const interactiveClickRef = useRef(onMapClick);
  const interactiveModeRef = useRef(interactiveAddMode);
  const onSelectPotholeRef = useRef(onSelectPothole);
  const onDraftDragEndRef = useRef(onDraftDragEnd);

  interactiveClickRef.current = onMapClick;
  interactiveModeRef.current = interactiveAddMode;
  onSelectPotholeRef.current = onSelectPothole;
  onDraftDragEndRef.current = onDraftDragEnd;

  // Initialize Leaflet map instance once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center,
      zoom,
      zoomControl: false,
      attributionControl: true,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    const tileCfg = TILE_LAYERS[mapTheme] || TILE_LAYERS.light;
    const tileLayer = L.tileLayer(tileCfg.url, {
      attribution: tileCfg.attribution,
      maxZoom: 19,
      maxNativeZoom: tileCfg.maxNativeZoom || 19,
    }).addTo(map);
    const overlayLayer = tileCfg.overlayUrl
      ? L.tileLayer(tileCfg.overlayUrl, { maxZoom: 19, maxNativeZoom: 18 }).addTo(map)
      : null;

    const potholeLayer = L.layerGroup().addTo(map);
    const userLayer = L.layerGroup().addTo(map);
    const draftLayer = L.layerGroup().addTo(map);
    const destLayer = L.layerGroup().addTo(map);
    const accidentLayer = L.layerGroup().addTo(map);

    map.on('click', (e) => {
      if (interactiveModeRef.current && interactiveClickRef.current) {
        interactiveClickRef.current(
          Number(e.latlng.lat.toFixed(6)),
          Number(e.latlng.lng.toFixed(6))
        );
      }
    });

    mapRef.current = map;
    tileLayerRef.current = tileLayer;
    overlayLayerRef.current = overlayLayer;
    potholeLayerRef.current = potholeLayer;
    userLayerRef.current = userLayer;
    draftLayerRef.current = draftLayer;
    destLayerRef.current = destLayer;
    accidentLayerRef.current = accidentLayer;

    // Fix gray / cropped map tiles after mobile keyboard, drawer, or section switches
    const refreshSize = () => {
      if (mapRef.current) mapRef.current.invalidateSize();
    };
    const resizeTimer = setTimeout(refreshSize, 120);
    let ro = null;
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      ro = new ResizeObserver(refreshSize);
      ro.observe(containerRef.current);
    }

    return () => {
      clearTimeout(resizeTimer);
      ro?.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Update tile theme & optional label overlay dynamically
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }
    if (overlayLayerRef.current) {
      map.removeLayer(overlayLayerRef.current);
      overlayLayerRef.current = null;
    }
    const tileCfg = TILE_LAYERS[mapTheme] || TILE_LAYERS.light;
    tileLayerRef.current = L.tileLayer(tileCfg.url, {
      attribution: tileCfg.attribution,
      maxZoom: 19,
      maxNativeZoom: tileCfg.maxNativeZoom || 19,
    }).addTo(map);
    if (tileCfg.overlayUrl) {
      overlayLayerRef.current = L.tileLayer(tileCfg.overlayUrl, {
        maxZoom: 19,
        maxNativeZoom: 18,
      }).addTo(map);
    }
  }, [mapTheme]);

  // Update cursor style in admin add mode
  useEffect(() => {
    if (!containerRef.current) return;
    containerRef.current.style.cursor = interactiveAddMode ? 'crosshair' : '';
  }, [interactiveAddMode]);

  // Fly to target coordinates when explicitly triggered
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyToTarget || flyToTarget.lat == null || flyToTarget.lng == null) return;
    map.flyTo([flyToTarget.lat, flyToTarget.lng], flyToTarget.zoom || Math.max(map.getZoom(), 16), {
      duration: 0.7,
    });
  }, [flyToTarget]);

  // Render pothole markers & warning radius rings
  useEffect(() => {
    const layer = potholeLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    potholes.forEach((pothole) => {
      const isPrimary = pothole.id === primaryHazardId;
      const isSelected = pothole.id === selectedPotholeId;
      const meta = SEVERITY_META[pothole.severity] || SEVERITY_META.moderate;
      const statusMeta = STATUS_META[pothole.status] || STATUS_META.active;

      if (pothole.status !== 'resolved' && (isPrimary || isSelected)) {
        L.circle([pothole.latitude, pothole.longitude], {
          radius: pothole.warning_radius_m || 250,
          color: meta.badgeHex,
          weight: 1.5,
          dashArray: '6 6',
          fillColor: meta.badgeHex,
          fillOpacity: isPrimary ? 0.14 : 0.08,
          interactive: false,
        }).addTo(layer);
      }

      const marker = L.marker([pothole.latitude, pothole.longitude], {
        icon: createPotholeDivIcon(pothole, isPrimary, isSelected),
      });

      const distanceSnippet =
        userLocation && userLocation.lat != null
          ? `<div style="margin-top:4px;font-size:11px;color:#475569;">Distance: <b>${formatDistance(
              pothole.distanceM ??
                L.latLng(userLocation.lat, userLocation.lng).distanceTo([pothole.latitude, pothole.longitude])
            )}</b></div>`
          : '';

      marker.bindPopup(
        `<div style="min-width:190px;font-family:'Fira Sans',sans-serif;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;">
            <span style="font-size:10px;font-weight:700;text-transform:uppercase;padding:2px 6px;border-radius:999px;background:${meta.badgeHex}22;color:${meta.color};">${escapeHtml(meta.label)}</span>
            <span style="font-size:10px;font-weight:600;color:${statusMeta.color};">${escapeHtml(statusMeta.label)}</span>
          </div>
          <div style="font-weight:700;font-size:13px;color:#0f1317;">${escapeHtml(pothole.title)}</div>
          <div style="font-size:11px;color:#373d42;margin-top:2px;">${escapeHtml(pothole.road_name)}</div>
          <div style="margin-top:6px;padding-top:6px;border-top:1px solid #dde2e7;font-size:11px;display:flex;justify-content:space-between;">
            <span>Max Safe Speed:</span>
            <strong style="color:#b90018;">${Number(pothole.recommended_speed_kmh) || 25} km/h</strong>
          </div>
          ${distanceSnippet}
        </div>`
      );

      marker.on('click', () => {
        if (onSelectPotholeRef.current) onSelectPotholeRef.current(pothole);
      });

      marker.addTo(layer);
    });
  }, [potholes, primaryHazardId, selectedPotholeId, userLocation]);

  // Render live user GPS marker & optional path line to primary hazard ahead
  useEffect(() => {
    const layer = userLayerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;
    layer.clearLayers();

    if (routeLineRef.current) {
      map.removeLayer(routeLineRef.current);
      routeLineRef.current = null;
    }

    if (!userLocation || userLocation.lat == null || userLocation.lng == null) return;

    if (show100mRing) {
      L.circle([userLocation.lat, userLocation.lng], {
        radius: 100,
        color: '#005fa0',
        weight: 1.5,
        dashArray: '4 4',
        fillColor: '#0078c7',
        fillOpacity: 0.08,
        interactive: false,
      })
        .bindTooltip('100m Pothole Detection Range', { direction: 'bottom' })
        .addTo(layer);
    }

    if (userLocation.accuracy && userLocation.accuracy < 400) {
      L.circle([userLocation.lat, userLocation.lng], {
        radius: Math.max(userLocation.accuracy, 15),
        color: '#005fa0',
        weight: 1,
        fillColor: '#0078c7',
        fillOpacity: 0.09,
        interactive: false,
      }).addTo(layer);
    }

    L.marker([userLocation.lat, userLocation.lng], {
      icon: createUserDivIcon(userLocation.heading),
      zIndexOffset: 500,
    })
      .bindTooltip('Your Live Position', { direction: 'top', offset: [0, -16] })
      .addTo(layer);

    if (primaryHazardId) {
      const target = potholes.find((p) => p.id === primaryHazardId);
      if (target) {
        routeLineRef.current = L.polyline(
          [
            [userLocation.lat, userLocation.lng],
            [target.latitude, target.longitude],
          ],
          {
            color: '#865600',
            weight: 3,
            dashArray: '8 8',
            opacity: 0.85,
          }
        ).addTo(map);
      }
    }

    if (followUser) {
      map.panTo([userLocation.lat, userLocation.lng], { animate: true, duration: 0.45 });
    }
  }, [userLocation, followUser, primaryHazardId, potholes]);

  // Render admin draft pin
  useEffect(() => {
    const layer = draftLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!draftPin || draftPin.lat == null || draftPin.lng == null) return;

    const marker = L.marker([draftPin.lat, draftPin.lng], {
      icon: createDraftDivIcon(),
      draggable: Boolean(onDraftDragEnd),
      zIndexOffset: 700,
    });

    if (onDraftDragEndRef.current) {
      marker.on('dragend', (e) => {
        const pos = e.target.getLatLng();
        onDraftDragEndRef.current?.(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
      });
    }

    marker.bindTooltip('New Pothole Pin (Drag to adjust)', { direction: 'top', offset: [0, -32] });
    marker.addTo(layer);
  }, [draftPin]);

  // Render destination marker & active Google Maps-style street route polyline
  useEffect(() => {
    const layer = destLayerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;
    layer.clearLayers();
    if (navLineOuterRef.current) {
      map.removeLayer(navLineOuterRef.current);
      navLineOuterRef.current = null;
    }
    if (navLineRef.current) {
      map.removeLayer(navLineRef.current);
      navLineRef.current = null;
    }

    if (!destination || destination.lat == null || destination.lng == null) return;

    L.marker([destination.lat, destination.lng], {
      icon: createDestinationDivIcon(),
      zIndexOffset: 620,
    })
      .bindTooltip(destination.label || 'Selected Destination', { direction: 'top', offset: [0, -32] })
      .addTo(layer);

    const pathPts =
      Array.isArray(routeCoords) && routeCoords.length >= 2
        ? routeCoords
        : userLocation && userLocation.lat != null && userLocation.lng != null
        ? [
            [userLocation.lat, userLocation.lng],
            [destination.lat, destination.lng],
          ]
        : null;

    if (pathPts) {
      navLineOuterRef.current = L.polyline(pathPts, {
        color: '#0b3c5d',
        weight: 8,
        opacity: 0.78,
        lineJoin: 'round',
        lineCap: 'round',
      }).addTo(map);

      navLineRef.current = L.polyline(pathPts, {
        color: '#328cc1',
        weight: 5,
        opacity: 0.95,
        lineJoin: 'round',
        lineCap: 'round',
      }).addTo(map);
    }
  }, [destination, routeCoords, userLocation]);

  // Fit bounds smoothly when a new route is loaded
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !fitRouteKey || !Array.isArray(routeCoords) || routeCoords.length < 2) return;
    try {
      const bounds = L.latLngBounds(routeCoords);
      map.fitBounds(bounds, { padding: [70, 95], maxZoom: 16 });
    } catch {
      // Ignore invalid bounds
    }
  }, [fitRouteKey]);

  // Render accident markers (Admin / Emergency monitor)
  useEffect(() => {
    const layer = accidentLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    accidentMarkers.forEach((acc) => {
      if (acc.status === 'false_alarm' || acc.status === 'resolved') return;
      const sosIcon = L.divIcon({
        className: 'roadpulse-sos-marker',
        iconSize: [36, 36],
        iconAnchor: [18, 18],
        html: `
          <div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
            <span style="position:absolute;inset:-6px;border-radius:9999px;background:rgba(185,0,24,0.34);" class="gps-pulse-ring"></span>
            <div style="width:28px;height:28px;border-radius:9999px;background:#b90018;border:2.5px solid #ffffff;color:#ffffff;font-weight:800;font-size:10px;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 14px rgba(185,0,24,0.45);">
              SOS
            </div>
          </div>
        `,
      });

      L.marker([acc.latitude, acc.longitude], { icon: sosIcon, zIndexOffset: 650 })
        .bindPopup(
          `<div style="font-family:'Fira Sans',sans-serif;min-width:170px;">
            <div style="font-weight:700;color:#b90018;font-size:12px;">ACCIDENT SOS ALERT</div>
            <div style="font-size:12px;margin-top:3px;">Driver: <b>${escapeHtml(acc.driver_name)}</b></div>
            <div style="font-size:11px;color:#373d42;">Impact: ${Number(acc.impact_g_force) || 0}G · Speed: ${Number(acc.speed_before_kmh) || 0} km/h</div>
            <div style="font-size:11px;color:#373d42;margin-top:2px;">Contact: ${escapeHtml(acc.emergency_contact_name)} (${escapeHtml(acc.emergency_contact_phone)})</div>
          </div>`
        )
        .addTo(layer);
    });
  }, [accidentMarkers]);

  return (
    <div
      ref={containerRef}
      aria-label="Interactive road hazard map"
      className={`h-full w-full ${className}`}
    />
  );
}
