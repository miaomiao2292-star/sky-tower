export type QuoteCategory =
  | 'perfect'
  | 'normal'
  | 'close_call'
  | 'danger_sway'
  | 'golden_crit'
  | 'high_altitude'
  | 'shield_block'
  | 'jack_straighten'
  | 'slim_tower';

export interface ResidentQuoteContext {
  event: 'perfect' | 'normal' | 'close_call' | 'shield_block' | 'jack_straighten';
  floorsBuilt: number;
  isFever?: boolean;
  isSlimTower?: boolean;
  highDangerSway?: boolean;
  isGoldenCrit?: boolean;
  lastQuote?: string;
}

export interface ResidentQuoteResult {
  text: string;
  category: QuoteCategory;
  borderColor: number;
  textColor: string;
}

export const RESIDENT_QUOTES: Record<QuoteCategory, readonly string[]> = {
  perfect: [
    '精装拎包入住！',
    '这开发商能处！',
    '连Wi-Fi都满格了',
    '物业费我交双倍！',
    '强迫症极度舒适',
    '五星好评安排！'
  ],
  normal: [
    '楼是斜的，采光好啊',
    '阳台能摸到隔壁了',
    '歪一点更有艺术感',
    '这坡度刚好扫地',
    '装修师傅陷入沉思',
    '买房送微斜景观'
  ],
  close_call: [
    '救命！退房！退钱！',
    '火锅汤全晃洒了！',
    '扶我一把，腿软了！',
    '心跳直接拉满！',
    '差点搬进平流层！'
  ],
  danger_sway: [
    '救命！楼晃成海盗船了！',
    '茶杯滑到客厅另一头了！',
    '再晃我就要晕楼了！',
    '快打完美稳住大楼！！',
    '吊灯荡得比秋千还高！'
  ],
  golden_crit: [
    '黄金豪宅！房价暴涨！',
    '金光闪闪，暴击入驻！',
    '土豪业主连夜抢房！'
  ],
  high_altitude: [
    '外卖爬楼要加钱吗？',
    '开窗就能摸到云',
    '氧气瓶已就位！',
    '飞鸟都在我脚下飞',
    '电梯坐了半小时'
  ],
  shield_block: [
    '神仙物业救我狗命！',
    '护盾真香！安全感拉满',
    '差点以为要搬家了'
  ],
  jack_straighten: [
    '硬生生压直了？！',
    '物理引擎连夜加班',
    '这波基建真硬核！'
  ],
  slim_tower: [
    '这公摊面积有点狠',
    '瘦身楼四面都采光',
    '房价翻倍床变窄了'
  ]
};

const CATEGORY_STYLE: Record<QuoteCategory, { borderColor: number; textColor: string }> = {
  perfect: { borderColor: 0xffe066, textColor: '#fff4c2' },
  normal: { borderColor: 0x8cc8ff, textColor: '#e6f4ff' },
  close_call: { borderColor: 0xff7b54, textColor: '#ffe0d4' },
  danger_sway: { borderColor: 0xff4c66, textColor: '#ffd4db' },
  golden_crit: { borderColor: 0xffd84d, textColor: '#fff5b8' },
  high_altitude: { borderColor: 0x7ef0ff, textColor: '#d9fbff' },
  shield_block: { borderColor: 0x62f2ff, textColor: '#d4fcff' },
  jack_straighten: { borderColor: 0x62f2ff, textColor: '#d4fcff' },
  slim_tower: { borderColor: 0xffc857, textColor: '#fff0c4' }
};

function pickFromPool(
  pool: readonly string[],
  lastQuote: string | undefined,
  rng: () => number
): string {
  if (pool.length === 0) return '';
  if (pool.length === 1) return pool[0];
  const filtered = lastQuote ? pool.filter((q) => q !== lastQuote) : pool;
  const src = filtered.length > 0 ? filtered : pool;
  const idx = Math.min(src.length - 1, Math.floor(rng() * src.length));
  return src[idx];
}

/**
 * Selects a snarky resident chat quote based on gameplay event and altitude.
 * Mandatory 100% triggers: close_call, shield_block, jack_straighten.
 * Standard landings trigger with ~65% probability to stay crisp and uncluttered.
 */
export function pickResidentQuote(
  ctx: ResidentQuoteContext,
  rng: () => number = Math.random
): ResidentQuoteResult | null {
  const isMandatory =
    ctx.event === 'close_call' ||
    ctx.event === 'shield_block' ||
    ctx.event === 'jack_straighten' ||
    Boolean(ctx.isGoldenCrit);

  const triggerChance = ctx.highDangerSway ? 0.92 : 0.65;
  if (!isMandatory && rng() > triggerChance) {
    return null;
  }

  let category: QuoteCategory;
  if (ctx.isGoldenCrit) {
    category = 'golden_crit';
  } else if (ctx.event === 'close_call') {
    category = 'close_call';
  } else if (ctx.event === 'shield_block') {
    category = 'shield_block';
  } else if (ctx.event === 'jack_straighten') {
    category = 'jack_straighten';
  } else if (ctx.highDangerSway && rng() < 0.72) {
    category = 'danger_sway';
  } else {
    // Interleave 30F+ high-altitude or slim-tower jokes for variety
    const variantRoll = rng();
    if (ctx.floorsBuilt >= 30 && variantRoll < 0.34) {
      category = 'high_altitude';
    } else if (ctx.isSlimTower && variantRoll >= 0.34 && variantRoll < 0.56) {
      category = 'slim_tower';
    } else {
      category = ctx.event === 'perfect' ? 'perfect' : 'normal';
    }
  }

  const text = pickFromPool(RESIDENT_QUOTES[category], ctx.lastQuote, rng);
  const style = CATEGORY_STYLE[category];
  return {
    text,
    category,
    borderColor: style.borderColor,
    textColor: style.textColor
  };
}
