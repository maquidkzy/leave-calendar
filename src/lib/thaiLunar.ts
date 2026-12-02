/**
 * Thai lunar calendar (traditional Suriyayatra / Chulasakarat arithmetic).
 *
 * Ported from the open-source `pythaidate` library (CsDate / LSYear), which follows
 * J.C. Eade & Faraut's descriptions of the Thai lunisolar calendar. It is used to
 * compute Buddhist holidays (Makha Bucha, Visakha Bucha, Asahna Bucha, Khao Phansa)
 * for any year, instead of storing them by hand.
 *
 * Verified against the official Thai government dates for 2017–2027.
 */

const DAYS_IN_800_YEARS = 292207;
const TIME_UNITS_IN_1_DAY = 800;
const EPOCH_OFFSET = 373;
const CS_JULIAN_DAY_OFFSET = 1954167;
const UNIX_EPOCH_JULIAN_DAY = 2440588;

/** A: normal year (354 days), B: leap day (355), C: leap month (384). 'c' is a temporary marker. */
type CalType = 'A' | 'B' | 'C' | 'c';

interface LSYear {
  horakhun: number;
  tithi: number;
  langsak: number;
  nyd: number;
  nextNyd: number;
  offset: boolean;
  calType: CalType;
  offsetDays: number;
}

const NEXT_NYD_SHIFT: Record<CalType, number> = { A: 4, B: 5, C: 6, c: 6 };

const MONTH_CUMULATIVE_DAYS: Record<'A' | 'B' | 'C', number[]> = {
  A: [0, 29, 59, 88, 118, 147, 177, 206, 236, 265, 295, 324, 354, 383],
  B: [0, 29, 59, 89, 119, 148, 178, 207, 237, 266, 296, 325, 355, 384],
  C: [0, 29, 59, 88, 118, 148, 177, 207, 236, 266, 295, 325, 354, 384],
};

// Lunar month order within a Chulasakarat year. 88 = second 8th month (leap month).
// 15/16 = months 5/6 that fall at the end of the year.
const MONTH_POSITION_AB = [null, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3, 4, 15, 16];
const MONTH_POSITION_C = [null, 5, 6, 7, 8, 88, 9, 10, 11, 12, 1, 2, 3, 4, 15, 16];

const mod = (a: number, b: number) => ((a % b) + b) % b;

function lsYear(year: number): LSYear {
  const base = year * DAYS_IN_800_YEARS + EPOCH_OFFSET;
  const horakhun = Math.floor(base / TIME_UNITS_IN_1_DAY) + 1;
  const kammacapon = TIME_UNITS_IN_1_DAY - mod(base, TIME_UNITS_IN_1_DAY);

  const avoQuot = Math.floor((horakhun * 11 + 650) / 692);
  let avoman = mod(horakhun * 11 + 650, 692);
  if (avoman === 0) avoman = 692;
  let tithi = mod(avoQuot + horakhun, 30);
  if (avoman === 692) tithi -= 1;
  const weekday = mod(horakhun, 7);

  // Next year's tithi
  const horakhun1 = Math.floor(((year + 1) * DAYS_IN_800_YEARS + EPOCH_OFFSET) / TIME_UNITS_IN_1_DAY) + 1;
  const quot1 = Math.floor((horakhun1 * 11 + 650) / 692);
  const tithi1 = mod(quot1 + horakhun1, 30);

  const langsak = Math.max(1, tithi);
  let nyd = langsak;
  if (nyd < 6) nyd += 29;
  nyd = mod(weekday - nyd + 1 + 35, 7);

  const leapday = kammacapon <= 207;

  let calType: CalType = 'A';
  if (tithi > 24 || tithi < 6) calType = 'C';
  if (tithi === 25 && tithi1 === 5) calType = 'A';
  if ((leapday && avoman <= 126) || (!leapday && avoman <= 137)) {
    calType = calType !== 'C' ? 'B' : 'c';
  }

  return {
    horakhun,
    tithi,
    langsak,
    nyd,
    nextNyd: mod(nyd + NEXT_NYD_SHIFT[calType], 7),
    offset: false,
    calType,
    offsetDays: 0,
  };
}

const year0Cache = new Map<number, LSYear>();

/** Resolve the calendar type and new-year offset of a Chulasakarat year. */
function calculateYear0(year: number): LSYear {
  const cached = year0Cache.get(year);
  if (cached) return cached;

  const y = [lsYear(year - 2), lsYear(year - 1), lsYear(year), lsYear(year + 1), lsYear(year + 2)];

  for (let i = 0; i < 5; i++) {
    if (y[2].tithi === 24 && y[3].tithi === 6) {
      y[i].calType = 'C';
      y[i].nextNyd = mod(y[i].nextNyd + 2, 7);
    }
  }

  // A leap day and a leap month cannot coincide in the Thai calendar:
  // move the leap day to the previous or next year to keep weekdays consistent.
  for (const i of [1, 2, 3]) {
    if (y[i].calType === 'c') {
      const j = y[i].nyd === y[i - 1].nextNyd ? 1 : -1;
      y[i + j].calType = 'B';
      y[i + j].nextNyd = mod(y[i + j].nextNyd + 1, 7);
    }
  }

  for (const i of [1, 2, 3]) {
    if (y[i - 1].nextNyd !== y[i].nyd && y[i].nextNyd !== y[i + 1].nyd) {
      y[i].offset = true;
      y[i].langsak += 1;
      y[i].nyd = mod(y[i].nyd + 6, 7);
      y[i].nextNyd = mod(y[i].nextNyd + 6, 7);
    }
  }

  for (const yr of y) {
    if (yr.calType === 'c') yr.calType = 'C';
  }

  const result = y[2];
  result.offsetDays = result.langsak;
  if (result.offsetDays < 6 + (result.offset ? 1 : 0)) {
    result.offsetDays += 29;
  }

  year0Cache.set(year, result);
  return result;
}

/** Whether the Chulasakarat year has a leap (second 8th) month. */
export function isLeapMonthYear(csYear: number): boolean {
  return calculateYear0(csYear).calType === 'C';
}

/** Whether the Chulasakarat year has a leap day (30-day 7th month). */
export function isLeapDayYear(csYear: number): boolean {
  return calculateYear0(csYear).calType === 'B';
}

/**
 * Convert a Thai lunar date to a Gregorian date (local midnight).
 * @param csYear Chulasakarat year (Gregorian year - 638 for months 5–12)
 * @param month  Lunar month 1–12, or 88 for the leap 8th month
 * @param day    Day of month: 1–15 waxing, 16–30 waning
 */
export function lunarToGregorian(csYear: number, month: number, day: number): Date {
  const year0 = calculateYear0(csYear);
  const cal = year0.calType as 'A' | 'B' | 'C';
  const positions = cal === 'C' ? MONTH_POSITION_C : MONTH_POSITION_AB;

  let dateOffset: number | null = null;
  if (month === 5) dateOffset = day;
  else if (month === 6) dateOffset = 29 + day;

  let tmonth = positions.indexOf(month);
  if (tmonth < 1) throw new Error(`Invalid lunar month ${month} for CS ${csYear}`);
  if (dateOffset !== null && dateOffset < year0.offsetDays) {
    // A month 5/6 date that falls at the end of the year
    tmonth += cal === 'C' ? 13 : 12;
  }

  const days = MONTH_CUMULATIVE_DAYS[cal][tmonth - 1] + day - year0.offsetDays;
  const julianDay = year0.horakhun + days + CS_JULIAN_DAY_OFFSET;

  const utc = new Date((julianDay - UNIX_EPOCH_JULIAN_DAY) * 86400000);
  return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
}

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export interface BuddhistHolidays {
  makhaBucha: Date;
  visakhaBucha: Date;
  asahnaBucha: Date;
  khaoPhansa: Date;
}

/**
 * Buddhist holidays for a Gregorian year.
 * In a leap-month year, Makha Bucha and Visakha Bucha move one month later
 * (month 4 and 7) and Asahna Bucha falls in the second 8th month.
 */
export function getBuddhistHolidays(gregorianYear: number): BuddhistHolidays {
  const csYear = gregorianYear - 638;
  const leap = isLeapMonthYear(csYear);

  const visakhaBucha = lunarToGregorian(csYear, leap ? 7 : 6, 15);
  const asahnaBucha = lunarToGregorian(csYear, leap ? 88 : 8, 15);
  // Full moon of month 3 (or 4) is 88 days (89 in a leap-month year) before Visakha Bucha
  const makhaBucha = addDays(visakhaBucha, leap ? -89 : -88);
  const khaoPhansa = addDays(asahnaBucha, 1);

  return { makhaBucha, visakhaBucha, asahnaBucha, khaoPhansa };
}
