import { NextRequest, NextResponse } from "next/server";
import { geocodeIpWithRadar, reverseGeocodeWithRadar } from "@/lib/radar";
import { gregorianToHijri } from "@/lib/hijri";
import { calculateNamazTimings } from "@/lib/namaz";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export async function GET(request: NextRequest) {
  const ip = getClientIp(request.headers);
  const rl = checkRateLimit(`geo:${ip}`, 120, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many location requests. Please slow down." },
      { status: 429 }
    );
  }

  const latParam = request.nextUrl.searchParams.get("lat");
  const lngParam = request.nextUrl.searchParams.get("lng");
  const lat = latParam !== null ? Number(latParam) : NaN;
  const lng = lngParam !== null ? Number(lngParam) : NaN;

  let location = null;
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    location = await reverseGeocodeWithRadar(lat, lng);
  }

  if (!location) {
    const forwarded = request.headers.get("x-forwarded-for");
    const ip = forwarded ? forwarded.split(",")[0].trim() : undefined;
    const ipLocation = await geocodeIpWithRadar(ip);
    location =
      Number.isFinite(lat) && Number.isFinite(lng)
        ? { ...ipLocation, latitude: lat, longitude: lng }
        : ipLocation;
  }

  const now = new Date();
  const hijri = gregorianToHijri(now);
  const namaz = calculateNamazTimings(
    location.latitude,
    location.longitude,
    now,
    location.timeZone
  );

  return NextResponse.json(
    {
      hijri,
      gregorian: now.toLocaleDateString("en-US", {
        weekday: "short",
        year: "numeric",
        month: "short",
        day: "numeric",
      }),
      location,
      namaz,
    },
    {
      headers: {
        "Cache-Control": "private, max-age=900",
      },
    }
  );
}
