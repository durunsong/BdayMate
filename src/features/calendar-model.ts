import {
  LUNAR_MAX_SOLAR_DATE,
  LUNAR_MIN_SOLAR_DATE,
  lunarDayInfo,
} from '@/lib/lunar';
import { BirthdayService, addDaysToDate } from '@/services/birthday';
import { relationships, type ContactDTO } from '@/lib/types';

/** The calendar never moves outside the range whose lunar dates are verified. */
export const CALENDAR_MIN_MONTH = LUNAR_MIN_SOLAR_DATE.slice(0, 7);
export const CALENDAR_MAX_MONTH = LUNAR_MAX_SOLAR_DATE.slice(0, 7);

export type CalendarView = 'month' | 'week' | 'list';

export type CalendarEvent = {
  contact: ContactDTO;
  /** Civil date of the birthday inside the shown range. */
  date: string;
  /** Age the person turns on that date, when the birth year is known. */
  age: number | null;
};

export type CalendarRange = { start: string; end: string };

/** Pure calendar arithmetic, kept apart from rendering so it can be tested. */
export function calendarRange(
  cursor: string,
  view: CalendarView,
): CalendarRange {
  const year = Number(cursor.slice(0, 4));
  const month = Number(cursor.slice(5, 7));
  const first = `${year}-${String(month).padStart(2, '0')}-01`;
  const last = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  // Weeks start on Monday, so the grid begins on the Monday on or before day one.
  const monday = (date: string) =>
    addDaysToDate(date, -((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7));
  if (view === 'week') {
    const start = monday(cursor);
    return { start, end: addDaysToDate(start, 6) };
  }
  if (view === 'month') {
    const start = monday(first);
    // Whole weeks only, and no sixth row when five are enough.
    const rows = Math.ceil(
      (daysBetween(start, first) + Number(last.slice(8))) / 7,
    );
    return { start, end: addDaysToDate(start, rows * 7 - 1) };
  }
  return { start: first, end: last };
}

/** Every birthday of the filtered contacts inside the range, in date order. */
export function calendarEvents(
  contacts: ContactDTO[],
  range: CalendarRange,
  timeZone: string,
): { events: CalendarEvent[]; failed: string[] } {
  const events: CalendarEvent[] = [];
  const failed: string[] = [];
  // The range itself may reach past the verified lunar interval (the leading
  // and trailing days of a month grid); only the overlap is searched.
  const lunarStart =
    range.start < LUNAR_MIN_SOLAR_DATE ? LUNAR_MIN_SOLAR_DATE : range.start;
  const lunarEnd =
    range.end > LUNAR_MAX_SOLAR_DATE ? LUNAR_MAX_SOLAR_DATE : range.end;
  for (const contact of contacts) {
    try {
      if (contact.birthdayType === 'LUNAR' && lunarStart > lunarEnd) continue;
      BirthdayService.between(
        contact,
        contact.birthdayType === 'LUNAR' ? lunarStart : range.start,
        contact.birthdayType === 'LUNAR' ? lunarEnd : range.end,
        timeZone,
      ).forEach((occurrence) =>
        events.push({ contact, date: occurrence.date, age: occurrence.age }),
      );
    } catch {
      failed.push(contact.name);
    }
  }
  events.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.contact.name.localeCompare(b.contact.name, 'zh-CN'),
  );
  return { events, failed };
}

/** Whole days from one civil date to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );
}

/**
 * Distinct lunar years covered by the days of one Gregorian month. A month
 * that contains Lunar New Year yields both, in date order.
 */
export function lunarYearsOfMonth(first: string, last: string): string[] {
  const labels: string[] = [];
  const seen = new Set<string>();
  for (let date = first; date <= last; date = addDaysToDate(date, 1)) {
    const info = lunarDayInfo(date);
    if (!info) continue;
    const label = `${info.yearGanZhi}${info.zodiac}年`;
    if (!seen.has(label)) {
      seen.add(label);
      labels.push(label);
    }
  }
  return labels;
}

/** Input for the saveContact action, built from a day picked on the calendar. */
export function quickBirthdayInput({
  date,
  calendar,
  birthYear,
  name,
  relationship,
}: {
  date: string;
  calendar: ContactDTO['birthdayType'];
  birthYear: number | null;
  name: string;
  relationship: ContactDTO['relationship'];
}) {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date))
    throw new RangeError('Expected a civil date in yyyy-MM-dd format.');
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  const base = {
    name: name.trim(),
    birthYear,
    relationship,
    birthdayType: calendar,
  };
  if (calendar === 'SOLAR')
    return { ...base, solarMonth: month, solarDay: day };
  const lunar = lunarDayInfo(date)?.lunar;
  if (!lunar)
    throw new RangeError('该日期超出农历核验范围，请选择按公历记录。');
  return {
    ...base,
    lunarMonth: lunar.month,
    lunarDay: lunar.day,
    isLeapMonth: lunar.isLeapMonth,
  };
}

export type CalendarState = {
  cursor: string;
  view: CalendarView;
  relationship: string;
  tag: string;
};

/**
 * State read from the address bar, so a month can be linked and the back
 * button keeps the previous month. Anything missing, malformed or outside the
 * supported range falls back to the given defaults.
 */
export function readCalendarState(
  search: string,
  tagIds: Iterable<string>,
  fallback: CalendarState,
): CalendarState {
  const params = new URLSearchParams(search);
  const state: CalendarState = { ...fallback };
  const monthParam = params.get('month') ?? '';
  if (
    /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(monthParam) &&
    monthParam >= CALENDAR_MIN_MONTH &&
    monthParam <= CALENDAR_MAX_MONTH
  ) {
    state.cursor = `${monthParam}-01`;
    const day = params.get('day') ?? '';
    try {
      // A day outside its own month is ignored; an impossible date is not.
      if (
        /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day) &&
        day.slice(0, 7) === monthParam &&
        addDaysToDate(day, 0) === day
      )
        state.cursor = day;
    } catch {
      state.cursor = `${monthParam}-01`;
    }
  }
  const view = params.get('view');
  if (view === 'month' || view === 'week' || view === 'list') state.view = view;
  const relationship = params.get('rel') ?? '';
  if (relationship in relationships) state.relationship = relationship;
  const tag = params.get('tag') ?? '';
  if ([...tagIds].includes(tag)) state.tag = tag;
  return state;
}

/** The query string that carries the state; the current month adds nothing. */
export function writeCalendarState(
  state: CalendarState,
  today: string,
): string {
  const params = new URLSearchParams();
  if (state.cursor.slice(0, 7) !== today.slice(0, 7))
    params.set('month', state.cursor.slice(0, 7));
  if (state.view === 'week') params.set('day', state.cursor);
  if (state.view !== 'month') params.set('view', state.view);
  if (state.relationship) params.set('rel', state.relationship);
  if (state.tag) params.set('tag', state.tag);
  return params.toString();
}
