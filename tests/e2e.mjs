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
  const testUserPass = 'Pass@1234';
  let capturedPin = null;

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

    // Mobile portrait check on Homepage (must fit Sign In above the 667px fold with zero overflow)
    await page.setViewportSize({ width: 375, height: 667 });
    await page.waitForTimeout(300);
    const mobileHome = await page.evaluate(() => {
      const submitRect = document.querySelector('form button[type="submit"]')?.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        submitBottom: submitRect ? submitRect.bottom : 9999,
      };
    });
    assert.equal(mobileHome.overflow, false, 'Homepage overflows horizontally on 375x667 portrait');
    assert(
      mobileHome.submitBottom <= 667,
      `Sign In button pushed below mobile 667px fold (bottom=${mobileHome.submitBottom}px)`
    );
    await page.setViewportSize({ width: 1280, height: 840 });

    console.log('2. Creating regular user account with real phone & SOS contact -> Driver Dashboard...');
    await page.getByRole('tab', { name: /Create Account/i }).click();
    await page.fill('#auth-fullname', 'Karan Solanki');
    await page.fill('#auth-phone', '+91 9825011223');
    await page.fill('#auth-email', testUserEmail);
    await page.fill('#auth-password', testUserPass);
    await page.fill('#auth-sos-name', 'Meera Solanki');
    await page.fill('#auth-sos-phone', '+91 9825099887');
    await page.locator('form button[type="submit"]').click();

    await page.waitForSelector('text=Within 100m Range', { timeout: 12000 });
    await page.waitForSelector('text=Surrounding Area', { timeout: 5000 });
    await page.waitForSelector('.leaflet-container', { timeout: 8000 });

    // Select Quick Destination & Start Navigation
    await page.getByRole('button', { name: /Quick Dest/i }).click();
    await page.getByRole('button', { name: /Start Navigation/i }).click();
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: /Stop Nav/i }).click();

    // Test Satellite layer
    await page.getByRole('button', { name: /Switch to Satellite view/i }).click();
    await page.waitForTimeout(300);

    // Verify mobile portrait (375x667) Driver Radar HUD separation & zero overflow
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
    assert(portraitCheck.gapPx >= 120, `Expected >=120px open map gap on 375x667 portrait, got ${portraitCheck.gapPx}px`);
    await page.setViewportSize({ width: 1280, height: 840 });

    // Trigger Crash SOS & verify REAL SOS contact is shown (not test placeholder data)
    await page.getByRole('button', { name: /Test Crash/i }).click();
    await page.waitForSelector('#sos-dialog-title', { timeout: 5000 });
    const sosDialogText = await page.locator('dialog').textContent();
    assert(sosDialogText.includes('Meera Solanki'), 'SOS dialog did not display user real SOS contact name');
    assert(sosDialogText.includes('+91 9825099887'), 'SOS dialog did not display user real SOS contact number');
    assert(!sosDialogText.includes('Priya Patel'), 'SOS dialog leaked hardcoded test contact');
    await page.getByRole('button', { name: /Send Emergency Alert Now/i }).click();
    await page.waitForSelector('text=Shield / EMS Verification Code:', { timeout: 8000 });
    capturedPin = (await page.locator('dialog span.font-mono.text-lg').textContent()).trim();
    assert(/^\d{4}$/.test(capturedPin), `Expected 4-digit PIN code, got "${capturedPin}"`);
    await page.getByRole('button', { name: /Return to Map/i }).click();
    console.log(`   ✓ Driver Navigation, Satellite view & real SOS contact (${capturedPin}) verified`);

    // Hamburger Menu -> Profile (verify persisted real phone & SOS details)
    await page.getByRole('button', { name: /Open navigation menu/i }).click();
    await page.waitForSelector('aside[aria-label="Hamburger menu"]', { timeout: 5000 });
    await page.locator('aside').getByRole('button', { name: /^Profile$/i }).click();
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

    // Hamburger Menu -> Shield -> Use My GPS & Verify Code
    await page.getByRole('button', { name: /Open navigation menu/i }).click();
    await page.locator('aside').getByRole('button', { name: /^Shield$/i }).click();
    await page.waitForSelector('text=Shield Emergency Location Sharing', { timeout: 5000 });
    await page.getByRole('button', { name: /Use My GPS/i }).click();
    await page.waitForSelector('text=Shield GPS Centered', { timeout: 8000 });
    assert.equal(await page.inputValue('#sh-lat'), '23.040100', 'Shield GPS latitude did not update');
    await page.fill('#sh-code', capturedPin);
    await page.getByRole('button', { name: /Verify Code & Share Location with Emergency Services/i }).click();
    await page.waitForSelector('text=Location Shared with Nearby Emergency Services!', { timeout: 8000 });
    console.log('   ✓ Driver Profile, Report Potholes GPS, and Shield GPS + verification verified');

    // Sign out back to unified login (verifies form resets cleanly to Sign In tab)
    await page.getByRole('button', { name: /Sign Out/i }).first().click();
    await page.waitForSelector('#auth-email', { timeout: 5000 });
    const signInSelected = await page
      .getByRole('tab', { name: /^Sign In$/i })
      .getAttribute('aria-selected');
    assert.equal(signInSelected, 'true', 'Sign Out should reset form to Sign In tab');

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

    await page.getByRole('button', { name: /Sign Out/i }).first().click();
    await page.waitForSelector('#auth-email', { timeout: 5000 });

    console.log('4. Testing Converted User Sign-In -> Emergency Services Dispatch...');
    await page.fill('#auth-email', testUserEmail);
    await page.fill('#auth-password', testUserPass);
    await page.locator('form button[type="submit"]').click();

    await page.waitForSelector('text=Emergency Services Dispatch Center', { timeout: 10000 });
    await page.waitForSelector('text=SHIELD VERIFIED', { timeout: 8000 });

    const pinInput = page.locator('input[placeholder="4-digit PIN"]').first();
    await pinInput.fill(capturedPin);
    await page.getByRole('button', { name: /Verify & Dispatch/i }).first().click();
    await page.waitForSelector('text=PIN Verified, Unit Dispatched', { timeout: 8000 });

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

    assert.equal(pageErrors.length, 0, `Uncaught page errors: ${pageErrors.join(' | ')}`);
    assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join(' | ')}`);

    console.log('\nALL ROADKAVACHINDIA E2E TESTS PASSED WITH 0 CONSOLE/PAGE ERRORS!');
  } finally {
    await browser.close();
    if (supabase) {
      await supabase.from('accident_events').delete().in('driver_name', ['Aarav Driver', 'Karan Solanki', 'Preview User']);
      await supabase.from('emergency_contacts').delete().eq('device_id', `user:${testUserEmail}`);
      await supabase.from('emergency_contacts').delete().ilike('device_id', 'user:preview-%@test.local');
      await supabase.from('user_profiles').delete().eq('email', testUserEmail);
      await supabase.from('user_profiles').delete().ilike('email', 'preview-%@test.local');
      await supabase.from('potholes').delete().eq('title', 'E2E Citizen Complaint Pothole');
    }
  }
}

runE2E().catch((err) => {
  console.error('\nE2E TEST FAILED:', err);
  process.exit(1);
});
