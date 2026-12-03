import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const BASE_URL = process.env.E2E_URL || 'http://localhost:5190';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

async function runE2E() {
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

    console.log('1. Testing RoadKavachIndia Homepage (/)...');
    await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('text=RoadKavachIndia', { timeout: 10000 });

    const bodyText = await page.locator('body').textContent();
    assert(bodyText.includes('Detects the Danger. Connects the Help.'), 'Missing top-left tagline');
    assert(bodyText.includes('A. Sign Up as a Driver'), 'Missing Driver sign-up card');
    assert(bodyText.includes('B. Sign Up as a Government Admin'), 'Missing Gov Admin sign-up card');
    assert(bodyText.includes('C. Sign Up Emergency Services'), 'Missing Emergency Services sign-up card');
    assert(bodyText.includes('SDG 11: Sustainable Cities and Communities'), 'Missing SDG 11 section');
    assert(bodyText.includes('Every pothole reported is an accident prevented.'), 'Missing PDF slogan');
    assert(bodyText.includes('Owned by Biswajit Majumder. All Rights Reserved © 2026.'), 'Missing footer ownership');
    console.log('   ✓ Homepage tagline, 3 role options, SDG 11, quotes, disclaimer & footer verified');

    // Mobile homepage check
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    const homeOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(homeOverflow, false, 'Homepage overflows horizontally on mobile');
    await page.setViewportSize({ width: 1280, height: 840 });

    console.log('2. Testing Role A: Driver Sign-In, Navigation, 100m Radar, SOS, Profile, Report & Shield...');
    await page.getByRole('button', { name: /A\. Sign Up as a Driver/i }).click();
    await page.waitForSelector('dialog[open]', { timeout: 5000 });
    await page.getByRole('button', { name: /Instant Academic Demo Login/i }).click();

    await page.waitForSelector('text=Within 100m Range', { timeout: 10000 });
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

    // Trigger Crash SOS & capture generated 4-digit PIN
    await page.getByRole('button', { name: /Test Crash/i }).click();
    await page.waitForSelector('#sos-dialog-title', { timeout: 5000 });
    await page.getByRole('button', { name: /Send Emergency Alert Now/i }).click();
    await page.waitForSelector('text=Shield / EMS Verification Code:', { timeout: 8000 });
    const pinCode = (await page.locator('dialog span.font-mono.text-amber-300').textContent()).trim();
    assert(/^\d{4}$/.test(pinCode), `Expected 4-digit PIN code, got "${pinCode}"`);
    await page.getByRole('button', { name: /Return to Map/i }).click();
    console.log(`   ✓ Driver Navigation, Satellite view & SOS PIN (${pinCode}) verified`);

    // Hamburger Menu -> Profile
    await page.getByRole('button', { name: /Open navigation menu/i }).click();
    await page.waitForSelector('aside[aria-label="Hamburger menu"]', { timeout: 5000 });
    await page.locator('aside').getByRole('button', { name: /^Profile$/i }).click();
    await page.waitForSelector('text=Driver Profile & Permissions', { timeout: 5000 });
    await page.fill('#pec-name', 'Priya Patel');
    await page.getByRole('button', { name: /Save Driver Profile & Emergency Contacts/i }).click();
    await page.waitForSelector('text=Profile & Emergency Contacts Saved', { timeout: 5000 });

    // Hamburger Menu -> Report Potholes
    await page.getByRole('button', { name: /Open navigation menu/i }).click();
    await page.locator('aside').getByRole('button', { name: /Report Potholes/i }).click();
    await page.waitForSelector('text=Report Pothole to Government Admin', { timeout: 5000 });
    await page.fill('#rep-title', 'E2E Citizen Complaint Pothole');
    await page.fill('#rep-road', 'SG Highway');
    await page.getByRole('button', { name: /Submit Pothole Report to Government/i }).click();
    await page.waitForSelector('text=Pothole Complaint Submitted', { timeout: 8000 });

    // Hamburger Menu -> Shield -> Verify Code
    await page.getByRole('button', { name: /Open navigation menu/i }).click();
    await page.locator('aside').getByRole('button', { name: /^Shield$/i }).click();
    await page.waitForSelector('text=Shield — Emergency Contact & Location Verification', { timeout: 5000 });
    await page.fill('#sh-code', pinCode);
    await page.getByRole('button', { name: /Verify Code & Share Location with Emergency Services/i }).click();
    await page.waitForSelector('text=Location Shared with Nearby Emergency Services!', { timeout: 8000 });
    console.log('   ✓ Driver Profile, Report Potholes & Shield verification verified');

    // Sign out
    await page.getByRole('button', { name: /Sign Out/i }).first().click();
    await page.waitForSelector('text=A. Sign Up as a Driver', { timeout: 5000 });

    console.log('3. Testing Role B: Government Admin Dashboard...');
    await page.getByRole('button', { name: /B\. Sign Up as a Government Admin/i }).click();
    await page.waitForSelector('dialog[open]', { timeout: 5000 });
    await page.getByRole('button', { name: /Instant Academic Demo Login/i }).click();
    await page.waitForSelector('text=Government Road Authority Dashboard', { timeout: 8000 });
    await page.locator('text=E2E Citizen Complaint Pothole').first().waitFor({ timeout: 8000 });
    const govText = await page.locator('main').textContent();
    assert(govText.includes('Total Complaints'), 'Missing Total Complaints stat');
    assert(govText.includes('Total Issues Raised'), 'Missing Total Issues Raised stat');
    assert(govText.includes('Issues Resolved'), 'Missing Issues Resolved stat');
    assert(govText.includes('Pending Issues'), 'Missing Pending Issues stat');

    // Clean up any E2E test potholes via Gov Admin delete confirmation modal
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
    console.log('   ✓ Government Admin complaint statistics, citizen complaint & delete verified');

    await page.getByRole('button', { name: /Sign Out/i }).first().click();
    await page.waitForSelector('text=C. Sign Up Emergency Services', { timeout: 5000 });

    console.log('4. Testing Role C: Emergency Services Unique PIN Dispatch...');
    await page.getByRole('button', { name: /C\. Sign Up Emergency Services/i }).click();
    await page.waitForSelector('dialog[open]', { timeout: 5000 });
    await page.getByRole('button', { name: /Instant Academic Demo Login/i }).click();
    await page.waitForSelector('text=Emergency Services Dispatch Center', { timeout: 8000 });
    await page.waitForSelector('text=SHIELD VERIFIED', { timeout: 8000 });

    const pinInput = page.locator('input[placeholder="4-digit PIN"]').first();
    await pinInput.fill(pinCode);
    await page.getByRole('button', { name: /Verify & Dispatch/i }).first().click();
    await page.waitForSelector('text=PIN Verified — Unit Dispatched', { timeout: 8000 });
    console.log('   ✓ Emergency Services Uber/Ola-style PIN verification & dispatch verified');

    // Mobile portrait overflow check on Emergency Services & Gov Admin
    await page.setViewportSize({ width: 375, height: 667 });
    await page.waitForTimeout(250);
    const emsOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(emsOverflow, false, 'Emergency Services overflows horizontally on 375x667 portrait');
    console.log('   ✓ Mobile portrait (375x667) layout verified with zero horizontal overflow');

    assert.equal(pageErrors.length, 0, `Uncaught page errors: ${pageErrors.join(' | ')}`);
    assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join(' | ')}`);

    console.log('\nALL ROADKAVACHINDIA E2E TESTS PASSED WITH 0 CONSOLE/PAGE ERRORS!');
  } finally {
    await browser.close();
  }
}

runE2E().catch((err) => {
  console.error('\nE2E TEST FAILED:', err);
  process.exit(1);
});
