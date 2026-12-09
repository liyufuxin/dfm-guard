/**
 * 读取 .esch2 原理图页源文件，收敛成「设计来源」模型。
 *
 * 只做三件事：认出哪些是真实器件、位号是什么、网络名有哪些。
 * 目的是给 DFM-N01（原理图先行）提供可判定的输入，不做电气连接推导。
 *
 * 单位：原理图族坐标单位是 0.01 inch（见格式文档 TSchBase），
 * 本模块不做几何换算——规则只用「有没有 / 叫什么」，不用坐标。
 */
import { readRecords } from './epcb2.mjs';

/** 图框 / 标题栏符号：DeviceName 以此开头，或属性里带 Title Block */
const FRAME_NAME = /^Drawing-Symbol/i;
const FRAME_ATTR_KEYS = new Set(['Title Block', 'Border', 'Title Block Position']);

function parseJson(str) {
  if (typeof str !== 'string' || !str) return null;
  try {
    return JSON.parse(str);
  } catch {
    return null;
  }
}

/** 解析一页原理图，返回 { components, nets, wireCount, warnings } */
export function buildSchematicPage(records) {
  const components = new Map(); // id -> { id, designator, deviceName, deviceUuid, isFrame }
  const attrByParent = new Map(); // parentId -> [{key, value}]
  const nets = new Set();
  let wireCount = 0;
  const warnings = [];

  for (const rec of records) {
    const p = rec.payload;
    if (!p) continue;
    switch (rec.type) {
      case 'COMPONENT': {
        const dev = parseJson(p.attrs?.DeviceName);
        components.set(rec.id, {
          id: rec.id,
          partId: p.partId ?? null,
          designator: null,
          deviceName: dev?.name ?? null,
          deviceUuid: dev?.uuid ?? null,
          isFrame: FRAME_NAME.test(dev?.name ?? ''),
        });
        break;
      }
      case 'ATTR': {
        const parentId = p.parentId ?? '';
        if (!attrByParent.has(parentId)) attrByParent.set(parentId, []);
        attrByParent.get(parentId).push({ key: p.key, value: p.value });
        // 网络名挂在导线组的 ATTR 上（key: "NET"），不在 WIRE 载荷里
        if (p.key === 'NET' && p.value) nets.add(String(p.value));
        break;
      }
      case 'WIRE':
        wireCount += 1;
        break;
      default:
        break;
    }
  }

  for (const comp of components.values()) {
    const attrs = attrByParent.get(comp.id) || [];
    for (const a of attrs) {
      if (a.key === 'Designator' && a.value) comp.designator = String(a.value);
      if (FRAME_ATTR_KEYS.has(a.key)) comp.isFrame = true;
    }
  }

  const list = [...components.values()];
  const real = list.filter((c) => !c.isFrame);
  if (list.length && !real.length) {
    warnings.push('原理图页里只有图框/标题栏符号，没有任何真实器件');
  }
  return { components: list, realComponents: real, nets: [...nets], wireCount, warnings };
}

/** 汇总一个工程的所有原理图页 */
export function buildSchematicModel(pages) {
  const all = [];
  const nets = new Set();
  let wireCount = 0;
  const warnings = [];
  for (const page of pages) {
    all.push(...page.realComponents);
    for (const n of page.nets) nets.add(n);
    wireCount += page.wireCount;
    warnings.push(...page.warnings);
  }
  const designators = all.map((c) => c.designator).filter(Boolean);
  const dup = designators.filter((d, i) => designators.indexOf(d) !== i);
  if (dup.length) warnings.push(`原理图位号重复：${[...new Set(dup)].join(', ')}`);
  return {
    pageCount: pages.length,
    components: all,
    designators,
    nets: [...nets],
    wireCount,
    warnings,
  };
}

export { readRecords };
