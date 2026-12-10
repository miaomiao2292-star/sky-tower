import { MAX_LIVES, NORMAL_MAX_RATIO } from '../config/constants.ts';
import { readDailyChallengeRaw, writeDailyChallengeRaw } from '../utils/storage.ts';

export type DailyModifierId = 'gale_day' | 'speed_build' | 'precision_master' | 'one_life';

export interface DailyChallengeModifiers {
  alwaysWind: boolean;
  swingSpeedMult: number;
  cableOscAmp: number;
  normalMaxRatio: number;
  perfectToleranceMult: number;
  initialLives: number;
  disableBonusHeal: boolean;
}

export interface DailyChallengeTemplate {
  id: DailyModifierId;
  name: string;
  targetFloors: number;
  desc: string;
  shortDesc: string;
  accentColor: number;
  accentHex: string;
  modifiers: DailyChallengeModifiers;
}

export interface DailyChallengeDef extends DailyChallengeTemplate {
  dateKey: string;
  shortBadge: string;
}

export interface DailyChallengeProgress {
  completedDates: string[];
  totalCompletedDays: number;
  currentStreak: number;
  bestStreak: number;
  lastCompletedDate: string | null;
}

export const DAILY_CHALLENGE_TEMPLATES: readonly DailyChallengeTemplate[] = [
  {
    id: 'gale_day',
    name: '狂风之日',
    targetFloors: 18,
    desc: '全程高空侧风不断，提前预判风向稳步封顶',
    shortDesc: '全程 100% 高空侧风',
    accentColor: 0x5ce6ff,
    accentHex: '#7ef0ff',
    modifiers: {
      alwaysWind: true,
      swingSpeedMult: 1.0,
      cableOscAmp: 0,
      normalMaxRatio: NORMAL_MAX_RATIO,
      perfectToleranceMult: 1.0,
      initialLives: MAX_LIVES,
      disableBonusHeal: false
    }
  },
  {
    id: 'speed_build',
    name: '极速施工',
    targetFloors: 20,
    desc: '单摆加速 25% 且绳长动态变化，节奏紧凑刺激',
    shortDesc: '摆速 +25% · 绳长变频',
    accentColor: 0xffa84c,
    accentHex: '#ffbe70',
    modifiers: {
      alwaysWind: false,
      swingSpeedMult: 1.25,
      cableOscAmp: 40,
      normalMaxRatio: NORMAL_MAX_RATIO,
      perfectToleranceMult: 1.0,
      initialLives: MAX_LIVES,
      disableBonusHeal: false
    }
  },
  {
    id: 'precision_master',
    name: '精准大师',
    targetFloors: 15,
    desc: '边缘容错收紧至 32%，但 PERFECT 判定微宽鼓励连击',
    shortDesc: '容错 32% · PERFECT 加宽',
    accentColor: 0xffe066,
    accentHex: '#ffea8a',
    modifiers: {
      alwaysWind: false,
      swingSpeedMult: 1.0,
      cableOscAmp: 0,
      normalMaxRatio: 0.32,
      perfectToleranceMult: 1.22,
      initialLives: MAX_LIVES,
      disableBonusHeal: false
    }
  },
  {
    id: 'one_life',
    name: '单命绝境',
    targetFloors: 12,
    desc: '仅 1 颗红心且无彩蛋回血，凭 5 连击护盾绝处逢生',
    shortDesc: '1 颗红心 · 保留连击护盾',
    accentColor: 0xff6b82,
    accentHex: '#ff8a9c',
    modifiers: {
      alwaysWind: false,
      swingSpeedMult: 1.0,
      cableOscAmp: 0,
      normalMaxRatio: NORMAL_MAX_RATIO,
      perfectToleranceMult: 1.0,
      initialLives: 1,
      disableBonusHeal: true
    }
  }
];

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function formatLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function dateKeyToEpochDay(dateKey: string): number {
  const match = DATE_KEY_RE.exec(dateKey);
  if (!match) return 0;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

/**
 * Deterministic daily challenge selection from local YYYY-MM-DD date key.
 * Rotates evenly across all 4 signature rules by calendar day index.
 */
export function getDailyChallengeForDate(dateOrKey: Date | string = new Date()): DailyChallengeDef {
  const dateKey = typeof dateOrKey === 'string' ? dateOrKey : formatLocalDateKey(dateOrKey);
  const epochDay = dateKeyToEpochDay(dateKey);
  const idx = ((epochDay % DAILY_CHALLENGE_TEMPLATES.length) + DAILY_CHALLENGE_TEMPLATES.length) %
    DAILY_CHALLENGE_TEMPLATES.length;
  const tpl = DAILY_CHALLENGE_TEMPLATES[idx];
  return {
    ...tpl,
    modifiers: { ...tpl.modifiers },
    dateKey,
    shortBadge: `${tpl.name} · ${tpl.targetFloors}F`
  };
}

export function readDailyChallengeProgress(): DailyChallengeProgress {
  const empty: DailyChallengeProgress = {
    completedDates: [],
    totalCompletedDays: 0,
    currentStreak: 0,
    bestStreak: 0,
    lastCompletedDate: null
  };
  try {
    const raw = readDailyChallengeRaw();
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<DailyChallengeProgress>;
    const dates = Array.isArray(parsed.completedDates)
      ? Array.from(
          new Set(
            parsed.completedDates.filter(
              (d): d is string => typeof d === 'string' && DATE_KEY_RE.test(d)
            )
          )
        ).sort()
      : [];
    const lastCompletedDate =
      typeof parsed.lastCompletedDate === 'string' && DATE_KEY_RE.test(parsed.lastCompletedDate)
        ? parsed.lastCompletedDate
        : dates.length > 0
        ? dates[dates.length - 1]
        : null;
    const totalCompletedDays =
      typeof parsed.totalCompletedDays === 'number' && parsed.totalCompletedDays >= dates.length
        ? Math.floor(parsed.totalCompletedDays)
        : dates.length;
    const currentStreak =
      typeof parsed.currentStreak === 'number' && parsed.currentStreak >= 0
        ? Math.floor(parsed.currentStreak)
        : 0;
    const bestStreak =
      typeof parsed.bestStreak === 'number' && parsed.bestStreak >= currentStreak
        ? Math.floor(parsed.bestStreak)
        : currentStreak;
    return {
      completedDates: dates,
      totalCompletedDays,
      currentStreak,
      bestStreak,
      lastCompletedDate
    };
  } catch {
    return empty;
  }
}

export function isDailyChallengeCompleted(dateOrKey: Date | string = new Date()): boolean {
  const dateKey = typeof dateOrKey === 'string' ? dateOrKey : formatLocalDateKey(dateOrKey);
  return readDailyChallengeProgress().completedDates.includes(dateKey);
}

export function recordDailyChallengeCompletion(
  dateOrKey: Date | string = new Date()
): { alreadyCompleted: boolean; progress: DailyChallengeProgress } {
  const dateKey = typeof dateOrKey === 'string' ? dateOrKey : formatLocalDateKey(dateOrKey);
  const current = readDailyChallengeProgress();
  if (current.completedDates.includes(dateKey)) {
    return { alreadyCompleted: true, progress: current };
  }

  const nextDates = [...current.completedDates, dateKey].sort();
  let nextStreak = 1;
  if (current.lastCompletedDate) {
    const diff = dateKeyToEpochDay(dateKey) - dateKeyToEpochDay(current.lastCompletedDate);
    if (diff === 1) {
      nextStreak = current.currentStreak + 1;
    } else if (diff === 0) {
      nextStreak = Math.max(1, current.currentStreak);
    }
  }

  const next: DailyChallengeProgress = {
    completedDates: nextDates,
    totalCompletedDays: current.totalCompletedDays + 1,
    currentStreak: nextStreak,
    bestStreak: Math.max(current.bestStreak, nextStreak),
    lastCompletedDate:
      current.lastCompletedDate &&
      dateKeyToEpochDay(current.lastCompletedDate) > dateKeyToEpochDay(dateKey)
        ? current.lastCompletedDate
        : dateKey
  };

  writeDailyChallengeRaw(JSON.stringify(next));
  return { alreadyCompleted: false, progress: next };
}
