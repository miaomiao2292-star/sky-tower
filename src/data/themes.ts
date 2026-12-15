import { FACADE_THEMES, type FacadeTheme } from '../config/constants.ts';
import { getCityTotalPopulation } from '../rules/cityRules.ts';
import {
  readBestRecord,
  readCityBoard,
  readSelectedThemeIdRaw,
  readUnlockedThemeIdsRaw,
  writeSelectedThemeIdRaw,
  writeUnlockedThemeIdsRaw
} from '../utils/storage.ts';
import { readUnlockedAchievements } from './achievements.ts';

export type BuildingThemeId = 'modern' | 'sunset_amber' | 'cyber_neon' | 'gilded_jade';

export interface ThemeLobbyPalette {
  upperTop: string;
  upperMid: string;
  upperBot: string;
  pilasterTop: string;
  pilasterBot: string;
  atriumGlow0: string;
  atriumGlow1: string;
  canopyTop: string;
  canopyMid: string;
  canopyBot: string;
  graniteTop: string;
  graniteMid: string;
  graniteBot: string;
  trimAccent?: string;
}

export interface ThemePreviewPalette {
  glassTop: number;
  glassMid: number;
  glassBot: number;
  frame: number;
  frameHighlight: number;
  windowGlow: number;
  slab: number;
  accent: number;
  neonSecondary?: number;
}

export interface BuildingThemeDef {
  id: BuildingThemeId;
  name: string;
  subtitle: string;
  unlockDesc: string;
  accentColor: number;
  accentHex: string;
  particleColors: readonly number[];
  shockwaveColor: number;
  skyLobbyBandTop: string;
  skyLobbyBandBottom: string;
  skyLobbyGlowTop: string;
  skyLobbyGlowMid: string;
  skyLobbyGlowLow: string;
  neonGrid?: boolean;
  marbleShimmer?: boolean;
  facades: readonly FacadeTheme[];
  lobby: ThemeLobbyPalette;
  preview: ThemePreviewPalette;
}

export interface ThemeEvalContext {
  floorsBuilt?: number;
  maxCombo?: number;
  cityTotalPopulation?: number;
  unlockedAchievementsCount?: number;
}

const SUNSET_AMBER_FACADES: readonly FacadeTheme[] = [
  {
    id: 0,
    name: 'Amber Dusk',
    glassTop: '#6b3216',
    glassMid: '#b85c28',
    glassBottom: '#4a210f',
    mullionMain: '#d4a366',
    mullionHighlight: '#ffdfb0',
    mullionShadow: '#42220d',
    warmGlow: 'rgba(255, 196, 102, 0.86)',
    slabTop: '#e8c492',
    slabBody: '#8a5832',
    slabShadow: '#361d0e',
    accentRim: '#ffe6bd'
  },
  {
    id: 1,
    name: 'Copper Horizon',
    glassTop: '#7a3d1c',
    glassMid: '#c96f32',
    glassBottom: '#572812',
    mullionMain: '#deb274',
    mullionHighlight: '#ffebb8',
    mullionShadow: '#4a2610',
    warmGlow: 'rgba(255, 204, 112, 0.84)',
    slabTop: '#f0cfa0',
    slabBody: '#966338',
    slabShadow: '#3b2110',
    accentRim: '#ffedd1'
  },
  {
    id: 2,
    name: 'Champagne Bronze',
    glassTop: '#592919',
    glassMid: '#9c4c26',
    glassBottom: '#3e1a0e',
    mullionMain: '#cfa06b',
    mullionHighlight: '#fae0b8',
    mullionShadow: '#381c0d',
    warmGlow: 'rgba(255, 184, 92, 0.82)',
    slabTop: '#e0ba8a',
    slabBody: '#7a4d2c',
    slabShadow: '#2e180b',
    accentRim: '#ffe2b8'
  },
  {
    id: 3,
    name: 'Molten Terracotta',
    glassTop: '#85421f',
    glassMid: '#d67e36',
    glassBottom: '#5e2b11',
    mullionMain: '#e8be7d',
    mullionHighlight: '#fff1c9',
    mullionShadow: '#522911',
    warmGlow: 'rgba(255, 214, 125, 0.88)',
    slabTop: '#f5d9aa',
    slabBody: '#a36b3b',
    slabShadow: '#422410',
    accentRim: '#fff2d4'
  },
  {
    id: 4,
    name: 'Golden Sunset',
    glassTop: '#6e3818',
    glassMid: '#bf6b2c',
    glassBottom: '#4d230e',
    mullionMain: '#e0b470',
    mullionHighlight: '#ffedc2',
    mullionShadow: '#45230e',
    warmGlow: 'rgba(255, 202, 108, 0.85)',
    slabTop: '#ecd09e',
    slabBody: '#8f5f35',
    slabShadow: '#38200e',
    accentRim: '#ffeed1'
  }
];

const CYBER_NEON_FACADES: readonly FacadeTheme[] = [
  {
    id: 0,
    name: 'Obsidian Cyan',
    glassTop: '#0d1021',
    glassMid: '#181e3b',
    glassBottom: '#080a16',
    mullionMain: '#28d8f5',
    mullionHighlight: '#a6fcff',
    mullionShadow: '#0a0f1f',
    warmGlow: 'rgba(0, 240, 255, 0.72)',
    slabTop: '#4ef2ff',
    slabBody: '#1b233d',
    slabShadow: '#080b14',
    accentRim: '#ff42d9'
  },
  {
    id: 1,
    name: 'Neon Magenta',
    glassTop: '#160d26',
    glassMid: '#261442',
    glassBottom: '#0b0717',
    mullionMain: '#f242c9',
    mullionHighlight: '#ffadf0',
    mullionShadow: '#120821',
    warmGlow: 'rgba(255, 68, 218, 0.72)',
    slabTop: '#ff6ae2',
    slabBody: '#24193d',
    slabShadow: '#0b0714',
    accentRim: '#42f5ff'
  },
  {
    id: 2,
    name: 'Night Matrix',
    glassTop: '#0b1424',
    glassMid: '#132842',
    glassBottom: '#070c17',
    mullionMain: '#38e8ff',
    mullionHighlight: '#c7feff',
    mullionShadow: '#09111f',
    warmGlow: 'rgba(64, 245, 255, 0.76)',
    slabTop: '#69f4ff',
    slabBody: '#162740',
    slabShadow: '#070c14',
    accentRim: '#ff4ad8'
  },
  {
    id: 3,
    name: 'Synth Violet',
    glassTop: '#130f2b',
    glassMid: '#221a4d',
    glassBottom: '#0a081a',
    mullionMain: '#9d75ff',
    mullionHighlight: '#dfd1ff',
    mullionShadow: '#0e0a24',
    warmGlow: 'rgba(255, 82, 224, 0.68)',
    slabTop: '#b794ff',
    slabBody: '#1f1a40',
    slabShadow: '#090717',
    accentRim: '#3bf0ff'
  },
  {
    id: 4,
    name: 'Holo Chrome',
    glassTop: '#0d1326',
    glassMid: '#1b2245',
    glassBottom: '#080c1a',
    mullionMain: '#2ce0fa',
    mullionHighlight: '#b8fdff',
    mullionShadow: '#0b0e1f',
    warmGlow: 'rgba(40, 238, 255, 0.78)',
    slabTop: '#5ef5ff',
    slabBody: '#1c213d',
    slabShadow: '#070a14',
    accentRim: '#ff52df'
  }
];

const GILDED_JADE_FACADES: readonly FacadeTheme[] = [
  {
    id: 0,
    name: 'Ivory Ice',
    glassTop: '#a4d0e6',
    glassMid: '#d5eef9',
    glassBottom: '#8bbcd6',
    mullionMain: '#dfb958',
    mullionHighlight: '#fff6d1',
    mullionShadow: '#9e7d32',
    warmGlow: 'rgba(255, 249, 224, 0.88)',
    slabTop: '#ffffff',
    slabBody: '#ece6da',
    slabShadow: '#b8ae9c',
    accentRim: '#ffe58f'
  },
  {
    id: 1,
    name: 'Porcelain Gold',
    glassTop: '#9ac6de',
    glassMid: '#cbe7f5',
    glassBottom: '#82b2cc',
    mullionMain: '#e6c263',
    mullionHighlight: '#fff8db',
    mullionShadow: '#a68436',
    warmGlow: 'rgba(255, 246, 214, 0.86)',
    slabTop: '#fffdf7',
    slabBody: '#e8e1d3',
    slabShadow: '#b3a996',
    accentRim: '#ffeb9e'
  },
  {
    id: 2,
    name: 'Marble Palace',
    glassTop: '#aed8eb',
    glassMid: '#ddf2fc',
    glassBottom: '#93c3db',
    mullionMain: '#d9b14e',
    mullionHighlight: '#fff4c7',
    mullionShadow: '#96762c',
    warmGlow: 'rgba(255, 250, 230, 0.9)',
    slabTop: '#ffffff',
    slabBody: '#f0ebe0',
    slabShadow: '#bdb3a0',
    accentRim: '#ffe385'
  },
  {
    id: 3,
    name: 'Crystal Ivory',
    glassTop: '#96c2db',
    glassMid: '#c4e3f2',
    glassBottom: '#7daec9',
    mullionMain: '#e8c568',
    mullionHighlight: '#fff9de',
    mullionShadow: '#a38033',
    warmGlow: 'rgba(255, 247, 218, 0.86)',
    slabTop: '#fffefa',
    slabBody: '#e6dfd1',
    slabShadow: '#afa592',
    accentRim: '#ffec9e'
  },
  {
    id: 4,
    name: 'Imperial Jade',
    glassTop: '#a9d4e8',
    glassMid: '#d9f0fa',
    glassBottom: '#8ebfd9',
    mullionMain: '#e0bb5a',
    mullionHighlight: '#fff6d4',
    mullionShadow: '#9c7c30',
    warmGlow: 'rgba(255, 250, 228, 0.88)',
    slabTop: '#ffffff',
    slabBody: '#ede7dc',
    slabShadow: '#b8ae9b',
    accentRim: '#ffe694'
  }
];

export const BUILDING_THEMES: readonly BuildingThemeDef[] = [
  {
    id: 'modern',
    name: '现代幕墙',
    subtitle: '青蓝玻璃幕墙 · 暖白灯光 · 钢灰结构',
    unlockDesc: '默认解锁',
    accentColor: 0x5cc4ff,
    accentHex: '#7ad0ff',
    particleColors: [0xd9f0ff, 0x7ad0ff, 0xffe28a],
    shockwaveColor: 0xffe578,
    skyLobbyBandTop: '#a8f2ff',
    skyLobbyBandBottom: '#ffe58f',
    skyLobbyGlowTop: 'rgba(255, 240, 195, 0.72)',
    skyLobbyGlowMid: 'rgba(255, 214, 138, 0.48)',
    skyLobbyGlowLow: 'rgba(120, 232, 255, 0.28)',
    facades: FACADE_THEMES,
    lobby: {
      upperTop: '#193b63',
      upperMid: '#25588c',
      upperBot: '#142c47',
      pilasterTop: '#5a6a7d',
      pilasterBot: '#2c3644',
      atriumGlow0: 'rgba(255, 232, 175, 0.94)',
      atriumGlow1: 'rgba(255, 196, 112, 0.6)',
      canopyTop: '#dbe6f2',
      canopyMid: '#7e90a3',
      canopyBot: '#313d4a',
      graniteTop: '#6e7c8c',
      graniteMid: '#3a4452',
      graniteBot: '#191f28'
    },
    preview: {
      glassTop: 0x183d6b,
      glassMid: 0x245d96,
      glassBot: 0x133154,
      frame: 0x8ea4ba,
      frameHighlight: 0xd4e6f7,
      windowGlow: 0xffd98f,
      slab: 0x556373,
      accent: 0x7ad0ff
    }
  },
  {
    id: 'sunset_amber',
    name: '日落琥珀',
    subtitle: '香槟金暖铜框 · 琥珀夕阳玻璃 · 暖橙灯光',
    unlockDesc: '单局达到 20F 解锁',
    accentColor: 0xffa64d,
    accentHex: '#ffb566',
    particleColors: [0xffd896, 0xff9b42, 0xffe9b5],
    shockwaveColor: 0xffb357,
    skyLobbyBandTop: '#ffdf9e',
    skyLobbyBandBottom: '#ff9442',
    skyLobbyGlowTop: 'rgba(255, 224, 155, 0.82)',
    skyLobbyGlowMid: 'rgba(255, 162, 78, 0.56)',
    skyLobbyGlowLow: 'rgba(255, 116, 46, 0.3)',
    facades: SUNSET_AMBER_FACADES,
    lobby: {
      upperTop: '#6e3317',
      upperMid: '#b55d28',
      upperBot: '#47200e',
      pilasterTop: '#9c683d',
      pilasterBot: '#4a2b14',
      atriumGlow0: 'rgba(255, 224, 152, 0.95)',
      atriumGlow1: 'rgba(255, 156, 68, 0.66)',
      canopyTop: '#ffe3b3',
      canopyMid: '#c48647',
      canopyBot: '#543216',
      graniteTop: '#8f623d',
      graniteMid: '#4f321c',
      graniteBot: '#211309',
      trimAccent: '#ffcf7d'
    },
    preview: {
      glassTop: 0x7a3d1c,
      glassMid: 0xc96f32,
      glassBot: 0x542611,
      frame: 0xdeb274,
      frameHighlight: 0xffedc2,
      windowGlow: 0xffb85c,
      slab: 0x8f5f35,
      accent: 0xffb566
    }
  },
  {
    id: 'cyber_neon',
    name: '赛博霓虹',
    subtitle: '黑曜石暗色玻璃 · 青/洋红霓虹灯带 · 科技网格',
    unlockDesc: '单局最高连击达到 x5 解锁',
    accentColor: 0x38f0ff,
    accentHex: '#5cf4ff',
    particleColors: [0x38f0ff, 0xff4ad8, 0xb8fdff],
    shockwaveColor: 0x4af4ff,
    skyLobbyBandTop: '#38f0ff',
    skyLobbyBandBottom: '#ff42d9',
    skyLobbyGlowTop: 'rgba(56, 240, 255, 0.72)',
    skyLobbyGlowMid: 'rgba(255, 66, 217, 0.48)',
    skyLobbyGlowLow: 'rgba(84, 96, 255, 0.34)',
    neonGrid: true,
    facades: CYBER_NEON_FACADES,
    lobby: {
      upperTop: '#0d1024',
      upperMid: '#1a2042',
      upperBot: '#080a17',
      pilasterTop: '#262f52',
      pilasterBot: '#0f1326',
      atriumGlow0: 'rgba(72, 245, 255, 0.9)',
      atriumGlow1: 'rgba(255, 66, 217, 0.54)',
      canopyTop: '#78f8ff',
      canopyMid: '#2d4575',
      canopyBot: '#11162e',
      graniteTop: '#324066',
      graniteMid: '#181f38',
      graniteBot: '#080b17',
      trimAccent: '#ff4ad8'
    },
    preview: {
      glassTop: 0x0d1024,
      glassMid: 0x1b2245,
      glassBot: 0x080b17,
      frame: 0x2ce0fa,
      frameHighlight: 0xb8fdff,
      windowGlow: 0x38f0ff,
      slab: 0x1b233d,
      accent: 0x38f0ff,
      neonSecondary: 0xff42d9
    }
  },
  {
    id: 'gilded_jade',
    name: '流金白玉',
    subtitle: '纯白大理石立面 · 烫金窗框 · 冰蓝通透玻璃',
    unlockDesc: '城市总人口达 10,000 或解锁 4 枚成就',
    accentColor: 0xffe074,
    accentHex: '#ffe68c',
    particleColors: [0xffffff, 0xffe485, 0xa8e2ff],
    shockwaveColor: 0xffe680,
    skyLobbyBandTop: '#fff7d6',
    skyLobbyBandBottom: '#e8c15a',
    skyLobbyGlowTop: 'rgba(255, 252, 236, 0.85)',
    skyLobbyGlowMid: 'rgba(255, 230, 148, 0.52)',
    skyLobbyGlowLow: 'rgba(164, 224, 255, 0.42)',
    marbleShimmer: true,
    facades: GILDED_JADE_FACADES,
    lobby: {
      upperTop: '#a4d0e6',
      upperMid: '#d5eef9',
      upperBot: '#8abbd4',
      pilasterTop: '#ffffff',
      pilasterBot: '#ded7c8',
      atriumGlow0: 'rgba(255, 250, 225, 0.96)',
      atriumGlow1: 'rgba(255, 224, 132, 0.62)',
      canopyTop: '#fff8db',
      canopyMid: '#e6c263',
      canopyBot: '#9e7d32',
      graniteTop: '#f5f0e6',
      graniteMid: '#d4ccbc',
      graniteBot: '#99907f',
      trimAccent: '#ffe27a'
    },
    preview: {
      glassTop: 0xa4d0e6,
      glassMid: 0xd5eef9,
      glassBot: 0x8abbd4,
      frame: 0xe6c263,
      frameHighlight: 0xfff8db,
      windowGlow: 0xfff9e0,
      slab: 0xede7dc,
      accent: 0xffe074
    }
  }
];

const VALID_THEME_IDS = new Set<string>(BUILDING_THEMES.map((t) => t.id));
const THEME_MAP = new Map<BuildingThemeId, BuildingThemeDef>(
  BUILDING_THEMES.map((t) => [t.id, t])
);

export function getThemeById(id: BuildingThemeId): BuildingThemeDef {
  return THEME_MAP.get(id) ?? BUILDING_THEMES[0];
}

export function getThemeBlockTextureKey(themeId: BuildingThemeId, variantIndex: number): string {
  const safeIdx = ((variantIndex % 5) + 5) % 5;
  if (themeId === 'modern') {
    return `block-${safeIdx}`;
  }
  return `theme-${themeId}-block-${safeIdx}`;
}

export function getThemeSkyLobbyTextureKey(themeId: BuildingThemeId): string {
  if (themeId === 'modern') {
    return 'block-skylobby';
  }
  return `theme-${themeId}-skylobby`;
}

export function getThemeLobbyTextureKey(themeId: BuildingThemeId): string {
  if (themeId === 'modern') {
    return 'lobby-base';
  }
  return `theme-${themeId}-lobby`;
}

function readPersistedUnlockedSet(): Set<BuildingThemeId> {
  const set = new Set<BuildingThemeId>(['modern']);
  for (const raw of readUnlockedThemeIdsRaw()) {
    if (VALID_THEME_IDS.has(raw)) {
      set.add(raw as BuildingThemeId);
    }
  }
  return set;
}

function computeRecordQualifiedThemes(ctx: ThemeEvalContext = {}): Set<BuildingThemeId> {
  const qualified = new Set<BuildingThemeId>(['modern']);

  const best = readBestRecord();
  const achievements = readUnlockedAchievements();
  const cityPop =
    ctx.cityTotalPopulation !== undefined
      ? ctx.cityTotalPopulation
      : getCityTotalPopulation(readCityBoard());
  const achCount =
    ctx.unlockedAchievementsCount !== undefined
      ? Math.max(ctx.unlockedAchievementsCount, achievements.size)
      : achievements.size;
  const maxFloors = Math.max(best.bestFloors, ctx.floorsBuilt ?? 0);
  const maxCombo = ctx.maxCombo ?? 0;

  // 日落琥珀：单局达到 20 层解锁
  if (maxFloors >= 20 || achievements.has('cloud_20')) {
    qualified.add('sunset_amber');
  }

  // 赛博霓虹：单局最高连击达到 x5 解锁
  if (maxCombo >= 5 || achievements.has('precision_5')) {
    qualified.add('cyber_neon');
  }

  // 流金白玉：城市总人口达到 10,000 或解锁 4 枚成就解锁
  if (cityPop >= 10_000 || achCount >= 4 || achievements.has('city_tycoon')) {
    qualified.add('gilded_jade');
  }

  return qualified;
}

/**
 * Returns all currently unlocked theme IDs, automatically reconciling
 * existing saved best records, city population, and unlocked achievements.
 */
export function getUnlockedThemeIds(ctx?: ThemeEvalContext): Set<BuildingThemeId> {
  const persisted = readPersistedUnlockedSet();
  const qualified = computeRecordQualifiedThemes(ctx);
  let changed = false;

  for (const id of qualified) {
    if (!persisted.has(id)) {
      persisted.add(id);
      changed = true;
    }
  }
  if (changed) {
    writeUnlockedThemeIdsRaw(Array.from(persisted));
  }
  return persisted;
}

export function getThemeProgress(): {
  unlocked: number;
  total: number;
  ids: Set<BuildingThemeId>;
} {
  const ids = getUnlockedThemeIds();
  return {
    unlocked: ids.size,
    total: BUILDING_THEMES.length,
    ids
  };
}

export function getSelectedThemeId(): BuildingThemeId {
  const raw = readSelectedThemeIdRaw();
  if (raw && VALID_THEME_IDS.has(raw)) {
    const id = raw as BuildingThemeId;
    if (getUnlockedThemeIds().has(id)) {
      return id;
    }
  }
  return 'modern';
}

export function getSelectedTheme(): BuildingThemeDef {
  return getThemeById(getSelectedThemeId());
}

// In-memory 1-round skin trial state (never persisted to permanent storage)
let activeTrialThemeId: BuildingThemeId | null = null;

export function getTrialThemeId(): BuildingThemeId | null {
  if (!activeTrialThemeId) return null;
  if (getUnlockedThemeIds().has(activeTrialThemeId)) {
    activeTrialThemeId = null;
    return null;
  }
  return activeTrialThemeId;
}

export function activateTrialTheme(id: BuildingThemeId): boolean {
  if (!VALID_THEME_IDS.has(id)) return false;
  if (getUnlockedThemeIds().has(id)) return false;
  activeTrialThemeId = id;
  return true;
}

export function clearTrialTheme(): void {
  activeTrialThemeId = null;
}

export function getEffectiveThemeId(): BuildingThemeId {
  return getTrialThemeId() ?? getSelectedThemeId();
}

export function getEffectiveTheme(): BuildingThemeDef {
  return getThemeById(getEffectiveThemeId());
}

export function setSelectedThemeId(id: BuildingThemeId): boolean {
  if (!VALID_THEME_IDS.has(id)) return false;
  if (!getUnlockedThemeIds().has(id)) return false;
  activeTrialThemeId = null;
  writeSelectedThemeIdRaw(id);
  return true;
}

/**
 * Evaluates gameplay/city progress and persists any newly unlocked themes.
 * Returns only themes unlocked for the first time so UI banners never repeat.
 */
export function evaluateThemeUnlocks(ctx: ThemeEvalContext): BuildingThemeDef[] {
  const persisted = readPersistedUnlockedSet();
  const qualified = computeRecordQualifiedThemes(ctx);
  const newlyUnlocked: BuildingThemeDef[] = [];

  for (const theme of BUILDING_THEMES) {
    if (theme.id === 'modern') continue;
    if (qualified.has(theme.id) && !persisted.has(theme.id)) {
      persisted.add(theme.id);
      newlyUnlocked.push(theme);
    }
  }

  if (newlyUnlocked.length > 0) {
    writeUnlockedThemeIdsRaw(Array.from(persisted));
  }
  return newlyUnlocked;
}
