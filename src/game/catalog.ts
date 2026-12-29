export type OutfitId = 'breeze' | 'sunset' | 'glacier' | 'volt' | 'coral' | 'prism';
export type BoardId = 'cloud' | 'amber' | 'mint' | 'obsidian' | 'sakura' | 'solar';
export type TrailId = 'mist' | 'sparks' | 'neon' | 'frost' | 'stars' | 'aurora';

export interface OutfitItem {
  id: OutfitId;
  name: string;
  price: number;
  summary: string;
  jacket: string;
  jacketShade: string;
  pants: string;
  scarf: string;
  helmet: string;
  visor: string;
  skin: string;
  accent: string;
}

export interface BoardItem {
  id: BoardId;
  name: string;
  price: number;
  summary: string;
  deck: string;
  deckTop: string;
  trim: string;
  wheel: string;
  glow: string;
}

export interface TrailItem {
  id: TrailId;
  name: string;
  price: number;
  summary: string;
  colors: string[];
  shape: 'dot' | 'spark' | 'ribbon' | 'crystal' | 'star' | 'aurora';
  previewSwatch: string;
}

export const OUTFITS: OutfitItem[] = [
  {
    id: 'breeze',
    name: 'Cloud Breeze',
    price: 0,
    summary: 'Crisp sky-runner suit',
    jacket: '#F8FAFC',
    jacketShade: '#CBD5E1',
    pants: '#1E293B',
    scarf: '#F97316',
    helmet: '#0F172A',
    visor: '#38BDF8',
    skin: '#F2C6A0',
    accent: '#F97316',
  },
  {
    id: 'sunset',
    name: 'Sunset Runner',
    price: 180,
    summary: 'Warm tangerine windbreaker',
    jacket: '#FB7185',
    jacketShade: '#BE123C',
    pants: '#312E81',
    scarf: '#FDE047',
    helmet: '#FFF1F2',
    visor: '#F59E0B',
    skin: '#E0A37A',
    accent: '#FDE047',
  },
  {
    id: 'glacier',
    name: 'Glacier Pro',
    price: 360,
    summary: 'Alpine teal thermal shell',
    jacket: '#06B6D4',
    jacketShade: '#0E7490',
    pants: '#0F172A',
    scarf: '#E0F2FE',
    helmet: '#F0F9FF',
    visor: '#0284C7',
    skin: '#F6D5BE',
    accent: '#67E8F9',
  },
  {
    id: 'volt',
    name: 'Midnight Volt',
    price: 620,
    summary: 'Matte slate with lime trim',
    jacket: '#18181B',
    jacketShade: '#09090B',
    pants: '#27272A',
    scarf: '#A3E635',
    helmet: '#18181B',
    visor: '#BEF264',
    skin: '#C88E65',
    accent: '#A3E635',
  },
  {
    id: 'coral',
    name: 'Coral Drift',
    price: 950,
    summary: 'Coastline peach and navy',
    jacket: '#FF8A65',
    jacketShade: '#D84315',
    pants: '#1A237E',
    scarf: '#5EEAD4',
    helmet: '#FFF8F1',
    visor: '#2DD4BF',
    skin: '#B57B52',
    accent: '#5EEAD4',
  },
  {
    id: 'prism',
    name: 'Royal Prism',
    price: 1500,
    summary: 'Champion gold and indigo',
    jacket: '#F59E0B',
    jacketShade: '#B45309',
    pants: '#1E1B4B',
    scarf: '#FDE68A',
    helmet: '#312E81',
    visor: '#FCD34D',
    skin: '#E8B892',
    accent: '#FDE68A',
  },
];

export const BOARDS: BoardItem[] = [
  {
    id: 'cloud',
    name: 'Cloud Skates',
    price: 0,
    summary: 'Clean matte white twin decks',
    deck: '#E2E8F0',
    deckTop: '#FFFFFF',
    trim: '#64748B',
    wheel: '#0F172A',
    glow: 'rgba(255,255,255,0.4)',
  },
  {
    id: 'amber',
    name: 'Amber Decks',
    price: 160,
    summary: 'Honey oak with coral wheels',
    deck: '#D97706',
    deckTop: '#FBBF24',
    trim: '#78350F',
    wheel: '#FB7185',
    glow: 'rgba(251,191,36,0.55)',
  },
  {
    id: 'mint',
    name: 'Mint Blades',
    price: 340,
    summary: 'Frosted seafoam carving pair',
    deck: '#0D9488',
    deckTop: '#5EEAD4',
    trim: '#115E59',
    wheel: '#F0FDFA',
    glow: 'rgba(94,234,212,0.55)',
  },
  {
    id: 'obsidian',
    name: 'Obsidian Carbon',
    price: 580,
    summary: 'Stealth weave with crimson edge',
    deck: '#09090B',
    deckTop: '#27272A',
    trim: '#F43F5E',
    wheel: '#FB7185',
    glow: 'rgba(244,63,94,0.55)',
  },
  {
    id: 'sakura',
    name: 'Sakura Duals',
    price: 900,
    summary: 'Petal pink lacquer finish',
    deck: '#DB2777',
    deckTop: '#F9A8D4',
    trim: '#831843',
    wheel: '#FEF9C3',
    glow: 'rgba(249,168,212,0.6)',
  },
  {
    id: 'solar',
    name: 'Solar Gold',
    price: 1400,
    summary: 'Mirror-gold podium skates',
    deck: '#B45309',
    deckTop: '#FDE047',
    trim: '#FFFBEB',
    wheel: '#F59E0B',
    glow: 'rgba(253,224,71,0.7)',
  },
];

export const TRAILS: TrailItem[] = [
  {
    id: 'mist',
    name: 'Air Mist',
    price: 0,
    summary: 'Soft white slipstream wisps',
    colors: ['#FFFFFF', '#E2E8F0', '#CBD5E1'],
    shape: 'dot',
    previewSwatch: 'linear-gradient(90deg, #E2E8F0, #FFFFFF)',
  },
  {
    id: 'sparks',
    name: 'Sun Sparks',
    price: 150,
    summary: 'Crisp golden friction embers',
    colors: ['#FEF08A', '#FB923C', '#F43F5E'],
    shape: 'spark',
    previewSwatch: 'linear-gradient(90deg, #F43F5E, #FB923C, #FEF08A)',
  },
  {
    id: 'neon',
    name: 'Volt Ribbon',
    price: 320,
    summary: 'Electric turquoise speed streaks',
    colors: ['#22D3EE', '#818CF8', '#A3E635'],
    shape: 'ribbon',
    previewSwatch: 'linear-gradient(90deg, #22D3EE, #818CF8, #A3E635)',
  },
  {
    id: 'frost',
    name: 'Frost Crystals',
    price: 560,
    summary: 'Shivering ice diamond shards',
    colors: ['#E0F2FE', '#7DD3FC', '#38BDF8'],
    shape: 'crystal',
    previewSwatch: 'linear-gradient(90deg, #38BDF8, #7DD3FC, #E0F2FE)',
  },
  {
    id: 'stars',
    name: 'Starlight Dust',
    price: 880,
    summary: 'Glinting four-point sky stars',
    colors: ['#FDE68A', '#FFFFFF', '#FBCFE8'],
    shape: 'star',
    previewSwatch: 'linear-gradient(90deg, #FBCFE8, #FFFFFF, #FDE68A)',
  },
  {
    id: 'aurora',
    name: 'Aurora Drift',
    price: 1350,
    summary: 'Shifting emerald & rose plumes',
    colors: ['#34D399', '#38BDF8', '#F472B6', '#FDE047'],
    shape: 'aurora',
    previewSwatch: 'linear-gradient(90deg, #34D399, #38BDF8, #F472B6, #FDE047)',
  },
];

export const OUTFIT_MAP = Object.fromEntries(OUTFITS.map((i) => [i.id, i])) as Record<OutfitId, OutfitItem>;
export const BOARD_MAP = Object.fromEntries(BOARDS.map((i) => [i.id, i])) as Record<BoardId, BoardItem>;
export const TRAIL_MAP = Object.fromEntries(TRAILS.map((i) => [i.id, i])) as Record<TrailId, TrailItem>;

export const ALLOWED_OUTFIT_IDS: OutfitId[] = OUTFITS.map((i) => i.id);
export const ALLOWED_BOARD_IDS: BoardId[] = BOARDS.map((i) => i.id);
export const ALLOWED_TRAIL_IDS: TrailId[] = TRAILS.map((i) => i.id);
