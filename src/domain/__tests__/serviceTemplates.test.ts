import { serviceTemplate } from '../serviceTemplates';

describe('serviceTemplate', () => {
  it('dinner is 17:00–20:30 every day', () => {
    expect(serviceTemplate('dinner', '2026-09-08')).toEqual({
      start: '17:00',
      end: '20:30',
    }); // Tue
    expect(serviceTemplate('dinner', '2026-09-12')).toEqual({
      start: '17:00',
      end: '20:30',
    }); // Sat
  });

  it('weekday lunch (Tue–Fri) is 10:00–14:30', () => {
    expect(serviceTemplate('lunch', '2026-09-08')).toEqual({
      start: '10:00',
      end: '14:30',
    }); // Tue
    expect(serviceTemplate('lunch', '2026-09-11')).toEqual({
      start: '10:00',
      end: '14:30',
    }); // Fri
  });

  it('weekend lunch (Sat–Sun) is 10:00–15:00', () => {
    expect(serviceTemplate('lunch', '2026-09-12')).toEqual({
      start: '10:00',
      end: '15:00',
    }); // Sat
    expect(serviceTemplate('lunch', '2026-09-13')).toEqual({
      start: '10:00',
      end: '15:00',
    }); // Sun
  });

  it('an opened Monday gets an adjustable weekday-time prefill (14:30)', () => {
    // Monday's real lunch end is uncertain (14:30 vs 15:00); the template just
    // provides a starting prefill the manager edits. See serviceTemplates.ts.
    expect(serviceTemplate('lunch', '2026-09-07')).toEqual({
      start: '10:00',
      end: '14:30',
    }); // Mon
  });

  it('returns a fresh object each call (no shared mutable template)', () => {
    const a = serviceTemplate('dinner', '2026-09-08');
    const b = serviceTemplate('dinner', '2026-09-08');
    expect(a).not.toBe(b);
  });
});
