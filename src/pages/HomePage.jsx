import React, { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  Building2,
  Eye,
  EyeOff,
  LogIn,
  MapPin,
  Radar,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import TiltCard from '../components/TiltCard';
import HamburgerNav from '../components/HamburgerNav';
import DriverDashboard from '../components/DriverDashboard';
import GovAdminDashboard from '../components/GovAdminDashboard';
import EmergencyDashboard from '../components/EmergencyDashboard';
import ToastRegion from '../components/ToastRegion';
import {
  getSavedUserSession,
  loginUnified,
  refreshCurrentUserSession,
  registerRegularUser,
  signOutUserSession,
  subscribeToUserProfiles,
} from '../services/dataService';

gsap.registerPlugin(ScrollTrigger);

const DEFAULT_SECTION_FOR_ROLE = {
  driver: 'radar',
  gov_admin: 'overview',
  emergency_services: 'dispatch',
};

const ROLE_LABELS = {
  driver: 'Driver',
  gov_admin: 'Government Admin',
  emergency_services: 'Emergency Services',
};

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

  const [authMode, setAuthMode] = useState('signin'); // 'signin' | 'signup'
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [phone, setPhone] = useState('');
  const [vehicleInfo, setVehicleInfo] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [authError, setAuthError] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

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

  useEffect(() => {
    if (session || !landingRef.current) return;
    const prefersReduced =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const ctx = gsap.context(() => {
      gsap.from('.ag-hero-item', {
        y: 20,
        opacity: 0,
        duration: 0.55,
        stagger: 0.08,
        ease: 'power3.out',
      });

      gsap.from('.ag-auth-card', {
        y: 24,
        rotateX: 5,
        opacity: 0,
        duration: 0.55,
        ease: 'power3.out',
        delay: 0.1,
      });

      gsap.utils.toArray('.ag-scroll-float').forEach((el) => {
        gsap.from(el, {
          y: 28,
          rotation: 0.8,
          opacity: 0,
          duration: 0.6,
          ease: 'power3.out',
          scrollTrigger: {
            trigger: el,
            start: 'top 88%',
            once: true,
          },
        });
      });

      gsap.to('.ag-parallax-orb', {
        yPercent: -16,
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

  // Keep active user session synced if an Admin updates their role live
  useEffect(() => {
    if (!session || session.is_super_admin) return;
    let cancelled = false;

    const syncRole = async () => {
      try {
        const refreshed = await refreshCurrentUserSession();
        if (cancelled || !refreshed) return;
        setSession((prev) => {
          if (!prev) return prev;
          if (refreshed.role !== prev.role) {
            setActiveSection(DEFAULT_SECTION_FOR_ROLE[refreshed.role] || 'radar');
            pushToast({
              type: 'info',
              title: 'Account Role Updated',
              message: `Your access is now ${ROLE_LABELS[refreshed.role] || refreshed.role}.`,
            });
            return refreshed;
          }
          if (
            refreshed.station_name !== prev.station_name ||
            refreshed.full_name !== prev.full_name
          ) {
            return refreshed;
          }
          return prev;
        });
      } catch {
        // Ignore transient background refresh errors
      }
    };

    syncRole();
    const unsub = subscribeToUserProfiles(() => {
      syncRole();
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [session?.account_key, session?.is_super_admin, pushToast]);

  const switchMode = (nextMode) => {
    setAuthMode(nextMode);
    setAuthError('');
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthSubmitting(true);

    try {
      const loggedSession =
        authMode === 'signup'
          ? await registerRegularUser({
              full_name: fullName,
              email,
              phone,
              password,
              vehicle_info: vehicleInfo,
              blood_group: bloodGroup,
            })
          : await loginUnified({ email, password });

      setSession(loggedSession);
      setActiveSection(DEFAULT_SECTION_FOR_ROLE[loggedSession.role] || 'radar');
      setAuthMode('signin');
      setPassword('');
      pushToast({
        type: 'success',
        title: `Signed in as ${loggedSession.full_name}`,
        message: ROLE_LABELS[loggedSession.role] || loggedSession.role,
      });
    } catch (err) {
      setAuthError(err?.message || 'Unable to sign in. Check your email and password.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSignOut = () => {
    signOutUserSession();
    setSession(null);
    setAuthMode('signin');
    setFullName('');
    setEmail('');
    setPassword('');
    setPhone('');
    setVehicleInfo('');
    setBloodGroup('');
    setAuthError('');
  };

  if (session) {
    return (
      <div className="min-h-[100dvh] bg-bg-page text-text-primary">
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
      className="relative min-h-[100dvh] overflow-x-hidden bg-bg-page text-text-primary"
    >
      {/* Subtle Architectural Neutral Depth Layer */}
      <div
        aria-hidden="true"
        className="ag-parallax-orb pointer-events-none fixed -top-40 -left-32 h-[28rem] w-[28rem] rounded-full bg-accent-subtle opacity-90 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="ag-parallax-orb pointer-events-none fixed top-1/3 -right-32 h-[24rem] w-[24rem] rounded-full bg-bg-sunken opacity-90 blur-3xl"
      />

      {/* Top-Left Brand & Tagline */}
      <header className="relative z-10 mx-auto max-w-6xl px-4 pt-6 sm:px-8 sm:pt-7">
        <div className="ag-hero-item flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-solid text-text-on-accent shadow-sm">
            <ShieldCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-text-primary sm:text-2xl">
              RoadKavachIndia
            </h1>
            <p className="text-sm font-semibold text-accent-text">
              “Detects the Danger. Connects the Help.”
            </p>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-6xl px-4 pt-6 pb-14 sm:px-8 sm:pt-10">
        {/* Hero + Single Unified Sign In / Create Account Card */}
        <section className="antigravity-perspective grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:items-center">
          <div className="ag-hero-item space-y-6 lg:col-span-6">
            <div>
              <h2 className="text-3xl font-extrabold tracking-tight text-text-primary sm:text-5xl sm:leading-[1.1]">
                Spot potholes early. Reach help faster.
              </h2>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-text-secondary sm:text-base">
                Sign in with your account to open your assigned workspace: Driver 100-metre hazard
                radar, Government complaint oversight, or Emergency dispatch response.
              </p>
            </div>

            {/* Isometric 3D Radar Preview */}
            <div className="iso-stage hidden h-52 items-center justify-start lg:flex">
              <div className="iso-grid-plane relative h-48 w-64 rounded-3xl border border-border-strong bg-bg-dark p-4 shadow-2xl">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-3xl opacity-15"
                  style={{
                    backgroundImage:
                      'linear-gradient(to right, var(--color-accent-on-dark) 1px, transparent 1px), linear-gradient(to bottom, var(--color-accent-on-dark) 1px, transparent 1px)',
                    backgroundSize: '26px 26px',
                  }}
                />
                <div className="iso-floating-layer relative flex h-full flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-border bg-bg-dark-sunken px-2.5 py-1 text-[10px] font-bold text-accent-on-dark">
                      <Radar className="h-3 w-3" aria-hidden="true" />
                      100m Range
                    </span>
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-danger-solid text-text-on-danger shadow-md">
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>

                  <div className="rounded-2xl border border-border-dark bg-bg-dark-sunken/90 px-3.5 py-2.5">
                    <p className="font-mono text-[10px] uppercase tracking-wider text-accent-on-dark">
                      Unified Access
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-text-inverse">
                      Driver · Government · Emergency
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Single Unified Login / Registration Card */}
          <div className="lg:col-span-6">
            <TiltCard maxTilt={4} className="ag-auth-card">
              <div className="glass-panel-strong rounded-3xl p-5 sm:p-7">
                <div
                  role="tablist"
                  aria-label="Account mode"
                  className="grid grid-cols-2 gap-1.5 rounded-2xl border border-border-default bg-bg-sunken p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authMode === 'signin'}
                    onClick={() => switchMode('signin')}
                    className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl text-sm font-bold transition-colors ${
                      authMode === 'signin'
                        ? 'bg-bg-surface text-accent-text shadow-sm'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    <LogIn className="h-4 w-4" aria-hidden="true" />
                    Sign In
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authMode === 'signup'}
                    onClick={() => switchMode('signup')}
                    className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl text-sm font-bold transition-colors ${
                      authMode === 'signup'
                        ? 'bg-bg-surface text-accent-text shadow-sm'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    <UserPlus className="h-4 w-4" aria-hidden="true" />
                    Create Account
                  </button>
                </div>

                <form onSubmit={handleAuthSubmit} className="mt-5 space-y-4">
                  {authMode === 'signup' && (
                    <div>
                      <label
                        htmlFor="auth-fullname"
                        className="mb-1.5 block text-xs font-semibold text-text-secondary"
                      >
                        Full Name
                      </label>
                      <input
                        id="auth-fullname"
                        type="text"
                        required
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g., Aarav Sharma"
                        className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3.5 text-base text-text-primary"
                      />
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="auth-email"
                      className="mb-1.5 block text-xs font-semibold text-text-secondary"
                    >
                      Email Address
                    </label>
                    <input
                      id="auth-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3.5 text-base text-text-primary"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="auth-password"
                      className="mb-1.5 block text-xs font-semibold text-text-secondary"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={authMode === 'signup' ? 6 : 1}
                        autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={
                          authMode === 'signup' ? 'At least 6 characters' : 'Enter your password'
                        }
                        className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface py-2 pr-11 pl-3.5 text-base text-text-primary"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute top-1/2 right-2 flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-text-muted hover:text-text-primary"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  {authMode === 'signup' && (
                    <>
                      <div>
                        <label
                          htmlFor="auth-phone"
                          className="mb-1.5 block text-xs font-semibold text-text-secondary"
                        >
                          Phone Number (Optional)
                        </label>
                        <input
                          id="auth-phone"
                          type="tel"
                          autoComplete="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+91 98XXXXXXXX"
                          className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3.5 text-base text-text-primary"
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="auth-vehicle"
                            className="mb-1.5 block text-xs font-semibold text-text-secondary"
                          >
                            Vehicle Info (Optional)
                          </label>
                          <input
                            id="auth-vehicle"
                            type="text"
                            value={vehicleInfo}
                            onChange={(e) => setVehicleInfo(e.target.value)}
                            placeholder="GJ-05-AB-1234"
                            className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3.5 text-base text-text-primary"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="auth-blood"
                            className="mb-1.5 block text-xs font-semibold text-text-secondary"
                          >
                            Blood Group (Optional)
                          </label>
                          <input
                            id="auth-blood"
                            type="text"
                            value={bloodGroup}
                            onChange={(e) => setBloodGroup(e.target.value)}
                            placeholder="O+"
                            className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3.5 text-base text-text-primary"
                          />
                        </div>
                      </div>
                    </>
                  )}

                  {authError && (
                    <p
                      role="alert"
                      className="rounded-xl border border-danger-border bg-danger-subtle px-3.5 py-2.5 text-xs font-medium text-danger-text"
                    >
                      {authError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={authSubmitting}
                    className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-accent-solid px-4 py-3 text-sm font-bold text-text-on-accent transition-colors hover:bg-accent-solid-hover disabled:opacity-60"
                  >
                    {authMode === 'signup' ? (
                      <UserPlus className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <LogIn className="h-4 w-4" aria-hidden="true" />
                    )}
                    {authSubmitting
                      ? 'Please wait...'
                      : authMode === 'signup'
                      ? 'Create Account'
                      : 'Sign In'}
                  </button>

                  <p className="text-center text-xs text-text-muted">
                    {authMode === 'signup'
                      ? 'New accounts open in Driver mode. Admins can assign Government or Emergency roles.'
                      : 'Regular users and Admins sign in from this screen.'}
                  </p>
                </form>
              </div>
            </TiltCard>
          </div>
        </section>

        {/* UN Sustainable Development Goals (SDG 11) + Quotes */}
        <section
          aria-label="UN Sustainable Development Goals and Quotes"
          className="ag-scroll-float glass-panel-strong mt-14 rounded-3xl p-6 sm:p-8"
        >
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-warning-border bg-warning-subtle text-warning-text">
                  <Building2 className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-warning-text">
                    UN Sustainable Development Goals
                  </p>
                  <h3 className="text-lg font-bold text-text-primary">
                    SDG 11: Sustainable Cities and Communities
                  </h3>
                </div>
              </div>

              <ul className="space-y-2.5 pt-1 text-sm text-text-primary">
                {SDG_SLOGANS.map((line) => (
                  <li key={line} className="border-l-2 border-accent-solid pl-3 font-medium">
                    {line}
                  </li>
                ))}
              </ul>
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-separator pt-6 lg:col-span-7 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
              {QUOTES.map((q) => (
                <blockquote key={q.author} className="space-y-1">
                  <p className="text-xs leading-relaxed text-text-secondary sm:text-sm">{q.text}</p>
                  <footer className="text-xs font-bold text-accent-text">{q.author}</footer>
                </blockquote>
              ))}
            </div>
          </div>
        </section>

        {/* Academic Disclaimer & Copyright */}
        <footer className="ag-scroll-float mt-14 border-t border-separator pt-7">
          <p className="mx-auto max-w-4xl text-center text-xs leading-relaxed text-text-muted">
            &quot;This website has been developed solely for academic and demonstration purposes as part of a
            college project. It is an independent platform and is not affiliated with, endorsed by, authorized
            by, or associated with any government agency, organization, or third-party authority. The website
            does not impersonate, manipulate, alter, steal, or unlawfully access any government portal,
            database, or information system. Any data displayed is either collected through the project&apos;s
            own monitoring system, obtained from publicly available sources, or simulated for educational
            purposes. This project is intended exclusively for research, learning, and innovation and should
            not be considered an official source of information.&quot;
          </p>

          <div className="mt-10 text-center text-xs font-semibold tracking-wide text-text-secondary">
            Owned by Biswajit Majumder. All Rights Reserved © 2026.
          </div>
        </footer>
      </main>

      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
