/**
 * 读取 .eprj3 文件夹化工程里的行式 JSON 源文件（.epcb2 / .esch2 / .epan2）。
 *
 * 记录格式（实测自 JLCEDA Pro 4.1.126）：
 *   {"type":"LINE","ticket":426,"id":"b5ff..."}||{"layerId":1,"startX":10,...}|
 *   每行一条记录，头部与负载以 `||` 分隔，行尾有一个多余的 `|`。
 *   `type` 决定记录角色，负载是纯 JSON。
 */

/** 把一行源文本拆成 { type, id, ...payload } */
function parseRecordLine(raw) {
  const line = raw.trim();
  if (!line) return null;

  const sep = line.indexOf('||');
  const headText = sep === -1 ? line : line.slice(0, sep);
  const bodyText = sep === -1 ? '' : line.slice(sep + 2);

  let head;
  try {
    head = JSON.parse(headText);
  } catch {
    return null; // 非 JSON 头部：注释或空行，直接忽略
  }

  // 行尾可能带一个多余的 `|`
  const cleaned = bodyText.trim().replace(/\|+$/, '');
  let payload = null;
  if (cleaned) {
    try {
      payload = JSON.parse(cleaned);
    } catch {
      payload = null; // 负载坏了不算致命，交给上层按 type 判断是否需要
    }
  }
  return { ...head, payload };
}

/** 读取整个源文件文本，返回记录数组 */
export function readRecords(text) {
  const out = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const rec = parseRecordLine(raw);
    if (rec) out.push(rec);
  }
  return out;
}

export const RECORD_TYPES = {
  LINE: 'LINE',
  VIA: 'VIA',
  PAD: 'PAD',
  STRING: 'STRING',
  BOARD: 'BOARD',
  POLYLINE: 'POLY',
  POUR: 'POUR',
  FILL: 'FILL',
  REGION: 'REGION',
  PRIMITIVE: 'PRIMITIVE',
  COMPONENT: 'COMPONENT',
  PAD_NET: 'PAD_NET',
  PART: 'PART',
  PIN: 'PIN',
  ATTR: 'ATTR',
  NET: 'NET',
  RULE: 'RULE',
  LAYER: 'LAYER',
  DOCHEAD: 'DOCHEAD',
  META: 'META',
};

/** 嘉立创层号（实测 ELayerCode，数值即文件里的 layerId） */
export const LAYER = {
  TOP: 1,
  BOTTOM: 2,
  TOP_SILK: 3,
  BOTTOM_SILK: 4,
  TOP_SOLDER: 5,
  BOTTOM_SOLDER: 6,
  TOP_PASTE: 7,
  BOTTOM_PASTE: 8,
  TOP_ASSEMBLY: 9,
  BOTTOM_ASSEMBLY: 10,
  OUTLINE: 11,
  MULTI: 12,
  DOCUMENT: 13,
  HOLE: 47,
  BOARD: 1006,
};

/** 兼容旧名 */
export const LAYER_ALIAS = { BOARD_OUTLINE: 11, TOP_SILKSCREEN: 3, BOTTOM_SILKSCREEN: 4 };

export function layerName(id) {
  const hit = Object.entries(LAYER).find(([, v]) => v === id);
  return hit ? hit[0] : String(id);
}
