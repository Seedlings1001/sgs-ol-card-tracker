import { RANKS, SUITS, normalizeCardName } from './ledger.mjs';

// Card-face inventories. Each row follows A through K, with EX cards listed separately.
const standardSuits = {
  '♠': '决斗/闪电 雌雄双股剑/八卦阵 过河拆桥/顺手牵羊 过河拆桥/顺手牵羊 青龙偃月刀/绝影 乐不思蜀/青釭剑 杀/南蛮入侵 杀/杀 杀/杀 杀/杀 顺手牵羊/无懈可击 过河拆桥/丈八蛇矛 南蛮入侵/大宛',
  '♥': '桃园结义/万箭齐发 闪/闪 桃/五谷丰登 桃/五谷丰登 麒麟弓/赤兔 桃/乐不思蜀 桃/无中生有 桃/无中生有 桃/无中生有 杀/杀 杀/无中生有 桃/过河拆桥 闪/爪黄飞电',
  '♣': '决斗/诸葛连弩 杀/八卦阵 杀/过河拆桥 杀/过河拆桥 杀/的卢 杀/乐不思蜀 杀/南蛮入侵 杀/杀 杀/杀 杀/杀 杀/杀 借刀杀人/无懈可击 借刀杀人/无懈可击',
  '♦': '诸葛连弩/决斗 闪/闪 闪/顺手牵羊 闪/顺手牵羊 闪/贯石斧 杀/闪 杀/闪 杀/闪 杀/闪 杀/闪 闪/闪 桃/方天画戟 杀/紫骍'
};

const militarySuits = {
  '♠': '古锭刀 藤甲 酒 雷杀 雷杀 雷杀 雷杀 雷杀 酒 兵粮寸断 铁索连环 铁索连环 无懈可击',
  '♥': '无懈可击 火攻 火攻 火杀 桃 桃 火杀 闪 闪 火杀 闪 闪 无懈可击',
  '♣': '白银狮子 藤甲 酒 兵粮寸断 雷杀 雷杀 雷杀 雷杀 酒 铁索连环 铁索连环 铁索连环 铁索连环',
  '♦': '朱雀羽扇 桃 桃 火杀 火杀 闪 闪 闪 酒 闪 闪 火攻 骅骝'
};

const nationalStandardSuits = {
  '♠': '决斗/闪电 八卦阵/雌雄双股剑/寒冰剑 顺手牵羊/过河拆桥 顺手牵羊/过河拆桥 绝影/杀 青釭剑/雷杀 杀/雷杀 杀/杀 酒/杀 杀/兵粮寸断 杀/无懈可击 铁索连环/丈八蛇矛 南蛮入侵/大宛',
  '♥': '桃园结义/万箭齐发 闪/火攻 五谷丰登/火攻 火杀/桃 赤兔/麒麟弓 乐不思蜀/桃 无中生有/桃 无中生有/桃 远交近攻/桃 杀/桃 以逸待劳/闪 杀/桃/过河拆桥 闪/爪黄飞电',
  '♣': '决斗/白银狮子 藤甲/杀/仁王盾 杀/知己知彼 杀/知己知彼 杀/的卢 乐不思蜀/雷杀 南蛮入侵/雷杀 杀/雷杀 酒/杀 兵粮寸断/杀 杀/杀 铁索连环/借刀杀人 铁索连环/无懈可击·国',
  '♦': '诸葛连弩/朱雀羽扇 桃/闪 顺手牵羊/闪 以逸待劳/火杀 贯石斧/火杀 吴六剑/闪 闪/闪 闪/闪 酒/闪 杀/闪 杀/闪 杀/三尖两刃刀/无懈可击·国 紫骍/闪'
};

const nationalYingbianSuits = {
  '♠': '决斗/闪电 八卦阵/雌雄双股剑/太公阴符 水淹七军/逐近弃远 水淹七军/过河拆桥 绝影/杀 青釭剑/冰杀 杀/冰杀 冰杀/冰杀 酒/杀 杀/兵粮寸断 杀/无懈可击 铁索连环/丈八蛇矛 南蛮入侵/乌铁锁链',
  '♥': '桃园结义/万箭齐发 闪/出其不意 五谷丰登/出其不意 火杀/桃 赤兔/麒麟弓 乐不思蜀/桃 洞烛先机/桃 洞烛先机/桃 远交近攻/桃 杀/桃 以逸待劳/闪 杀/桃/过河拆桥 闪/爪黄飞电',
  '♣': '决斗/护心镜 藤甲/杀/仁王盾 杀/知己知彼 杀/知己知彼 杀/铜雀 乐不思蜀/雷杀 南蛮入侵/雷杀 杀/雷杀 酒/杀 兵粮寸断/杀 杀/杀 铁索连环/逐近弃远 铁索连环/无懈可击·国',
  '♦': '诸葛连弩/五行鹤翎扇 桃/闪 顺手牵羊/闪 以逸待劳/火杀 贯石斧/火杀 吴六剑/闪 闪/闪 闪/闪 酒/闪 杀/闪 杀/闪 杀/三尖两刃刀/无懈可击·国 紫骍/闪'
};

const nationalEquipmentSuits = {
  '♠': '挟天子以令诸侯 明光铠 火烧连营 杀 青龙偃月刀 酒 杀 杀 雷杀 雷杀 雷杀 勠力同心 无懈可击',
  '♥': '联军盛宴 调虎离山 惊帆 闪 闪 闪 闪 桃 桃 杀 杀 火烧连营 水淹七军',
  '♣': '玉玺 护心镜 敕令 杀 雷杀 杀 杀 杀 酒 勠力同心 火烧连营 水淹七军 无懈可击·国',
  '♦': '挟天子以令诸侯 桃 桃 挟天子以令诸侯 木牛流马 闪 闪 火杀 火杀 调虎离山 无懈可击·国 方天画戟 闪'
};

function listCards(suits) {
  return SUITS.flatMap(suit => suits[suit].split(' ').flatMap((names, index) => (
    names.split('/').map(name => ({ name, face: suit + RANKS[index], amount: 1 }))
  )));
}

const standard = [...listCards(standardSuits),
  { name: '寒冰剑', face: '♠2', amount: 1 },
  { name: '闪电', face: '♥Q', amount: 1 },
  { name: '仁王盾', face: '♣2', amount: 1 },
  { name: '无懈可击', face: '♦Q', amount: 1 }
];
const military = [...standard, ...listCards(militarySuits)];
const nationalStandard = listCards(nationalStandardSuits);

export const PRESETS = {
  military: { label: '军争 · 160 张', cards: military },
  treasure: { label: '军争 + 木牛流马 · 161 张', cards: [...military, { name: '木牛流马', face: '♦5', amount: 1 }] },
  standard: { label: '标准 · 108 张', cards: standard },
  nationalYingbian: { label: 'OL 国战应变 · 108 张', cards: listCards(nationalYingbianSuits) },
  nationalStandard: { label: '国战经典参考 · 108 张', cards: nationalStandard },
  nationalEquipment: { label: '国战势备参考 · 160 张', cards: [...nationalStandard, ...listCards(nationalEquipmentSuits)] }
};
export const DEFAULT_PRESET = 'military';
export const SETTINGS_KEY = 'ol-deck-settings';

const ATLAS_MODES = ['', '身份', '国战', '欢乐', '统率', '1V1', '4V4', '山河图'];
const ATLAS_RULES = ['', '应变', '军争', '标准', '排位', '五人身份'];

export function parseAtlas(record) {
  const { mode, rule, text } = record ?? {};
  if (!Number.isInteger(mode) || !ATLAS_MODES[mode]
      || !Number.isInteger(rule) || !Object.hasOwn(ATLAS_RULES, rule)) {
    throw new Error('无法识别图鉴当前的玩法或分页。');
  }
  const cards = parseCustom(text);
  const total = cards.reduce((count, card) => count + card.amount, 0);
  const title = [ATLAS_MODES[mode], ATLAS_RULES[rule]].filter(Boolean).join(' · ');
  return { id: `atlas:${mode}-${rule}`, label: `${title} · ${total} 张`, cards };
}

export function parseCustom(text) {
  if (typeof text !== 'string' || text.length > 14000) throw new Error('牌表内容过长。');
  const cards = [];
  let count = 0;
  for (const [index, line] of text.normalize('NFKC').split(/\r?\n/u).entries()) {
    if (!line.trim()) continue;
    const match = line.trim().match(/^([\p{Script=Han}A-Za-z0-9·+()—-]{1,24})[\s,]+([♠♥♣♦])\s*(10|[2-9AJQK])(?:[\s,]+([1-9][0-9]?))?$/iu);
    if (!match) throw new Error(`第 ${index + 1} 行格式应为「牌名, ♠8, 张数」。`);
    const [, name, suit, rank, amount = '1'] = match;
    count += Number(amount);
    cards.push({ name: normalizeCardName(name), face: suit + rank.toUpperCase(), amount: Number(amount) });
  }
  if (count < 1 || count > 600) throw new Error('牌表总数须为 1 到 600 张。');
  return cards;
}

export function formatCustom(cards) {
  const faces = new Map();
  for (const { name, face, amount } of cards) {
    const key = `${name}, ${face}`;
    faces.set(key, (faces.get(key) ?? 0) + amount);
  }
  return [...faces].map(([key, amount]) => `${key}, ${amount}`).join('\n');
}

export function estimate(cards, observed = {}) {
  const rows = new Map();
  let total = 0;
  let unlisted = 0;
  let seen = 0;
  let ambiguous = 0;
  for (const { name, face, amount } of cards) {
    if (!rows.has(name)) rows.set(name, { name, total: 0, seen: 0, faces: {} });
    const row = rows.get(name);
    row.faces[face] = (row.faces[face] ?? 0) + amount;
    row.total += amount;
    total += amount;
  }

  for (const card of Object.values(observed)) {
    if (card.ambiguous) {
      ambiguous += 1;
      continue;
    }
    const face = card.suit + card.rank;
    let row = rows.get(card.name);
    // The OL log can omit the suffix on the national version. Use the selected deck's printed face.
    if (card.name === '无懈可击' && !Object.hasOwn(row?.faces ?? {}, face)) {
      row = rows.get('无懈可击·国');
    }
    if (!row?.faces[face]) {
      unlisted += 1;
      continue;
    }
    row.faces[face] -= 1;
    row.seen += 1;
    seen += 1;
  }
  return { rows, total, seen, remaining: total - seen, unlisted, ambiguous };
}
