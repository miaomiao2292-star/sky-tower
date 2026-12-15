/**
 * Centralized WeChat Mini Game monetization configuration (Rewarded Video & Interstitial).
 * All ad unit IDs have been verified in the WeChat Mini Game traffic monetization backend.
 */

export type RewardedAdPlacement =
  | 'revive'
  | 'reroll'
  | 'prop_refill'
  | 'skin_trial'
  | 'double_rent';

export const REWARDED_DEFAULT = 'adunit-d243d892483adbd5';

export const REWARDED_AD_UNITS: Record<RewardedAdPlacement, string> = {
  // 激励-局内复活
  revive: 'adunit-d243d892483adbd5',
  // 激励-蓝图刷新
  reroll: 'adunit-5b582e8e207f7991',
  // 激励-道具补充（一键稳楼 / 激光瞄准）
  prop_refill: 'adunit-f7e579fb639cec25',
  // 激励-皮肤试玩与收租
  skin_trial: 'adunit-3cd3966464a403aa',
  // 激励-皮肤试玩与收租（5×5 城市双倍收租）
  double_rent: 'adunit-3cd3966464a403aa'
};

// 插屏-结算切换
export const INTERSTITIAL_AD_UNIT = 'adunit-37284a925517f510';

export const INTERSTITIAL_POLICY = {
  /** Cold start guard window: never show within 60s of app launch */
  coldStartGuardMs: 60_000,
  /** Minimum cooldown between two interstitial impressions: 120s */
  minIntervalMs: 120_000,
  /** Minimum completed rounds between interstitial impressions */
  roundsPerShow: 2,
  /** Never show on the very first round of a session */
  skipFirstRound: true,
  /** Skip interstitial if the player already watched a rewarded video this round */
  skipIfWatchedRewarded: true
} as const;
