import { describe, expect, it } from 'vitest';
import {
  firstName,
  formatHour12,
  formatOffset,
  insertAt,
  relativeTime,
  reminderDate,
  reminderTime,
  reminderValues,
  renderTemplate,
  toggleOffset,
  unknownVariables,
} from './reminders';

describe('renderTemplate', () => {
  it('replaces every known variable, repeatedly', () => {
    expect(renderTemplate('Hi {client_name}! {service} at {time}. Bye {client_name}', { client_name: 'Asha', service: 'Cut', time: '10:00 AM' })).toBe(
      'Hi Asha! Cut at 10:00 AM. Bye Asha',
    );
  });

  it('leaves unknown variables and plain braces alone', () => {
    expect(renderTemplate('Hi {name} {client_name} {} {1}', { client_name: 'Asha' })).toBe('Hi {name} Asha {} {1}');
  });
});

describe('unknownVariables', () => {
  it('lists each unknown variable once', () => {
    expect(unknownVariables('{client_name} {foo} {bar} {foo} {link}')).toEqual(['foo', 'bar']);
    expect(unknownVariables('Hi {client_name}, see you at {time}.')).toEqual([]);
  });
});

describe('insertAt', () => {
  it('inserts at the caret and moves it after the insert', () => {
    expect(insertAt('Hi , see you', '{client_name}', 3)).toEqual({ text: 'Hi {client_name}, see you', caret: 16 });
  });

  it('replaces the selection', () => {
    expect(insertAt('Hi NAME!', '{client_name}', 3, 7)).toEqual({ text: 'Hi {client_name}!', caret: 16 });
  });

  it('clamps out-of-range positions to the end', () => {
    expect(insertAt('Hi', ' {link}', 99)).toEqual({ text: 'Hi {link}', caret: 9 });
  });
});

describe('formatHour12', () => {
  it('formats midnight, morning, noon and evening', () => {
    expect([0, 9, 12, 13, 23].map(formatHour12)).toEqual(['12 AM', '9 AM', '12 PM', '1 PM', '11 PM']);
  });
});

describe('formatOffset', () => {
  it('uses days for whole days and hours otherwise', () => {
    expect([1, 2, 12, 24, 36, 48].map(formatOffset)).toEqual(['1 hour', '2 hours', '12 hours', '1 day', '36 hours', '2 days']);
  });
});

describe('toggleOffset', () => {
  it('adds sorted largest first and removes', () => {
    expect(toggleOffset([2], 24)).toEqual([24, 2]);
    expect(toggleOffset([24, 2], 24)).toEqual([2]);
  });

  it('stops at the maximum', () => {
    expect(toggleOffset([48, 24, 2], 1)).toEqual([48, 24, 2]);
    expect(toggleOffset([48, 24, 2], 24)).toEqual([48, 2]);
  });
});

describe('reminder date/time', () => {
  // 2026-12-11 10:00 in Kolkata (+05:30) = 04:30Z
  const instant = '2026-12-11T04:30:00Z';

  it('formats like the server emails, in the business time zone', () => {
    expect(reminderDate(instant, 'Asia/Kolkata')).toBe('Fri, 11 Dec 2026');
    expect(reminderTime(instant, 'Asia/Kolkata')).toBe('10:00 AM');
    expect(reminderTime('2026-12-11T13:05:00Z', 'UTC')).toBe('1:05 PM');
  });

  it('builds all values for a booking', () => {
    expect(
      reminderValues({ clientName: 'Asha  Rao', serviceName: 'Cut', startAt: instant, timeZone: 'Asia/Kolkata', business: 'Studio', link: 'https://x/booking/BE-1' }),
    ).toEqual({ client_name: 'Asha', service: 'Cut', date: 'Fri, 11 Dec 2026', time: '10:00 AM', business: 'Studio', link: 'https://x/booking/BE-1' });
  });
});

describe('firstName', () => {
  it('takes the first word', () => {
    expect(firstName('  Asha Rao ')).toBe('Asha');
    expect(firstName('')).toBe('');
    expect(firstName(null)).toBe('');
  });
});

describe('relativeTime', () => {
  const now = new Date('2026-12-10T10:00:00Z');
  it('describes past and future', () => {
    expect(relativeTime('2026-12-10T10:00:20Z', now)).toBe('just now');
    expect(relativeTime('2026-12-10T10:05:00Z', now)).toBe('in 5 min');
    expect(relativeTime('2026-12-10T07:00:00Z', now)).toBe('3 h ago');
    expect(relativeTime('2026-12-13T10:00:00Z', now)).toBe('in 3 days');
  });
});
