/** Single source of truth for seasons, date mapping and art direction. */

export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';
export type QualitySetting = 'auto' | 'low' | 'high';

export interface TreeChoice {
  name: string;
  weight: number;
  scale: [number, number];
}

export interface SeasonConfig {
  id: SeasonId;
  biome: string;
  shortName: string;
  accent: string;
  hdri: string;
  sun: { color: string; intensity: number; direction: [number, number, number] };
  hemi: { sky: string; ground: string; intensity: number };
  environmentIntensity: number;
  exposure: number;
  fog: { color: string; density: number };
  sky: { top: string; horizon: string; bottom: string; sun: string };
  ground: { texture: 'forest_ground_04' | 'snow_02'; tint: string; uvScale: number; roughness: number };
  path: { tint: string; wetness: number };
  leafColors: Record<string, string>;
  leafRoughness: number;
  trees: TreeChoice[];
  heroTree: string;
  lod: { near: number; far: number };
  scatter: {
    grass: { count: number; color: string };
    ferns: { count: number; color: string };
    flowers: { count: number; color: string };
    rocks: number;
    leaves: { count: number; colors: string[]; quad: number; size: number };
  };
  particles: {
    kind: 'petals' | 'pollen' | 'leaves' | 'snow';
    count: number;
    colors: string[];
    size: number;
    speed: number;
    sway: number;
    additive: boolean;
  };
  fireflies: { count: number; color: string } | null;
  godRays: { enabled: boolean; intensity: number; color: string };
  water: { shallow: string; deep: string; foam: string; speed: number; frozenEdges: boolean; full: number };
  snow: { cover: number; foliage: number; tint: string };
  pathLanterns: boolean;
  ambience: { label: string; wind: number; water: number; birds: number };
  grade: {
    brightness: number;
    contrast: number;
    saturation: number;
    bloomIntensity: number;
    bloomThreshold: number;
    bloomRadius: number;
  };
  vignette: { offset: number; darkness: number };
}

/**
 * Month index (0 = January) to season. This is the only place the mapping lives.
 * Spring: Mar-May, Summer: Jun-Aug, Autumn: Sep-Nov, Winter: Dec-Feb.
 */
export const SEASON_BY_MONTH: readonly SeasonId[] = [
  'winter', // Jan
  'winter', // Feb
  'spring', // Mar
  'spring', // Apr
  'spring', // May
  'summer', // Jun
  'summer', // Jul
  'summer', // Aug
  'autumn', // Sep
  'autumn', // Oct
  'autumn', // Nov
  'winter', // Dec
];

export const SEASON_IDS: readonly SeasonId[] = ['spring', 'summer', 'autumn', 'winter'];

export const SEASONS: Record<SeasonId, SeasonConfig> = {
  spring: {
    id: 'spring',
    biome: 'Spring Blossom Forest',
    shortName: 'Spring',
    accent: '#ffb7d0',
    hdri: './assets/spring/spring.hdr',
    sun: { color: '#ffe6d8', intensity: 2.5, direction: [-0.42, 0.74, -0.52] },
    hemi: { sky: '#ffe2ec', ground: '#708b5e', intensity: 0.74 },
    environmentIntensity: 0.56,
    exposure: 1.04,
    fog: { color: '#e9d8de', density: 0.013 },
    sky: { top: '#86b0d6', horizon: '#f7e0df', bottom: '#6f8b65', sun: '#fff3e4' },
    ground: { texture: 'forest_ground_04', tint: '#95ad70', uvScale: 0.26, roughness: 0.94 },
    path: { tint: '#cec3b7', wetness: 0.92 },
    leafColors: {
      maple_red: '#d85b3a',
      maple_orange: '#ef8c42',
      maple_gold: '#f2b650',
      blossom_pink: '#ffc4d8',
      blossom_white: '#fff0f5',
      fresh_green: '#84c052',
      summer_green: '#4f8b34',
      summer_deep: '#33652c',
      fir_needle: '#356049',
      pine_needle: '#3f683e',
    },
    leafRoughness: 0.82,
    trees: [
      { name: 'blossom_a', weight: 0.38, scale: [0.88, 1.08] },
      { name: 'blossom_b', weight: 0.34, scale: [0.9, 1.1] },
      { name: 'fresh_a', weight: 0.28, scale: [0.86, 1.06] },
    ],
    heroTree: 'hero_cherry',
    lod: { near: 40, far: 78 },
    scatter: {
      grass: { count: 34, color: '#78ad4e' },
      ferns: { count: 4, color: '#5d9648' },
      flowers: { count: 26, color: '#fff2ec' },
      rocks: 4,
      leaves: { count: 54, colors: ['#ffc2d5', '#ffe4eb', '#ffa6c2', '#fff2f4'], quad: 2, size: 0.24 },
    },
    particles: {
      kind: 'petals',
      count: 70,
      colors: ['#ffc3d5', '#ffe5ec', '#ff9fbe', '#fff4f6'],
      size: 0.1,
      speed: 0.5,
      sway: 1.2,
      additive: false,
    },
    fireflies: null,
    godRays: { enabled: true, intensity: 0.085, color: '#ffe6ea' },
    water: { shallow: '#86b8b1', deep: '#3e6d70', foam: '#fff5f2', speed: 0.42, frozenEdges: false, full: 1.0 },
    snow: { cover: 0, foliage: 0, tint: '#ffffff' },
    pathLanterns: false,
    ambience: { label: 'Soft wind, stream and birdsong', wind: 0.26, water: 0.3, birds: 0.35 },
    grade: { brightness: 0.008, contrast: 0.07, saturation: 0.12, bloomIntensity: 0.48, bloomThreshold: 0.84, bloomRadius: 0.68 },
    vignette: { offset: 0.3, darkness: 0.46 },
  },
  summer: {
    id: 'summer',
    biome: 'Summer Woods',
    shortName: 'Summer',
    accent: '#ffd66b',
    hdri: './assets/summer/summer.hdr',
    sun: { color: '#fff0c4', intensity: 3.5, direction: [-0.4, 0.78, -0.48] },
    hemi: { sky: '#d9edff', ground: '#48622f', intensity: 0.56 },
    environmentIntensity: 0.5,
    exposure: 1.02,
    fog: { color: '#c4d8c0', density: 0.0145 },
    sky: { top: '#3e96db', horizon: '#dceccd', bottom: '#506d3c', sun: '#fff6d8' },
    ground: { texture: 'forest_ground_04', tint: '#7ea256', uvScale: 0.26, roughness: 0.93 },
    path: { tint: '#c4ad92', wetness: 0.32 },
    leafColors: {
      maple_red: '#d65a2e',
      maple_orange: '#ea8432',
      maple_gold: '#eeb344',
      blossom_pink: '#f79db8',
      blossom_white: '#ffe3e8',
      fresh_green: '#6cae46',
      summer_green: '#3d7d2e',
      summer_deep: '#275a26',
      fir_needle: '#2d5a45',
      pine_needle: '#3d6739',
    },
    leafRoughness: 0.78,
    trees: [
      { name: 'oak_a', weight: 0.36, scale: [0.86, 1.06] },
      { name: 'oak_b', weight: 0.4, scale: [0.86, 1.08] },
      { name: 'pine_a', weight: 0.24, scale: [0.86, 1.08] },
    ],
    heroTree: 'hero_oak',
    lod: { near: 40, far: 78 },
    scatter: {
      grass: { count: 40, color: '#548f37' },
      ferns: { count: 10, color: '#437c30' },
      flowers: { count: 8, color: '#ffe07a' },
      rocks: 5,
      leaves: { count: 18, colors: ['#7f9e3f', '#5c8b34', '#a4a944'], quad: 6, size: 0.2 },
    },
    particles: {
      kind: 'pollen',
      count: 48,
      colors: ['#fff1a8', '#ffffff', '#ffe58a'],
      size: 0.065,
      speed: 0.16,
      sway: 0.55,
      additive: true,
    },
    fireflies: { count: 16, color: '#ffe07a' },
    godRays: { enabled: true, intensity: 0.2, color: '#fff0b8' },
    water: { shallow: '#63b3b5', deep: '#245660', foam: '#f5fbf5', speed: 0.55, frozenEdges: false, full: 1.0 },
    snow: { cover: 0, foliage: 0, tint: '#ffffff' },
    pathLanterns: false,
    ambience: { label: 'Birdsong, warm wind and cicadas', wind: 0.22, water: 0.32, birds: 0.6 },
    grade: { brightness: 0.0, contrast: 0.075, saturation: 0.06, bloomIntensity: 0.52, bloomThreshold: 0.85, bloomRadius: 0.72 },
    vignette: { offset: 0.29, darkness: 0.5 },
  },
  autumn: {
    id: 'autumn',
    biome: 'Autumn Forest',
    shortName: 'Autumn',
    accent: '#ffb05a',
    hdri: './assets/autumn/autumn.hdr',
    sun: { color: '#ffcf94', intensity: 3.7, direction: [-0.5, 0.62, -0.6] },
    hemi: { sky: '#ffe0b4', ground: '#4b301c', intensity: 0.56 },
    environmentIntensity: 0.54,
    exposure: 1.06,
    fog: { color: '#c9935c', density: 0.0125 },
    sky: { top: '#456b8e', horizon: '#f0c184', bottom: '#4a6137', sun: '#ffe2ac' },
    ground: { texture: 'forest_ground_04', tint: '#9d7648', uvScale: 0.25, roughness: 0.92 },
    path: { tint: '#a99a88', wetness: 0.72 },
    leafColors: {
      maple_red: '#d23a16',
      maple_orange: '#f06a16',
      maple_gold: '#f6a422',
      blossom_pink: '#f69ab5',
      blossom_white: '#ffe0e8',
      fresh_green: '#7cb74a',
      summer_green: '#477c2e',
      summer_deep: '#2b5a26',
      fir_needle: '#2f5a45',
      pine_needle: '#3d633d',
    },
    leafRoughness: 0.72,
    trees: [
      { name: 'maple_a', weight: 0.36, scale: [0.88, 1.08] },
      { name: 'maple_b', weight: 0.34, scale: [0.86, 1.06] },
      { name: 'maple_c', weight: 0.3, scale: [0.88, 1.08] },
    ],
    heroTree: 'hero_maple',
    lod: { near: 42, far: 78 },
    scatter: {
      grass: { count: 46, color: '#a3953f' },
      ferns: { count: 18, color: '#9a7f2e' },
      flowers: { count: 0, color: '#ffe0b0' },
      rocks: 9,
      leaves: { count: 110, colors: ['#c7441f', '#e27625', '#eea32e', '#8f321c', '#d45522'], quad: 6, size: 0.27 },
    },
    particles: {
      kind: 'leaves',
      count: 66,
      colors: ['#ff7a36', '#ffb04a', '#ffd06a', '#ef5f2a', '#ff9440'],
      size: 0.125,
      speed: 0.62,
      sway: 1.1,
      additive: false,
    },
    fireflies: null,
    godRays: { enabled: true, intensity: 0.165, color: '#ffd18a' },
    water: { shallow: '#739c87', deep: '#2d4c4c', foam: '#f3e9d4', speed: 0.5, frozenEdges: false, full: 0.95 },
    snow: { cover: 0, foliage: 0, tint: '#ffffff' },
    pathLanterns: false,
    ambience: { label: 'Wind in the canopy and a soft stream', wind: 0.36, water: 0.25, birds: 0.14 },
    grade: { brightness: -0.015, contrast: 0.11, saturation: 0.14, bloomIntensity: 0.62, bloomThreshold: 0.8, bloomRadius: 0.74 },
    vignette: { offset: 0.28, darkness: 0.6 },
  },
  winter: {
    id: 'winter',
    biome: 'Winter Pines',
    shortName: 'Winter',
    accent: '#bfe0ff',
    hdri: './assets/winter/winter.hdr',
    sun: { color: '#dfeaff', intensity: 2.3, direction: [-0.46, 0.5, -0.72] },
    hemi: { sky: '#c2d9ff', ground: '#7687a3', intensity: 0.8 },
    environmentIntensity: 0.58,
    exposure: 1.0,
    fog: { color: '#a9bfda', density: 0.0125 },
    sky: { top: '#35588f', horizon: '#cfdaeb', bottom: '#657a94', sun: '#ffe3bf' },
    ground: { texture: 'snow_02', tint: '#dbe6f7', uvScale: 0.31, roughness: 0.86 },
    path: { tint: '#8a929c', wetness: 0.18 },
    leafColors: {
      maple_red: '#b6442e',
      maple_orange: '#d2743b',
      maple_gold: '#dba54c',
      blossom_pink: '#f2b8cb',
      blossom_white: '#f5e8eb',
      fresh_green: '#7da065',
      summer_green: '#55764f',
      summer_deep: '#3d5a3d',
      fir_needle: '#315b4e',
      pine_needle: '#3b6349',
    },
    leafRoughness: 0.86,
    trees: [
      { name: 'fir_a', weight: 0.34, scale: [0.88, 1.08] },
      { name: 'fir_b', weight: 0.3, scale: [0.88, 1.08] },
      { name: 'bare_a', weight: 0.18, scale: [0.88, 1.06] },
      { name: 'bare_b', weight: 0.18, scale: [0.88, 1.06] },
    ],
    heroTree: 'hero_winter',
    lod: { near: 42, far: 78 },
    scatter: {
      grass: { count: 7, color: '#b8b08c' },
      ferns: { count: 0, color: '#8b937f' },
      flowers: { count: 0, color: '#ffffff' },
      rocks: 6,
      leaves: { count: 0, colors: ['#ffffff'], quad: 6, size: 0.2 },
    },
    particles: {
      kind: 'snow',
      count: 120,
      colors: ['#ffffff', '#e9f2ff', '#dbe8ff'],
      size: 0.08,
      speed: 0.85,
      sway: 0.85,
      additive: false,
    },
    fireflies: null,
    godRays: { enabled: false, intensity: 0.04, color: '#dbe9ff' },
    water: { shallow: '#96abc4', deep: '#3c5a79', foam: '#eff5ff', speed: 0.28, frozenEdges: true, full: 0.62 },
    snow: { cover: 0.95, foliage: 0.34, tint: '#eef4ff' },
    pathLanterns: true,
    ambience: { label: 'Quiet snow, low wind and a crackling lantern', wind: 0.28, water: 0.12, birds: 0.0 },
    grade: { brightness: 0.012, contrast: 0.055, saturation: -0.035, bloomIntensity: 0.54, bloomThreshold: 0.86, bloomRadius: 0.7 },
    vignette: { offset: 0.3, darkness: 0.5 },
  },
};

export const DEFAULT_DATE = '2027-12-31';
/** Cards shown around the Date Tree (max 4). */
export const TAG_DEFS = [
  { key: 'reflect', title: 'Reflect & Plan', icon: 'edit', hint: 'What matters next?' },
  { key: 'review', title: 'Year-End Review', icon: 'calendar', hint: 'What changed this year?' },
  { key: 'gratitude', title: 'Gratitude List', icon: 'heart', hint: 'What are you thankful for?' },
  { key: 'goals', title: 'Goals', icon: 'target', hint: 'What will you begin?' },
] as const;

export type TagKey = (typeof TAG_DEFS)[number]['key'];

export function seasonForMonth(monthIndex: number): SeasonId {
  const idx = ((Math.trunc(monthIndex) % 12) + 12) % 12;
  return SEASON_BY_MONTH[idx] ?? 'winter';
}

export function seasonForDate(date: Date): SeasonId {
  return seasonForMonth(date.getMonth());
}

/** Parse YYYY-MM-DD as a local-noon date (avoids UTC off-by-one bugs). */
export function parseISODate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1950 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(year, month - 1, day, 12, 0, 0, 0);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date;
}

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Fri, 31 Dec 2027" */
export function formatDisplayDate(date: Date): string {
  return `${WEEKDAYS[date.getDay()]}, ${String(date.getDate()).padStart(2, '0')} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

export function reminderCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'reminder' : 'reminders'}`;
}

export function tagTitleForDate(index: number, date: Date): string {
  const def = TAG_DEFS[index];
  if (!def) return '';
  return def.key === 'goals' ? `Goals ${date.getFullYear() + 1}` : def.title;
}

export function gradeFor(config: SeasonConfig) {
  return config.grade;
}
