import { Lunar, LunarMonth, Solar } from 'lunar-javascript';

// Product coverage, deliberately narrower than the library's astronomical model.
export const LUNAR_MIN_YEAR = 1900;
export const LUNAR_MAX_YEAR = 2100;
export const LUNAR_MIN_SOLAR_DATE = '1900-01-31';
export const LUNAR_MAX_SOLAR_DATE = '2101-01-28';
// HKO's published 2057 table starts month 9 one day before lunar-javascript.
// Keep both conversion directions and month-length validation on that baseline.
// https://www.hko.gov.hk/en/gts/time/calendar/text/files/T2057e.txt
const HKO_2057_MONTH_9_START = Date.UTC(2057, 8, 28);
const DAY_MS = 86_400_000;
export type LunarDate = {
  year: number;
  month: number;
  day: number;
  isLeapMonth: boolean;
};

export function assertLunarYear(year: number): void {
  if (
    !Number.isInteger(year) ||
    year < LUNAR_MIN_YEAR ||
    year > LUNAR_MAX_YEAR
  ) {
    throw new RangeError('Supported lunar years are 1900–2100.');
  }
}

export function assertLunarSolarRange(date: string): void {
  if (date < LUNAR_MIN_SOLAR_DATE || date > LUNAR_MAX_SOLAR_DATE) {
    throw new RangeError(
      'Supported lunar conversion dates are 1900-01-31 through 2101-01-28.',
    );
  }
}

export function lunarMonthDays(
  year: number,
  month: number,
  isLeapMonth: boolean,
): number | null {
  assertLunarYear(year);
  if (
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12 ||
    typeof isLeapMonth !== 'boolean'
  ) {
    throw new RangeError('Invalid lunar month.');
  }
  if (year === 2057 && !isLeapMonth) {
    if (month === 8) return 29;
    if (month === 9) return 30;
  }
  return (
    LunarMonth.fromYm(year, isLeapMonth ? -month : month)?.getDayCount() ?? null
  );
}

export function lunarToSolar(
  year: number,
  month: number,
  day: number,
  isLeapMonth: boolean,
): string {
  const days = lunarMonthDays(year, month, isLeapMonth);
  if (days === null || !Number.isInteger(day) || day < 1 || day > days) {
    throw new RangeError('The source lunar date does not exist.');
  }
  if (year === 2057 && month === 9 && !isLeapMonth) {
    return new Date(HKO_2057_MONTH_9_START + (day - 1) * DAY_MS)
      .toISOString()
      .slice(0, 10);
  }
  return Lunar.fromYmd(year, isLeapMonth ? -month : month, day)
    .getSolar()
    .toYmd();
}

export function lunarFromSolar(date: string): LunarDate {
  const parsed = new Date(date + 'T00:00:00.000Z');
  if (
    !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date) ||
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date
  ) {
    throw new RangeError(
      'Expected a valid Gregorian date in yyyy-MM-dd format.',
    );
  }
  assertLunarSolarRange(date);
  if (date >= '2057-09-28' && date <= '2057-10-27') {
    return {
      year: 2057,
      month: 9,
      day: (parsed.getTime() - HKO_2057_MONTH_9_START) / DAY_MS + 1,
      isLeapMonth: false,
    };
  }
  const lunar = Solar.fromYmd(
    parsed.getUTCFullYear(),
    parsed.getUTCMonth() + 1,
    parsed.getUTCDate(),
  ).getLunar();
  return {
    year: lunar.getYear(),
    month: Math.abs(lunar.getMonth()),
    day: lunar.getDay(),
    isLeapMonth: lunar.getMonth() < 0,
  };
}

/** What the calendar shows for one civil day. */
export type LunarDayInfo = {
  lunar: LunarDate;
  /** Such as 正月初五 or 闰六月十五. */
  lunarDateLabel: string;
  /** Shown under the solar day: a festival, else a solar term, else the lunar date. */
  label: string;
  kind: 'festival' | 'solar-term' | 'month' | 'day';
  festival: string | null;
  solarTerm: string | null;
  /** A short list of well known solar festivals; minor observances are left out. */
  solarFestivals: string[];
  yearGanZhi: string;
  zodiac: string;
  monthGanZhi: string;
  dayGanZhi: string;
};

// Solar festivals worth a mark on a birthday calendar. The library also lists
// many awareness days, which would crowd the cell.
const solarFestivalNames = new Set([
  '元旦节',
  '情人节',
  '妇女节',
  '愚人节',
  '劳动节',
  '青年节',
  '母亲节',
  '儿童节',
  '父亲节',
  '建军节',
  '教师节',
  '国庆节',
  '万圣节',
  '平安夜',
  '圣诞节',
]);

const dayInfoCache = new Map<string, LunarDayInfo | null>();

/**
 * Lunar details of a Gregorian day for display. Returns null outside the range
 * verified against the Hong Kong Observatory tables, so the page never shows a
 * lunar date that has not been checked. Festivals are read from the corrected
 * date, which keeps the 2057 month boundary in step with HKO.
 */
export function lunarDayInfo(date: string): LunarDayInfo | null {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date))
    throw new RangeError(
      'Expected a valid Gregorian date in yyyy-MM-dd format.',
    );
  const cached = dayInfoCache.get(date);
  if (cached !== undefined) return cached;
  if (date < LUNAR_MIN_SOLAR_DATE || date > LUNAR_MAX_SOLAR_DATE) {
    dayInfoCache.set(date, null);
    return null;
  }
  const lunarDate = lunarFromSolar(date);
  const signedMonth = lunarDate.isLeapMonth
    ? -lunarDate.month
    : lunarDate.month;
  const lunar = Lunar.fromYmd(lunarDate.year, signedMonth, lunarDate.day);
  const [year, month, day] = date.split('-').map(Number);
  const solarTerm = Solar.fromYmd(year, month, day).getLunar().getJieQi();
  const monthName = `${lunar.getMonthInChinese()}月`;
  const dayName = lunar.getDayInChinese();
  const festival = lunar.getFestivals()[0] ?? null;
  const info: LunarDayInfo = {
    lunar: lunarDate,
    lunarDateLabel: `${monthName}${dayName}`,
    label:
      festival ?? (solarTerm || (lunarDate.day === 1 ? monthName : dayName)),
    kind: festival
      ? 'festival'
      : solarTerm
        ? 'solar-term'
        : lunarDate.day === 1
          ? 'month'
          : 'day',
    festival,
    solarTerm: solarTerm || null,
    solarFestivals: Solar.fromYmd(year, month, day)
      .getFestivals()
      .filter((name) => solarFestivalNames.has(name))
      .map((name) => (name === '元旦节' ? '元旦' : name)),
    yearGanZhi: lunar.getYearInGanZhi(),
    zodiac: lunar.getYearShengXiao(),
    monthGanZhi: lunar.getMonthInGanZhi(),
    dayGanZhi: lunar.getDayInGanZhi(),
  };
  if (dayInfoCache.size > 6000) dayInfoCache.clear();
  dayInfoCache.set(date, info);
  return info;
}

/** 乙巳蛇年: the lunar year name used in headings and day details. */
export function lunarYearLabel(info: LunarDayInfo): string {
  return `${info.yearGanZhi}${info.zodiac}年`;
}
