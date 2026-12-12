import { useEffect, useState, type ReactNode } from 'react';
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
import type { LatLngBoundsExpression, LatLngExpression } from 'leaflet';
import { api } from '../lib/api';

export interface MapMarker {
  id: string | number;
  lat: number;
  lng: number;
  color?: string;
  radius?: number;
  popup?: ReactNode;
}

let providerCache: any = null;
function useTiles() {
  const [p, setP] = useState<any>(providerCache);
  useEffect(() => {
    if (!providerCache) api('/system/providers').then((r) => { providerCache = r.maps; setP(r.maps); }).catch(() => setP({ tiles: 'openstreetmap' }));
  }, []);
  if (p?.tiles === 'mapbox' && p.mapboxToken) {
    return { url: `https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/{z}/{x}/{y}?access_token=${p.mapboxToken}`, attribution: '© Mapbox © OpenStreetMap contributors' };
  }
  return { url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '© OpenStreetMap contributors' };
}

function FitBounds({ bounds }: { bounds?: LatLngBoundsExpression | null }) {
  const map = useMap();
  const key = JSON.stringify(bounds);
  useEffect(() => {
    if (bounds) map.fitBounds(bounds, { padding: [30, 30], maxZoom: 14 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);
  return null;
}

function Recenter({ center, zoom }: { center: LatLngExpression; zoom: number }) {
  const map = useMap();
  const key = JSON.stringify(center);
  useEffect(() => {
    map.setView(center, zoom);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, zoom, map]);
  return null;
}

export function MapView({
  center = [22.5, 79], zoom = 5, markers = [], route, fit, className = 'h-[420px]',
}: { center?: LatLngExpression; zoom?: number; markers?: MapMarker[]; route?: [number, number][] | null; fit?: boolean; className?: string }) {
  const tiles = useTiles();
  const pts = [...markers.map((m) => [m.lat, m.lng] as [number, number]), ...(route ?? [])];
  const bounds = fit && pts.length > 1 ? (pts as LatLngBoundsExpression) : null;
  return (
    <div className={`overflow-hidden rounded-[14px] border border-stone ${className}`}>
      <MapContainer center={center} zoom={zoom} scrollWheelZoom={false} className="h-full w-full">
        <TileLayer url={tiles.url} attribution={tiles.attribution} />
        {route && route.length > 1 && <Polyline positions={route} pathOptions={{ color: '#1b2340', weight: 5, opacity: 0.8 }} />}
        {markers.map((m) => (
          <CircleMarker key={m.id} center={[m.lat, m.lng]} radius={m.radius ?? 8} pathOptions={{ color: '#fff', weight: 2, fillColor: m.color ?? '#e8a33d', fillOpacity: 1 }}>
            {m.popup && <Popup>{m.popup}</Popup>}
          </CircleMarker>
        ))}
        {!bounds && <Recenter center={center} zoom={zoom} />}
        <FitBounds bounds={bounds} />
      </MapContainer>
    </div>
  );
}
