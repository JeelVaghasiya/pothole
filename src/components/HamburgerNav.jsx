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
  ShieldCheck,
} from 'lucide-react';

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
    { id: 'accidents', label: 'SOS & Settings', Icon: Siren },
  ],
  emergency_services: [
    { id: 'dispatch', label: 'Unique Code Dispatch', Icon: KeyRound },
    { id: 'alerts', label: 'Nearby Accident Alerts', Icon: Siren },
    { id: 'cases', label: 'Requested Assistance Cases', Icon: Ambulance },
  ],
};

const ROLE_LABEL = {
  driver: { label: 'Driver', pill: 'bg-blue-500/15 text-blue-700' },
  gov_admin: { label: 'Government Admin', pill: 'bg-amber-500/15 text-amber-800' },
  emergency_services: { label: 'Emergency Services', pill: 'bg-red-500/15 text-red-700' },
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
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 px-4 py-2.5 backdrop-blur-md sm:px-6">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-expanded={drawerOpen}
              aria-label="Open navigation menu"
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-900 shadow-sm transition-colors hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>

            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white">
                <ShieldCheck className="h-5 w-5 text-sky-400" aria-hidden="true" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-bold tracking-tight text-slate-900">
                    RoadKavachIndia
                  </span>
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${roleBadge.pill}`}>
                    {roleBadge.label}
                  </span>
                </div>
                <p className="hidden text-[11px] text-slate-500 sm:block">
                  Detects the Danger. Connects the Help.
                </p>
              </div>
            </div>
          </div>

          {/* Quick desktop section pills + user pill */}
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
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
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
              className="flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Slide-out Hamburger Menu Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside
            aria-label="Hamburger menu"
            className="relative z-10 flex h-full w-80 max-w-[85vw] flex-col justify-between bg-white p-5 shadow-2xl"
          >
            <div>
              <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                <div>
                  <p className="text-sm font-bold text-slate-900">RoadKavachIndia Menu</p>
                  <p className="text-xs text-slate-500">
                    Signed in as <strong>{session?.full_name}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close navigation menu"
                  className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-4 space-y-1.5">
                <p className="px-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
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
                          ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-slate-200 pt-4">
              <div className="mb-3 rounded-2xl bg-slate-50 p-3 text-xs text-slate-600">
                <p className="font-semibold text-slate-800">{session?.full_name}</p>
                <p className="font-mono text-[11px]">{session?.phone || session?.email}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onSignOut();
                }}
                className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800"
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
