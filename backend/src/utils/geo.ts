/** Great-circle distance in kilometres. */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Road distance is usually longer than straight-line distance. This is an ESTIMATE only. */
export const ROAD_FACTOR = 1.3;
export function roadKmEstimate(straightKm: number): number {
  return Math.round(straightKm * ROAD_FACTOR * 10) / 10;
}

/** Rough travel-time estimate (minutes) — clearly labelled as an estimate in the UI. */
export function travelMinutesEstimate(roadKm: number): number {
  if (roadKm < 1.5) return Math.max(5, Math.round((roadKm / 4.5) * 60)); // walking
  const speed = roadKm < 20 ? 18 : roadKm < 80 ? 35 : 45; // congested city / regional / highway
  return Math.round((roadKm / speed) * 60);
}

export function transportSuggestion(roadKm: number): string {
  if (roadKm < 1.5) return 'Walk or e-rickshaw';
  if (roadKm < 15) return 'Auto-rickshaw or app cab';
  if (roadKm < 120) return 'Taxi / app cab or state bus';
  return 'Train, intercity bus or taxi';
}

/** SQL expression (Haversine) usable without PostGIS. $lat and $lng placeholders must be numeric params. */
export function haversineSql(latParam: string, lngParam: string, tableAlias = 't'): string {
  return `(6371 * acos(LEAST(1, GREATEST(-1,
    cos(radians(${latParam})) * cos(radians(${tableAlias}.latitude)) * cos(radians(${tableAlias}.longitude) - radians(${lngParam}))
    + sin(radians(${latParam})) * sin(radians(${tableAlias}.latitude))))))`;
}
