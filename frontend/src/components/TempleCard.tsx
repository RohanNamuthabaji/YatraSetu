import { Link } from 'react-router-dom';
import { Accessibility, MapPin, Star, Users } from 'lucide-react';
import { assetUrl } from '../lib/api';

export interface TempleCardData {
  id: number;
  slug: string;
  name: string;
  main_deity: string;
  short_description: string;
  city_name: string;
  state_name: string;
  art_style: string;
  verification_status: string;
 image_url?: string | null;
image_credit?: string | null;
image_license?: string | null;
  elderly_friendly?: boolean;
  wheelchair_access?: string;
  family_friendly?: boolean;
  distance_km?: number | string | null;
  avg_rating?: number | string | null;
  review_count?: number;
}

export function TempleCard({ t, compact = false }: { t: TempleCardData; compact?: boolean }) {
  const img = assetUrl(t.image_url);
  return (
    <Link
      to={`/temples/${t.slug}`}
      className="temple-card group flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-stone/80 bg-white"
      onPointerMove={(event) => {
        if (event.pointerType === 'touch' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width;
        const y = (event.clientY - rect.top) / rect.height;
        event.currentTarget.style.setProperty('--tilt-x', `${(x - 0.5) * 7}deg`);
        event.currentTarget.style.setProperty('--tilt-y', `${(0.5 - y) * 7}deg`);
      }}
      onPointerLeave={(event) => {
        event.currentTarget.style.setProperty('--tilt-x', '0deg');
        event.currentTarget.style.setProperty('--tilt-y', '0deg');
      }}
    >
      <div className="relative aspect-[16/9] overflow-hidden bg-stone">
        {img ? (
          <>
            <img src={img} alt={`Photograph of ${t.name}`} className="h-full w-full object-cover" loading="lazy" />
            {t.image_credit && <span className="absolute bottom-2 left-2 max-w-[88%] truncate rounded bg-ink/80 px-2 py-1 text-[10px] text-white">{t.image_credit}</span>}
          </>
        ) : (
          <div className="relative flex h-full w-full items-end overflow-hidden bg-[linear-gradient(135deg,#D6C9B7_0%,#E9DCCB_48%,#A9B8AC_100%)] p-4">
            <div className="absolute -right-8 -top-12 h-44 w-44 rounded-full border border-white/35" />
            <div className="absolute -right-1 -top-5 h-32 w-32 rounded-full border border-white/35" />
            <div className="relative max-w-[75%] rounded-xl bg-[#29443B]/80 px-3 py-2 text-sm text-white backdrop-blur-sm">
              <span className="block text-[10px] uppercase tracking-[.18em] text-white/70">YatraSetu guide</span>
              <span className="font-medium">Temple photograph coming soon</span>
            </div>
          </div>
        )}
        {t.distance_km != null && (
          <span className="absolute bottom-3 right-3 rounded-full bg-ink/85 px-3 py-1 text-xs text-white backdrop-blur">~{Number(t.distance_km)} km</span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <h3 className="text-[19px] leading-snug group-hover:text-marigold-deep">{t.name}</h3>
        <p className="flex items-center gap-1 text-sm text-muted">
          <MapPin className="h-3.5 w-3.5" /> {t.city_name}, {t.state_name}
        </p>
        {!compact && <p className="line-clamp-2 text-[15px] text-ink-2">{t.short_description}</p>}
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-sm text-muted">
          <span>{t.main_deity}</span>
          {t.avg_rating && (
            <span className="inline-flex items-center gap-0.5">
              <Star className="h-3.5 w-3.5 fill-marigold text-marigold" /> {Number(t.avg_rating)}
            </span>
          )}
          {t.elderly_friendly && (
            <span className="inline-flex items-center gap-0.5" title="Suitable for elderly visitors (editorial assessment)">
              <Users className="h-3.5 w-3.5" /> Elderly-friendly
            </span>
          )}
          {(t.wheelchair_access === 'YES' || t.wheelchair_access === 'PARTIAL') && (
            <span className="inline-flex items-center gap-0.5" title="Wheelchair access (check verification status)">
              <Accessibility className="h-3.5 w-3.5" /> {t.wheelchair_access === 'YES' ? 'Step-free' : 'Partial access'}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
