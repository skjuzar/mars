/**
 * Dawoodi Bohra (Misri) Hijri Date Converter
 * Based on tabular Islamic (Fatimid/Misri) calendar arithmetic
 * matching https://github.com/hjawadwala/Dawoodi-Bohra-Hijri-Date-converter
 */

export const HIJRI_MONTHS = [
  "Moharram al-Haraam",
  "Safar al-Muzaffar",
  "Rabi al-Awwal",
  "Rabi al-Aakhar",
  "Jumada al-Ula",
  "Jumada al-Ukhra",
  "Rajab al-Asab",
  "Shabaan al-Karim",
  "Ramadaan al-Moazzam",
  "Shawwal al-Mukarram",
  "Zilqadah al-Haraam",
  "Zilhajj al-Haraam",
] as const;

export interface HijriDate {
  day: number;
  month: number; // 1-12
  monthName: string;
  year: number;
  formatted: string;
}

const KABISA_YEARS = new Set([2, 5, 8, 10, 13, 16, 19, 21, 24, 27, 29]);

function isHijriLeapYear(year: number): boolean {
  const mod = year % 30;
  return KABISA_YEARS.has(mod === 0 ? 30 : mod);
}

/**
 * Convert Gregorian Date to Julian Day Number (JDN)
 */
function gregorianToJdn(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  );
}

/**
 * Convert JDN to Misri Hijri Date (Epoch: July 16, 622 CE = JDN 1948440)
 */
export function gregorianToHijri(date: Date = new Date()): HijriDate {
  const gYear = date.getFullYear();
  const gMonth = date.getMonth() + 1;
  const gDay = date.getDate();

  const jdn = gregorianToJdn(gYear, gMonth, gDay);
  // Misri tabular epoch JDN (1 Moharram 1 AH = July 15/16, 622 CE; Misri uses 1948439)
  const MISRI_EPOCH = 1948439;
  let daysSinceEpoch = jdn - MISRI_EPOCH;

  // 30-year cycle = 10631 days
  const cycles = Math.floor(daysSinceEpoch / 10631);
  daysSinceEpoch -= cycles * 10631;

  let hYear = cycles * 30 + 1;
  while (true) {
    const yearDays = isHijriLeapYear(hYear) ? 355 : 354;
    if (daysSinceEpoch < yearDays) break;
    daysSinceEpoch -= yearDays;
    hYear++;
  }

  // Months alternate 30 and 29 days (12th month is 30 in leap year)
  let hMonth = 1;
  while (hMonth <= 12) {
    const monthDays =
      hMonth === 12
        ? isHijriLeapYear(hYear)
          ? 30
          : 29
        : hMonth % 2 === 1
          ? 30
          : 29;
    if (daysSinceEpoch < monthDays) break;
    daysSinceEpoch -= monthDays;
    hMonth++;
  }

  const hDay = Math.max(1, daysSinceEpoch + 1);
  const monthName = HIJRI_MONTHS[hMonth - 1] ?? HIJRI_MONTHS[0];

  return {
    day: hDay,
    month: hMonth,
    monthName,
    year: hYear,
    formatted: `${hDay} ${monthName} ${hYear}H`,
  };
}

export function formatDualDate(dateInput: string | Date): {
  gregorian: string;
  hijri: string;
} {
  const date =
    typeof dateInput === "string"
      ? new Date(`${dateInput.split("T")[0]}T12:00:00`)
      : dateInput;
  const hijri = gregorianToHijri(date);
  const gregorian = date.toLocaleDateString("en-US", {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  return { gregorian, hijri: hijri.formatted };
}
