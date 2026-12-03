import React, { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  AlertTriangle,
  Ambulance,
  ArrowDown,
  Car,
  ChevronDown,
  Eye,
  EyeOff,
  LogIn,
  Moon,
  Navigation,
  Quote,
  Radar,
  ShieldCheck,
  Siren,
  Sun,
  UserPlus,
} from 'lucide-react';
import { BrandEmblem, BrandWordmark } from '../components/BrandEmblem';
import HamburgerNav, { useThemeToggle } from '../components/HamburgerNav';
import TiltCard from '../components/TiltCard';

gsap.registerPlugin(ScrollTrigger);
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

const DEFAULT_SECTION_FOR_ROLE = {
  driver: 'radar',
  gov_admin: 'overview',
  emergency_services: 'dispatch',
};

const ROLE_LABELS = {
  driver: 'Driver',
  gov_admin: 'Government Admin',
  emergency_services: 'Emergency Services (ESV)',
};

const ESV_SERVICES = [
  'Ambulance 108',
  'Fire & Rescue',
  'Highway Police Patrol',
  'Trauma & Tow Support',
  'Hospital Rapid Response',
];

const SHOWCASE_CARDS = [
  {
    id: 'radar',
    badge: '100m Radar',
    region: 'Monsoon & Urban Corridors',
    title: 'Early Pothole Warning',
    image: '/media/hazard-radar.jpg',
    description:
      'Warns drivers 100 metres ahead using live location and speaks clear slow-down alerts before impact.',
    footer: 'Live 100m Alerts Active',
  },
  {
    id: 'routing',
    badge: 'Street Nav',
    region: 'Expressways & Arterials',
    title: 'Google Maps-Style Routing',
    image: '/media/hero-road.jpg',
    description:
      'Search Indian cities, landmarks, or streets to generate turn-by-turn routes highlighting hazardous potholes along the drive.',
    footer: 'Turn-by-Turn Directions',
  },
  {
    id: 'civic',
    badge: 'Authority',
    region: 'Municipal Oversight',
    title: 'Civic Complaint Repair',
    image: '/media/civic-repair.jpg',
    description:
      'Drivers pin hazards directly on the map while Road Authorities triage complaints, assign safe speeds, and mark repairs resolved.',
    footer: 'Direct Authority Sync',
  },
  {
    id: 'esv',
    badge: 'ESV Rescue',
    region: '108 & Crash Response',
    title: 'Shake & Impact SOS Dispatch',
    image: '/media/emergency-response.jpg',
    description:
      'Detects sudden vehicle crashes and brisk phone shakes to generate 4-digit Shield PINs for families and nearby ESV ambulances.',
    footer: 'PIN-Verified Emergency Channel',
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
  const [isDark, setIsDark] = useThemeToggle();

  const [authMode, setAuthMode] = useState('signin'); // 'signin' | 'signup'
  const [accountType, setAccountType] = useState('driver'); // 'driver' | 'esv'

  // Shared credentials
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Driver registration details
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [sosContactName, setSosContactName] = useState('');
  const [sosContactPhone, setSosContactPhone] = useState('');
  const [sosRelation, setSosRelation] = useState('Family');
  const [vehicleInfo, setVehicleInfo] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');

  // ESV (Emergency Services Vehicle) registration details
  const [esvOwnerName, setEsvOwnerName] = useState('');
  const [esvPhone, setEsvPhone] = useState('');
  const [esvVehicleNumber, setEsvVehicleNumber] = useState('');
  const [esvServiceType, setEsvServiceType] = useState('Ambulance 108');
  const [esvStationName, setEsvStationName] = useState('');

  const [authError, setAuthError] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [toasts, setToasts] = useState([]);
  const landingRef = useRef(null);

  const pushToast = useCallback((toast) => {
    const id = `rk-t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts([{ id, ...toast }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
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
        duration: 0.55,
        stagger: 0.08,
        ease: 'power3.out',
      });

      gsap.to('.ag-float-badge', {
        y: -4,
        duration: 2.6,
        stagger: 0.2,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
      });

      gsap.from('.ag-showcase-heading', {
        y: 20,
        opacity: 0,
        duration: 0.55,
        ease: 'power2.out',
        scrollTrigger: {
          trigger: '.ag-showcase-heading',
          start: 'top 95%',
          once: true,
        },
      });

      gsap.from('.ag-showcase-card', {
        y: 26,
        opacity: 0,
        duration: 0.55,
        stagger: 0.1,
        ease: 'power2.out',
        scrollTrigger: {
          trigger: '.ag-showcase-grid',
          start: 'top 94%',
          once: true,
        },
      });

      gsap.from('.ag-sdg-left', {
        x: -22,
        opacity: 0,
        duration: 0.55,
        ease: 'power2.out',
        scrollTrigger: {
          trigger: '.ag-sdg-section',
          start: 'top 94%',
          once: true,
        },
      });

      gsap.from('.ag-quote-item', {
        x: 24,
        opacity: 0,
        duration: 0.5,
        stagger: 0.1,
        ease: 'power2.out',
        scrollTrigger: {
          trigger: '.ag-sdg-section',
          start: 'top 92%',
          once: true,
        },
      });
    }, landingRef);

    return () => ctx.revert();
  }, [session]);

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
        // Ignore transient refresh errors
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

  const resetFormFields = () => {
    setAuthMode('signin');
    setAccountType('driver');
    setFullName('');
    setEmail('');
    setPassword('');
    setPhone('');
    setSosContactName('');
    setSosContactPhone('');
    setSosRelation('Family');
    setVehicleInfo('');
    setBloodGroup('');
    setEsvOwnerName('');
    setEsvPhone('');
    setEsvVehicleNumber('');
    setEsvServiceType('Ambulance 108');
    setEsvStationName('');
    setAuthError('');
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthSubmitting(true);

    try {
      const loggedSession =
        authMode === 'signup'
          ? accountType === 'esv'
            ? await registerRegularUser({
                account_type: 'esv',
                full_name: esvOwnerName,
                email,
                phone: esvPhone,
                password,
                vehicle_info: esvVehicleNumber,
                service_type: esvServiceType,
                station_name: esvStationName || esvServiceType,
              })
            : await registerRegularUser({
                account_type: 'driver',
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
    resetFormFields();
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
            onChangeSection={setActiveSection}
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
            onChangeSection={setActiveSection}
            pushToast={pushToast}
          />
        )}

        <ToastRegion toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  return (
    <div ref={landingRef} className="min-h-[100dvh] overflow-x-hidden bg-bg-page text-text-primary">
      {/* RiverPulse-Style Floating Glass Pill Navbar */}
      <header className="fixed inset-x-0 top-0 z-40">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6 sm:py-4">
          <a
            href="#top"
            className="flex items-center gap-2 rounded-full bg-bg-surface/92 px-3 py-1.5 text-sm font-bold shadow-md ring-1 ring-border-subtle backdrop-blur-md"
          >
            <BrandEmblem className="h-7 w-7" />
            <BrandWordmark compact={true} />
          </a>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              aria-label="Toggle theme"
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-bg-surface/92 text-text-primary shadow-md ring-1 ring-border-subtle backdrop-blur-md transition-transform hover:scale-105"
            >
              {isDark ? (
                <Sun className="h-4 w-4 text-warning-text" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4 text-text-secondary" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* HERO SECTION WITH AMBIENT ROAD VIDEO CLIP & INTEGRATED ACCOUNT PORTAL */}
      <section
        id="top"
        className="relative flex min-h-[100svh] w-full items-center overflow-hidden bg-bg-dark text-text-inverse"
      >
        <video
          autoPlay
          muted
          loop
          playsInline
          poster="/media/hero-road.jpg"
          className="absolute inset-0 h-full w-full object-cover"
        >
          <source src="/media/hero-road.mp4" type="video/mp4" />
        </video>

        {/* Deep River Blue Gradient Overlay matching RiverPulse palette */}
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(11,60,93,0.78) 0%, rgba(11,60,93,0.58) 45%, rgba(6,24,42,0.94) 100%)',
          }}
        />

        <div className="relative z-10 mx-auto w-full max-w-6xl px-4 pt-18 pb-10 sm:px-6 lg:pt-24 lg:pb-16">
          <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-10">
            {/* Hero Identity + Value Proposition */}
            <div className="space-y-3 lg:col-span-6 lg:space-y-5">
              <div className="ag-hero-item ag-float-badge inline-flex w-fit items-center gap-2 rounded-full border border-border-dark bg-bg-dark-sunken/60 px-3 py-1 text-[11px] font-semibold text-accent-on-dark backdrop-blur">
                <Radar className="h-3.5 w-3.5" aria-hidden="true" />
                Real-time Road Radar · Street Navigation · Crash SOS
              </div>

              <div className="ag-hero-item">
                <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl lg:text-6xl">
                  <BrandWordmark onDark={true} />
                </h1>
                <p className="mt-1 text-sm font-medium text-accent-on-dark sm:text-lg">
                  “Detects the Danger. Connects the Help.”
                </p>
              </div>

              <p className="ag-hero-item hidden max-w-xl text-sm leading-relaxed text-text-inverse-muted sm:block sm:text-base">
                Real-time 100-metre road hazard warnings, turn-by-turn navigation, municipal pothole
                reporting, and PIN-verified emergency rescue dispatch across India.
              </p>

              <div className="ag-hero-item flex flex-wrap gap-2 text-[11px] font-semibold">
                <span className="ag-float-badge inline-flex items-center gap-1.5 rounded-full border border-border-dark bg-bg-dark-sunken/50 px-3 py-1 text-text-inverse backdrop-blur">
                  <Navigation className="h-3 w-3 text-accent-on-dark" aria-hidden="true" />
                  100m Alerts
                </span>
                <span className="ag-float-badge inline-flex items-center gap-1.5 rounded-full border border-border-dark bg-bg-dark-sunken/50 px-3 py-1 text-text-inverse backdrop-blur">
                  <Siren className="h-3 w-3 text-danger-border" aria-hidden="true" />
                  Shake &amp; Crash SOS
                </span>
                <span className="ag-float-badge inline-flex items-center gap-1.5 rounded-full border border-border-dark bg-bg-dark-sunken/50 px-3 py-1 text-text-inverse backdrop-blur">
                  <ShieldCheck className="h-3 w-3 text-success-border" aria-hidden="true" />
                  Authority &amp; ESV
                </span>
              </div>

              <a
                href="#operations"
                className="hidden w-fit items-center gap-2 pt-3 text-xs font-semibold uppercase tracking-[0.25em] text-text-inverse-muted hover:text-text-inverse lg:inline-flex"
              >
                <ArrowDown className="h-3.5 w-3.5 animate-bounce" aria-hidden="true" />
                Scroll to explore
              </a>
            </div>

            {/* Integrated Unified Sign In / Create Account Card (Driver & ESV) */}
            <div id="auth-portal" className="ag-hero-item antigravity-perspective lg:col-span-6">
              <TiltCard maxTilt={3} className="w-full">
                <div className="rounded-2xl border border-border-subtle bg-bg-surface/96 p-4 text-text-primary shadow-2xl backdrop-blur-md sm:p-6">
                <div
                  role="tablist"
                  aria-label="Account mode"
                  className="grid grid-cols-2 gap-1 rounded-xl border border-border-subtle bg-bg-sunken p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authMode === 'signin'}
                    onClick={() => switchMode('signin')}
                    className={`flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg text-sm font-bold transition-colors ${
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
                    className={`flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg text-sm font-bold transition-colors ${
                      authMode === 'signup'
                        ? 'bg-bg-surface text-accent-text shadow-sm'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    <UserPlus className="h-4 w-4" aria-hidden="true" />
                    Create Account
                  </button>
                </div>

                <form onSubmit={handleAuthSubmit} className="mt-4 space-y-3">
                  {/* Account Role Selection RIGHT ABOVE Full Name during Create Account */}
                  {authMode === 'signup' && (
                    <div>
                      <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-text-secondary">
                        Select Account Type <span className="text-danger-text">*</span>
                      </span>
                      <div
                        role="radiogroup"
                        aria-label="Registration role type"
                        className="grid grid-cols-2 gap-2"
                      >
                        <button
                          type="button"
                          role="radio"
                          aria-checked={accountType === 'driver'}
                          onClick={() => {
                            setAccountType('driver');
                            setAuthError('');
                          }}
                          className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 text-xs font-bold transition-colors sm:text-sm ${
                            accountType === 'driver'
                              ? 'border-accent-solid bg-accent-subtle text-accent-text shadow-xs'
                              : 'border-border-default bg-bg-page text-text-secondary hover:text-text-primary'
                          }`}
                        >
                          <Car className="h-4 w-4" aria-hidden="true" />
                          Driver
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={accountType === 'esv'}
                          onClick={() => {
                            setAccountType('esv');
                            setAuthError('');
                          }}
                          className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 text-xs font-bold transition-colors sm:text-sm ${
                            accountType === 'esv'
                              ? 'border-danger-solid bg-danger-subtle text-danger-text shadow-xs'
                              : 'border-border-default bg-bg-page text-text-secondary hover:text-text-primary'
                          }`}
                        >
                          <Ambulance className="h-4 w-4" aria-hidden="true" />
                          ESV (Emergency)
                        </button>
                      </div>
                    </div>
                  )}

                  {/* DRIVER FIELDS */}
                  {authMode === 'signup' && accountType === 'driver' && (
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
                          className="min-h-11 w-full rounded-xl border border-border-default bg-bg-page px-3.5 text-base text-text-primary focus:border-accent-solid focus:bg-bg-surface focus:outline-none"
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
                          className="min-h-11 w-full rounded-xl border border-border-default bg-bg-page px-3.5 text-base text-text-primary focus:border-accent-solid focus:bg-bg-surface focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  {/* ESV (EMERGENCY SERVICES VEHICLE) FIELDS */}
                  {authMode === 'signup' && accountType === 'esv' && (
                    <div className="space-y-3 rounded-2xl border border-danger-border bg-danger-subtle/50 p-3">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="auth-esv-owner"
                            className="mb-1 block text-xs font-semibold text-text-primary"
                          >
                            Vehicle Owner Name <span className="text-danger-text">*</span>
                          </label>
                          <input
                            id="auth-esv-owner"
                            type="text"
                            required
                            value={esvOwnerName}
                            onChange={(e) => setEsvOwnerName(e.target.value)}
                            placeholder="Owner / Operator full name"
                            className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3 text-base text-text-primary focus:border-accent-solid focus:outline-none"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="auth-esv-phone"
                            className="mb-1 block text-xs font-semibold text-text-primary"
                          >
                            Phone Number <span className="text-danger-text">*</span>
                          </label>
                          <input
                            id="auth-esv-phone"
                            type="tel"
                            required
                            value={esvPhone}
                            onChange={(e) => setEsvPhone(e.target.value)}
                            placeholder="+91 contact number"
                            className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3 text-base text-text-primary focus:border-accent-solid focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="auth-esv-vehicle"
                            className="mb-1 block text-xs font-semibold text-text-primary"
                          >
                            Vehicle Number <span className="text-danger-text">*</span>
                          </label>
                          <input
                            id="auth-esv-vehicle"
                            type="text"
                            required
                            value={esvVehicleNumber}
                            onChange={(e) => setEsvVehicleNumber(e.target.value.toUpperCase())}
                            placeholder="e.g., GJ-01-EM-0108"
                            className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3 text-base text-text-primary focus:border-accent-solid focus:outline-none"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="auth-esv-service"
                            className="mb-1 block text-xs font-semibold text-text-primary"
                          >
                            Services Associated <span className="text-danger-text">*</span>
                          </label>
                          <select
                            id="auth-esv-service"
                            value={esvServiceType}
                            onChange={(e) => setEsvServiceType(e.target.value)}
                            className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3 text-sm font-semibold text-text-primary focus:border-accent-solid focus:outline-none"
                          >
                            {ESV_SERVICES.map((svc) => (
                              <option key={svc} value={svc}>
                                {svc}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="auth-esv-station"
                          className="mb-1 block text-xs font-semibold text-text-secondary"
                        >
                          Station / Dispatch Base (Optional)
                        </label>
                        <input
                          id="auth-esv-station"
                          type="text"
                          value={esvStationName}
                          onChange={(e) => setEsvStationName(e.target.value)}
                          placeholder="Hospital, Fire Station, or Control Post"
                          className="min-h-10 w-full rounded-xl border border-border-default bg-bg-surface px-3 text-sm text-text-primary focus:border-accent-solid focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  {/* EMAIL & PASSWORD (Both Sign In & Create Account) */}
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
                      className="min-h-11 w-full rounded-xl border border-border-default bg-bg-page px-3.5 text-base text-text-primary focus:border-accent-solid focus:bg-bg-surface focus:outline-none"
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
                        className="min-h-11 w-full rounded-xl border border-border-default bg-bg-page py-2 pr-11 pl-3.5 text-base text-text-primary focus:border-accent-solid focus:bg-bg-surface focus:outline-none"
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

                  {/* Driver SOS Contact & Optional Vehicle Fields */}
                  {authMode === 'signup' && accountType === 'driver' && (
                    <>
                      <div className="space-y-2 rounded-2xl border border-danger-border bg-danger-subtle/70 p-3">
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
                              placeholder="Guardian or family"
                              className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3 text-base text-text-primary"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="auth-sos-phone"
                              className="mb-1 block text-xs font-semibold text-text-primary"
                            >
                              SOS Phone <span className="text-danger-text">*</span>
                            </label>
                            <input
                              id="auth-sos-phone"
                              type="tel"
                              required
                              value={sosContactPhone}
                              onChange={(e) => setSosContactPhone(e.target.value)}
                              placeholder="+91 SOS number"
                              className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface px-3 text-base text-text-primary"
                            />
                          </div>
                        </div>
                      </div>

                      <details className="rounded-xl border border-border-subtle bg-bg-sunken/70 px-3 py-2 text-xs">
                        <summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-text-secondary">
                          <span>Optional vehicle &amp; relation details</span>
                          <ChevronDown className="h-4 w-4 text-text-muted" aria-hidden="true" />
                        </summary>
                        <div className="mt-2.5 grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-3">
                          <div>
                            <label
                              htmlFor="auth-sos-relation"
                              className="mb-1 block text-[11px] font-semibold text-text-secondary"
                            >
                              SOS Relation
                            </label>
                            <input
                              id="auth-sos-relation"
                              type="text"
                              value={sosRelation}
                              onChange={(e) => setSosRelation(e.target.value)}
                              placeholder="Family"
                              className="min-h-10 w-full rounded-xl border border-border-default bg-bg-surface px-2.5 text-sm text-text-primary"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="auth-vehicle"
                              className="mb-1 block text-[11px] font-semibold text-text-secondary"
                            >
                              Vehicle No.
                            </label>
                            <input
                              id="auth-vehicle"
                              type="text"
                              value={vehicleInfo}
                              onChange={(e) => setVehicleInfo(e.target.value)}
                              placeholder="Optional"
                              className="min-h-10 w-full rounded-xl border border-border-default bg-bg-surface px-2.5 text-sm text-text-primary"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="auth-blood"
                              className="mb-1 block text-[11px] font-semibold text-text-secondary"
                            >
                              Blood Group
                            </label>
                            <input
                              id="auth-blood"
                              type="text"
                              value={bloodGroup}
                              onChange={(e) => setBloodGroup(e.target.value)}
                              placeholder="e.g., B+"
                              className="min-h-10 w-full rounded-xl border border-border-default bg-bg-surface px-2.5 text-sm text-text-primary"
                            />
                          </div>
                        </div>
                      </details>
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
                    className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-accent-solid px-4 py-3 text-sm font-bold text-text-on-accent shadow-sm transition-colors hover:bg-accent-solid-hover disabled:opacity-60"
                  >
                    {authMode === 'signup' ? (
                      <UserPlus className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <LogIn className="h-4 w-4" aria-hidden="true" />
                    )}
                    {authSubmitting
                      ? 'Please wait...'
                      : authMode === 'signup'
                      ? accountType === 'esv'
                        ? 'Create ESV Account'
                        : 'Create Account'
                      : 'Sign In'}
                  </button>

                  <p className="text-center text-[11px] text-text-muted">
                    {authMode === 'signup'
                      ? accountType === 'esv'
                        ? 'Registers ESV vehicle & dispatch access. Admin manages all roles.'
                        : 'Starts as Driver. Admin assigns Authority or ESV roles anytime.'
                      : 'Drivers, Authorities, ESV Units, and Admin sign in here.'}
                  </p>
                </form>
                </div>
              </TiltCard>
            </div>
          </div>
        </div>
      </section>

      {/* RIVERPULSE-STYLE OPERATIONS GALLERY SECTION */}
      <section id="operations" className="bg-bg-page py-14 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="ag-showcase-heading mb-8 sm:mb-10">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-accent-aqua">
              Road Safety Network
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-accent-text sm:text-4xl">
              Highways, Repair Crews &amp; ESV Units
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-text-secondary">
              Unified road hazard surveillance combining live commuter alerts, street navigation, civic
              repairs, and trauma dispatch.
            </p>
          </div>

          <div className="ag-showcase-grid antigravity-perspective grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {SHOWCASE_CARDS.map((card) => (
              <TiltCard key={card.id} maxTilt={4.5} className="ag-showcase-card flex h-full flex-col">
                <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-border-subtle bg-bg-surface shadow-md transition-all duration-300 hover:-translate-y-1 hover:shadow-xl">
                  <div className="relative aspect-[4/3] overflow-hidden">
                    <img
                      src={card.image}
                      alt={card.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-1/2"
                      style={{
                        background: 'linear-gradient(to top, rgba(6,18,32,0.82), transparent)',
                      }}
                    />
                    <span className="ag-subtle-float absolute top-3 right-3 rounded-full bg-accent-aqua px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-text-on-accent shadow-sm">
                      {card.badge}
                    </span>
                    <div className="absolute bottom-3 left-3 text-text-inverse">
                      <p className="text-[10px] font-semibold uppercase tracking-widest text-text-inverse-muted">
                        {card.region}
                      </p>
                      <h3 className="text-base font-bold leading-tight">{card.title}</h3>
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-4 text-xs leading-relaxed text-text-secondary sm:p-5 sm:text-sm">
                    <p className="mb-3">{card.description}</p>
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-accent-text">
                      <Radar className="h-3.5 w-3.5 text-accent-aqua" aria-hidden="true" />
                      <span>{card.footer}</span>
                    </div>
                  </div>
                </article>
              </TiltCard>
            ))}
          </div>
        </div>
      </section>

      {/* DEEP RIVER-BLUE SDG 11 SECTION WITH RADIAL AQUA GLOW (RiverPulse aesthetic) */}
      <section
        aria-label="UN Sustainable Development Goals and Quotes"
        className="ag-sdg-section relative overflow-hidden bg-bg-dark py-16 text-text-inverse sm:py-24"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            background:
              'radial-gradient(800px 400px at 20% 30%, #328CC1 0%, transparent 60%), radial-gradient(600px 300px at 80% 70%, #328CC1 0%, transparent 60%)',
          }}
        />

        <div className="relative mx-auto grid max-w-6xl grid-cols-1 gap-10 px-4 sm:px-6 lg:grid-cols-12">
          <div className="ag-sdg-left space-y-5 lg:col-span-5">
            <div className="inline-flex h-14 w-14 items-center justify-center rounded-xl bg-accent-aqua text-2xl font-extrabold text-text-on-accent shadow-md">
              11
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-accent-on-dark">
                UN Sustainable Development Goals
              </p>
              <h2 className="mt-2 text-2xl font-bold leading-tight text-text-inverse sm:text-3xl">
                SDG 11: Sustainable Cities and Communities
              </h2>
            </div>

            <ul className="space-y-2.5 text-sm text-text-inverse">
              {SDG_SLOGANS.map((line) => (
                <li key={line} className="border-l-2 border-accent-on-dark pl-3 font-medium">
                  {line}
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-4 lg:col-span-7">
            {QUOTES.map((q) => (
              <blockquote
                key={q.author}
                className="ag-quote-item relative rounded-xl border border-border-dark bg-bg-dark-sunken/50 p-5 pl-12 backdrop-blur transition-transform duration-300 hover:-translate-y-0.5 hover:border-accent-aqua/60"
              >
                <Quote
                  className="absolute top-5 left-4 h-5 w-5 text-accent-on-dark"
                  aria-hidden="true"
                />
                <p className="text-xs leading-relaxed text-text-inverse sm:text-sm">{q.text}</p>
                <footer className="mt-2 text-xs font-bold text-accent-on-dark">{q.author}</footer>
              </blockquote>
            ))}
          </div>
        </div>
      </section>

      {/* ACADEMIC DISCLAIMER BAND (Spread across full bottom width) */}
      <section
        aria-label="Academic Disclaimer"
        className="w-full border-t border-danger-border/45 bg-bg-surface px-4 py-8 sm:px-8 lg:px-14"
      >
        <div className="w-full">
          <div className="mb-2.5 flex items-center gap-2.5">
            <AlertTriangle className="h-5 w-5 shrink-0 text-danger-text" aria-hidden="true" />
            <h3 className="text-base font-bold text-danger-text">Academic Disclaimer</h3>
          </div>
          <p className="w-full text-xs leading-relaxed text-text-secondary sm:text-sm">
            &quot;This website has been developed solely for academic and demonstration purposes as part of
            a college project. It is an independent platform and is not affiliated with, endorsed by,
            authorized by, or associated with any government agency, organization, or third-party
            authority. The website does not impersonate, manipulate, alter, steal, or unlawfully access
            any government portal, database, or information system. Any data displayed is either
            collected through the project&apos;s own monitoring system, obtained from publicly available
            sources, or simulated for educational purposes. This project is intended exclusively for
            research, learning, and innovation and should not be considered an official source of
            information.&quot;
          </p>
        </div>
      </section>

      {/* BRANDED NAVY FOOTER (RiverPulse Footer aesthetic) */}
      <footer className="border-t border-border-dark-subtle bg-bg-dark py-8 text-center text-text-inverse">
        <div className="mx-auto max-w-6xl px-4">
          <div className="mb-3 flex items-center justify-center gap-2.5">
            <BrandEmblem className="h-8 w-8" />
            <BrandWordmark compact={true} onDark={true} />
          </div>
          <p className="text-xs font-medium text-text-inverse-muted">
            Owned by Biswajit Majumder. All Rights Reserved © 2026.
          </p>
        </div>
      </footer>

      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
