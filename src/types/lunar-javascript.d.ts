declare module 'lunar-javascript' {
  interface SolarDate {
    toYmd(): string;
    getLunar(): LunarDate;
    /** Solar festivals on that day, such as 元旦节 or 劳动节. */
    getFestivals(): string[];
  }
  interface LunarDate {
    getYear(): number;
    getMonth(): number;
    getDay(): number;
    getSolar(): SolarDate;
    /** The solar term beginning on that day, or an empty string. */
    getJieQi(): string;
    /** Traditional festivals on that day, such as 春节 or 除夕. */
    getFestivals(): string[];
    getMonthInChinese(): string;
    getDayInChinese(): string;
    getYearInGanZhi(): string;
    /** One character, such as 马. */
    getYearShengXiao(): string;
    getMonthInGanZhi(): string;
    getDayInGanZhi(): string;
  }
  interface LunarMonthValue {
    getDayCount(): number;
  }
  export const Solar: {
    fromYmd(year: number, month: number, day: number): SolarDate;
  };
  export const Lunar: {
    fromYmd(year: number, month: number, day: number): LunarDate;
  };
  export const LunarMonth: {
    fromYm(year: number, month: number): LunarMonthValue | null;
  };
}
