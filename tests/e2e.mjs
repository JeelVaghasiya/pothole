import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const BASE_URL = process.env.E2E_URL || 'http://localhost:5188';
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
      viewport: { width: 1280, height: 820 },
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
    page.on('response', (res) => {
      if (res.status() >= 400) {
        console.log(`   [HTTP ${res.status()}] ${res.url()}`);
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    console.log('1. Testing Main Driver Map (/)...');
    await page.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.leaflet-container', { timeout: 10000 });
    await page.waitForSelector('.roadpulse-marker', { timeout: 10000 });
    await page.waitForSelector('.roadpulse-user-marker', { timeout: 10000 });

    // Confirm ZERO links or buttons pointing to /admin on the main site
    const adminLinksCount = await page.locator('a[href*="/admin"]').count();
    assert.equal(adminLinksCount, 0, 'Main site must NOT contain any link to /admin');

    // Verify pothole markers count (>= 5 seeded)
    const initialMarkers = await page.locator('.roadpulse-marker').count();
    assert(initialMarkers >= 5, `Expected >= 5 pothole markers, got ${initialMarkers}`);
    console.log(`   ✓ Map loaded with ${initialMarkers} pothole markers and live user beacon`);

    // 2. Test Emergency Contact dialog + form validation + save
    console.log('2. Testing Emergency Contact configuration...');
    await page.getByRole('button', { name: /Emergency Contact/i }).click();
    await page.waitForSelector('dialog[open]', { timeout: 5000 });

    await page.fill('#ec-primary_name', 'Sarah Connor');
    await page.fill('#ec-primary_phone', '123'); // Invalid phone check
    await page.getByRole('button', { name: /Save Emergency Contact/i }).click();
    const invalidErrVisible = await page.locator('#ec-pphone-err').isVisible();
    assert.equal(invalidErrVisible, true, 'Expected phone validation error on short phone number');

    await page.fill('#ec-primary_phone', '+1 555 019 9988');
    await page.getByRole('button', { name: /Save Emergency Contact/i }).click();
    await page.waitForFunction(() => !document.querySelector('dialog[open]'), { timeout: 5000 });
    console.log('   ✓ Emergency Contact validated and saved');

    // 3. Test Drive Simulation & Pothole Warning Banner
    console.log('3. Testing Drive Simulation & Reduce Speed hazard banner...');
    await page.getByRole('button', { name: /Simulate Drive/i }).click();
    await page.waitForSelector('[role="alert"]', { timeout: 8000 });
    const alertText = await page.locator('[role="alert"]').textContent();
    assert(
      alertText.includes('REDUCE SPEED NOW') || alertText.includes('POTHOLE AHEAD'),
      `Expected hazard warning banner, got: ${alertText}`
    );

    // Toggle "Ahead (...)" drawer
    await page.getByRole('button', { name: /Ahead \(/i }).click();
    await page.waitForSelector('text=Hazards in Detection Cone', { timeout: 5000 });
    await page.getByRole('button', { name: /Stop Sim/i }).click();
    console.log('   ✓ Drive simulation triggered Reduce Speed warning & nearby hazards drawer');

    // 4. Test Crash Detection & SOS Dispatch Flow
    console.log('4. Testing Accident Detection & Emergency Contact SOS...');
    await page.getByRole('button', { name: /Test Crash/i }).click();
    await page.waitForSelector('#sos-dialog-title', { timeout: 5000 });
    const titleBefore = await page.locator('#sos-dialog-title').textContent();
    assert(titleBefore.includes('Auto-SOS in'), `Expected countdown title, got: ${titleBefore}`);

    // Dispatch SOS immediately
    await page.getByRole('button', { name: /Send Emergency Alert Now/i }).click();
    await page.waitForSelector('text=Emergency Contact Notified', { timeout: 5000 });
    const callHref = await page.locator('a[href^="tel:"]').getAttribute('href');
    const smsHref = await page.locator('a[href^="sms:"]').getAttribute('href');
    assert(callHref && callHref.includes('15550199988'), `Expected tel link for Sarah Connor, got ${callHref}`);
    assert(smsHref && smsHref.includes('maps.google.com'), `Expected sms link with Google Maps URL`);

    await page.getByRole('button', { name: /Return to Map/i }).click();
    await page.waitForFunction(() => !document.querySelector('dialog[open]'), { timeout: 5000 });
    console.log('   ✓ Accident SOS countdown, dispatch, and Call/SMS links verified');

    // 5. Check Satellite & Night Map toggles & Mobile Responsiveness (390x844)
    console.log('5. Testing Satellite / Night map toggles and mobile viewport (390x844)...');
    await page.getByRole('button', { name: /Switch to Satellite view/i }).click();
    await page.waitForTimeout(400);
    const satTileSrc = await page.locator('.leaflet-tile').first().getAttribute('src');
    assert(
      satTileSrc && satTileSrc.includes('World_Imagery'),
      `Expected Esri World_Imagery satellite tile, got ${satTileSrc}`
    );
    await page.getByRole('button', { name: /Switch to Night view/i }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    const hasHorizOverflowDriver = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    assert.equal(hasHorizOverflowDriver, false, 'Driver page has horizontal overflow on mobile 390px');
    console.log('   ✓ Mobile 390x844 layout clean with zero horizontal overflow');

    // 6. Test Link-Only Admin Portal (/admin)
    await page.setViewportSize({ width: 1280, height: 820 });
    console.log('6. Testing Link-Only Admin Portal (/admin)...');
    await page.goto(`${BASE_URL}/admin`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#adm-code', { timeout: 8000 });

    // Wrong passcode rejection
    await page.fill('#adm-code', 'wrong-pass');
    await page.getByRole('button', { name: /Unlock Command Center/i }).click();
    await page.waitForSelector('[role="alert"]', { timeout: 5000 });

    // Correct passcode unlock
    await page.fill('#adm-code', 'roadpulse-admin-2026');
    await page.getByRole('button', { name: /Unlock Command Center/i }).click();
    await page.waitForSelector('text=RoadPulse Command Center', { timeout: 8000 });
    console.log('   ✓ Admin passcode gate verified');

    // Click on Leaflet map to place pin & verify coordinates update
    const prevLat = await page.inputValue('#ph-lat');
    const mapBox = await page.locator('.leaflet-container').boundingBox();
    assert(mapBox, 'Admin Leaflet map should render');
    await page.mouse.click(mapBox.x + mapBox.width * 0.65, mapBox.y + mapBox.height * 0.35);
    await page.waitForTimeout(200);
    const nextLat = await page.inputValue('#ph-lat');
    assert.notEqual(nextLat, prevLat, 'Clicking admin map should update draft pothole latitude');

    // Add a new pothole
    await page.fill('#ph-title', 'QA Test Crater');
    await page.fill('#ph-road', 'QA Boulevard');
    await page.locator('label:has-text("Critical")').click();
    await page.getByRole('button', { name: /Publish Pothole to Driver Map/i }).click();
    await page.waitForSelector('text=Pothole Added to Map', { timeout: 5000 });
    console.log('   ✓ Click-to-drop pin & Publish Pothole verified');

    // Switch to Inventory Table -> Search -> Change Status -> Delete
    await page.getByRole('button', { name: /Pothole Inventory/i }).click();
    await page.fill('#inv-search', 'QA Test Crater');
    await page.waitForSelector('text=QA Test Crater', { timeout: 5000 });

    await page.getByLabel('Change status for QA Test Crater').selectOption('repair_scheduled');
    await page.waitForSelector('text=Status Updated', { timeout: 5000 });

    await page.getByRole('button', { name: /Delete QA Test Crater/i }).click();
    await page.waitForSelector('text=Remove Pothole Marker?', { timeout: 5000 });
    await page.getByRole('button', { name: /Delete Permanently/i }).click();
    await page.waitForSelector('text=Pothole Deleted', { timeout: 5000 });
    console.log('   ✓ Inventory search, status update, and delete confirmation verified');

    // Switch to Accident & SOS Monitor -> Verify "Sarah Connor" SOS incident exists
    await page.getByRole('button', { name: /Accident & SOS Monitor/i }).click();
    await page.waitForSelector('text=Sarah Connor', { timeout: 5000 });
    await page.locator('select[aria-label^="Update incident status"]').first().selectOption('acknowledged');
    await page.waitForSelector('text=Incident Updated', { timeout: 5000 });
    console.log('   ✓ Accident & SOS Monitor synced with Driver SOS dispatch');

    // Switch to Analytics & Settings -> Save Settings
    await page.getByRole('button', { name: /Analytics & Settings/i }).click();
    await page.waitForSelector('text=Hazard Distribution Analytics', { timeout: 5000 });
    await page.fill('#cfg-warn', '300');
    await page.getByRole('button', { name: /Save Global Settings/i }).click();
    await page.waitForSelector('text=Settings Saved', { timeout: 5000 });
    console.log('   ✓ Analytics & Settings save verified');

    // Mobile overflow check on /admin
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    const hasHorizOverflowAdmin = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    assert.equal(hasHorizOverflowAdmin, false, 'Admin page has horizontal overflow on mobile 390px');
    console.log('   ✓ Admin mobile 390x844 layout clean with zero horizontal overflow');

    assert.equal(pageErrors.length, 0, `Uncaught page errors found: ${pageErrors.join(' | ')}`);
    assert.equal(consoleErrors.length, 0, `Console errors found: ${consoleErrors.join(' | ')}`);

    console.log('\nALL E2E BROWSER TESTS PASSED WITH 0 CONSOLE/PAGE ERRORS!');
  } finally {
    await browser.close();
  }
}

runE2E().catch((err) => {
  console.error('\nE2E TEST FAILED:', err);
  process.exit(1);
});
