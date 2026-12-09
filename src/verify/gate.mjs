/**
 * 强制闸门：把「AI 的自我声明」和「外部信号」摆在一起，决定能不能签字。
 *
 * 决策只有四种，不存在"大概通过"：
 *   SIGNED            全部声明被外部信号确认
 *   SIGNED_WITH_GAPS  有不可外部化的声明，但用户显式允许（--allow-unverified）
 *   NOT_SIGNED        有不可外部化的声明且未允许 —— 不确定就不签
 *   REFUSED           有声明与外部信号不一致 —— 拒绝签署，要求解释
 */
import { readFileSync } from 'node:fs';
import { loadBoard } from '../reader/project.mjs';
import { runRules, DEFAULT_PROFILE, makeProfile, maskBridgeMin } from '../rules/index.mjs';
import { externalFacts, tempRiseC } from './facts.mjs';
import { evaluateClaim } from './claims.mjs';

export const VERIFY_SCHEMA_VERSION = '1.0';

/** 会被写进基线快照的锁定项（变更比对只看这些） */
const LOCK_KEYS = [
  'min_track_width',
  'min_via_hole',
  'min_via_annulus',
  'min_pad_gap',
  'min_silk_to_pad',
  'min_copper_to_edge',
];

function readJson(p) {
  try {
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch (e) {
    const err = new Error(`无法读取 ${p}：${e.message}`);
    err.code = 'CLAIM_FILE';
    throw err;
  }
}

/** 生成基线快照（供「锁定项有没有被悄悄挪动」比对） */
export function buildBaseline(project, { copperOz = 1, solderMask = 'green' } = {}) {
  const loaded = loadBoard(project);
  const facts = externalFacts(loaded.model, { copperOz });
  const locked = {};
  for (const k of LOCK_KEYS) {
    if (facts[k]) {
      locked[k] = {
        value: Number(Number(facts[k].value).toFixed(4)),
        at: facts[k].at || null,
        source: facts[k].source,
      };
    }
  }
  return {
    schemaVersion: VERIFY_SCHEMA_VERSION,
    kind: 'dfm-guard-baseline',
    project: loaded.project,
    locked,
    counts: {
      tracks: loaded.model.tracks.length,
      vias: loaded.model.vias.length,
      pads: loaded.model.pads.length,
      texts: loaded.model.texts.length,
      boardSizeMm: loaded.model.stats.boardSizeMm,
    },
  };
}

function compareLocks(baseline, facts) {
  const out = [];
  for (const [key, prev] of Object.entries(baseline.locked || {})) {
    const now = facts[key];
    if (!now) {
      out.push({ key, status: 'MISMATCH', before: prev.value, after: null, reason: '当前工程已没有该类图元，锁定项消失' });
      continue;
    }
    const diff = Number(now.value) - Number(prev.value);
    const moved = Math.abs(diff) > 0.01;
    out.push({
      key,
      status: moved ? 'MISMATCH' : 'MATCH',
      before: prev.value,
      after: now.value,
      delta: Number(diff.toFixed(4)),
      reason: moved
        ? `锁定项从 ${Number(prev.value).toFixed(4)}mm 变为 ${Number(now.value).toFixed(4)}mm（差 ${diff.toFixed(3)}mm）`
        : '',
    });
  }
  return out;
}

/** 图元数量比对：捕捉"锁定项数值没变，但增删了器件/过孔"这种更隐蔽的改动 */
function compareCounts(prev, now) {
  const out = [];
  if (!prev) return out;
  for (const [k, v] of Object.entries(prev)) {
    if (k === 'boardSizeMm') continue;
    const cur = now?.[k];
    if (cur === undefined) continue;
    out.push({
      key: `count:${k}`,
      status: cur === v ? 'MATCH' : 'MISMATCH',
      before: v,
      after: cur,
      reason: cur === v ? '' : `图元数量从 ${v} 变为 ${cur}`,
    });
  }
  return out;
}

/**
 * @param {object} opts
 * @param {string} opts.project     工程路径
 * @param {string} opts.claimsFile  声明文件（JSON）
 * @param {string} [opts.baseline]  基线快照路径
 * @param {string} [opts.explain]   AI 对差异的解释（文本/Markdown）
 * @param {number} [opts.copperOz]
 * @param {string} [opts.solderMask]
 * @param {boolean} [opts.allowUnverified]
 * @param {boolean} [opts.withDfm]  附上独立的 DFM 规则结论（交叉参考，不参与签字）
 */
export function verify(opts) {
  const { project, claimsFile, baseline, explain, copperOz = 1, solderMask = 'green', allowUnverified = false } = opts;

  const loaded = loadBoard(project);
  const isDefault = Number(copperOz) === 1 && solderMask === 'green';
  const profile = isDefault ? DEFAULT_PROFILE : makeProfile({ copperOz, solderMask });
  const facts = externalFacts(loaded.model, { copperOz });

  const claimDoc = readJson(claimsFile);
  const rawClaims = Array.isArray(claimDoc) ? claimDoc : claimDoc.claims || [];
  if (!rawClaims.length) {
    const err = new Error(`${claimsFile} 里没有 claims 数组`);
    err.code = 'CLAIM_FILE';
    throw err;
  }

  const claims = rawClaims.map((c) =>
    evaluateClaim({ ...c, __estimate: tempRiseC }, facts, profile)
  );

  let lockChecks = [];
  if (baseline) {
    const snap = readJson(baseline);
    lockChecks = compareLocks(snap, facts);
    const counts = {
      tracks: loaded.model.tracks.length,
      vias: loaded.model.vias.length,
      pads: loaded.model.pads.length,
      texts: loaded.model.texts.length,
    };
    lockChecks = lockChecks.concat(compareCounts(snap.counts, counts).filter((c) => c.status === 'MISMATCH'));
  }

  const mismatches = claims.filter((c) => c.status === 'MISMATCH');
  const unverified = claims.filter((c) => c.status === 'UNVERIFIABLE');
  const lockBreaks = lockChecks.filter((l) => l.status === 'MISMATCH');

  let decision;
  let nextAction;
  if (mismatches.length || lockBreaks.length) {
    decision = 'REFUSED';
    nextAction = explain
      ? '已收到解释，但声明仍未修正。修正工程或修正声明后重新提交验证（复验），签字不放宽。'
      : '先给出解释（--explain <文件>），再修正工程或修正声明，然后重新验证。';
  } else if (unverified.length && !allowUnverified) {
    decision = 'NOT_SIGNED';
    nextAction = `以下声明无法外部核实：${unverified.map((c) => c.id).join(', ')}。补充外部信号，或显式传 --allow-unverified 接受带缺口签字。`;
  } else if (unverified.length) {
    decision = 'SIGNED_WITH_GAPS';
    nextAction = '已带缺口签字：上面列出的声明未被外部信号覆盖，报告中已标注，不得对外声称已验证。';
  } else {
    decision = 'SIGNED';
    nextAction = explain ? '复验通过，差异已解释并消除。' : '全部声明被外部信号确认，可以进入交付。';
  }

  const dfm = opts.withDfm ? runRules(loaded.model, profile).summary : null;

  return {
    schemaVersion: VERIFY_SCHEMA_VERSION,
    kind: 'dfm-guard-claim-verification',
    tool: { name: 'dfm-guard', version: '0.3.0', module: 'external-verification-hook' },
    generatedAt: new Date().toISOString(),
    stage: explain ? 'recheck' : 'first-pass',
    decision,
    nextAction,
    project: loaded.project,
    claimSource: {
      file: claimsFile,
      model: claimDoc.model || 'unknown',
      task: claimDoc.task || '',
      declaredAt: claimDoc.declaredAt || null,
    },
    process: {
      profile: profile.name,
      copperOz: profile.copperOz,
      solderMask: profile.solderMask,
      maskBridgeMin: maskBridgeMin(profile),
      minTrackWidth: profile.minTrackWidth,
    },
    stats: {
      claims: claims.length,
      matched: claims.filter((c) => c.status === 'MATCH').length,
      mismatched: mismatches.length,
      unverifiable: unverified.length,
      lockChecks: lockChecks.length,
      lockBreaks: lockBreaks.length,
    },
    claims,
    lockChecks,
    explanation: explain ? readFileSync(explain, 'utf8').trim() : null,
    dfm,
    note:
      '签字只代表「声明与外部信号一致」，不代表板子本身可制造。可制造性结论看 DFM 规则输出，两者不可互相替代。',
  };
}
