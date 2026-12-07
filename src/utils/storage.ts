export interface BestRecord {
  bestFloors: number;
  bestPopulation: number;
}

const STORAGE_KEY = 'sky_tower_best_v1';

export function readBestRecord(): BestRecord {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { bestFloors: 0, bestPopulation: 0 };
    const parsed = JSON.parse(raw) as Partial<BestRecord>;
    return {
      bestFloors: typeof parsed.bestFloors === 'number' ? parsed.bestFloors : 0,
      bestPopulation: typeof parsed.bestPopulation === 'number' ? parsed.bestPopulation : 0
    };
  } catch {
    return { bestFloors: 0, bestPopulation: 0 };
  }
}

export function writeBestRecord(record: BestRecord): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}
