import { isDayOpen, isOpenByDefault } from '../schedule';

describe('isOpenByDefault', () => {
  it('is closed on Monday, open Tue–Sun', () => {
    expect(isOpenByDefault('2026-09-07')).toBe(false); // Mon
    expect(isOpenByDefault('2026-09-08')).toBe(true); // Tue
    expect(isOpenByDefault('2026-09-13')).toBe(true); // Sun
  });
});

describe('isDayOpen', () => {
  it('falls back to the default when no override', () => {
    expect(isDayOpen('2026-09-07')).toBe(false); // Mon default closed
    expect(isDayOpen('2026-09-09')).toBe(true); // Wed default open
    expect(isDayOpen('2026-09-07', null)).toBe(false);
  });

  it('lets an override win over the default', () => {
    expect(isDayOpen('2026-09-07', true)).toBe(true); // opened Monday
    expect(isDayOpen('2026-09-09', false)).toBe(false); // closed Wed (holiday)
  });
});
