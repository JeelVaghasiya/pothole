import { describe, expect, it } from 'vitest';
import {
  buildCrashAlertMessage,
  buildTrackingUrl,
  findFamilySosAlertsForUser,
  normalizePhoneDigits,
  phonesMatch,
} from '../src/lib/sosMatching';

describe('sosMatching', () => {
  it('normalizes phone formats reliably for Indian +91 and 10-digit formats', () => {
    expect(normalizePhoneDigits('+91 98250-99887')).toBe('9825099887');
    expect(normalizePhoneDigits('09825099887')).toBe('9825099887');
    expect(phonesMatch('+91 9825099887', '98250 99887')).toBe(true);
    expect(phonesMatch('9825099887', '9999988888')).toBe(false);
  });

  it('matches active SOS alerts for a logged-in family contact by phone, email, or Shield link', () => {
    const accidents = [
      {
        id: 'sos-1',
        status: 'active_sos',
        driver_name: 'Karan Solanki',
        emergency_contact_phone: '+91 9825099887',
        emergency_contact_email: '',
      },
      {
        id: 'sos-2',
        status: 'resolved',
        driver_name: 'Past User',
        emergency_contact_phone: '+91 9825099887',
      },
      {
        id: 'sos-3',
        status: 'dispatched',
        driver_name: 'Riya Patel',
        emergency_contact_phone: '9911223344',
        emergency_contact_email: 'meera@family.in',
      },
    ];

    const matched = findFamilySosAlertsForUser({
      accidents,
      session: {
        email: 'meera@family.in',
        phone: '9825099887',
      },
    });

    expect(matched.map((a) => a.id)).toEqual(['sos-1', 'sos-3']);
  });

  it('excludes own triggered SOS events from popping the family contact modal', () => {
    const matched = findFamilySosAlertsForUser({
      accidents: [
        {
          id: 'own-sos',
          status: 'active_sos',
          driver_name: 'Self Driver',
          emergency_contact_phone: '9825099887',
        },
      ],
      session: { phone: '9825099887', email: 'self@test.in' },
      myOwnSosIds: ['own-sos'],
    });

    expect(matched).toHaveLength(0);
  });

  it('builds shareable tracking URL and Ather-style crash alert SMS text', () => {
    const url = buildTrackingUrl('acc-123/alpha', 'https://pothole-cyan.vercel.app');
    expect(url).toBe('https://pothole-cyan.vercel.app/track/acc-123%2Falpha');

    const message = buildCrashAlertMessage({
      driverName: 'Atul',
      incidentId: 'inc-99',
      origin: 'https://pothole-cyan.vercel.app',
    });
    expect(message).toBe(
      'Looks like Atul has probably been in a crash. You can track them here:\nhttps://pothole-cyan.vercel.app/track/inc-99'
    );
  });
});
