import { describe, expect, it } from 'vitest';
import {
  CALENDAR_MAX_MONTH,
  CALENDAR_MIN_MONTH,
  calendarEvents,
  calendarRange,
  daysBetween,
  lunarYearsOfMonth,
  quickBirthdayInput,
  readCalendarState,
  writeCalendarState,
} from '@/features/calendar-model';
import type { ContactDTO } from '@/lib/types';

const contact = (overrides: Partial<ContactDTO> = {}): ContactDTO => ({
  id: 'contact',
  name: '寿星',
  avatar: null,
  gender: null,
  birthdayType: 'SOLAR',
  birthYear: null,
  solarMonth: 12,
  solarDay: 16,
  lunarMonth: null,
  lunarDay: null,
  isLeapMonth: false,
  leapDayPolicy: 'FEB28',
  lunarLeapPolicy: 'REGULAR',
  relationship: 'FRIEND',
  email: null,
  phone: null,
  notes: null,
  createdAt: '2024-01-01T00:00:00Z',
  archivedAt: null,
  tags: [],
  next: null,
  reminderSetting: null,
  greetingSetting: null,
  ...overrides,
});

describe('calendarRange', () => {
  it('starts every view on a Monday and uses only the rows a month needs', () => {
    // 1 December 2026 is a Tuesday: 31 days fit into five rows.
    expect(calendarRange('2026-12-01', 'month')).toEqual({
      start: '2026-11-30',
      end: '2027-01-03',
    });
    // 1 February 2026 is a Sunday and the month has 28 days: still five rows.
    expect(calendarRange('2026-02-01', 'month')).toEqual({
      start: '2026-01-26',
      end: '2026-03-01',
    });
    // 1 August 2026 is a Saturday: six rows.
    expect(calendarRange('2026-08-01', 'month')).toEqual({
      start: '2026-07-27',
      end: '2026-09-06',
    });
  });

  it('covers the Monday to Sunday around the cursor in the week view', () => {
    expect(calendarRange('2026-12-16', 'week')).toEqual({
      start: '2026-12-14',
      end: '2026-12-20',
    });
    expect(calendarRange('2026-12-14', 'week')).toEqual({
      start: '2026-12-14',
      end: '2026-12-20',
    });
  });

  it('lists exactly the days of the month', () => {
    expect(calendarRange('2026-02-15', 'list')).toEqual({
      start: '2026-02-01',
      end: '2026-02-28',
    });
  });
});

describe('calendarEvents', () => {
  it('places solar and lunar birthdays on their civil dates with the age', () => {
    const { events, failed } = calendarEvents(
      [
        contact({ id: 'solar', name: '公历', birthYear: 2000 }),
        contact({
          id: 'lunar',
          name: '农历',
          birthdayType: 'LUNAR',
          solarMonth: null,
          solarDay: null,
          lunarMonth: 1,
          lunarDay: 1,
        }),
      ],
      calendarRange('2026-02-01', 'month'),
      'Asia/Shanghai',
    );
    expect(failed).toEqual([]);
    // 1 December does not fall in February, so only the lunar new year shows.
    expect(events).toEqual([
      {
        contact: expect.objectContaining({ id: 'lunar' }),
        date: '2026-02-17',
        age: null,
      },
    ]);
  });

  it('sorts by date and then by name, and reports contacts it cannot convert', () => {
    const { events, failed } = calendarEvents(
      [
        contact({ id: 'b', name: '乙', solarDay: 20 }),
        contact({ id: 'a', name: '甲', solarDay: 20 }),
        contact({
          id: 'bad',
          name: '错误',
          lunarMonth: 13,
          birthdayType: 'LUNAR',
        }),
      ],
      calendarRange('2026-12-01', 'month'),
      'UTC',
    );
    expect(events.map((event) => event.contact.id)).toEqual(['a', 'b']);
    expect(failed).toEqual(['错误']);
  });
});

describe('quickBirthdayInput', () => {
  it('records a solar birthday on the picked day', () => {
    expect(
      quickBirthdayInput({
        date: '2026-12-16',
        calendar: 'SOLAR',
        birthYear: 1990,
        name: '  小林  ',
        relationship: 'FRIEND',
      }),
    ).toEqual({
      name: '小林',
      birthYear: 1990,
      relationship: 'FRIEND',
      birthdayType: 'SOLAR',
      solarMonth: 12,
      solarDay: 16,
    });
  });

  it('records a lunar birthday with the day it stands for, leap months included', () => {
    expect(
      quickBirthdayInput({
        date: '2026-02-17',
        calendar: 'LUNAR',
        birthYear: null,
        name: '小林',
        relationship: 'FAMILY',
      }),
    ).toEqual({
      name: '小林',
      birthYear: null,
      relationship: 'FAMILY',
      birthdayType: 'LUNAR',
      lunarMonth: 1,
      lunarDay: 1,
      isLeapMonth: false,
    });
    expect(
      quickBirthdayInput({
        date: '2025-07-25',
        calendar: 'LUNAR',
        birthYear: null,
        name: '小林',
        relationship: 'FRIEND',
      }),
    ).toMatchObject({ lunarMonth: 6, lunarDay: 1, isLeapMonth: true });
  });

  it('refuses a lunar birthday outside the verified range', () => {
    expect(() =>
      quickBirthdayInput({
        date: '2101-02-01',
        calendar: 'LUNAR',
        birthYear: null,
        name: '小林',
        relationship: 'FRIEND',
      }),
    ).toThrow(/超出农历核验范围/);
  });
});

describe('calendar address bar state', () => {
  const tags = ['tag-1'];
  const defaults = {
    cursor: '2026-12-16',
    view: 'month' as const,
    relationship: '',
    tag: '',
  };

  it('reads a month, week, view and filters and writes the same back', () => {
    const state = readCalendarState(
      'month=2027-02&day=2027-02-09&view=week&rel=FAMILY&tag=tag-1',
      tags,
      defaults,
    );
    expect(state).toEqual({
      cursor: '2027-02-09',
      view: 'week',
      relationship: 'FAMILY',
      tag: 'tag-1',
    });
    expect(writeCalendarState(state, '2026-12-16')).toBe(
      'month=2027-02&day=2027-02-09&view=week&rel=FAMILY&tag=tag-1',
    );
  });

  it('ignores anything malformed, unknown or outside the supported months', () => {
    expect(
      readCalendarState(
        'month=2102-01&day=2026-02-30&view=year&rel=NOBODY&tag=missing',
        tags,
        defaults,
      ),
    ).toEqual(defaults);
    expect(readCalendarState('month=1899-12', tags, defaults).cursor).toBe(
      defaults.cursor,
    );
    expect(readCalendarState('month=2101-01', tags, defaults).cursor).toBe(
      '2101-01-01',
    );
    expect(readCalendarState('month=1900-01', tags, defaults).cursor).toBe(
      '1900-01-01',
    );
    // A day that belongs to another month is not trusted.
    expect(
      readCalendarState('month=2027-02&day=2027-01-31', tags, defaults).cursor,
    ).toBe('2027-02-01');
  });

  it('leaves the address bar empty for the current month with default settings', () => {
    expect(writeCalendarState(defaults, '2026-12-16')).toBe('');
    expect(
      writeCalendarState({ ...defaults, view: 'list' }, '2026-12-16'),
    ).toBe('view=list');
  });
});

describe('lunarYearsOfMonth', () => {
  it('names both lunar years in a month that contains Lunar New Year', () => {
    expect(lunarYearsOfMonth('2026-02-01', '2026-02-28')).toEqual([
      '乙巳蛇年',
      '丙午马年',
    ]);
    expect(lunarYearsOfMonth('2026-12-01', '2026-12-31')).toEqual(['丙午马年']);
    // Outside the verified range nothing is claimed.
    expect(lunarYearsOfMonth('2101-03-01', '2101-03-31')).toEqual([]);
  });
});

describe('daysBetween', () => {
  it('counts whole days across month and year ends', () => {
    expect(daysBetween('2026-12-16', '2026-12-20')).toBe(4);
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
    expect(daysBetween('2026-12-20', '2026-12-16')).toBe(-4);
    expect(CALENDAR_MIN_MONTH).toBe('1900-01');
    expect(CALENDAR_MAX_MONTH).toBe('2101-01');
  });
});
