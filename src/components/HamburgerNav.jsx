import React, { useEffect, useState } from 'react';
import {
  X,
  Navigation,
  UserCircle,
  AlertTriangle,
  Shield,
  BarChart3,
  MapPin,
  Table2,
  Ambulance,
  KeyRound,
  Siren,
  LogOut,
  Users,
  Sun,
  Moon,
} from 'lucide-react';
import { BrandEmblem, BrandWordmark } from './BrandEmblem';

const MENU_BY_ROLE = {
  driver: [
    { id: 'radar', label: 'Navigation & Pothole Radar', hint: 'Google Maps search, routing & 100m alerts', Icon: Navigation },
    { id: 'profile', label: 'Profile', hint: 'Emergency SOS contact, vehicle & shake settings', Icon: UserCircle },
    { id: 'report', label: 'Report Potholes', hint: 'Pin GPS hazards for road authorities', Icon: AlertTriangle },
    { id: 'shield', label: 'Shield', hint: 'Live family SOS location tracking & trusted circle', Icon: Shield },
  ],
  gov_admin: [
    { id: 'overview', label: 'Complaint Statistics', hint: 'Resolution pipeline & severity metrics', Icon: BarChart3 },
    { id: 'studio', label: 'Map & Add Pothole', hint: 'Pin drop, GPS lock & hazard editing', Icon: MapPin },
    { id: 'inventory', label: 'Complaints & Issues', hint: 'Filter citizen complaints & update status', Icon: Table2 },
    { id: 'users', label: 'User Roles', hint: 'Convert Drivers, ESV & Admin access', Icon: Users },
    { id: 'accidents', label: 'SOS & Settings', hint: 'Active SOS alerts & road warning distances', Icon: Siren },
  ],
  emergency_services: [
    { id: 'dispatch', label: 'Live SOS Dispatch', hint: 'Auto-received SOS alerts & unit dispatch', Icon: KeyRound },
    { id: 'alerts', label: 'Nearby Accident Alerts', hint: 'Live SOS radar map & incident proximity', Icon: Siren },
    { id: 'cases', label: 'Requested Assistance Cases', hint: 'Active trauma cases & status tracking', Icon: Ambulance },
  ],
};

const ROLE_LABEL = {
  driver: { label: 'Driver', pill: 'bg-accent-subtle text-accent-text border-accent-border' },
  gov_admin: { label: 'Government Admin', pill: 'bg-warning-subtle text-warning-text border-warning-border' },
  emergency_services: { label: 'Emergency Services (ESV)', pill: 'bg-danger-subtle text-danger-text border-danger-border' },
};

export function useThemeToggle() {
  const [isDark, setIsDark] = useState(() => {
    if (typeof window === 'undefined') return false;
    const saved = localStorage.getItem('roadkavach_theme');
    if (saved) return saved === 'dark';
    return document.documentElement.classList.contains('dark');
  });

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('roadkavach_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('roadkavach_theme', 'light');
    }
  }, [isDark]);

  return [isDark, setIsDark];
}

export default function HamburgerNav({ session, activeSection, onSelectSection, onSignOut }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [isDark, setIsDark] = useThemeToggle();
  const items = MENU_BY_ROLE[session?.role] || MENU_BY_ROLE.driver;
  const roleBadge = ROLE_LABEL[session?.role] || ROLE_LABEL.driver;

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleChoose = (id) => {
    onSelectSection(id);
    setDrawerOpen(false);
  };

  return (
    <>
      {/* Minimal floating Hamburger Menu trigger ONLY — no top header, name, nightmode or exit clutter */}
      <button
        type="button"
        onClick={() => setDrawerOpen((o) => !o)}
        aria-expanded={drawerOpen}
        aria-label="Open navigation menu"
        className="fixed top-3.5 left-3.5 z-40 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-border-default bg-bg-surface/96 text-text-primary shadow-lg backdrop-blur-md transition-transform hover:scale-105 hover:bg-bg-sunken"
      >
        <span className="flex h-4 w-4.5 flex-col justify-between" aria-hidden="true">
          <span
            className={`block h-0.5 w-full rounded-full bg-current transition-all duration-300 ease-out ${
              drawerOpen ? 'translate-y-[7px] rotate-45' : ''
            }`}
          />
          <span
            className={`block h-0.5 w-full rounded-full bg-current transition-all duration-200 ${
              drawerOpen ? 'scale-x-0 opacity-0' : 'opacity-100'
            }`}
          />
          <span
            className={`block h-0.5 w-full rounded-full bg-current transition-all duration-300 ease-out ${
              drawerOpen ? '-translate-y-[7px] -rotate-45' : ''
            }`}
          />
        </span>
      </button>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="drawer-backdrop-in fixed inset-0 bg-bg-dark-sunken/70 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside
            aria-label="Hamburger menu"
            className="drawer-panel-in relative z-10 flex h-full w-80 max-w-[88vw] flex-col justify-between bg-bg-dark p-6 text-text-inverse shadow-2xl"
          >
            <div className="overflow-y-auto pr-1">
              <div className="flex items-center justify-between border-b border-border-dark-subtle pb-4">
                <div className="flex items-center gap-2.5">
                  <BrandEmblem className="h-9 w-9" />
                  <div>
                    <BrandWordmark compact={true} onDark={true} />
                    <p className="text-xs text-text-inverse-muted">
                      {session?.full_name}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close navigation menu"
                  className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-bg-dark-raised text-text-inverse hover:bg-accent-solid"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-5 space-y-2">
                <p className="px-2 text-[10px] font-bold uppercase tracking-[0.2em] text-accent-on-dark">
                  {roleBadge.label}
                </p>
                {items.map(({ id, label, hint, Icon }) => {
                  const active = activeSection === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleChoose(id)}
                      className={`flex w-full cursor-pointer items-start gap-3 rounded-2xl px-3.5 py-3 text-left transition-colors ${
                        active
                          ? 'bg-accent-solid text-text-on-accent shadow-md'
                          : 'text-text-inverse hover:bg-bg-dark-raised'
                      }`}
                    >
                      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-accent-on-dark" aria-hidden="true" />
                      <div>
                        <p className="text-sm font-bold leading-snug">{label}</p>
                        {hint && (
                          <p className="mt-0.5 text-[11px] text-text-inverse-muted/85">{hint}</p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3 border-t border-border-dark-subtle pt-4">
              <button
                type="button"
                onClick={() => setIsDark((d) => !d)}
                aria-label="Toggle dark theme"
                className="flex min-h-11 w-full cursor-pointer items-center justify-between rounded-2xl border border-border-dark-subtle bg-bg-dark-raised px-4 text-xs font-semibold text-text-inverse hover:bg-bg-dark-sunken"
              >
                <span className="flex items-center gap-2">
                  {isDark ? (
                    <Sun className="h-4 w-4 text-warning-border" aria-hidden="true" />
                  ) : (
                    <Moon className="h-4 w-4 text-accent-on-dark" aria-hidden="true" />
                  )}
                  <span>{isDark ? 'Switch to Light Mode' : 'Switch to Night Mode'}</span>
                </span>
                <span className="rounded-full bg-bg-dark-sunken px-2 py-0.5 text-[10px] font-bold uppercase text-accent-on-dark">
                  {isDark ? 'Dark' : 'Light'}
                </span>
              </button>

              <div className="rounded-2xl border border-border-dark-subtle bg-bg-dark-sunken/80 p-3 text-xs">
                <p className="font-semibold text-text-inverse">{session?.full_name}</p>
                <p className="font-mono text-[11px] text-text-inverse-muted">
                  {session?.phone || session?.email}
                </p>
                {session?.vehicle_info && (
                  <p className="mt-0.5 text-[11px] text-accent-on-dark">
                    Vehicle: {session.vehicle_info}
                    {session?.service_type ? ` · ${session.service_type}` : ''}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onSignOut();
                }}
                className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-border-dark bg-bg-dark-raised px-4 text-xs font-bold text-text-inverse hover:bg-accent-solid"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign Out / Switch Account
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
