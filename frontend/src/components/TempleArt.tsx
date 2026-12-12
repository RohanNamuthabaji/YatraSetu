/**
 * Procedural temple illustrations — used instead of photographs we do not have rights to.
 * Each architectural tradition gets its own silhouette; the seed varies the sky.
 */
import { useId } from 'react';

export type ArtStyle = 'north' | 'south' | 'east' | 'hill' | 'heritage' | 'modern';

const SKIES = [
  ['#f6c46a', '#e98b5a', '#7a5ca8'], // dawn
  ['#fbe2b0', '#f0a94b', '#c25b4a'], // late afternoon
  ['#9fb7e0', '#5d6fb0', '#2c3660'], // blue hour
  ['#f3d9a4', '#c9a0c8', '#4a5480'], // misty morning
  ['#2c3660', '#1b2340', '#0f1530'], // night
];

function nagara(x: number, base: number, h: number, w: number) {
  // curvilinear shikhara with amalaka and kalasha
  const top = base - h;
  return `M${x - w / 2},${base} C${x - w / 2},${base - h * 0.55} ${x - w * 0.22},${top + h * 0.12} ${x},${top + 8}
    C${x + w * 0.22},${top + h * 0.12} ${x + w / 2},${base - h * 0.55} ${x + w / 2},${base} Z
    M${x - w * 0.16},${top + 10} a${w * 0.16},6 0 1,0 ${w * 0.32},0 a${w * 0.16},6 0 1,0 ${-w * 0.32},0 Z
    M${x - 3},${top + 4} L${x},${top - 10} L${x + 3},${top + 4} Z`;
}

function gopuram(x: number, base: number, h: number, w: number, tiers = 6) {
  let d = '';
  const tierH = (h * 0.82) / tiers;
  for (let i = 0; i < tiers; i++) {
    const ww = w * (1 - i * 0.11);
    const y = base - i * tierH;
    d += `M${x - ww / 2},${y} L${x - ww / 2 + 3},${y - tierH} L${x + ww / 2 - 3},${y - tierH} L${x + ww / 2},${y} Z `;
  }
  const topY = base - tiers * tierH;
  const vw = w * (1 - tiers * 0.11) + 6;
  d += `M${x - vw / 2},${topY} Q${x},${topY - h * 0.22} ${x + vw / 2},${topY} Z `;
  for (let k = -2; k <= 2; k++) d += `M${x + k * (vw / 6) - 1.5},${topY - 6} l1.5,-8 l1.5,8 Z `;
  // gateway opening
  d += `M${x - w * 0.09},${base} L${x - w * 0.09},${base - tierH * 1.6} Q${x},${base - tierH * 2.1} ${x + w * 0.09},${base - tierH * 1.6} L${x + w * 0.09},${base} Z`;
  return d;
}

function deul(x: number, base: number, h: number, w: number) {
  const top = base - h;
  let d = `M${x - w / 2},${base} L${x - w / 2},${base - h * 0.45} Q${x - w / 2},${top + 14} ${x},${top + 6} Q${x + w / 2},${top + 14} ${x + w / 2},${base - h * 0.45} L${x + w / 2},${base} Z `;
  d += `M${x - w * 0.28},${top + 8} a${w * 0.28},7 0 1,0 ${w * 0.56},0 a${w * 0.28},7 0 1,0 ${-w * 0.56},0 Z `;
  d += `M${x - 1.5},${top + 2} L${x - 1.5},${top - 16} L${x + 1.5},${top - 16} L${x + 1.5},${top + 2} Z M${x - 8},${top - 12} a8,8 0 1,0 16,0 a8,8 0 1,0 -16,0 Z`;
  return d;
}

function dome(x: number, base: number, r: number) {
  return `M${x - r},${base} L${x - r},${base - r * 0.3} A${r},${r} 0 0,1 ${x + r},${base - r * 0.3} L${x + r},${base} Z M${x - 1.5},${base - r * 1.3} L${x},${base - r * 1.75} L${x + 1.5},${base - r * 1.3} Z`;
}

export function TempleArt({ style = 'north', seed = 1, className = '', title }: { style?: ArtStyle | string; seed?: number; className?: string; title?: string }) {
  const uid = useId().replace(/:/g, '');
  const sky = SKIES[Math.abs(seed) % SKIES.length];
  const night = sky === SKIES[4];
  const ink = night ? '#0b1026' : '#1b2340';
  const sunX = 80 + ((seed * 53) % 240);
  const ground = 205;
  let main = '';
  let back = '';
  switch (style) {
    case 'south':
      back = `${gopuram(95, ground, 85, 70, 4)} ${gopuram(305, ground, 95, 74, 5)}`;
      main = `${gopuram(200, ground, 170, 120, 7)} M40,${ground} h320 v-26 h-320 Z`;
      break;
    case 'east':
      back = `${deul(120, ground, 80, 50)} ${deul(290, ground, 70, 46)}`;
      main = `${deul(205, ground, 165, 82)} M150,${ground} L150,${ground - 50} Q205,${ground - 85} 260,${ground - 50} L260,${ground} Z`;
      break;
    case 'hill':
      back = `M0,${ground} L90,110 L150,150 L230,70 L320,140 L400,100 L400,${ground} Z`;
      main = `${nagara(230, 92, 40, 22)} M215,92 h30 v8 h-30 Z M0,${ground} L60,170 L130,185 L190,150 L250,175 L330,160 L400,180 L400,${ground} Z`;
      break;
    case 'heritage':
      back = `${nagara(270, ground - 30, 110, 70)}`;
      main = Array.from({ length: 9 }, (_, i) => `M${60 + i * 34},${ground} v-62 h12 v62 Z`).join(' ') + ` M50,${ground - 62} h310 v-12 h-310 Z M40,${ground} h330 v-10 h-330 Z`;
      break;
    case 'modern':
      back = `${dome(120, ground - 20, 30)} ${dome(280, ground - 20, 30)}`;
      main = `${dome(200, ground - 40, 55)} ${nagara(200, ground - 108, 50, 26)} M90,${ground} h220 v-40 h-220 Z M60,${ground} h280 v-14 h-280 Z`;
      break;
    case 'north':
    default:
      back = `${nagara(110, ground - 20, 70, 50)} ${nagara(300, ground - 20, 80, 54)}`;
      main = `${nagara(205, ground - 34, 150, 92)} ${nagara(140, ground - 34, 70, 48)} M100,${ground} h210 v-34 h-210 Z M88,${ground} h234 v-10 h-234 Z`;
  }
  return (
    <svg viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" className={className} role="img" aria-label={title ?? 'Temple illustration'}>
      <defs>
        <linearGradient id={`sky${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={sky[2]} />
          <stop offset="0.55" stopColor={sky[1]} />
          <stop offset="1" stopColor={sky[0]} />
        </linearGradient>
      </defs>
      <rect width="400" height="240" fill={`url(#sky${uid})`} />
      <circle cx={sunX} cy={night ? 60 : 150} r={night ? 14 : 38} fill={night ? '#f6f7fa' : '#fbedd5'} opacity={night ? 0.9 : 0.75} />
      <path d={back} fill={ink} opacity="0.35" />
      <path d={main} fill={ink} fillRule="evenodd" opacity="0.92" />
      <rect y={ground} width="400" height={240 - ground} fill={ink} />
      {/* flag */}
      <path d={`M${style === 'south' ? 200 : 205},${ground - 200} l0,-2`} stroke={ink} />
    </svg>
  );
}

/** Wide skyline for the home hero: all traditions side by side. */
export function TempleSkyline({ className = '' }: { className?: string }) {
  const g = 230;
  const shapes: [string, string][] = [
    ['north', nagara(110, g - 20, 150, 86) + nagara(55, g - 20, 70, 44)],
    ['south', gopuram(270, g, 190, 120, 7)],
    ['east', deul(430, g, 170, 80)],
    ['modern', dome(570, g - 30, 50) + nagara(570, g - 92, 46, 24)],
    ['hill', `M640,${g} L720,120 L770,150 L820,95 L900,${g} Z` + nagara(820, 100, 36, 20)],
  ];
  return (
    <svg viewBox="0 0 900 240" className={className} role="img" aria-label="Silhouettes of temple architecture from across India" preserveAspectRatio="xMidYMax meet">
      <g className="skyline">
        {shapes.map(([k, d]) => (
          <path key={k} d={d} fill="currentColor" fillRule="evenodd" />
        ))}
      </g>
      <rect y={g} width="900" height="10" fill="currentColor" />
    </svg>
  );
}
