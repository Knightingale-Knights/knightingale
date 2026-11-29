// Map positions for addresses, so check-in geofences, maps and travel distances keep working.
import { sql } from "@/lib/db";
import { env } from "@/lib/env";

export type Place = { address?: string; lat?: number; lng?: number } & Record<string, unknown>;

/** Finds the address on Google. Best effort. */
export async function geocode(address: string): Promise<{ lat: number; lng: number } | null> {
  if (!env.googleMapsKey) return null;
  try {
    const u = `https://maps.googleapis.com/maps/api/geocode/json?region=au&address=${encodeURIComponent(address)}&key=${env.googleMapsKey}`;
    const j = await (await fetch(u, { signal: AbortSignal.timeout(8000) })).json();
    const loc = j?.results?.[0]?.geometry?.location;
    return typeof loc?.lat === "number" && typeof loc?.lng === "number" ? { lat: loc.lat, lng: loc.lng } : null;
  } catch {
    return null;
  }
}

const mapped = (p: Place | null | undefined) => typeof p?.lat === "number" && typeof p?.lng === "number";

/**
 * Gives a text-only address its map position: first from a participant or site already saved
 * with the same address, otherwise from Google. Returns the address unchanged if neither works.
 */
export async function withPosition(p: Place | null): Promise<Place | null> {
  if (!p || mapped(p) || typeof p.address !== "string" || !p.address.trim()) return p;
  const text = p.address.trim();
  try {
    const [known] = await sql<{ lat: number; lng: number }[]>`
      select (address->>'lat')::float8 as lat, (address->>'lng')::float8 as lng from (
        select address from app.users where address->>'address' = ${text} and address ? 'lat' and address ? 'lng'
        union all
        select address from app.locations where address->>'address' = ${text} and address ? 'lat' and address ? 'lng'
      ) a limit 1`;
    if (known) return { ...p, lat: known.lat, lng: known.lng };
  } catch (e) {
    console.error("address lookup failed", e);
  }
  const pos = await geocode(text);
  return pos ? { ...p, ...pos } : p;
}
