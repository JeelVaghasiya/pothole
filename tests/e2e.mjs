import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { createClient } from '@supabase/supabase-js';

const BASE_URL = process.env.E2E_URL || 'http://localhost:5190';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

function loadEnv() {
  const envPath = path.resolve('.env');
  const vars = { ...process.env };
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim();
      if (!(key in vars)) vars[key] = val;
    }
  }
  return vars;
}

async function runE2E() {
  const env = loadEnv();
  const adminEmail = env.VITE_ADMIN_EMAIL || 'admin@roadkavach.in';
  const adminPassword = env.VITE_ADMIN_PASSWORD || 'RoadKavachAdmin@2026';
  const supabase =
    env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY
      ? createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY)
      : null;

  const testTs = Date.now();
  const testUserEmail = `e2e-user-${testTs}@test.local`;
  const testFamilyEmail = `e2e-family-${testTs}@test.local`;
  const testEsvEmail = `e2e-esv-${testTs}@test.local`;
  const testUserPass = 'Pass@1234';

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu'],
  });

  const consoleErrors = [];
  const pageErrors = [];

  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      geolocation: { latitude: 23.0225, longitude: 72.5714 },
      permissions: ['geolocation'],
    });

    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (!text.includes('fonts.googleapis.com')) {
          consoleErrors.push(text);
        }
      }
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    console.log('1. Testing RoadKavachIndia Unified Homepage (/)...');
    await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('text=RoadKavachIndia', { timeout: 10000 });

    const bodyText = await page.locator('body').textContent();
    assert(bodyText.includes('Detects the Danger. Connects the Help.'), 'Missing top-left tagline');
    assert(!bodyText.includes('A. Sign Up as a Driver'), 'Old 3-card Driver option still visible');
    assert(!bodyText.includes('B. Sign Up as a Government Admin'), 'Old 3-card Admin option still visible');
    assert(!bodyText.includes('C. Sign Up Emergency Services'), 'Old 3-card Emergency option still visible');
    assert(bodyText.includes('SDG 11: Sustainable Cities and Communities'), 'Missing SDG 11 section');
    assert(bodyText.includes('Every pothole reported is an accident prevented.'), 'Missing PDF slogan');
    assert(bodyText.includes('Owned by Biswajit Majumder. All Rights Reserved © 2026.'), 'Missing footer ownership');
    console.log('   ✓ Homepage single login UI, tagline, SDG 11, disclaimer & footer verified');

    // Verify Sign In card fits reasonably on mobile with zero horizontal overflow
    await page.setViewportSize({ width: 375, height: 667 });
    await page.waitForTimeout(300);
    const mobileHome = await page.evaluate(() => {
      const cardRect = document.querySelector('#auth-portal')?.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        cardTop: cardRect ? cardRect.top : 9999,
      };
    });
    assert.equal(mobileHome.overflow, false, 'Homepage overflows horizontally on 375x667 portrait');
    assert(mobileHome.cardTop < 320, `Account card starts too far down on mobile (top=${mobileHome.cardTop}px)`);
    await page.setViewportSize({ width: 1280, height: 840 });

    console.log('2. Creating regular Driver account + testing Google Maps Navigation & Shake SOS...');
    await page.getByRole('tab', { name: /Create Account/i }).click();
    await page.getByRole('radio', { name: /^Driver$/i }).click();
    await page.fill('#auth-fullname', 'Karan Solanki');
    await page.fill('#auth-phone', '+91 9825011223');
    await page.fill('#auth-email', testUserEmail);
    await page.fill('#auth-password', testUserPass);
    await page.fill('#auth-sos-name', 'Meera Solanki');
    await page.fill('#auth-sos-phone', '+91 9825099887');
    await page.locator('form button[type="submit"]').click();

    await page.waitForSelector('input[aria-label="Search destination or place"]', { timeout: 12000 });
    await page.waitForSelector('.leaflet-container', { timeout: 8000 });

    // Confirm production-only UI: no test/simulation controls, no map version toggles, no G-force readout, and no outside header Sign Out/Name
    const radarUiText = await page.locator('body').innerText();
    assert(!radarUiText.includes('Quick Dest'), 'Quick Dest test button should not exist');
    assert(!radarUiText.includes('Simulate Drive'), 'Simulate Drive button should not exist');
    assert(!radarUiText.includes('Test Crash'), 'Test Crash button should not exist');
    assert(!radarUiText.includes('0.98G'), 'G-force readout should not exist');
    assert(!radarUiText.includes('Crash / Shake'), 'Technical Crash / Shake label should not exist');
    assert(!radarUiText.includes('RoadKavachIndia'), 'Brand name should stay inside hamburger drawer only');
    assert.equal(
      await page.locator('button:visible:has-text("Sign Out")').count(),
      0,
      'Sign Out button should stay inside hamburger drawer only'
    );
    assert.equal(
      await page.locator('button[aria-label*="Satellite view"], button[aria-label*="Terrain view"]').count(),
      0,
      'Map version switcher buttons should be removed'
    );
    assert.equal(
      await page.locator('button[aria-label="Tap map to select destination"]').count(),
      0,
      'Floating crosshair button should be removed from bottom-right controls'
    );

    // Test Place Search Bar (searches places, shows Choose on map inside dropdown, Car/Bike/Walk modes, Start/Exit nav)
    await page.fill('input[aria-label="Search destination or place"]', 'Ashram Road');
    await page.locator('form button[aria-label="Go to place"]').click();
    const suggestionsList = page.locator('ul[aria-label="Place search suggestions"]');
    const firstSuggestion = suggestionsList.locator('button[role="option"]').first();
    await firstSuggestion.waitFor({ timeout: 10000 });
    assert(
      (await page.getByRole('button', { name: /Choose on map/i }).count()) > 0,
      'Choose on map should appear inside place search dropdown'
    );
    await firstSuggestion.click();
    await page.waitForSelector('div[role="tablist"][aria-label="Travel mode"]', { timeout: 10000 });
    await page.getByRole('tab', { name: /Walk/i }).click();
    await page.getByRole('button', { name: /^Start$/i }).click();
    await page.waitForSelector('button[aria-label="Exit navigation"]', { timeout: 8000 });
    await page.waitForSelector('button:has-text("Steps")', { timeout: 8000 });
    await page.getByRole('button', { name: /Steps/i }).click();
    await page.getByRole('button', { name: /Exit navigation/i }).click();
    const clearDestBtn = page.getByRole('button', { name: /Clear selected destination/i });
    if (await clearDestBtn.isVisible().catch(() => false)) {
      await clearDestBtn.click();
    }

    // Verify mobile portrait (375x667) Driver Radar spacious open map area & zero overflow
    await page.setViewportSize({ width: 375, height: 667 });
    await page.waitForTimeout(300);
    const portraitCheck = await page.evaluate(() => {
      const topHud = document.querySelector('[data-hud-top]')?.getBoundingClientRect();
      const botHud = document.querySelector('[data-hud-bottom]')?.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        gapPx: topHud && botHud ? botHud.top - topHud.bottom : 0,
      };
    });
    assert.equal(portraitCheck.overflow, false, 'Driver Radar overflows horizontally on 375x667 portrait');
    assert(portraitCheck.gapPx >= 240, `Expected spacious >=240px open map area on 375x667, got ${portraitCheck.gapPx}px`);
    await page.setViewportSize({ width: 1280, height: 840 });

    // Trigger basic Phone Shake SOS via two realistic hand-shake events
    await page.evaluate(async () => {
      const fireShake = (val) => {
        const init = {
          acceleration: { x: val, y: 4.5, z: 2.0 },
          accelerationIncludingGravity: { x: val, y: 4.5, z: 11.8 },
        };
        const ev =
          typeof DeviceMotionEvent !== 'undefined'
            ? new DeviceMotionEvent('devicemotion', init)
            : Object.assign(new Event('devicemotion'), init);
        window.dispatchEvent(ev);
      };
      fireShake(9.5);
      await new Promise((r) => setTimeout(r, 220));
      fireShake(-9.5);
    });
    await page.waitForSelector('#sos-dialog-title', { timeout: 6000 });
    const sosDialogText = await page.locator('dialog').textContent();
    assert(sosDialogText.includes('Meera Solanki'), 'SOS dialog did not display user real SOS contact name');
    assert(sosDialogText.includes('+91 9825099887'), 'SOS dialog did not display user real SOS contact number');
    assert(
      sosDialogText.includes('has probably been in a crash. You can track them here:'),
      'SOS dialog missing Ather-style crash tracking link message'
    );
    assert(!sosDialogText.includes('Impact Force'), 'SOS dialog should not display technical G-force label');
    assert(!sosDialogText.includes('Priya Patel'), 'SOS dialog leaked hardcoded test contact');
    await page.getByRole('button', { name: /Send Emergency Alert Now/i }).click();
    await page.waitForSelector('text=Emergency Alert Sent', { timeout: 8000 });
    await page.waitForFunction(() => document.querySelectorAll('dialog[open]').length === 0, null, {
      timeout: 5000,
    });
    await page.waitForSelector('text=Help Notified', { timeout: 5000 });
    console.log('   ✓ Google Maps search, street route, Shake SOS & automatic modal close verified');

    // Hamburger Menu -> Night mode inside drawer + Profile
    await page.getByRole('button', { name: /Open navigation menu/i }).click();
    await page.waitForSelector('aside[aria-label="Hamburger menu"]', { timeout: 5000 });
    await page.locator('aside').getByRole('button', { name: /Toggle dark theme/i }).click();
    assert.equal(
      await page.evaluate(() => document.documentElement.classList.contains('dark')),
      true,
      'Night mode toggle inside hamburger drawer did not activate dark mode'
    );
    await page.locator('aside').getByRole('button', { name: /Toggle dark theme/i }).click();
    await page.locator('aside').getByRole('button', { name: /^Profile\b/i }).click();
    await page.waitForSelector('text=Driver Profile & Permissions', { timeout: 5000 });
    assert.equal(await page.inputValue('#prof-phone'), '+91 9825011223', 'Profile mobile number mismatch');
    assert.equal(await page.inputValue('#pec-name'), 'Meera Solanki', 'Profile SOS contact name mismatch');
    assert.equal(await page.inputValue('#pec-phone'), '+91 9825099887', 'Profile SOS phone mismatch');
    await page.getByRole('button', { name: /Save Driver Profile & Emergency Contacts/i }).click();
    await page.waitForSelector('text=Profile & Emergency Contacts Saved', { timeout: 5000 });

    // Hamburger Menu -> Report Potholes (test Use My GPS updates inputs & pans map)
    await context.setGeolocation({ latitude: 23.0401, longitude: 72.5502 });
    await page.getByRole('button', { name: /Open navigation menu/i }).click();
    await page.locator('aside').getByRole('button', { name: /Report Potholes/i }).click();
    await page.waitForSelector('text=Report Pothole to Government Admin', { timeout: 5000 });
    await page.getByRole('button', { name: /Use My GPS/i }).click();
    await page.waitForSelector('text=GPS Location Locked', { timeout: 8000 });
    assert.equal(await page.inputValue('#rep-lat'), '23.0401', 'Report Pothole GPS latitude did not update');
    assert.equal(await page.inputValue('#rep-lng'), '72.5502', 'Report Pothole GPS longitude did not update');
    await page.fill('#rep-title', 'E2E Citizen Complaint Pothole');
    await page.fill('#rep-road', 'SG Highway');
    await page.getByRole('button', { name: /Submit Pothole Report to Government/i }).click();
    await page.waitForSelector('text=Pothole Complaint Submitted', { timeout: 8000 });

    // Hamburger Menu -> Shield (verifies live tracking UI with NO redundant verify-code-to-ESV form)
    await page.getByRole('button', { name: /Open navigation menu/i }).click();
    await page.locator('aside').getByRole('button', { name: /^Shield\b/i }).click();
    await page.waitForSelector('text=Family & Contact Live SOS Tracking', { timeout: 5000 });
    assert.equal(
      await page.getByRole('button', { name: /Verify Code & Share Location/i }).count(),
      0,
      'Old redundant code re-send button should not exist in Shield'
    );
    await page.waitForSelector('text=Your Active SOS Alert', { timeout: 5000 });
    console.log('   ✓ Driver Profile, Report Potholes GPS, and Shield live view verified');

    // Sign out via Hamburger menu back to unified login
    await page.getByRole('button', { name: /Open navigation menu/i }).click();
    await page.waitForSelector('aside[aria-label="Hamburger menu"]', { timeout: 5000 });
    await page.locator('aside').getByRole('button', { name: /Sign Out/i }).click();
    await page.waitForSelector('#auth-email', { timeout: 5000 });
    const signInSelected = await page
      .getByRole('tab', { name: /^Sign In$/i })
      .getAttribute('aria-selected');
    assert.equal(signInSelected, 'true', 'Sign Out should reset form to Sign In tab');

    console.log('2B. Logging into Family / Emergency Contact account -> Automatic Live Tracking Popup...');
    await page.getByRole('tab', { name: /Create Account/i }).click();
    await page.getByRole('radio', { name: /^Driver$/i }).click();
    await page.fill('#auth-fullname', 'Meera Solanki');
    await page.fill('#auth-phone', '+91 9825099887');
    await page.fill('#auth-email', testFamilyEmail);
    await page.fill('#auth-password', testUserPass);
    await page.fill('#auth-sos-name', 'Karan Solanki');
    await page.fill('#auth-sos-phone', '+91 9825011223');
    await page.locator('form button[type="submit"]').click();

    await page.waitForSelector('#family-sos-title', { timeout: 10000 });
    const famDialogText = await page.locator('dialog[open]').textContent();
    assert(famDialogText.includes('Karan Solanki triggered SOS'), 'Family popup missing injured driver name');
    assert(
      famDialogText.includes('has probably been in a crash. You can track them here:'),
      'Family popup missing crash alert message preview'
    );
    assert(famDialogText.includes('Emergency Services Auto-Notified'), 'Family popup missing ESV status');
    const trackHref = await page.locator('dialog[open] a[href*="/track/"]').first().getAttribute('href');
    assert(trackHref && trackHref.includes('/track/'), `Expected /track/<id> link inside Family SOS dialog, got ${trackHref}`);
    await page.getByRole('button', { name: /Track & Navigate to Location/i }).click();
    await page.waitForSelector('div[role="tablist"][aria-label="Travel mode"]', { timeout: 10000 });
    await page.getByRole('button', { name: /Clear selected destination/i }).click();
    console.log('   ✓ Family contact received automatic live accident popup, tracking link & route preview');

    // Sign out from Family account & verify public /track/:incidentId SMS link page without login
    await page.getByRole('button', { name: /Open navigation menu/i }).click();
    await page.waitForSelector('aside[aria-label="Hamburger menu"]', { timeout: 5000 });
    await page.locator('aside').getByRole('button', { name: /Sign Out/i }).click();
    await page.waitForSelector('#auth-email', { timeout: 5000 });

    const trackUrl = trackHref.startsWith('http') ? trackHref : `${BASE_URL}${trackHref}`;
    await page.goto(trackUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.leaflet-container', { timeout: 10000 });
    await page.waitForSelector('div[role="tablist"][aria-label="Travel mode"]', { timeout: 10000 });
    const trackBody = await page.locator('body').innerText();
    assert(trackBody.includes('Karan Solanki'), 'Public /track page missing injured driver name');
    assert(
      trackBody.includes('has probably been in a crash'),
      'Public /track page missing crash alert banner'
    );
    console.log('   ✓ Public /track/:incidentId live SMS tracking page verified without login');

    await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#auth-email', { timeout: 5000 });

    console.log('3. Testing Single Admin Login & Role Conversion...');
    await page.fill('#auth-email', adminEmail);
    await page.fill('#auth-password', adminPassword);
    await page.locator('form button[type="submit"]').click();

    await page.waitForSelector('text=Government Road Authority Dashboard', { timeout: 10000 });
    await page.locator('text=E2E Citizen Complaint Pothole').first().waitFor({ timeout: 8000 });
    const govText = await page.locator('main').textContent();
    assert(govText.includes('Total Complaints'), 'Missing Total Complaints stat');
    assert(govText.includes('Total Issues Raised'), 'Missing Total Issues Raised stat');
    assert(govText.includes('Issues Resolved'), 'Missing Issues Resolved stat');
    assert(govText.includes('Pending Issues'), 'Missing Pending Issues stat');

    // Verify Edit -> Cancel Edit + Use My GPS on Map & Add Pothole
    await page.getByRole('button', { name: /Edit E2E Citizen Complaint Pothole/i }).first().click();
    await page.waitForSelector('text=Edit Hazard / Complaint', { timeout: 5000 });
    await page.getByRole('button', { name: /Use My GPS/i }).click();
    await page.waitForSelector('text=GPS Centered', { timeout: 8000 });
    await page.getByRole('button', { name: /Cancel Edit/i }).click();
    await page.waitForSelector('text=Add Official Pothole Marker', { timeout: 5000 });

    // Switch back to overview/inventory to verify severity filter & delete test pothole
    await page.getByRole('button', { name: /Open navigation menu/i }).click();
    await page.waitForSelector('aside[aria-label="Hamburger menu"]', { timeout: 5000 });
    await page.locator('aside').getByRole('button', { name: /Complaints & Issues/i }).click();
    await page.locator('select[aria-label="Filter by severity"]').selectOption('severe');
    await page.locator('select[aria-label="Filter by severity"]').selectOption('all');

    // Delete E2E test pothole via Gov Admin confirmation modal
    const delButtons = page.getByRole('button', { name: /Delete E2E Citizen Complaint Pothole/i });
    while ((await delButtons.count()) > 0) {
      const beforeCount = await delButtons.count();
      await delButtons.first().click();
      await page.waitForSelector('text=Remove Pothole Marker?', { timeout: 5000 });
      await page.getByRole('button', { name: /Delete Permanently/i }).click();
      await page.waitForFunction(
        (prev) =>
          document.querySelectorAll('button[aria-label*="Delete E2E Citizen Complaint Pothole"]').length < prev,
        beforeCount,
        { timeout: 10000 }
      );
    }

    // Open User Roles via Hamburger Menu and convert testUserEmail from driver -> emergency_services
    await page.getByRole('button', { name: /Open navigation menu/i }).click();
    await page.waitForSelector('aside[aria-label="Hamburger menu"]', { timeout: 5000 });
    await page.locator('aside').getByRole('button', { name: /User Roles/i }).click();
    await page.waitForSelector('text=User Accounts & Role Assignment', { timeout: 8000 });

    const userRow = page.locator(`[data-user-email="${testUserEmail}"]`);
    await userRow.waitFor({ timeout: 10000 });
    await userRow.locator('select').selectOption('emergency_services');
    await userRow.locator('input[placeholder*="Dispatch station"]').fill('Ahmedabad EMS Dispatch');
    await userRow.getByRole('button', { name: /Save Role/i }).click();
    await page.waitForSelector('text=User Role Updated', { timeout: 10000 });

    // Mobile portrait check on Admin User Roles
    await page.setViewportSize({ width: 375, height: 667 });
    await page.waitForTimeout(250);
    const adminOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(adminOverflow, false, 'Admin User Roles overflows horizontally on 375x667 portrait');
    await page.setViewportSize({ width: 1280, height: 840 });

    console.log('   ✓ Admin login, complaint cleanup & Driver -> Emergency Services conversion verified');

    await page.getByRole('button', { name: /Open navigation menu/i }).click();
    await page.waitForSelector('aside[aria-label="Hamburger menu"]', { timeout: 5000 });
    await page.locator('aside').getByRole('button', { name: /Sign Out/i }).click();
    await page.waitForSelector('#auth-email', { timeout: 5000 });

    console.log('4. Testing Converted User Sign-In -> Emergency Services Dispatch...');
    await page.fill('#auth-email', testUserEmail);
    await page.fill('#auth-password', testUserPass);
    await page.locator('form button[type="submit"]').click();

    await page.waitForSelector('text=Emergency Services Dispatch Center', { timeout: 10000 });
    await page.waitForSelector('text=AUTO-RECEIVED BY ESV', { timeout: 8000 });
    assert.equal(
      await page.getByRole('button', { name: /Dispatch Drill/i }).count(),
      0,
      'Dispatch Drill test button should not exist'
    );

    await page.getByRole('button', { name: /Accept & Dispatch Unit/i }).first().click();
    await page.waitForSelector('text=Unit Dispatched', { timeout: 8000 });

    await page.getByRole('button', { name: /My GPS/i }).click();
    await page.waitForSelector('text=Unit GPS Updated', { timeout: 8000 });

    await page.setViewportSize({ width: 375, height: 667 });
    await page.waitForTimeout(250);
    const emsOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(emsOverflow, false, 'Emergency Services overflows horizontally on 375x667 portrait');
    console.log('   ✓ Converted user opened Emergency Services & dispatched verified SOS on 375x667 portrait');

    // Quick verify /admin route renders and accepts Admin email/password
    await page.setViewportSize({ width: 1280, height: 840 });
    await page.goto(`${BASE_URL}/admin`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('text=RoadKavachIndia Gov Ops Console', { timeout: 8000 });
    await page.fill('#adm-email', adminEmail);
    await page.fill('#adm-pwd', adminPassword);
    await page.getByRole('button', { name: /Unlock Command Center/i }).click();
    await page.waitForSelector('text=RoadKavachIndia Command Center', { timeout: 8000 });
    await page.getByRole('button', { name: /User Roles/i }).click();
    await page.waitForSelector('text=User Accounts & Role Assignment', { timeout: 5000 });
    console.log('   ✓ Direct /admin console unlock & User Roles tab verified');

    console.log('5. Testing ESV Account Creation above Full Name...');
    await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' });
    const hasDrawerBtn = await page.getByRole('button', { name: /Open navigation menu/i }).count();
    if (hasDrawerBtn > 0) {
      await page.getByRole('button', { name: /Open navigation menu/i }).click();
      await page.locator('aside').getByRole('button', { name: /Sign Out/i }).click().catch(() => {});
    }
    await page.waitForSelector('#auth-email', { timeout: 5000 });
    await page.getByRole('tab', { name: /Create Account/i }).click();
    await page.getByRole('radio', { name: /ESV/i }).click();
    await page.fill('#auth-esv-owner', 'Raghav Rescue');
    await page.fill('#auth-esv-phone', '+91 9988776655');
    await page.fill('#auth-esv-vehicle', 'GJ-01-EM-0108');
    await page.selectOption('#auth-esv-service', 'Ambulance 108');
    await page.fill('#auth-email', testEsvEmail);
    await page.fill('#auth-password', testUserPass);
    await page.locator('form button[type="submit"]').click();
    await page.waitForSelector('text=Emergency Services Dispatch Center', { timeout: 10000 });
    await page.waitForSelector('text=Ambulance 108', { timeout: 5000 });
    console.log('   ✓ Direct ESV registration opened Emergency Services Dispatch Center');

    console.log('6. Testing Live Multi-Device Sync across isolated browser contexts via Supabase...');
    const multiDriverEmail = `e2e-multi-${testTs}@test.local`;
    const ctxAdmin = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      geolocation: { latitude: 12.9125, longitude: 77.5625 },
      permissions: ['geolocation'],
    });
    const ctxFamily = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      geolocation: { latitude: 12.9125, longitude: 77.5625 },
      permissions: ['geolocation'],
    });
    const ctxDriverA = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      geolocation: { latitude: 12.9125, longitude: 77.5625 },
      permissions: ['geolocation'],
    });
    try {
      const pageAdmin = await ctxAdmin.newPage();
      const pageFamily = await ctxFamily.newPage();
      const pageDriverA = await ctxDriverA.newPage();
      pageAdmin.on('pageerror', (err) => pageErrors.push(err.message));
      pageFamily.on('pageerror', (err) => pageErrors.push(err.message));
      pageDriverA.on('pageerror', (err) => pageErrors.push(err.message));

      // Device B (Admin) opens Complaints & Issues and stays idle without reloading
      await pageAdmin.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' });
      await pageAdmin.waitForSelector('#auth-email', { timeout: 8000 });
      await pageAdmin.fill('#auth-email', adminEmail);
      await pageAdmin.fill('#auth-password', adminPassword);
      await pageAdmin.locator('form button[type="submit"]').click();
      await pageAdmin.waitForSelector('text=Government Road Authority Dashboard', { timeout: 10000 });
      await pageAdmin.getByRole('button', { name: /Open navigation menu/i }).click();
      await pageAdmin.locator('aside').getByRole('button', { name: /Complaints & Issues/i }).click();
      await pageAdmin.waitForSelector('select[aria-label="Filter by severity"]', { timeout: 5000 });

      // Device C (Other Driver / Family Contact with phone +91 9825099887) stays open on Radar
      await pageFamily.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' });
      await pageFamily.waitForSelector('#auth-email', { timeout: 8000 });
      await pageFamily.fill('#auth-email', testFamilyEmail);
      await pageFamily.fill('#auth-password', testUserPass);
      await pageFamily.locator('form button[type="submit"]').click();
      await pageFamily.waitForSelector('.leaflet-container', { timeout: 10000 });
      await pageFamily.waitForTimeout(600);
      while ((await pageFamily.locator('button[aria-label="Close live tracking alert"]:visible').count()) > 0) {
        await pageFamily.locator('button[aria-label="Close live tracking alert"]:visible').first().click();
        await pageFamily.waitForTimeout(250);
      }

      // Device A (Driver A) creates account (SOS contact +91 9825099887) & submits pothole
      await pageDriverA.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' });
      await pageDriverA.waitForSelector('#auth-email', { timeout: 8000 });
      await pageDriverA.getByRole('tab', { name: /Create Account/i }).click();
      await pageDriverA.getByRole('radio', { name: /^Driver$/i }).click();
      await pageDriverA.fill('#auth-fullname', 'DevA MultiDriver');
      await pageDriverA.fill('#auth-phone', '+91 9911002233');
      await pageDriverA.fill('#auth-email', multiDriverEmail);
      await pageDriverA.fill('#auth-password', testUserPass);
      await pageDriverA.fill('#auth-sos-name', 'Meera Solanki');
      await pageDriverA.fill('#auth-sos-phone', '+91 9825099887');
      await pageDriverA.locator('form button[type="submit"]').click();
      await pageDriverA.waitForSelector('.leaflet-container', { timeout: 10000 });

      await pageDriverA.getByRole('button', { name: /Open navigation menu/i }).click();
      await pageDriverA.locator('aside').getByRole('button', { name: /Report Potholes/i }).click();
      await pageDriverA.waitForSelector('#rep-title', { timeout: 5000 });
      await pageDriverA.fill('#rep-title', 'E2E Live MultiDevice Pothole');
      await pageDriverA.fill('#rep-road', 'Outer Ring Rd');
      await pageDriverA.getByRole('button', { name: /Submit Pothole Report to Government/i }).click();
      await pageDriverA.waitForSelector('text=Pothole Complaint Submitted', { timeout: 8000 });

      // Device B (Admin) receives the pothole live without reload
      await pageAdmin.waitForSelector('text=E2E Live MultiDevice Pothole', { timeout: 14000 });
      // Device C (Other Driver at same city/coords) receives the synced pothole hazard radar alert live without reload
      await pageFamily.waitForSelector('[role="alert"]:has-text("E2E Live MultiDevice Pothole")', {
        timeout: 14000,
      });

      // Device A triggers SOS -> BOTH Device C (Family Contact) AND ESV (`page`) receive it live without reload
      await pageDriverA.getByRole('button', { name: /Open navigation menu/i }).click();
      await pageDriverA.locator('aside').getByRole('button', { name: /Navigation & Pothole Radar/i }).click();
      await pageDriverA.waitForSelector('button:has-text("SOS")', { timeout: 5000 });
      await pageDriverA.evaluate(async () => {
        const fire = (val) => {
          window.dispatchEvent(
            new DeviceMotionEvent('devicemotion', {
              acceleration: { x: val, y: 4.5, z: 2.0 },
              accelerationIncludingGravity: { x: val, y: 4.5, z: 11.8 },
            })
          );
        };
        fire(9.5);
        await new Promise((r) => setTimeout(r, 220));
        fire(-9.5);
      });
      await pageDriverA.waitForSelector('#sos-dialog-title', { timeout: 6000 });
      await pageDriverA.getByRole('button', { name: /Send Emergency Alert Now/i }).click();
      await pageDriverA.waitForSelector('text=Emergency Alert Sent', { timeout: 8000 });

      // ESV (`page`) receives DevA MultiDriver SOS live without reload
      await page.waitForSelector('text=DevA MultiDriver', { timeout: 14000 });
      // Device C (`pageFamily`, phone +91 9825099887) automatically receives Family SOS popup without reload
      await pageFamily.waitForSelector('#family-sos-title', { timeout: 14000 });
      const famLiveText = await pageFamily.locator('dialog[open]').textContent();
      assert(famLiveText.includes('DevA MultiDriver triggered SOS'), 'Family device did not receive live multi-device SOS popup');
      console.log('   ✓ Multi-device live pothole complaint & SOS sync confirmed across isolated devices');
    } finally {
      await ctxAdmin.close();
      await ctxFamily.close();
      await ctxDriverA.close();
      if (supabase) {
        await supabase.from('accident_events').delete().eq('driver_name', 'DevA MultiDriver');
        await supabase.from('emergency_contacts').delete().eq('device_id', `user:${multiDriverEmail}`);
        await supabase.from('user_profiles').delete().eq('email', multiDriverEmail);
        await supabase.from('potholes').delete().eq('title', 'E2E Live MultiDevice Pothole');
      }
    }

    assert.equal(pageErrors.length, 0, `Uncaught page errors: ${pageErrors.join(' | ')}`);
    assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join(' | ')}`);

    console.log('\nALL ROADKAVACHINDIA E2E TESTS PASSED WITH 0 CONSOLE/PAGE ERRORS!');
  } finally {
    await browser.close();
    if (supabase) {
      await supabase.from('accident_events').delete().in('driver_name', ['Aarav Driver', 'Karan Solanki', 'Preview User']);
      await supabase.from('emergency_contacts').delete().eq('device_id', `user:${testUserEmail}`);
      await supabase.from('emergency_contacts').delete().eq('device_id', `user:${testFamilyEmail}`);
      await supabase.from('emergency_contacts').delete().ilike('device_id', 'user:preview-%@test.local');
      await supabase.from('emergency_contacts').delete().ilike('device_id', 'user:tmp-%@t.local');
      await supabase.from('emergency_contacts').delete().ilike('device_id', 'user:v3-vis-%@t.local');
      await supabase.from('user_profiles').delete().in('email', [testUserEmail, testFamilyEmail, testEsvEmail]);
      await supabase.from('user_profiles').delete().ilike('email', 'preview-%@test.local');
      await supabase.from('user_profiles').delete().ilike('email', 'tmp-%@t.local');
      await supabase.from('user_profiles').delete().ilike('email', 'v3-vis-%@t.local');
      await supabase.from('potholes').delete().eq('title', 'E2E Citizen Complaint Pothole');
    }
  }
}

runE2E().catch((err) => {
  console.error('\nE2E TEST FAILED:', err);
  process.exit(1);
});
