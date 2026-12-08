import { getWx } from '../platform/wxAdapter.ts';

function vibrateWx(type: 'light' | 'medium'): boolean {
  try {
    const wxApi = getWx();
    if (wxApi && typeof wxApi.vibrateShort === 'function') {
      wxApi.vibrateShort({ type });
      return true;
    }
  } catch {
    // Ignore unsupported vibration calls
  }
  return false;
}

function safeVibrate(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported or blocked vibration calls (e.g. iOS Safari)
  }
}

export const haptics = {
  light(): void {
    if (!vibrateWx('light')) {
      safeVibrate(12);
    }
  },
  perfect(): void {
    if (!vibrateWx('medium')) {
      safeVibrate([15, 25, 20]);
    }
  },
  miss(): void {
    if (!vibrateWx('medium')) {
      safeVibrate(60);
    }
  },
  heal(): void {
    if (!vibrateWx('light')) {
      safeVibrate([12, 20, 12, 20, 18]);
    }
  }
};
