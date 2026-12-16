import { describe, expect, it } from 'vitest';
import {
  LUNAR_MAX_SOLAR_DATE,
  LUNAR_MIN_SOLAR_DATE,
  lunarDayInfo,
  lunarYearLabel,
} from '@/lib/lunar';

describe('lunarDayInfo', () => {
  // Dates below agree with the Hong Kong Observatory 2026 table (丙午 - 肖馬)
  // and its published public holidays.
  // https://www.hko.gov.hk/tc/gts/time/calendar/text/files/T2026c.txt
  it.each([
    ['2026-02-16', '除夕', 2025, 12, 29, false, '乙巳', '蛇'],
    ['2026-02-17', '春节', 2026, 1, 1, false, '丙午', '马'],
    ['2026-06-19', '端午节', 2026, 5, 5, false, '丙午', '马'],
    ['2026-09-25', '中秋节', 2026, 8, 15, false, '丙午', '马'],
    ['2026-10-18', '重阳节', 2026, 9, 9, false, '丙午', '马'],
    ['2026-03-20', '龙头节', 2026, 2, 2, false, '丙午', '马'],
  ])(
    '%s is %s on lunar %i-%i-%i',
    (date, festival, year, month, day, isLeapMonth, ganZhi, zodiac) => {
      const info = lunarDayInfo(date);
      expect(info?.lunar).toEqual({ year, month, day, isLeapMonth });
      expect(info?.festival).toBe(festival);
      expect(info?.label).toBe(festival);
      expect(info?.kind).toBe('festival');
      expect(info?.yearGanZhi).toBe(ganZhi);
      expect(info?.zodiac).toBe(zodiac);
    },
  );

  it('shows the solar term on the day it begins', () => {
    for (const [date, term] of [
      ['2026-01-05', '小寒'],
      ['2026-01-20', '大寒'],
      ['2026-02-04', '立春'],
      ['2026-02-18', '雨水'],
      ['2025-12-21', '冬至'],
      ['2026-04-05', '清明'],
    ] as const) {
      const info = lunarDayInfo(date);
      expect(info?.solarTerm, date).toBe(term);
      expect(info?.label, date).toBe(term);
      expect(info?.kind, date).toBe('solar-term');
    }
  });

  it('names the lunar month on its first day and the day otherwise', () => {
    expect(lunarDayInfo('2026-01-19')).toMatchObject({
      label: '腊月',
      kind: 'month',
      lunarDateLabel: '腊月初一',
      lunar: { month: 12, day: 1 },
    });
    expect(lunarDayInfo('2026-01-20')).toMatchObject({
      label: '大寒',
      kind: 'solar-term',
      lunarDateLabel: '腊月初二',
    });
    expect(lunarDayInfo('2026-01-21')).toMatchObject({
      label: '初三',
      kind: 'day',
    });
  });

  it('marks leap months and keeps them distinct from the regular month', () => {
    // 2025 has a leap sixth month that starts on 25 July.
    const leap = lunarDayInfo('2025-07-25');
    expect(leap?.lunar).toEqual({
      year: 2025,
      month: 6,
      day: 1,
      isLeapMonth: true,
    });
    expect(leap?.label).toBe('闰六月');
    expect(leap?.lunarDateLabel).toBe('闰六月初一');
    const regular = lunarDayInfo('2025-06-25');
    expect(regular?.lunar?.isLeapMonth).toBe(false);
    expect(regular?.label).toBe('六月');
  });

  it('marks well known solar festivals and skips minor observances', () => {
    expect(lunarDayInfo('2026-01-01')?.solarFestivals).toEqual(['元旦']);
    expect(lunarDayInfo('2026-02-14')?.solarFestivals).toEqual(['情人节']);
    expect(lunarDayInfo('2026-05-10')?.solarFestivals).toEqual(['母亲节']);
    expect(lunarDayInfo('2026-06-21')?.solarFestivals).toEqual(['父亲节']);
    expect(lunarDayInfo('2026-10-01')?.solarFestivals).toEqual(['国庆节']);
    expect(lunarDayInfo('2026-12-25')?.solarFestivals).toEqual(['圣诞节']);
    // A solar festival never replaces the lunar text.
    expect(lunarDayInfo('2026-10-01')?.label).toBe('廿一');
    expect(lunarDayInfo('2025-10-06')?.solarFestivals).toEqual([]);
  });

  it('follows the Hong Kong Observatory month boundary in 2057', () => {
    // The library starts month 9 one day early; HKO has it from 28 September.
    expect(lunarDayInfo('2057-09-28')).toMatchObject({
      label: '九月',
      kind: 'month',
      lunar: { year: 2057, month: 9, day: 1, isLeapMonth: false },
    });
    expect(lunarDayInfo('2057-10-06')?.festival).toBe('重阳节');
    expect(lunarDayInfo('2057-09-27')).toMatchObject({
      // HKO gives month 8 only 29 days that year.
      label: '廿九',
      lunar: { month: 8, day: 29 },
    });
  });

  it('returns null outside the range verified against HKO tables', () => {
    expect(lunarDayInfo('1900-01-30')).toBeNull();
    expect(lunarDayInfo('2101-01-29')).toBeNull();
    expect(lunarDayInfo('1900-01-31')?.lunar).toEqual({
      year: 1900,
      month: 1,
      day: 1,
      isLeapMonth: false,
    });
    expect(lunarDayInfo(LUNAR_MIN_SOLAR_DATE)).not.toBeNull();
    expect(lunarDayInfo(LUNAR_MAX_SOLAR_DATE)).not.toBeNull();
    expect(() => lunarDayInfo('2026-13-01')).toThrow(RangeError);
    expect(() => lunarDayInfo('not-a-date')).toThrow(RangeError);
  });

  it('gives every day of a year a label that agrees with its lunar date', () => {
    const lunarText =
      /^(闰)?[正二三四五六七八九十冬腊]+月(初[一二三四五六七八九十]|十[一二三四五六七八九]|二十|廿[一二三四五六七八九]|三十)$/;
    const seen = new Set<string>();
    for (
      let time = Date.parse('2025-01-01T00:00:00Z');
      time <= Date.parse('2026-12-31T00:00:00Z');
      time += 86_400_000
    ) {
      const date = new Date(time).toISOString().slice(0, 10);
      const info = lunarDayInfo(date);
      if (!info) continue;
      expect(info.lunarDateLabel, date).toMatch(lunarText);
      expect(info.label.length, date).toBeLessThanOrEqual(4);
      expect(info.label, date).not.toBe('');
      seen.add(info.label);
    }
    // Two lunar years pass in this range, so both zodiac names appear.
    expect(seen.has('除夕')).toBe(true);
    expect(lunarYearLabel(lunarDayInfo('2025-07-01')!)).toBe('乙巳蛇年');
    expect(lunarYearLabel(lunarDayInfo('2026-07-01')!)).toBe('丙午马年');
  });
});
