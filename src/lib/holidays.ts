import { getBuddhistHolidays } from './thaiLunar';

export interface PublicHoliday {
  /** Observed date (yyyy-MM-dd). Always a weekday. */
  date: string;
  name: string;
  /** True when this is a substitution day for a holiday that fell on a weekend. */
  isSubstitution: boolean;
}

/** Holidays that are on the same date every year: [month (1-12), day, name] */
const FIXED_HOLIDAYS: [number, number, string][] = [
  [1, 1, "New Year's Day"],
  [4, 6, 'Chakri Memorial Day'],
  [4, 13, 'Songkran Festival'],
  [4, 14, 'Songkran Festival'],
  [4, 15, 'Songkran Festival'],
  [5, 4, 'Coronation Day'],
  [6, 3, "Queen Suthida's Birthday"],
  [7, 28, "King's Birthday"],
  [8, 12, "Mother's Day"],
  [10, 13, 'King Bhumibol Memorial Day'],
  [10, 23, 'Chulalongkorn Day'],
  [12, 5, "Father's Day"],
  [12, 10, 'Constitution Day'],
  [12, 31, "New Year's Eve"],
];

const toKey = (d: Date) => {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
};

const isWeekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;

function rawHolidays(year: number): { date: Date; name: string }[] {
  const fixed = FIXED_HOLIDAYS.map(([m, d, name]) => ({ date: new Date(year, m - 1, d), name }));
  const b = getBuddhistHolidays(year);
  return [
    ...fixed,
    { date: b.makhaBucha, name: 'Makha Bucha Day' },
    { date: b.visakhaBucha, name: 'Visakha Bucha Day' },
    { date: b.asahnaBucha, name: 'Asahna Bucha Day' },
    { date: b.khaoPhansa, name: 'Buddhist Lent Day' },
  ];
}

const cache = new Map<number, PublicHoliday[]>();

/**
 * Public holidays for a Gregorian year.
 * A holiday on a Saturday/Sunday is moved to the next working day
 * (Monday, or later if that day is already a holiday) and is not shown on the weekend.
 */
export function getPublicHolidays(year: number): PublicHoliday[] {
  const cached = cache.get(year);
  if (cached) return cached;

  // Include neighbouring years so substitutions crossing New Year (e.g. 31 Dec / 1 Jan) resolve correctly
  const all = [year - 1, year, year + 1]
    .flatMap(rawHolidays)
    .sort((a, b) => a.date.getTime() - b.date.getTime());

  const observed = new Map<string, PublicHoliday>();
  for (const h of all) {
    if (!isWeekend(h.date)) {
      const key = toKey(h.date);
      if (!observed.has(key)) observed.set(key, { date: key, name: h.name, isSubstitution: false });
    }
  }

  for (const h of all) {
    if (!isWeekend(h.date)) continue;
    const d = new Date(h.date);
    while (isWeekend(d) || observed.has(toKey(d))) {
      d.setDate(d.getDate() + 1);
    }
    const key = toKey(d);
    observed.set(key, { date: key, name: `Substitution for ${h.name}`, isSubstitution: true });
  }

  const result = [...observed.values()]
    .filter(h => h.date.startsWith(`${year}-`))
    .sort((a, b) => a.date.localeCompare(b.date));

  cache.set(year, result);
  return result;
}

/** Map of yyyy-MM-dd → holiday for quick lookup in the calendar grid. */
export function getHolidayMap(years: number[]): Map<string, PublicHoliday> {
  const map = new Map<string, PublicHoliday>();
  years.forEach(y => getPublicHolidays(y).forEach(h => map.set(h.date, h)));
  return map;
}

const keySetCache = new Map<number, Set<string>>();

function getHolidayKeySet(year: number): Set<string> {
  let set = keySetCache.get(year);
  if (!set) {
    set = new Set(getPublicHolidays(year).map(h => h.date));
    keySetCache.set(year, set);
  }
  return set;
}

/** True if the given local Date falls on a public holiday. */
export function isPublicHoliday(date: Date): boolean {
  return getHolidayKeySet(date.getFullYear()).has(toKey(date));
}

function parseDateOnly(input: Date | string): Date {
  if (typeof input === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(input);
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const parsed = new Date(input);
    return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }
  return new Date(input.getFullYear(), input.getMonth(), input.getDate());
}

/** True if any date from `start` through `end` (inclusive) is a public holiday. */
export function hasPublicHolidayInRange(start: Date | string, end: Date | string): boolean {
  const cur = parseDateOnly(start);
  const last = parseDateOnly(end);
  while (cur <= last) {
    if (isPublicHoliday(cur)) return true;
    cur.setDate(cur.getDate() + 1);
  }
  return false;
}
