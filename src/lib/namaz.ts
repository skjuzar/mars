import SunCalc from "suncalc";

export interface NamazTimings {
  sihoriEnd: string;
  fajrStart: string;
  sunrise: string;
  zawal: string;
  maghrib: string;
}

function formatTime(date: Date, timeZone?: string): string {
  if (!date || Number.isNaN(date.getTime())) return "--:--";
  try {
    return date.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZone,
    });
  } catch {
    return date.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  }
}

/**
 * Computes Namaz timings per community specification:
 * - Sihori End = Start of Astronomical Twilight (nightEnd)
 * - Fajr Start = Start of Nautical Twilight (nauticalDawn)
 * - Sunrise = Sunrise
 * - Zawal = Solar Noon
 * - Maghrib = Sunset
 */
export function calculateNamazTimings(
  latitude: number,
  longitude: number,
  date: Date = new Date(),
  timeZone?: string
): NamazTimings {
  const times = SunCalc.getTimes(date, latitude, longitude);

  return {
    sihoriEnd: formatTime(times.nightEnd, timeZone),
    fajrStart: formatTime(times.nauticalDawn, timeZone),
    sunrise: formatTime(times.sunrise, timeZone),
    zawal: formatTime(times.solarNoon, timeZone),
    maghrib: formatTime(times.sunset, timeZone),
  };
}

/**
 * Computes Sunset time in 24-hour "HH:mm" format for a YYYY-MM-DD date string.
 */
export function computeSunsetTime24(
  dateStr: string,
  latitude: number,
  longitude: number,
  timeZone = "America/Los_Angeles"
): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return "18:00";
  const midday = new Date(Date.UTC(y, m - 1, d, 20, 0, 0));
  const times = SunCalc.getTimes(midday, latitude, longitude);
  if (!times.sunset || Number.isNaN(times.sunset.getTime())) return "18:00";
  try {
    return new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone,
    }).format(times.sunset);
  } catch {
    return "18:00";
  }
}
