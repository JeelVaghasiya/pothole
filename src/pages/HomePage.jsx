import React, { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  Ambulance,
  ArrowUpRight,
  Building2,
  Car,
  Landmark,
  MapPin,
  Radar,
  ShieldCheck,
} from 'lucide-react';
import TiltCard from '../components/TiltCard';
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

gsap.registerPlugin(ScrollTrigger);

const DEFAULT_SECTION_FOR_ROLE = {
  driver: 'radar',
  gov_admin: 'overview',
  emergency_services: 'dispatch',
};

const ROLE_OPTIONS = [
  {
    role: 'driver',
    title: 'A. Sign Up as a Driver',
    subtitle: 'Navigate around potholes and send SOS alerts.',
    Icon: Car,
    iconBg: 'bg-blue-500/20 text-blue-300 border-blue-400/30',
    glow: 'hover:border-blue-400/60',
  },
  {
    role: 'gov_admin',
    title: 'B. Sign Up as a Government Admin',
    subtitle: 'Review complaints and track road repairs.',
    Icon: Landmark,
    iconBg: 'bg-amber-500/20 text-amber-300 border-amber-400/30',
    glow: 'hover:border-amber-400/60',
  },
  {
    role: 'emergency_services',
    title: 'C. Sign Up Emergency Services',
    subtitle: 'Verify incident codes and dispatch help.',
    Icon: Ambulance,
    iconBg: 'bg-rose-500/20 text-rose-300 border-rose-400/30',
    glow: 'hover:border-rose-400/60',
  },
];

const SDG_SLOGANS = [
  '“Detecting hazards before they become tragedies.”',
  '“Smoother roads, faster rescues, safer lives.”',
  '“Every pothole reported is an accident prevented.”',
];

const QUOTES = [
  {
    text: '“We will be remembered only if we give to our younger generation a prosperous and safe India, resulting out of economic prosperity coupled with civilizational heritage.”',
    author: 'Dr. A.P.J. Abdul Kalam',
  },
  {
    text: '“Building sustainable cities—and a sustainable future—will need open dialogue among all branches of national, regional and local government... to make cities and human settlements inclusive, safe, resilient and sustainable.”',
    author: 'Ban Ki-moon',
  },
  {
    text: '“A developed country is one that allows all its citizens to enjoy a free and healthy life in a safe environment.”',
    author: 'Kofi Annan',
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

  // GSAP Antigravity staggered entrances, ScrollTrigger float-in, and background parallax
  useEffect(() => {
    if (session || !landingRef.current) return;
    const prefersReduced =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const ctx = gsap.context(() => {
      gsap.from('.ag-hero-item', {
        y: 22,
        opacity: 0,
        duration: 0.65,
        stagger: 0.1,
        ease: 'power3.out',
      });

      gsap.from('.ag-role-card', {
        y: 28,
        rotateX: 8,
        opacity: 0,
        duration: 0.6,
        stagger: 0.1,
        ease: 'power3.out',
        delay: 0.15,
      });

      gsap.utils.toArray('.ag-scroll-float').forEach((el) => {
        gsap.from(el, {
          y: 36,
          rotation: 1.2,
          opacity: 0,
          duration: 0.7,
          ease: 'power3.out',
          scrollTrigger: {
            trigger: el,
            start: 'top 88%',
            once: true,
          },
        });
      });

      gsap.to('.ag-parallax-orb', {
        yPercent: -18,
        ease: 'none',
        scrollTrigger: {
          trigger: landingRef.current,
          start: 'top top',
          end: 'bottom bottom',
          scrub: true,
        },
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
      title: `Signed in as ${loggedSession.full_name}`,
      message: loggedSession.role.replace('_', ' '),
    });
  };

  const handleSignOut = () => {
    signOutUserSession();
    setAuthDialogRole(null);
    setSession(null);
  };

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

  return (
    <div
      ref={landingRef}
      className="relative min-h-[100dvh] overflow-x-hidden bg-[#060b16] text-slate-100"
    >
      {/* Parallax Ambient Depth Layers */}
      <div
        aria-hidden="true"
        className="ag-parallax-orb pointer-events-none fixed -top-36 -left-28 h-[28rem] w-[28rem] rounded-full bg-blue-600/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="ag-parallax-orb pointer-events-none fixed top-1/3 -right-28 h-[26rem] w-[26rem] rounded-full bg-sky-500/12 blur-3xl"
      />

      {/* Top-Left Brand & Tagline */}
      <header className="relative z-10 mx-auto max-w-6xl px-5 pt-7 sm:px-8">
        <div className="ag-hero-item flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-lg shadow-blue-600/30">
            <ShieldCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
              RoadKavachIndia
            </h1>
            <p className="text-sm font-medium text-sky-300">
              “Detects the Danger. Connects the Help.”
            </p>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-6xl px-5 pt-8 pb-14 sm:px-8 sm:pt-12">
        {/* Direct Focal Stage + Isometric 3D Grid */}
        <section className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="ag-hero-item lg:col-span-7">
            <h2 className="text-3xl font-extrabold tracking-tight text-white sm:text-5xl sm:leading-[1.12]">
              Spot potholes early. Reach help faster.
            </h2>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-400 sm:text-base">
              Drivers get 100-metre road warnings and crash SOS. Authorities see every reported
              complaint. Emergency responders verify locations and dispatch help.
            </p>
          </div>

          {/* Isometric 3D Spatial Radar Preview (CSS 3D preserve-3d) */}
          <div className="ag-hero-item iso-stage hidden h-60 items-center justify-center lg:col-span-5 lg:flex">
            <div className="iso-grid-plane relative h-52 w-64 rounded-3xl border border-sky-400/25 bg-gradient-to-br from-slate-900/90 to-blue-950/70 p-4 shadow-2xl">
              {/* Isometric Grid Lines */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-3xl opacity-30"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(56,189,248,0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.28) 1px, transparent 1px)',
                  backgroundSize: '26px 26px',
                }}
              />
              {/* Floating Z-Layer Telemetry Nodes */}
              <div className="iso-floating-layer relative flex h-full flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/20 px-2.5 py-1 text-[10px] font-bold text-emerald-300">
                    <Radar className="h-3 w-3" aria-hidden="true" />
                    100m Range
                  </span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-full border border-red-400/50 bg-red-500/25 text-red-300 shadow-lg">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>

                <div className="rounded-2xl border border-white/15 bg-slate-950/80 px-3.5 py-2.5 backdrop-blur-md">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-sky-400">
                    Live Safety Flow
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-white">
                    Hazard Alert · Slow Down · Verified SOS
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Three Options Below the Tagline: A, B, C */}
        <section aria-label="Role access options" className="antigravity-perspective mt-10 sm:mt-12">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {ROLE_OPTIONS.map(({ role, title, subtitle, Icon, iconBg, glow }) => (
              <TiltCard key={role} className="ag-role-card h-full">
                <button
                  type="button"
                  onClick={() => setAuthDialogRole(role)}
                  className={`spatial-glass group flex h-full w-full cursor-pointer flex-col justify-between rounded-3xl p-6 text-left transition-colors ${glow}`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border ${iconBg}`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <ArrowUpRight
                      className="h-5 w-5 text-slate-500 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-white"
                      aria-hidden="true"
                    />
                  </div>

                  <div className="mt-6">
                    <h3 className="text-lg font-bold tracking-tight text-white">{title}</h3>
                    <p className="mt-1 text-xs text-slate-400">{subtitle}</p>
                  </div>
                </button>
              </TiltCard>
            ))}
          </div>
        </section>

        {/* UN Sustainable Development Goals (SDG 11) + Quotes */}
        <section
          aria-label="UN Sustainable Development Goals and Quotes"
          className="ag-scroll-float spatial-glass mt-14 rounded-3xl p-6 sm:p-8"
        >
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            {/* SDG 11 & Core Slogans */}
            <div className="space-y-4 lg:col-span-5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
                  <Building2 className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                    UN Sustainable Development Goals
                  </p>
                  <h3 className="text-lg font-bold text-white">
                    SDG 11: Sustainable Cities and Communities
                  </h3>
                </div>
              </div>

              <ul className="space-y-2.5 pt-1 text-sm text-slate-200">
                {SDG_SLOGANS.map((line) => (
                  <li key={line} className="border-l-2 border-amber-400/60 pl-3 font-medium">
                    {line}
                  </li>
                ))}
              </ul>
            </div>

            {/* Famous Personality Quotes */}
            <div className="grid grid-cols-1 gap-4 border-t border-white/10 pt-6 lg:col-span-7 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
              {QUOTES.map((q) => (
                <blockquote key={q.author} className="space-y-1">
                  <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">{q.text}</p>
                  <footer className="text-xs font-semibold text-sky-300">{q.author}</footer>
                </blockquote>
              ))}
            </div>
          </div>
        </section>

        {/* Academic Disclaimer & Copyright */}
        <footer className="ag-scroll-float mt-14 border-t border-white/10 pt-7">
          <p className="mx-auto max-w-4xl text-center text-xs leading-relaxed text-slate-400">
            &quot;This website has been developed solely for academic and demonstration purposes as part of a
            college project. It is an independent platform and is not affiliated with, endorsed by, authorized
            by, or associated with any government agency, organization, or third-party authority. The website
            does not impersonate, manipulate, alter, steal, or unlawfully access any government portal,
            database, or information system. Any data displayed is either collected through the project&apos;s
            own monitoring system, obtained from publicly available sources, or simulated for educational
            purposes. This project is intended exclusively for research, learning, and innovation and should
            not be considered an official source of information.&quot;
          </p>

          {/* Spacing below disclaimer */}
          <div className="mt-10 text-center text-xs font-medium tracking-wide text-slate-300">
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
