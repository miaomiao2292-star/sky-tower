/**
 * Centralized WeChat Mini Game monetization configuration (Rewarded Video, Interstitial & CustomAd).
 * All 5 rewarded/interstitial ad unit IDs have been verified in the WeChat Mini Game traffic backend.
 */

export type RewardedAdPlacement =
  | 'revive'
  | 'reroll'
  | 'prop_refill'
  | 'skin_trial'
  | 'double_rent';

export type CustomAdPlacement = 'home' | 'result';

export const REWARDED_DEFAULT = 'adunit-d243d892483adbd5';

export const REWARDED_AD_UNITS: Record<RewardedAdPlacement, string> = {
  // 激励-局内复活（30s）
  revive: 'adunit-d243d892483adbd5',
  // 激励-蓝图刷新
  reroll: 'adunit-5b582e8e207f7991',
  // 激励-道具补充（一键稳楼 / 激光瞄准，看视频免费 +2）
  prop_refill: 'adunit-f7e579fb639cec25',
  // 激励-皮肤试玩（免费试用 1 局 + 本局金币收益 +30%）
  skin_trial: 'adunit-3cd3966464a403aa',
  // 激励-结算 3 倍金币领取 / 5×5 城市双倍收租（15s）
  double_rent: 'adunit-3cd3966464a403aa'
};

// 插屏-结算切换
export const INTERSTITIAL_AD_UNIT = 'adunit-37284a925517f510';

/**
 * 原生模板广告（CustomAd）位配置（低打扰底部挂件）。
 * 已填入微信公众平台流量主后台审核通过的真实 `adunit-*` ID；
 * 如需临时关闭某一位置，将其设为空字符串 `''` 即可静默跳过，绝不报错。
 */
export const CUSTOM_AD_UNITS = {
  /** 主页最底部原生模板广告位 ID */
  homeCustomAdId: 'adunit-1f128cfaa4fe2a2f',
  /** 结算弹窗最底部原生模板广告位 ID */
  resultCustomAdId: 'adunit-675c5523e4d03b9d'
} as const;

export const INTERSTITIAL_POLICY = {
  /** Cold start guard window: never show within 60s of app launch */
  coldStartGuardMs: 60_000,
  /** Minimum cooldown between two interstitial impressions: 75s (V2.3 pacing) */
  minIntervalMs: 75_000,
  /** Minimum completed rounds between interstitial impressions */
  roundsPerShow: 2,
  /** Never show on the very first round (both lifetime round 1 & session round 1) */
  skipFirstRound: true,
  /** Skip interstitial if the player already watched a rewarded video this round */
  skipIfWatchedRewarded: true
} as const;
