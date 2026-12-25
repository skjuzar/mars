import { getProviderConfig } from "@/lib/api-keys";

export interface RadarLocation {
  city: string;
  state: string;
  country: string;
  formattedAddress: string;
  latitude: number;
  longitude: number;
  timeZone?: string;
}

const DEFAULT_FREMONT_LOCATION: RadarLocation = {
  city: "Fremont",
  state: "CA",
  country: "US",
  formattedAddress: "Fremont, CA",
  latitude: 37.5485,
  longitude: -121.9886,
  timeZone: "America/Los_Angeles",
};

/**
 * Resolves IP address to City, Address & Coordinates via Radar.com.
 * Falls back to Fremont, CA if Radar key is not yet configured or localhost IP.
 */
export async function geocodeIpWithRadar(ip?: string): Promise<RadarLocation> {
  const radar = await getProviderConfig("radar");
  if (!radar?.apiKey) {
    return DEFAULT_FREMONT_LOCATION;
  }

  try {
    const url = new URL("https://api.radar.io/v1/geocode/ip");
    if (ip && ip !== "127.0.0.1" && ip !== "::1") {
      url.searchParams.set("ip", ip);
    }

    const res = await fetch(url.toString(), {
      headers: { Authorization: radar.apiKey },
      next: { revalidate: 3600 },
    });

    if (!res.ok) return DEFAULT_FREMONT_LOCATION;
    const json = await res.json();
    const addr = json?.address;
    if (!addr || typeof addr.latitude !== "number") {
      return DEFAULT_FREMONT_LOCATION;
    }

    return {
      city: addr.city || "Fremont",
      state: addr.stateCode || addr.state || "CA",
      country: addr.countryCode || "US",
      formattedAddress:
        addr.formattedAddress || `${addr.city || "Fremont"}, ${addr.stateCode || "CA"}`,
      latitude: addr.latitude,
      longitude: addr.longitude,
      timeZone: addr.timeZone?.id,
    };
  } catch {
    return DEFAULT_FREMONT_LOCATION;
  }
}

/**
 * Reverse geocodes browser GPS coordinates to an exact street address via Radar.com.
 */
export async function reverseGeocodeWithRadar(
  latitude: number,
  longitude: number
): Promise<RadarLocation | null> {
  const radar = await getProviderConfig("radar");
  if (!radar?.apiKey) return null;

  try {
    const url = new URL("https://api.radar.io/v1/geocode/reverse");
    url.searchParams.set("coordinates", `${latitude},${longitude}`);

    const res = await fetch(url.toString(), {
      headers: { Authorization: radar.apiKey },
    });

    if (!res.ok) return null;
    const json = await res.json();
    const addr = Array.isArray(json?.addresses) ? json.addresses[0] : null;
    if (!addr) return null;

    const fallbackCityState = [addr.city, addr.stateCode || addr.state]
      .filter(Boolean)
      .join(", ");

    return {
      city: addr.city || "Fremont",
      state: addr.stateCode || addr.state || "CA",
      country: addr.countryCode || "US",
      formattedAddress:
        addr.formattedAddress || fallbackCityState || `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`,
      latitude,
      longitude,
      timeZone: addr.timeZone?.id,
    };
  } catch {
    return null;
  }
}

export interface RadarAutocompleteItem {
  formattedAddress: string;
  street: string;
  city: string;
  state: string;
  postalCode: string;
  latitude: number;
  longitude: number;
}

export async function autocompleteAddressWithRadar(
  query: string
): Promise<RadarAutocompleteItem[]> {
  if (!query || query.trim().length < 3) return [];
  const radar = await getProviderConfig("radar");
  if (!radar?.apiKey) return [];

  try {
    const url = new URL("https://api.radar.io/v1/search/autocomplete");
    url.searchParams.set("query", query.trim());
    url.searchParams.set("limit", "6");

    const res = await fetch(url.toString(), {
      headers: { Authorization: radar.apiKey },
    });

    if (!res.ok) return [];
    const json = await res.json();
    const addresses = Array.isArray(json?.addresses) ? json.addresses : [];

    return addresses.map((a: Record<string, unknown>) => ({
      formattedAddress: String(a.formattedAddress || ""),
      street: [a.number, a.street].filter(Boolean).join(" ") || String(a.addressLabel || ""),
      city: String(a.city || ""),
      state: String(a.stateCode || a.state || ""),
      postalCode: String(a.postalCode || ""),
      latitude: Number(a.latitude || 0),
      longitude: Number(a.longitude || 0),
    }));
  } catch {
    return [];
  }
}
