import React, { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  Ambulance,
  Building2,
  Car,
  Eye,
  EyeOff,
  Landmark,
  LogIn,
  MapPin,
  Radar,
  ShieldCheck,
  Siren,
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

const PILLARS = [
  { label: 'Driver', detail: '100m radar & SOS', Icon: Car },
  { label: 'Authority', detail: 'Complaint oversight', Icon: Landmark },
  { label: 'Emergency', detail: 'PIN rescue dispatch', Icon: Ambulance },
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

  const [authMode, setAuthMode] = useState('signin'); // 'signin' | 'signup'
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [phone, setPhone] = useState('');
  const [sosContactName, setSosContactName] = useState('');
  const [sosContactPhone, setSosContactPhone] = useState('');
  const [sosRelation, setSosRelation] = useState('Family');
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
        y: 18,
        opacity: 0,
        duration: 0.5,
        stagger: 0.08,
        ease: 'power3.out',
      });

      gsap.from('.ag-auth-card', {
        y: 22,
        rotateX: 4,
        opacity: 0,
        duration: 0.52,
        ease: 'power3.out',
        delay: 0.08,
      });

      gsap.utils.toArray('.ag-scroll-float').forEach((el) => {
        gsap.from(el, {
          y: 26,
          opacity: 0,
          duration: 0.55,
          ease: 'power3.out',
          scrollTrigger: {
            trigger: el,
            start: 'top 90%',
            once: true,
          },
        });
      });

      gsap.to('.ag-parallax-orb', {
        yPercent: -14,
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
              sos_contact_name: sosContactName,
              sos_contact_phone: sosContactPhone,
              sos_relation: sosRelation,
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
    setSosContactName('');
    setSosContactPhone('');
    setSosRelation('Family');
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
      {/* Subtle Architectural Depth Layer */}
      <div
        aria-hidden="true"
        className="ag-parallax-orb pointer-events-none fixed -top-44 -left-32 h-[30rem] w-[30rem] rounded-full bg-accent-subtle opacity-90 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="ag-parallax-orb pointer-events-none fixed top-1/3 -right-32 h-[26rem] w-[26rem] rounded-full bg-bg-sunken opacity-90 blur-3xl"
      />

      {/* Sticky Top Brand Header */}
      <header className="sticky top-0 z-30 border-b border-separator/80 bg-bg-surface/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-solid text-text-on-accent shadow-sm sm:h-11 sm:w-11 sm:rounded-2xl">
              <ShieldCheck className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-text-primary sm:text-xl">
                RoadKavachIndia
              </h1>
              <p className="text-xs font-semibold text-accent-text sm:text-sm">
                “Detects the Danger. Connects the Help.”
              </p>
            </div>
          </div>

          <div className="hidden items-center gap-2 sm:flex">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-border bg-accent-subtle px-3 py-1 text-xs font-semibold text-accent-text">
              <Radar className="h-3.5 w-3.5" aria-hidden="true" />
              UN SDG 11 Road Safety
            </span>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-6xl px-4 pt-7 pb-14 sm:px-8 sm:pt-11">
        {/* Hero Stage + Unified Account Access */}
        <section className="antigravity-perspective grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Left Column: Core Proposition + Spatial Radar Card */}
          <div className="space-y-6 lg:col-span-6 lg:pt-2">
            <div className="ag-hero-item space-y-3.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-border bg-accent-subtle px-3 py-1 text-xs font-bold text-accent-text">
                100m Hazard Radar &amp; Crash SOS
              </span>
              <h2 className="text-3xl font-extrabold tracking-tight text-text-primary sm:text-5xl sm:leading-[1.08]">
                Detect Potholes Early.
                <span className="block text-accent-text">Reach Help Faster.</span>
              </h2>
              <p className="max-w-xl text-sm leading-relaxed text-text-secondary sm:text-base">
                Get spoken 100-metre hazard warnings while driving, route pothole complaints to
                road authorities, and dispatch verified SOS alerts when impacts happen.
              </p>
            </div>

            {/* Live Safety Preview Telemetry Card */}
            <TiltCard maxTilt={5} className="ag-hero-item">
              <div className="relative overflow-hidden rounded-3xl border border-border-dark-subtle bg-bg-dark p-5 text-text-inverse shadow-xl">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 opacity-12"
                  style={{
                    backgroundImage:
                      'linear-gradient(to right, var(--color-accent-on-dark) 1px, transparent 1px), linear-gradient(to bottom, var(--color-accent-on-dark) 1px, transparent 1px)',
                    backgroundSize: '28px 28px',
                  }}
                />
                <div className="relative space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-border bg-bg-dark-sunken px-3 py-1 text-xs font-bold text-accent-on-dark">
                      <Radar className="h-3.5 w-3.5" aria-hidden="true" />
                      100m Active Range
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-danger-solid px-2.5 py-1 text-[11px] font-bold text-text-on-danger">
                      <MapPin className="h-3 w-3" aria-hidden="true" />
                      Live GPS
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-2xl border border-border-dark-subtle bg-bg-dark-sunken/90 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-text-inverse-muted">
                        Warning
                      </p>
                      <p className="font-mono mt-1 text-base font-extrabold text-accent-on-dark sm:text-lg">
                        100m
                      </p>
                    </div>
                    <div className="rounded-2xl border border-border-dark-subtle bg-bg-dark-sunken/90 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-text-inverse-muted">
                        Advisory
                      </p>
                      <p className="font-mono mt-1 text-base font-extrabold text-warning-border sm:text-lg">
                        20 km/h
                      </p>
                    </div>
                    <div className="rounded-2xl border border-border-dark-subtle bg-bg-dark-sunken/90 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-text-inverse-muted">
                        Rescue
                      </p>
                      <p className="font-mono mt-1 text-base font-extrabold text-success-border sm:text-lg">
                        4-Pin SOS
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </TiltCard>

            {/* Three Connected Workspaces */}
            <div className="ag-hero-item grid grid-cols-3 gap-2.5">
              {PILLARS.map(({ label, detail, Icon }) => (
                <div
                  key={label}
                  className="glass-panel rounded-2xl border border-border-subtle p-3 text-left"
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-accent-border bg-accent-subtle text-accent-text">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <p className="mt-2 text-xs font-bold text-text-primary sm:text-sm">{label}</p>
                  <p className="text-[11px] leading-snug text-text-secondary">{detail}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Right Column: Unified Account Card */}
          <div className="lg:col-span-6">
            <TiltCard maxTilt={3} className="ag-auth-card">
              <div className="glass-panel-strong rounded-3xl p-5 shadow-xl sm:p-7">
                <div className="mb-4 flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-bold tracking-tight text-text-primary">
                      {authMode === 'signin' ? 'Sign In to RoadKavachIndia' : 'Create Your Account'}
                    </h3>
                    <p className="text-xs text-text-secondary">
                      {authMode === 'signin'
                        ? 'Enter your email and password to open your dashboard.'
                        : 'Register with your own phone and emergency SOS contact.'}
                    </p>
                  </div>
                </div>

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

                <form onSubmit={handleAuthSubmit} className="mt-5 space-y-3.5">
                  {authMode === 'signup' && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="auth-fullname"
                          className="mb-1 block text-xs font-semibold text-text-secondary"
                        >
                          Full Name <span className="text-danger-text">*</span>
                        </label>
                        <input
                          id="auth-fullname"
                          type="text"
                          required
                          autoComplete="name"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Your full name"
                          className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3.5 text-base text-text-primary"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="auth-phone"
                          className="mb-1 block text-xs font-semibold text-text-secondary"
                        >
                          Mobile Number <span className="text-danger-text">*</span>
                        </label>
                        <input
                          id="auth-phone"
                          type="tel"
                          required
                          autoComplete="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+91 mobile number"
                          className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3.5 text-base text-text-primary"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="auth-email"
                      className="mb-1 block text-xs font-semibold text-text-secondary"
                    >
                      Email Address <span className="text-danger-text">*</span>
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
                      className="mb-1 block text-xs font-semibold text-text-secondary"
                    >
                      Password <span className="text-danger-text">*</span>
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
                          authMode === 'signup' ? 'Minimum 6 characters' : 'Enter your password'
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
                      <div className="space-y-3 rounded-2xl border border-danger-border bg-danger-subtle p-3.5">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-danger-text">
                          <Siren className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Emergency SOS Contact</span>
                        </div>
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          <div>
                            <label
                              htmlFor="auth-sos-name"
                              className="mb-1 block text-xs font-semibold text-text-primary"
                            >
                              Contact Name <span className="text-danger-text">*</span>
                            </label>
                            <input
                              id="auth-sos-name"
                              type="text"
                              required
                              value={sosContactName}
                              onChange={(e) => setSosContactName(e.target.value)}
                              placeholder="Guardian or family name"
                              className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3 text-base text-text-primary"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="auth-sos-phone"
                              className="mb-1 block text-xs font-semibold text-text-primary"
                            >
                              SOS Mobile Number <span className="text-danger-text">*</span>
                            </label>
                            <input
                              id="auth-sos-phone"
                              type="tel"
                              required
                              value={sosContactPhone}
                              onChange={(e) => setSosContactPhone(e.target.value)}
                              placeholder="+91 emergency number"
                              className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3 text-base text-text-primary"
                            />
                          </div>
                        </div>
                        <div>
                          <label
                            htmlFor="auth-sos-relation"
                            className="mb-1 block text-xs font-semibold text-text-primary"
                          >
                            Relationship
                          </label>
                          <input
                            id="auth-sos-relation"
                            type="text"
                            value={sosRelation}
                            onChange={(e) => setSosRelation(e.target.value)}
                            placeholder="Family, Spouse, Friend"
                            className="min-h-10 w-full rounded-xl border border-border-default bg-bg-surface px-3 text-sm text-text-primary"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="auth-vehicle"
                            className="mb-1 block text-xs font-semibold text-text-secondary"
                          >
                            Vehicle Number (Optional)
                          </label>
                          <input
                            id="auth-vehicle"
                            type="text"
                            value={vehicleInfo}
                            onChange={(e) => setVehicleInfo(e.target.value)}
                            placeholder="Registration number"
                            className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3.5 text-base text-text-primary"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="auth-blood"
                            className="mb-1 block text-xs font-semibold text-text-secondary"
                          >
                            Blood Group (Optional)
                          </label>
                          <input
                            id="auth-blood"
                            type="text"
                            value={bloodGroup}
                            onChange={(e) => setBloodGroup(e.target.value)}
                            placeholder="e.g., B+"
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
                      ? 'New accounts open in Driver mode. Admins assign Authority or Emergency roles.'
                      : 'Drivers, Authorities, Emergency Units, and Admin sign in here.'}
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

            <div className="grid grid-cols-1 gap-3.5 border-t border-separator pt-6 lg:col-span-7 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
              {QUOTES.map((q) => (
                <blockquote
                  key={q.author}
                  className="rounded-2xl border border-border-subtle bg-bg-sunken/70 p-4 space-y-1.5"
                >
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
