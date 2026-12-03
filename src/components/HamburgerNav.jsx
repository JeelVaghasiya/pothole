import React, { useState } from 'react';
import {
  Menu,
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
} from 'lucide-react';
import { BrandEmblem, BrandWordmark } from './BrandEmblem';

const MENU_BY_ROLE = {
  driver: [
    { id: 'radar', label: 'Navigation & Pothole Radar', Icon: Navigation },
    { id: 'profile', label: 'Profile', Icon: UserCircle },
    { id: 'report', label: 'Report Potholes', Icon: AlertTriangle },
    { id: 'shield', label: 'Shield', Icon: Shield },
  ],
  gov_admin: [
    { id: 'overview', label: 'Complaint Statistics', Icon: BarChart3 },
    { id: 'studio', label: 'Map & Add Pothole', Icon: MapPin },
    { id: 'inventory', label: 'Complaints & Issues', Icon: Table2 },
    { id: 'users', label: 'User Roles', Icon: Users },
    { id: 'accidents', label: 'SOS & Settings', Icon: Siren },
  ],
  emergency_services: [
    { id: 'dispatch', label: 'Unique Code Dispatch', Icon: KeyRound },
    { id: 'alerts', label: 'Nearby Accident Alerts', Icon: Siren },
    { id: 'cases', label: 'Requested Assistance Cases', Icon: Ambulance },
  ],
};

const ROLE_LABEL = {
  driver: { label: 'Driver', pill: 'bg-accent-subtle text-accent-text border-accent-border' },
  gov_admin: { label: 'Government Admin', pill: 'bg-warning-subtle text-warning-text border-warning-border' },
  emergency_services: { label: 'Emergency Services', pill: 'bg-danger-subtle text-danger-text border-danger-border' },
};

export default function HamburgerNav({ session, activeSection, onSelectSection, onSignOut }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const items = MENU_BY_ROLE[session?.role] || MENU_BY_ROLE.driver;
  const roleBadge = ROLE_LABEL[session?.role] || ROLE_LABEL.driver;

  const handleChoose = (id) => {
    onSelectSection(id);
    setDrawerOpen(false);
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-separator bg-bg-surface/92 px-4 py-2.5 backdrop-blur-md sm:px-6">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-expanded={drawerOpen}
              aria-label="Open navigation menu"
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl border border-border-default bg-bg-surface text-text-primary transition-colors hover:bg-bg-sunken"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            <div className="flex items-center gap-2.5">
              <BrandEmblem className="h-9 w-9" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <BrandWordmark compact={true} />
                  <span
                    className={`hidden rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap sm:inline-flex ${roleBadge.pill}`}
                  >
                    {roleBadge.label}
                  </span>
                </div>
                <p className="truncate text-[11px] font-medium text-text-secondary sm:hidden">
                  {roleBadge.label}
                </p>
                <p className="hidden text-[11px] text-text-secondary sm:block">
                  “Detects the Danger. Connects the Help.”
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <nav aria-label="Quick section switcher" className="hidden items-center gap-1 lg:flex">
              {items.map(({ id, label, Icon }) => {
                const active = activeSection === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelectSection(id)}
                    className={`flex h-10 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-accent-solid text-text-on-accent'
                        : 'text-text-secondary hover:bg-bg-sunken hover:text-text-primary'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>

            <button
              type="button"
              onClick={onSignOut}
              className="flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-border-default bg-bg-surface px-3 text-xs font-semibold text-text-secondary hover:bg-bg-sunken hover:text-text-primary"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-bg-dark-sunken/50 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside
            aria-label="Hamburger menu"
            className="relative z-10 flex h-full w-80 max-w-[85vw] flex-col justify-between border-r border-border-subtle bg-bg-surface p-5 shadow-2xl"
          >
            <div>
              <div className="flex items-center justify-between border-b border-separator pb-4">
                <div>
                  <p className="text-sm font-bold text-text-primary">RoadKavachIndia Menu</p>
                  <p className="text-xs text-text-secondary">
                    Signed in as <strong>{session?.full_name}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close navigation menu"
                  className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-text-muted hover:bg-bg-sunken hover:text-text-primary"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-4 space-y-1.5">
                <p className="px-2 text-[11px] font-bold uppercase tracking-wider text-text-muted">
                  {roleBadge.label} Options
                </p>
                {items.map(({ id, label, Icon }) => {
                  const active = activeSection === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleChoose(id)}
                      className={`flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-2xl px-3.5 text-left text-sm font-semibold transition-colors ${
                        active
                          ? 'bg-accent-solid text-text-on-accent'
                          : 'text-text-primary hover:bg-bg-sunken'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-separator pt-4">
              <div className="mb-3 rounded-2xl border border-border-subtle bg-bg-sunken p-3 text-xs text-text-secondary">
                <p className="font-semibold text-text-primary">{session?.full_name}</p>
                <p className="font-mono text-[11px]">{session?.phone || session?.email}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onSignOut();
                }}
                className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-border-default bg-bg-surface px-4 text-xs font-bold text-text-primary hover:bg-bg-sunken"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign Out / Switch Role
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
