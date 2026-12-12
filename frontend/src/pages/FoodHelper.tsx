import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, Leaf } from 'lucide-react';
import { Notice, PageHeader, Spinner } from '../components/ui';
import { useApi } from '../lib/hooks';
import { cx } from '../lib/utils';
import { PhraseSection } from './PaymentHelp';

const DIET: Record<string, string> = { VEG: 'Vegetarian', VEGAN_OFTEN: 'Often vegan', NON_VEG: 'Non-vegetarian', VARIES: 'Varies' };

export default function FoodHelper() {
  const [q, setQ] = useState('');
  const [diet, setDiet] = useState('');
  const foods = useApi<{ foods: any[]; disclaimer: string }>(`/guides/food?${new URLSearchParams({ ...(q ? { q } : {}), ...(diet ? { diet } : {}) })}`, [q, diet]);
  return (
    <div className="space-y-10">
      <PageHeader title="Food helper" intro="Understand dishes on the menu and ask for vegetarian, vegan, Jain-style or less-spicy food in the local language.">
        <Link to="/scan" className="btn-outline"><Camera className="h-4 w-4" /> Scan a menu</Link>
      </PageHeader>
      <Notice tone="warn">{foods.data?.disclaimer ?? 'Ingredients vary. YatraSetu cannot guarantee any dish is free of allergens — always ask, and carry your own medication for severe allergies.'}</Notice>

      <section>
        <h2 className="text-2xl">What’s this dish?</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <input className="field max-w-sm" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a dish or ingredient, e.g. dosa, ghee" aria-label="Search dishes" />
          {['', 'VEG', 'VEGAN_OFTEN', 'VARIES'].map((d) => <button key={d} className={cx('chip', diet === d && 'chip-on')} onClick={() => setDiet(d)}>{d ? DIET[d] : 'All'}</button>)}
        </div>
        {foods.loading && <Spinner />}
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {foods.data?.foods.map((f) => (
            <article key={f.id} className="panel p-4">
              <div className="flex items-start justify-between gap-2">
                <div><h3 className="text-lg">{f.name}</h3>{f.local_names && <p className="text-sm text-muted">{f.local_names}</p>}</div>
                <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs', f.diet === 'NON_VEG' ? 'bg-kumkum-soft text-kumkum' : 'bg-tulsi-soft text-tulsi')}><Leaf className="h-3 w-3" /> {DIET[f.diet]}</span>
              </div>
              <p className="mt-1 text-[15px]">{f.description}</p>
              <p className="mt-1 text-sm text-muted">{f.region}{f.spice_level ? `, ${f.spice_level.toLowerCase()} spice` : ''}{f.common_ingredients ? `. Usually: ${f.common_ingredients}` : ''}</p>
              {f.notes && <p className="mt-1 text-sm text-ink-2">{f.notes}</p>}
            </article>
          ))}
        </div>
        {foods.data?.foods.length === 0 && <p className="mt-3 text-muted">No dishes match. Try scanning the menu instead.</p>}
      </section>

      <PhraseSection category="FOOD" title="Ask for what you can eat" />
    </div>
  );
}
