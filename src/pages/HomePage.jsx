import React, { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  Ambulance,
  ArrowRight,
  Building2,
  Car,
  Globe2,
  Landmark,
  Quote,
  Radar,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import RoleAuthDialog from '../components/RoleAuthDialog';
import HamburgerNav from '../components/HamburgerNav';
import DriverDashboard from '../components/DriverDashboard';
import GovAdminDashboard from '../components/GovAdminDashboard';
import EmergencyDashboard from '../components/EmergencyDashboard';
import ToastRegion from '../components/ToastRegion';
import {
  getSavedUserSession,
  signOutUserSession,
  signUpOrSignInRole,
} from '../services/dataService';

const DEFAULT_SECTION_FOR_ROLE = {
  driver: 'radar',
  gov_admin: 'overview',
  emergency_services: 'dispatch',
};

const ROLE_OPTIONS = [
  {
    code: 'A',
    role: 'driver',
    title: 'A. Sign Up as a Driver',
    summary:
      'Live GPS destination navigation, 100-metre pothole radar alerts, speed warnings, Shield location sharing, and automatic crash SOS.',
    badge: 'Driver Shield & Radar',
    Icon: Car,
    gradient: 'from-blue-600 to-sky-500',
    borderAccent: 'hover:border-blue-400/70',
    btnClass: 'bg-blue-600 hover:bg-blue-700 text-white',
  },
  {
    code: 'B',
    role: 'gov_admin',
    title: 'B. Sign Up as a Government Admin',
    summary:
      'Track total complaints, issues raised & resolved, pending repairs, complaint analytics, and manage official pothole markers on the map.',
    badge: 'Civic Governance',
    Icon: Landmark,
    gradient: 'from-amber-600 to-orange-500',
    borderAccent: 'hover:border-amber-400/70',
    btnClass: 'bg-amber-600 hover:bg-amber-700 text-white',
  },
  {
    code: 'C',
    role: 'emergency_services',
    title: 'C. Sign Up Emergency Services',
    summary:
      'Uber/Ola-style unique PIN code dispatch verification, live nearby accident alerts, and Shield-verified emergency assistance requests.',
    badge: 'Rapid Rescue 108',
    Icon: Ambulance,
    gradient: 'from-red-600 to-rose-500',
    borderAccent: 'hover:border-red-400/70',
    btnClass: 'bg-red-600 hover:bg-red-700 text-white',
  },
];

const CORE_SLOGANS = [
  '“Detecting hazards before they become tragedies.”',
  '“Smoother roads, faster rescues, safer lives.”',
  '“Every pothole reported is an accident prevented.”',
];

const FAMOUS_QUOTES = [
  {
    quote:
      '“We will be remembered only if we give to our younger generation a prosperous and safe India, resulting out of economic prosperity coupled with civilizational heritage.”',
    author: 'Dr. A.P.J. Abdul Kalam',
    role: 'Former President of India & Aerospace Scientist',
  },
  {
    quote:
      '“Building sustainable cities—and a sustainable future—will need open dialogue among all branches of national, regional and local government... to make cities and human settlements inclusive, safe, resilient and sustainable.”',
    author: 'Ban Ki-moon',
    role: 'Former Secretary-General of the United Nations',
  },
  {
    quote:
      '“A developed country is one that allows all its citizens to enjoy a free and healthy life in a safe environment.”',
    author: 'Kofi Annan',
    role: 'Former Secretary-General of the United Nations',
  },
];

export default function HomePage() {
  const [session, setSession] = useState(() => getSavedUserSession());
  const [activeSection, setActiveSection] = useState(
    () => DEFAULT_SECTION_FOR_ROLE[getSavedUserSession()?.role] || 'radar'
  );
  const [authDialogRole, setAuthDialogRole] = useState(null);
  const [toasts, setToasts] = useState([]);
  const landingRef = useRef(null);

  const pushToast = useCallback((toast) => {
    const id = `rk-t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, ...toast }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Antigravity staggered landing animations (respecting prefers-reduced-motion)
  useEffect(() => {
    if (session || !landingRef.current) return;
    const prefersReduced =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const ctx = gsap.context(() => {
      gsap.from('.rk-stagger', {
        y: 22,
        opacity: 0,
        duration: 0.6,
        stagger: 0.1,
        ease: 'power3.out',
      });
    }, landingRef);
    return () => ctx.revert();
  }, [session]);

  const handleAuthSuccess = async (payload) => {
    const loggedSession = await signUpOrSignInRole(payload);
    setAuthDialogRole(null);
    setSession(loggedSession);
    setActiveSection(DEFAULT_SECTION_FOR_ROLE[loggedSession.role] || 'radar');
    pushToast({
      type: 'success',
      title: `Welcome, ${loggedSession.full_name}`,
      message: `Signed in as ${loggedSession.role.replace('_', ' ')}. Open the top-left menu to switch tools.`,
    });
  };

  const handleSignOut = () => {
    signOutUserSession();
    setAuthDialogRole(null);
    setSession(null);
    pushToast({ type: 'info', title: 'Signed Out', message: 'Returned to RoadKavachIndia homepage.' });
  };

  // ==================== LOGGED-IN ROLE DASHBOARD ====================
  if (session) {
    return (
      <div className="min-h-[100dvh] bg-slate-100 text-slate-900">
        <HamburgerNav
          session={session}
          activeSection={activeSection}
          onSelectSection={setActiveSection}
          onSignOut={handleSignOut}
        />

        {session.role === 'driver' && (
          <DriverDashboard
            session={session}
            activeSection={activeSection}
            onSessionUpdate={setSession}
            pushToast={pushToast}
          />
        )}

        {session.role === 'gov_admin' && (
          <GovAdminDashboard
            activeSection={activeSection}
            onChangeSection={setActiveSection}
            pushToast={pushToast}
          />
        )}

        {session.role === 'emergency_services' && (
          <EmergencyDashboard
            session={session}
            activeSection={activeSection}
            pushToast={pushToast}
          />
        )}

        <ToastRegion toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  // ==================== PUBLIC LANDING HOMEPAGE ====================
  return (
    <div
      ref={landingRef}
      className="relative min-h-[100dvh] overflow-x-hidden bg-gradient-to-br from-slate-950 via-slate-900 to-blue-950 text-slate-100"
    >
      {/* Spatial ambient depth orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-32 -left-24 h-96 w-96 rounded-full bg-blue-500/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-1/3 -right-24 h-96 w-96 rounded-full bg-amber-500/15 blur-3xl"
      />

      {/* Top-Left Corner Brand & Exact Tagline */}
      <header className="relative z-10 mx-auto flex max-w-7xl flex-wrap items-start justify-between gap-4 px-5 pt-6 sm:px-8">
        <div className="rk-stagger flex items-start gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-lg shadow-blue-600/35">
            <ShieldCheck className="h-7 w-7" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
              RoadKavachIndia
            </h1>
            <p className="mt-0.5 text-sm font-semibold tracking-wide text-sky-300 sm:text-base">
              “Detects the Danger. Connects the Help.”
            </p>
          </div>
        </div>

        <div className="rk-stagger flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-2 text-xs font-semibold text-sky-200 backdrop-blur-md">
          <Radar className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <span>SDG 11 · Smart Road Safety Ecosystem</span>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-7xl px-5 pt-10 pb-12 sm:px-8">
        {/* Interactive Hero Banner */}
        <section className="rk-stagger mb-10 max-w-3xl">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/10 px-3 py-1 text-xs font-semibold text-sky-300">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Real-Time Pothole Detection · Shield SOS · Civic Response
          </span>
          <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
            Protecting Every Journey Across India&apos;s Roads
          </h2>
          <p className="mt-3 text-base leading-relaxed text-slate-300 sm:text-lg">
            Choose your portal below to navigate around 100-metre road hazards, report potholes to civic
            authorities, or coordinate life-saving emergency dispatch via verified Shield codes.
          </p>
        </section>

        {/* Three Options Below the Tagline: A, B, C */}
        <section aria-label="Account sign up options" className="antigravity-perspective">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {ROLE_OPTIONS.map((opt) => {
              const Icon = opt.Icon;
              return (
                <article
                  key={opt.role}
                  className={`rk-stagger antigravity-card group relative flex flex-col justify-between rounded-3xl border border-white/15 bg-white/10 p-6 shadow-2xl backdrop-blur-xl transition-all duration-200 hover:-translate-y-1.5 ${opt.borderAccent}`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <div
                        className={`flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br ${opt.gradient} text-white shadow-lg`}
                      >
                        <Icon className="h-6 w-6" aria-hidden="true" />
                      </div>
                      <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-bold text-slate-200">
                        {opt.badge}
                      </span>
                    </div>

                    <h3 className="mt-5 text-xl font-bold text-white">{opt.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-300">{opt.summary}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setAuthDialogRole(opt.role)}
                    className={`mt-6 flex min-h-12 w-full cursor-pointer items-center justify-between rounded-2xl px-4 py-3 text-sm font-bold shadow-md transition-colors ${opt.btnClass}`}
                  >
                    <span>{opt.title}</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                  </button>
                </article>
              );
            })}
          </div>
        </section>

        {/* UN Sustainable Development Goals (SDGs) + Quotes */}
        <section aria-label="UN Sustainable Development Goals and Quotes" className="mt-14 space-y-6">
          <div className="rk-stagger rounded-3xl border border-amber-400/30 bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-blue-500/15 p-6 backdrop-blur-xl sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-500 text-slate-950 shadow-lg">
                  <Building2 className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-widest text-amber-300">
                    UN Sustainable Development Goals (SDGs)
                  </p>
                  <h3 className="text-xl font-bold text-white sm:text-2xl">
                    SDG 11: Sustainable Cities and Communities
                  </h3>
                </div>
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-amber-200">
                <Globe2 className="h-4 w-4" aria-hidden="true" />
                <span>Target 11.2 · Safe, Resilient Urban Transport</span>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-3">
              {CORE_SLOGANS.map((slogan) => (
                <div
                  key={slogan}
                  className="rounded-2xl border border-white/15 bg-slate-950/55 px-4 py-3.5 text-sm font-semibold text-amber-100"
                >
                  {slogan}
                </div>
              ))}
            </div>
          </div>

          {/* Quotes by Famous Personalities */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {FAMOUS_QUOTES.map((item) => (
              <blockquote
                key={item.author}
                className="rk-stagger flex flex-col justify-between rounded-3xl border border-white/15 bg-white/5 p-5 backdrop-blur-md"
              >
                <div>
                  <Quote className="mb-3 h-5 w-5 text-sky-400" aria-hidden="true" />
                  <p className="text-sm leading-relaxed text-slate-200">{item.quote}</p>
                </div>
                <footer className="mt-4 border-t border-white/10 pt-3">
                  <p className="text-xs font-bold text-white">{item.author}</p>
                  <p className="text-[11px] text-slate-400">{item.role}</p>
                </footer>
              </blockquote>
            ))}
          </div>
        </section>

        {/* Academic Disclaimer & Copyright Footer */}
        <footer className="mt-16 border-t border-white/15 pt-8">
          <div className="rounded-2xl border border-white/15 bg-slate-950/65 p-5 text-xs leading-relaxed text-slate-300">
            <p className="mb-1.5 font-bold uppercase tracking-wider text-slate-200">
              Academic &amp; Educational Disclaimer
            </p>
            <p>
              &quot;This website has been developed solely for academic and demonstration purposes as part of a
              college project. It is an independent platform and is not affiliated with, endorsed by, authorized by,
              or associated with any government agency, organization, or third-party authority. The website does not
              impersonate, manipulate, alter, steal, or unlawfully access any government portal, database, or
              information system. Any data displayed is either collected through the project&apos;s own monitoring
              system, obtained from publicly available sources, or simulated for educational purposes. This project is
              intended exclusively for research, learning, and innovation and should not be considered an official
              source of information.&quot;
            </p>
          </div>

          {/* Explicit spacing below the disclaimer as specified */}
          <div className="mt-10 pb-6 text-center text-sm font-semibold text-slate-300">
            Owned by Biswajit Majumder. All Rights Reserved © 2026.
          </div>
        </footer>
      </main>

      <RoleAuthDialog
        open={Boolean(authDialogRole)}
        role={authDialogRole}
        onSuccess={handleAuthSuccess}
        onClose={() => setAuthDialogRole(null)}
      />

      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
