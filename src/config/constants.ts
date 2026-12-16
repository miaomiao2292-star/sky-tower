// 2x Retina logical resolution (900 x 1600) for razor-sharp mobile & desktop rendering
export const GAME_WIDTH = 900;
export const GAME_HEIGHT = 1600;
export const BASE_X = GAME_WIDTH / 2; // 450
export const GROUND_Y = 1440;

// Architectural block dimensions
export const BLOCK_WIDTH = 272;
export const BLOCK_HEIGHT = 136;
export const LOBBY_WIDTH = 272;
export const LOBBY_HEIGHT = 152;
export const PLINTH_HEIGHT = 36;

// Crane & pendulum constants
export const CABLE_LENGTH = 344;
export const HOOK_HEIGHT = 68;
export const SLING_LENGTH = 52;
export const PIVOT_OFFSET_Y = -24;

export const BASE_SWING_OMEGA = 1.65;
export const WARMUP_FLOORS = 3; // Only floors 0..2 stay friendly warm-up
export const OMEGA_PER_FLOOR = 0.072; // Steep climb from 4th floor onward (15F ~= old 25F+)
export const MAX_SWING_OMEGA = 3.45;

export const BASE_SWING_AMP = 0.4;
export const AMP_PER_FLOOR = 0.012;
export const MAX_SWING_AMP = 0.72;

// Drop & accuracy tuning (V2.2 snappy arcade pace + tighter overhang)
export const DROP_GRAVITY = 4160; // +30% faster, punchy freefall
export const PERFECT_TOLERANCE = 22; // ~8.1% of BLOCK_WIDTH (skillful yet fair combo window)
export const CLOSE_CALL_MIN_RATIO = 0.31;
export const NORMAL_MAX_RATIO = 0.42; // Tightened base overhang (scales down to 0.33 at high altitude)
export const MIN_NORMAL_MAX_RATIO = 0.33;
export const GRAZE_MAX_RATIO = 0.92;
export const FEVER_COMBO_THRESHOLD = 3;
export const PERFECT_SHIELD_COMBO = 7; // Tightened from 5 -> 7 consecutive PERFECTs
export const HIT_STOP_DURATION = 0.035; // 35ms crisp impact hitstop
export const SKY_LOBBY_INTERVAL = 5;
export const WIND_MIN_FLOOR = 8; // Endless gusts start early at 8F
export const WIND_STRONG_MIN_FLOOR = 15; // Strong gusts kick in at 15F+
export const WIND_ACCEL_LIGHT = 175;
export const WIND_ACCEL = 265; // Strong high-altitude crosswind (~15% width drift at 4160 gravity)
export const WIND_DURATION_DROPS = 2;

// Golden Crit Block (high-risk narrow gold block with 2.5x population reward)
export const GOLDEN_CRIT_WIDTH_SCALE = 0.86; // 14% narrower
export const GOLDEN_CRIT_POP_MULT = 2.5;
export const FINAL_SPRINT_FLOORS = 3; // Final 3 floors topping-out sprint
export const FINAL_SPRINT_SPEED_MULT = 1.1;

export interface LandmarkMilestone {
  floor: number;
  meters: number;
  title: string;
}

export const LANDMARK_MILESTONES: readonly LandmarkMilestone[] = [
  { floor: 15, meters: 60, title: '城市地标' },
  { floor: 30, meters: 120, title: '穿过云海' },
  { floor: 50, meters: 200, title: '平流层' },
  { floor: 80, meters: 320, title: '铁塔之巅' },
  { floor: 100, meters: 400, title: '太空空间站' }
];

export const MAX_LIVES = 3;
export const RELOAD_DELAY = 0.22; // ~31% shorter dead time
export const RELOAD_DELAY_COMBO = 0.16; // Faster arcade rhythm during combo >= 2
export const RELOAD_DELAY_FEVER = 0.13; // Blistering rhythm in FEVER
export const MISS_SETTLE_DELAY = 0.5;
export const GAMEOVER_DELAY = 0.6;

// Tower sway tuning (V2.2 true physical high-amplitude sway)
export const SWAY_FREQ = 1.56;
export const SWAY_FREQ_INSTABILITY_BOOST = 0.28;
export const MAX_SWAY_PX = 168; // +50% real horizontal tower sway
export const DANGER_SWAY_THRESHOLD = 0.7;
export const HIGH_ALT_SWAY_MIN_FLOOR = 10; // 10F+ permanent high-altitude wind sway baseline
export const MIN_INSTABILITY = 0.08;
export const INITIAL_INSTABILITY = 0.14;
export const MAX_INSTABILITY = 1.0;

// Camera tracking
export const TARGET_TOP_SCREEN_Y = 1072; // ~lower 1/3 of 1600px height
export const CAMERA_LERP_SPEED = 5.5;
export const MAX_CAMERA_X_OFFSET = 144;

export interface FacadeTheme {
  id: number;
  name: string;
  glassTop: string;
  glassMid: string;
  glassBottom: string;
  mullionMain: string;
  mullionHighlight: string;
  mullionShadow: string;
  warmGlow: string;
  slabTop: string;
  slabBody: string;
  slabShadow: string;
  accentRim: string;
}

export const FACADE_THEMES: readonly FacadeTheme[] = [
  {
    id: 0,
    name: 'Sapphire Blue',
    glassTop: '#183d6b',
    glassMid: '#245d96',
    glassBottom: '#133154',
    mullionMain: '#7d92a8',
    mullionHighlight: '#c4d5e6',
    mullionShadow: '#233242',
    warmGlow: 'rgba(255, 212, 138, 0.72)',
    slabTop: '#a6b6c6',
    slabBody: '#556373',
    slabShadow: '#252d37',
    accentRim: '#d9e6f2'
  },
  {
    id: 1,
    name: 'Teal Steel',
    glassTop: '#164654',
    glassMid: '#236e7f',
    glassBottom: '#103540',
    mullionMain: '#8499a3',
    mullionHighlight: '#cbe0e8',
    mullionShadow: '#1f333a',
    warmGlow: 'rgba(255, 224, 155, 0.7)',
    slabTop: '#aebfc7',
    slabBody: '#52656e',
    slabShadow: '#212c32',
    accentRim: '#d7edf2'
  },
  {
    id: 2,
    name: 'Champagne Gold',
    glassTop: '#4c3e2b',
    glassMid: '#7d6646',
    glassBottom: '#392e20',
    mullionMain: '#b8a586',
    mullionHighlight: '#f0dfc0',
    mullionShadow: '#3a2f21',
    warmGlow: 'rgba(255, 232, 178, 0.78)',
    slabTop: '#d4c3a5',
    slabBody: '#75664f',
    slabShadow: '#32291e',
    accentRim: '#f6ebd7'
  },
  {
    id: 3,
    name: 'Obsidian Chrome',
    glassTop: '#1e2533',
    glassMid: '#313d54',
    glassBottom: '#151b26',
    mullionMain: '#8c97ab',
    mullionHighlight: '#d2dcf0',
    mullionShadow: '#1e2430',
    warmGlow: 'rgba(255, 206, 130, 0.74)',
    slabTop: '#adb6c4',
    slabBody: '#4d5563',
    slabShadow: '#1c2029',
    accentRim: '#dfe6f2'
  },
  {
    id: 4,
    name: 'Sky Azure',
    glassTop: '#24588a',
    glassMid: '#3f83bd',
    glassBottom: '#1c4770',
    mullionMain: '#9cb3c9',
    mullionHighlight: '#e3f0fc',
    mullionShadow: '#2b4054',
    warmGlow: 'rgba(255, 228, 168, 0.68)',
    slabTop: '#c2d1df',
    slabBody: '#637587',
    slabShadow: '#2b3642',
    accentRim: '#edf6ff'
  }
];

export interface SkyAltitudeStop {
  altitude: number;
  topColor: string;
  midColor: string;
  bottomColor: string;
  horizonGlow: string;
  starAlpha: number;
  sunAlpha: number;
  cityFogAlpha: number;
}

export const SKY_ALTITUDE_STOPS: readonly SkyAltitudeStop[] = [
  {
    altitude: 0,
    topColor: '#1d66b3',
    midColor: '#569fd9',
    bottomColor: '#b7dff5',
    horizonGlow: '#d9effa',
    starAlpha: 0,
    sunAlpha: 1,
    cityFogAlpha: 0.34
  },
  {
    altitude: 1100,
    topColor: '#165299',
    midColor: '#4890cf',
    bottomColor: '#a8d5f2',
    horizonGlow: '#cde8f7',
    starAlpha: 0,
    sunAlpha: 0.9,
    cityFogAlpha: 0.25
  },
  {
    altitude: 2600,
    topColor: '#162757',
    midColor: '#4a4f8a',
    bottomColor: '#e88b5a',
    horizonGlow: '#f5b378',
    starAlpha: 0.18,
    sunAlpha: 0.45,
    cityFogAlpha: 0.1
  },
  {
    altitude: 4200,
    topColor: '#0b122b',
    midColor: '#182b59',
    bottomColor: '#3a4b7d',
    horizonGlow: '#6c6894',
    starAlpha: 0.65,
    sunAlpha: 0.1,
    cityFogAlpha: 0
  },
  {
    altitude: 6000,
    topColor: '#040712',
    midColor: '#081024',
    bottomColor: '#102045',
    horizonGlow: '#203b73',
    starAlpha: 1.0,
    sunAlpha: 0,
    cityFogAlpha: 0
  }
];
