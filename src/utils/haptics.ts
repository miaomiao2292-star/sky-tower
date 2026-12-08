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
    safeVibrate(12);
  },
  perfect(): void {
    safeVibrate([15, 25, 20]);
  },
  miss(): void {
    safeVibrate(60);
  },
  heal(): void {
    safeVibrate([12, 20, 12, 20, 18]);
  }
};
