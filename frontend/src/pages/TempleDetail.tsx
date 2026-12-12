import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Bookmark, BookmarkCheck, Bot, CalendarDays, CheckCircle2, Clock,
  Download, ExternalLink, Flag, Globe, MapPin, Navigation, Phone,
  Route, Share2, Star,
} from 'lucide-react';
import { TempleArt } from '../components/TempleArt';
import { TempleCard } from '../components/TempleCard';
import { MapView } from '../components/MapView';
import {
  BackLink, EmptyState, ErrorState, Field, Modal, Notice,
  Spinner, Tabs, useToast,
} from '../components/ui';
import { api, assetUrl, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import {
  cx, fmtDate, fmtTime, offline, sentence, shareOrCopy,
} from '../lib/utils';

type Tab =
  | 'overview'
  | 'timings'
  | 'rules'
  | 'facilities'
  | 'travel'
  | 'festivals'
  | 'reviews'
  | 'trust';

const NEARBY_CATS: [string, string][] = [
  ['HOSPITAL', 'Hospitals'],
  ['POLICE', 'Police'],
  ['HOTEL', 'Hotels'],
  ['RESTAURANT', 'Restaurants'],
  ['ATM', 'ATMs'],
  ['PHARMACY', 'Pharmacies'],
];

function SourceLine({ r }: { r: any }) {
  const statusText =
    r.verification_status === 'VERIFIED_OFFICIAL'
      ? 'Official source'
      : r.verification_status === 'RECENTLY_UPDATED'
        ? 'Recently updated — confirm before visiting'
        : r.verification_status === 'REPORTED_OUTDATED'
          ? 'Reported outdated'
          : 'General guidance — not officially confirmed';

  return (
    <p className="mt-1 text-xs text-muted">
      Source: {r.source ?? r.info_source ?? 'Not recorded'}
      {' · '}{statusText}
      {r.source_url && (
        <>
          {' · '}
          <a
            className="underline"
            href={r.source_url}
            target="_blank"
            rel="noreferrer"
          >
            View source
          </a>
        </>
      )}
      {r.verified_at && (
        <> · Verified {fmtDate(r.verified_at)}</>
      )}
    </p>
  );
}

export default function TempleDetail() {
  const { slug } = useParams();
  const { user } = useAuth();
  const toast = useToast();

  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<Error | null>(null);
  const [fromOffline, setFromOffline] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [reportOpen, setReportOpen] = useState(false);
  const [activeImageIndex, setActiveImageIndex] = useState(0);

  const load = async () => {
    setError(null);

    try {
      const d = await api(`/temples/${slug}`);
      setData(d);
      setFromOffline(null);

      const saved = await offline.get('temple', slug!);

      if (saved) {
        offline.save(
          'temple',
          slug!,
          d.temple.name,
          { temple: d.temple, directions: d.directions }
        );
      }
    } catch (e) {
      const saved = await offline.get<any>('temple', slug!);

      if (saved) {
        setData({ ...saved.data, personal: null });
        setFromOffline(saved.savedAt);
      } else {
        setError(e as Error);
      }
    }
  };

  useEffect(() => {
    setData(null);
    setTab('overview');
    setActiveImageIndex(0);
    load();

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  if (error) {
    return (
      <div>
        <BackLink to="/explore">Explore</BackLink>
        <ErrorState
          error={
            (error as ApiError).status === 404
              ? 'We couldn’t find this temple.'
              : error
          }
          onRetry={load}
        />
      </div>
    );
  }

  if (!data) return <Spinner label="Loading temple" />;

  const t = data.temple;
  const personal = data.personal;

  const galleryImages = (t.images ?? []).filter(
    (image: any) => image?.url
  );

  const activeImage =
    galleryImages[activeImageIndex] ?? galleryImages[0];

  const img = activeImage
    ? (assetUrl(activeImage.url) ?? undefined)
    : undefined;

  // Exclude demo timings explicitly marked illustrative.
  const displayedTimings = (t.timings ?? []).filter((x: any) => {
    const sourceText =
      `${x.source ?? ''} ${x.label ?? ''} ${x.notes ?? ''}`;

    return (
      x.verification_status !== 'REPORTED_OUTDATED' &&
      !/illustrative/i.test(sourceText)
    );
  });

  const toggleSave = async () => {
    if (!user) return toast('Log in to save temples', 'info');

    await api(`/temples/${t.id}/save`, {
      method: personal?.saved ? 'DELETE' : 'PUT',
    });

    toast(
      personal?.saved
        ? 'Removed from saved temples'
        : 'Saved to My Yatra'
    );

    load();
  };

  const toggleVisited = async () => {
    if (!user) return toast('Log in to track visits', 'info');

    await api(`/temples/${t.id}/visited`, {
      method: personal?.visited_on ? 'DELETE' : 'PUT',
      body: personal?.visited_on ? undefined : {},
    });

    toast(
      personal?.visited_on
        ? 'Visit removed'
        : 'Marked as visited'
    );

    load();
  };

  const download = async () => {
    await offline.save(
      'temple',
      t.slug,
      t.name,
      { temple: t, directions: data.directions }
    );

    toast('Downloaded for offline use');
  };

  return (
    <div className="temple-detail page-enter">
      <BackLink to="/explore">Explore temples</BackLink>

      {fromOffline && (
        <Notice tone="warn" className="mb-4">
          You are viewing an offline copy saved on {fmtDate(fromOffline)}.
          Some details may have changed.
        </Notice>
      )}

      {/* TEMPLE PHOTO GALLERY AND INTRODUCTION */}

      <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        <div className="space-y-3">
          <div className="group relative aspect-[16/9] overflow-hidden rounded-2xl bg-stone">
            {img ? (
              <img
                key={activeImage?.url}
                src={img}
                alt={activeImage?.caption ?? t.name}
                className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.025]"
              />
            ) : (
              <TempleArt
                style={t.art_style}
                seed={t.id}
                className="h-full w-full"
                title={`Illustration of ${t.name}`}
              />
            )}

            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-4 pt-12">
              <p className="text-sm font-medium text-white">
                {img
                  ? `Photograph${activeImage?.credit ? ` · ${activeImage.credit}` : ''}`
                  : 'Illustration · No photograph available'}
              </p>
            </div>
          </div>

          {img && activeImage?.license && (
            <p className="text-xs text-muted">
              Image licence: {activeImage.license}
            </p>
          )}

          {galleryImages.length > 1 && (
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
              {galleryImages.slice(0, 5).map(
                (photo: any, index: number) => (
                  <button
                    key={`${photo.url}-${index}`}
                    type="button"
                    onClick={() => setActiveImageIndex(index)}
                    aria-label={`View temple photograph ${index + 1}`}
                    aria-pressed={activeImageIndex === index}
                    className={cx(
                      'aspect-[4/3] overflow-hidden rounded-lg border-2 transition',
                      activeImageIndex === index
                        ? 'border-marigold'
                        : 'border-transparent opacity-75 hover:opacity-100'
                    )}
                  >
                    <img
                      src={assetUrl(photo.url) ?? ''}
                      alt={
                        photo.caption ??
                        `${t.name} photograph ${index + 1}`
                      }
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  </button>
                )
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col">
          <h1 className="mt-2 text-3xl md:text-[42px]">
            {t.name}
          </h1>

          {t.alt_names && (
            <p className="text-muted">
              Also known as {t.alt_names}
            </p>
          )}

          <p className="mt-2 flex items-center gap-1.5 text-ink-2">
            <MapPin className="h-4 w-4" />
            {t.city_name}, {t.state_name}
          </p>

          <p className="text-ink-2">
            Main deity: {t.main_deity}
          </p>

          {t.avg_rating && (
            <p className="mt-1 flex items-center gap-1 text-sm text-muted">
              <Star className="h-4 w-4 fill-marigold text-marigold" />
              {Number(t.avg_rating)} from {t.review_count} reviews
            </p>
          )}

          <p className="mt-3 text-[17px]">
            {t.short_description}
          </p>

          <div className="mt-auto flex flex-wrap gap-2 pt-5">
            <a
              href={data.directions.googleMaps}
              target="_blank"
              rel="noreferrer"
              className="btn-primary"
            >
              <Navigation className="h-4 w-4" />
              Directions
            </a>

            <button
              className="btn-outline"
              onClick={toggleSave}
              aria-pressed={!!personal?.saved}
            >
              {personal?.saved
                ? <BookmarkCheck className="h-4 w-4" />
                : <Bookmark className="h-4 w-4" />}
              {personal?.saved ? 'Saved' : 'Save'}
            </button>

            <button
              className="btn-outline"
              onClick={toggleVisited}
              aria-pressed={!!personal?.visited_on}
            >
              <CheckCircle2
                className={cx(
                  'h-4 w-4',
                  personal?.visited_on && 'text-tulsi'
                )}
              />
              {personal?.visited_on
                ? `Visited ${fmtDate(personal.visited_on)}`
                : 'Mark visited'}
            </button>

            <button className="btn-outline" onClick={download}>
              <Download className="h-4 w-4" />
              Offline
            </button>

            <button
              className="btn-ghost"
              onClick={async () => {
                const r = await shareOrCopy({
                  title: t.name,
                  text: t.short_description,
                  url: window.location.href,
                });

                if (r === 'copied') toast('Link copied');
              }}
            >
              <Share2 className="h-4 w-4" />
              Share
            </button>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              to={`/ai?temple=${t.id}&q=${encodeURIComponent(
                `What should I know before visiting ${t.name}?`
              )}`}
              className="btn-ghost btn-sm"
            >
              <Bot className="h-4 w-4" />
              Ask Yatra AI about this temple
            </Link>

            <Link
              to={`/plan?destination=${encodeURIComponent(t.city_name)}&temple=${t.id}`}
              className="btn-ghost btn-sm"
            >
              <Route className="h-4 w-4" />
              Plan a yatra here
            </Link>
          </div>
        </div>
      </div>

      {/* ANNOUNCEMENTS */}

      {t.announcements?.length > 0 && (
        <div className="mt-6 space-y-2">
          {t.announcements.map((a: any) => (
            <Notice
              key={a.id}
              tone={
                a.priority === 'URGENT'
                  ? 'danger'
                  : a.priority === 'IMPORTANT'
                    ? 'warn'
                    : 'info'
              }
            >
              <strong>{a.title}.</strong> {a.body}
            </Notice>
          ))}
        </div>
      )}

      {/* TEMPLE INFORMATION TABS */}

      <div className="mt-8">
        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'overview', label: 'About' },
            { id: 'timings', label: 'Timings' },
            { id: 'rules', label: 'Rules' },
            { id: 'facilities', label: 'Facilities' },
            { id: 'travel', label: 'Getting there & nearby' },
            {
              id: 'festivals',
              label: 'Festivals',
              count: t.festivals?.length,
            },
            {
              id: 'reviews',
              label: 'Reviews',
              count: Number(t.review_count ?? 0),
            },
            { id: 'trust', label: 'Sources & verification' },
          ]}
        />

        {/* OVERVIEW */}

        {tab === 'overview' && (
          <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
            <div className="max-w-[68ch] space-y-6 text-[17px]">
              {t.description && <p>{t.description}</p>}

              {[
                ['History', t.history],
                ['Religious and cultural significance', t.significance],
                ['Architecture', t.architecture],
                ['Traditions and customs', t.traditions],
              ].map(([heading, value]) =>
                value ? (
                  <section key={heading}>
                    <h2 className="mb-1 text-xl">{heading}</h2>
                    <p className="text-ink-2">{value}</p>
                  </section>
                ) : null
              )}
            </div>

            <aside className="panel h-fit space-y-3 p-5 text-[15px]">
              <div>
                <span className="text-muted">Best time to visit</span>
                <p>{t.best_time_to_visit ?? '—'}</p>
              </div>

              <div>
                <span className="text-muted">Typical visit</span>
                <p>
                  About{' '}
                  {Math.round((t.typical_visit_minutes / 60) * 10) / 10}
                  {' '}hours
                </p>
              </div>

              <div>
                <span className="text-muted">
                  Suitability (editorial)
                </span>
                <p>
                  {t.family_friendly
                    ? 'Family-friendly'
                    : 'Strenuous for families'}
                  ;{' '}
                  {t.elderly_friendly
                    ? 'manageable for elderly visitors'
                    : 'demanding for elderly visitors'}
                  ; wheelchair access{' '}
                  {t.wheelchair_access === 'UNKNOWN'
                    ? 'not recorded'
                    : t.wheelchair_access.toLowerCase()}.
                </p>
              </div>

              {t.address && (
                <div>
                  <span className="text-muted">Address</span>
                  <p>{t.address}</p>
                </div>
              )}
            </aside>
          </div>
        )}

        {/* TIMINGS */}

        {tab === 'timings' && (
          <div className="max-w-3xl space-y-4">
            <div className="panel p-4">
              <h2 className="text-xl">Darshan and pooja timings</h2>
              <p className="mt-1 text-sm text-muted">
                Temple schedules may change during festivals, special sevas
                and religious occasions. Confirm timings before travelling.
              </p>
            </div>

            {displayedTimings.length === 0 && (
              <EmptyState title="Current timings not recorded">
                {t.official_website ? (
                  <>
                    Check the{' '}
                    <a
                      className="underline"
                      href={t.official_website}
                      target="_blank"
                      rel="noreferrer"
                    >
                      official temple website
                    </a>{' '}
                    or contact the temple authority.
                  </>
                ) : (
                  'Contact the temple authority for current darshan and pooja timings.'
                )}
              </EmptyState>
            )}

            {displayedTimings.map((x: any) => (
              <div key={x.id} className="panel p-4">
                <div className="flex items-center gap-2 font-semibold">
                  <Clock className="h-4 w-4 text-marigold" />
                  {x.label}
                </div>

                <p className="mt-2 text-ink-2">{x.days}</p>

                {x.start_time && x.end_time ? (
                  <p className="text-lg font-semibold text-ink">
                    {fmtTime(x.start_time)} – {fmtTime(x.end_time)}
                  </p>
                ) : (
                  <p className="text-sm text-muted">
                    Exact hours not recorded.
                  </p>
                )}

                {x.notes && (
                  <p className="mt-2 text-sm text-muted">{x.notes}</p>
                )}

                <SourceLine r={x} />
              </div>
            ))}
          </div>
        )}

        {/* RULES */}

        {tab === 'rules' && (
          <div className="max-w-4xl space-y-4">
            <div className="panel p-4">
              <h2 className="text-xl">Visitor rules and regulations</h2>
              <p className="mt-1 text-sm text-muted">
                Temple-specific restrictions differ. Follow the latest
                instructions displayed at the temple entrance and issued
                by temple authorities.
              </p>
            </div>

            {(t.rules ?? []).filter(
              (r: any) => r.verification_status !== 'REPORTED_OUTDATED'
            ).length === 0 && (
              <EmptyState title="Temple-specific rules not recorded">
                Check the temple authority's latest visitor instructions
                before your visit.
              </EmptyState>
            )}

            {(t.rules ?? [])
              .filter(
                (r: any) => r.verification_status !== 'REPORTED_OUTDATED'
              )
              .map((r: any) => (
                <div key={r.id} className="panel p-4">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-5 w-5 text-marigold" />
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted">
                      {sentence(r.category)}
                    </span>
                  </div>

                  <h3 className="mt-2 text-lg font-semibold">{r.title}</h3>

                  <p className="mt-2 text-[15px] text-ink-2">
                    {r.description}
                  </p>

                  <SourceLine r={r} />
                </div>
              ))}
          </div>
        )}

        {/* FACILITIES */}

        {tab === 'facilities' && (
          <div className="max-w-3xl space-y-4">
            <div className="panel p-4">
              <h2 className="text-xl">Temple visitor facilities</h2>
              <p className="mt-1 text-sm text-muted">
                Availability can change. Contact the temple before relying
                on a particular facility.
              </p>
            </div>

            {(t.facilities ?? []).filter(
              (f: any) => f.verification_status !== 'REPORTED_OUTDATED'
            ).length === 0 && (
              <EmptyState title="Facility information not recorded">
                Please contact the temple for current visitor facilities.
              </EmptyState>
            )}

            {(t.facilities ?? [])
              .filter(
                (f: any) => f.verification_status !== 'REPORTED_OUTDATED'
              )
              .map((f: any) => (
                <div
                  key={f.id}
                  className="panel flex items-center justify-between gap-3 p-4"
                >
                  <div>
                    <h3 className="font-semibold">
                      {sentence(f.facility)}
                    </h3>

                    <p className="mt-1 text-sm text-ink-2">
                      {f.availability === 'AVAILABLE'
                        ? 'Reported available'
                        : f.availability === 'NOT_AVAILABLE'
                          ? 'Reported unavailable'
                          : 'Availability not confirmed'}
                      {f.details ? ` · ${f.details}` : ''}
                    </p>

                    <SourceLine r={f} />
                  </div>
                </div>
              ))}
          </div>
        )}

        {/* TRAVEL */}

        {tab === 'travel' && (
          <TravelTab t={t} directions={data.directions} />
        )}

        {/* FESTIVALS */}

        {tab === 'festivals' && (
          <div className="max-w-3xl space-y-3">
            {t.festivals.length === 0 && (
              <EmptyState
                title="No upcoming festivals recorded"
                action={
                  <Link to="/festivals" className="btn-outline btn-sm">
                    Open festival calendar
                  </Link>
                }
              />
            )}

            {t.festivals.map((f: any) => (
              <div key={f.id} className="panel p-4">
                <div className="flex items-center gap-2 font-semibold">
                  <CalendarDays className="h-4 w-4" />
                  {f.name}
                </div>

                <div className="text-ink-2">
                  {fmtDate(f.start_date)}
                  {f.end_date ? ` – ${fmtDate(f.end_date)}` : ''}
                  {' '}
                  <span className="text-sm text-muted">
                    (
                    {f.date_status === 'CONFIRMED'
                      ? 'confirmed'
                      : f.date_status === 'APPROXIMATE'
                        ? 'approximate date'
                        : 'awaiting official confirmation'}
                    )
                  </span>
                </div>

                <p className="mt-1 text-[15px]">
                  {f.description}
                </p>
              </div>
            ))}
          </div>
        )}

        {/* REVIEWS */}

        {tab === 'reviews' && (
          <Reviews
            templeId={t.id}
            myReview={personal?.my_review}
            onChange={load}
          />
        )}

        {/* SOURCES AND VERIFICATION */}

        {tab === 'trust' && (
          <div className="grid max-w-4xl gap-6 md:grid-cols-2">
            <div className="panel space-y-3 p-5 text-[15px]">
              <div>
                <span className="text-muted">Information source</span>
                <p>{t.info_source ?? 'Not recorded'}</p>
              </div>

              {t.source_url && (
                <div>
                  <span className="text-muted">Source link</span>
                  <p>
                    <a
                      className="underline"
                      href={t.source_url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {t.source_url}
                    </a>
                  </p>
                </div>
              )}

              <div>
                <span className="text-muted">Verified by</span>
                <p>
                  {t.verified_by_name ?? 'Not yet verified'}
                  {t.verified_at
                    ? `, ${fmtDate(t.verified_at)}`
                    : ''}
                </p>
              </div>

              <div>
                <span className="text-muted">Last updated</span>
                <p>{fmtDate(t.updated_at)}</p>
              </div>

              {t.coordinates_note && (
                <div>
                  <span className="text-muted">Location</span>
                  <p>{t.coordinates_note}</p>
                </div>
              )}
            </div>

            <div className="panel space-y-3 p-5 text-[15px]">
              <h3 className="text-lg">Official contact</h3>

              {t.official_website ? (
                <p className="flex items-center gap-2">
                  <Globe className="h-4 w-4" />
                  <a
                    href={t.official_website}
                    target="_blank"
                    rel="noreferrer"
                    className="underline"
                  >
                    {t.official_website}
                  </a>
                </p>
              ) : (
                <p className="text-muted">
                  No official website recorded.
                </p>
              )}

              {t.official_phone && (
                <p className="flex items-center gap-2">
                  <Phone className="h-4 w-4" />
                  <a href={`tel:${t.official_phone}`}>
                    {t.official_phone}
                  </a>
                </p>
              )}

              <p className="text-sm text-muted">
                Book darshan, sevas and donations only through official channels.
                {' '}
                <Link to="/safety#official" className="underline">
                  Check a website
                </Link>.
              </p>

              <button
                className="btn-outline btn-sm"
                onClick={() =>
                  user
                    ? setReportOpen(true)
                    : toast('Log in to report outdated information', 'info')
                }
              >
                <Flag className="h-4 w-4" />
                Report outdated or incorrect information
              </button>
            </div>
          </div>
        )}
      </div>

      {tab !== 'trust' && (
        <p className="mt-10 text-sm text-muted">
          Something wrong on this page?{' '}
          <button
            className="underline"
            onClick={() =>
              user
                ? setReportOpen(true)
                : toast('Log in to report outdated information', 'info')
            }
          >
            Report outdated information
          </button>
        </p>
      )}

      <ReportModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        temple={t}
        onDone={() => {
          setReportOpen(false);
          toast(
            'Thank you — the report was sent to the temple and the application administrators'
          );
          load();
        }}
      />
    </div>
  );
}

/* TRAVEL TAB */

function TravelTab({
  t,
  directions,
}: {
  t: any;
  directions: any;
}) {
  const [cat, setCat] = useState<string | null>(null);
  const [nearby, setNearby] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const loadNearby = async (c: string) => {
    setCat(c);
    setLoading(true);

    try {
      setNearby(
        await api(
          `/maps/nearby?lat=${t.latitude}&lng=${t.longitude}&category=${c}&radiusM=4000`
        )
      );
    } catch (e) {
      setNearby({ error: (e as Error).message });
    } finally {
      setLoading(false);
    }
  };

  const places = [
    ...(nearby?.curated ?? []),
    ...(nearby?.live ?? []),
  ];

  const attractions = (t.places ?? []).filter(
    (p: any) => p.category === 'ATTRACTION'
  );

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <div className="space-y-5">
        <MapView
          center={[t.latitude, t.longitude]}
          zoom={13}
          fit={places.length > 0}
          className="h-80"
          markers={[
            {
              id: 't',
              lat: t.latitude,
              lng: t.longitude,
              color: '#1b2340',
              radius: 10,
              popup: t.name,
            },
            ...places.map((p: any, i: number) => ({
              id: `p${i}`,
              lat: p.latitude,
              lng: p.longitude,
              color: '#e8a33d',
              radius: 6,
              popup: (
                <span>
                  <strong>{p.name}</strong>
                  <br />
                  ~{p.distanceKm} km
                </span>
              ),
            })),
          ]}
        />

        <div>
          <h2 className="text-xl">Directions & rides</h2>

          <div className="mt-2 flex flex-wrap gap-2">
            <a
              className="btn-outline btn-sm"
              href={directions.googleMaps}
              target="_blank"
              rel="noreferrer"
            >
              Google Maps <ExternalLink className="h-3.5 w-3.5" />
            </a>

            <a
              className="btn-outline btn-sm"
              href={directions.openStreetMap}
              target="_blank"
              rel="noreferrer"
            >
              OpenStreetMap <ExternalLink className="h-3.5 w-3.5" />
            </a>

            <a
              className="btn-outline btn-sm"
              href={directions.uber}
              target="_blank"
              rel="noreferrer"
            >
              Uber <ExternalLink className="h-3.5 w-3.5" />
            </a>

            <a
              className="btn-outline btn-sm"
              href={directions.ola}
              target="_blank"
              rel="noreferrer"
            >
              Ola <ExternalLink className="h-3.5 w-3.5" />
            </a>

            <a
              className="btn-outline btn-sm"
              href="https://www.rapido.bike/"
              target="_blank"
              rel="noreferrer"
              aria-label="Open Rapido to arrange a ride"
            >
              Book with Rapido <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>

          <p className="mt-2 text-sm text-muted">
            {directions.note}
          </p>
        </div>

        <div>
          <h2 className="text-xl">Transport</h2>
          <p className="mt-1 text-ink-2">
            {t.transport_info}
          </p>

          {t.transport_notes && (
            <p className="mt-2 text-ink-2">
              <strong>Around {t.city_name}:</strong> {t.transport_notes}
            </p>
          )}
        </div>
      </div>

      <div className="space-y-6">
        <section>
          <h2 className="text-xl">Nearby services</h2>

          <div className="mt-2 flex flex-wrap gap-1.5">
            {NEARBY_CATS.map(([key, label]) => (
              <button
                key={key}
                className={cx('chip', cat === key && 'chip-on')}
                onClick={() => loadNearby(key)}
              >
                {label}
              </button>
            ))}
          </div>

          {loading && <Spinner label="Looking nearby" />}

          {nearby && !loading && (
            <div className="mt-3">
              {nearby.error && (
                <Notice tone="warn">{nearby.error}</Notice>
              )}

              {nearby.liveError && (
                <Notice tone="warn">
                  {nearby.liveError}{' '}
                  <a
                    className="underline"
                    href={nearby.fallbackSearchUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Search on Google Maps instead
                  </a>.
                </Notice>
              )}

              {places.length === 0 && !nearby.liveError && (
                <p className="text-muted">
                  Nothing found within 4 km.{' '}
                  <a
                    className="underline"
                    href={nearby.fallbackSearchUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Search on Google Maps
                  </a>.
                </p>
              )}

              <ul className="mt-2 divide-y divide-stone rounded-xl border border-stone bg-white">
                {places.slice(0, 10).map((p: any, i: number) => (
                  <li
                    key={i}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 text-[15px]"
                  >
                    <div>
                      <div className="font-medium">{p.name}</div>
                      <div className="text-xs text-muted">
                        {p.address ?? ''} {p.source}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-sm text-muted">
                        ~{p.distanceKm} km
                      </span>

                      <a
                        className="btn-ghost btn-sm"
                        href={`https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Directions to ${p.name}`}
                      >
                        <Navigation className="h-4 w-4" />
                      </a>
                    </div>
                  </li>
                ))}
              </ul>

              {nearby.notice && (
                <p className="mt-2 text-xs text-muted">
                  {nearby.notice}
                </p>
              )}
            </div>
          )}
        </section>

        {attractions.length > 0 && (
          <section>
            <h2 className="text-xl">Attractions nearby</h2>

            <ul className="mt-2 space-y-2">
              {attractions.map((a: any) => (
                <li key={a.id}>
                  <span className="font-medium">{a.name}</span>{' '}
                  <span className="text-sm text-muted">
                    ~{Number(a.distance_km)} km (straight-line)
                  </span>
                  <p className="text-[15px] text-ink-2">
                    {a.description}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {t.food_notes && (
          <section>
            <h2 className="text-xl">Food nearby</h2>
            <p className="mt-1 text-ink-2">{t.food_notes}</p>
            <Link to="/food" className="text-sm underline">
              Food helper and diet phrases
            </Link>
          </section>
        )}

        {t.nearby?.length > 0 && (
          <section>
            <h2 className="mb-2 text-xl">Other temples nearby</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {t.nearby.slice(0, 4).map((n: any) => (
                <TempleCard key={n.id} t={n} compact />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

/* REVIEWS */

function Reviews({
  templeId,
  myReview,
  onChange,
}: {
  templeId: number;
  myReview?: { rating: number; comment: string } | null;
  onChange: () => void;
}) {
  const { user } = useAuth();
  const toast = useToast();

  const [list, setList] = useState<any[] | null>(null);
  const [rating, setRating] = useState(myReview?.rating ?? 5);
  const [comment, setComment] = useState(myReview?.comment ?? '');
  const [busy, setBusy] = useState(false);

  const load = () =>
    api(`/temples/${templeId}/reviews`)
      .then((r) => setList(r.reviews))
      .catch(() => setList([]));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templeId]);

  return (
    <div className="grid max-w-5xl gap-8 md:grid-cols-[1fr_340px]">
      <div className="space-y-3">
        {list === null && <Spinner />}

        {list?.length === 0 && (
          <EmptyState title="No reviews yet">
            Visited recently? Help other pilgrims with a short review.
          </EmptyState>
        )}

        {list?.map((r) => (
          <div key={r.id} className="panel p-4">
            <div className="flex items-center gap-2">
              <span className="font-semibold">{r.author}</span>

              <span className="flex">
                {Array.from({ length: 5 }, (_, i) => (
                  <Star
                    key={i}
                    className={cx(
                      'h-4 w-4',
                      i < r.rating
                        ? 'fill-marigold text-marigold'
                        : 'text-stone'
                    )}
                  />
                ))}
              </span>

              <span className="text-xs text-muted">
                {fmtDate(r.created_at)}
              </span>
            </div>

            {r.comment && (
              <p className="mt-1 text-ink-2">{r.comment}</p>
            )}
          </div>
        ))}
      </div>

      <div className="panel h-fit p-4">
        <h3 className="text-lg">
          {myReview ? 'Update your review' : 'Write a review'}
        </h3>

        {!user ? (
          <p className="mt-2 text-muted">
            <Link to="/login" className="underline">
              Log in
            </Link>{' '}
            to write a review.
          </p>
        ) : (
          <form
            className="mt-2 space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);

              try {
                await api(`/temples/${templeId}/reviews`, {
                  body: {
                    rating,
                    comment: comment.trim() || undefined,
                  },
                });

                toast('Review published');
                load();
                onChange();
              } catch (err) {
                toast((err as Error).message, 'error');
              } finally {
                setBusy(false);
              }
            }}
          >
            <div
              className="flex gap-1"
              role="radiogroup"
              aria-label="Rating"
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  type="button"
                  key={n}
                  role="radio"
                  aria-checked={rating === n}
                  aria-label={`${n} stars`}
                  onClick={() => setRating(n)}
                >
                  <Star
                    className={cx(
                      'h-7 w-7',
                      n <= rating
                        ? 'fill-marigold text-marigold'
                        : 'text-stone'
                    )}
                  />
                </button>
              ))}
            </div>

            <textarea
              className="field min-h-24"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              maxLength={1000}
              placeholder="Queue tips, best time, what to carry…"
              aria-label="Review"
            />

            <button className="btn-ink w-full" disabled={busy}>
              Publish review
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

/* REPORT MODAL */

function ReportModal({
  open,
  onClose,
  temple,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  temple: any;
  onDone: () => void;
}) {
  const [target, setTarget] = useState('TEMPLE');
  const [reason, setReason] = useState('OUTDATED');
  const [details, setDetails] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const options = [
    ['TEMPLE', 'General temple information'],
    ...(temple.timings ?? []).map((x: any) => [
      `TIMING:${x.id}`,
      `Timing — ${x.label}`,
    ]),
    ...(temple.rules ?? []).map((x: any) => [
      `RULE:${x.id}`,
      `Rule — ${x.title}`,
    ]),
    ...(temple.facilities ?? [])
      .filter((f: any) => f.availability !== 'UNKNOWN')
      .map((x: any) => [
        `FACILITY:${x.id}`,
        `Facility — ${sentence(x.facility)}`,
      ]),
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Report outdated information"
    >
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr('');
          setBusy(true);

          const [entityType, id] = target.split(':');

          try {
            await api(`/temples/${temple.id}/reports`, {
              body: {
                entityType,
                entityId: id ? Number(id) : undefined,
                reason,
                details,
              },
            });

            setDetails('');
            onDone();
          } catch (ex) {
            setErr((ex as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="What is wrong?">
          <select
            className="field"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          >
            {options.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Reason">
          <select
            className="field"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          >
            <option value="OUTDATED">It is out of date</option>
            <option value="INCORRECT">It is incorrect</option>
            <option value="SAFETY">Safety concern</option>
            <option value="OTHER">Other</option>
          </select>
        </Field>

        <Field
          label="Details"
          hint="What did you see, and when?"
          error={err}
        >
          <textarea
            className="field min-h-28"
            required
            minLength={5}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
          />
        </Field>

        <p className="text-sm text-muted">
          Reported items are flagged for other visitors until an administrator reviews them.
        </p>

        <button className="btn-ink w-full" disabled={busy}>
          Send report
        </button>
      </form>
    </Modal>
  );
}