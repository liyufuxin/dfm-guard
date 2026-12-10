/**
 * 实测证据的判定口径 —— 横评表与防伪测试共用同一份实现。
 *
 * 为什么单独抽出来：判定逻辑写在生成脚本里，测试就只能"照着抄一遍"，
 * 抄错了没人发现；抽成模块后，两边调同一个函数，改口径不会只改一半。
 *
 * 口径（与 docs/04 一致）：
 *   连续 3 次调用，每次都要 P0 全覆盖、0 虚构，才算通过。
 *
 * 关键设计：按"批次"判定，不按文件整体判定。
 * 真实踩过的坑 —— 上午充值后连跑 3 次全中，晚上余额耗尽再跑，第 3 次 402。
 * 如果按文件整体算，这一天的通过记录会被一次欠费抹掉，结论从"通过"变成"未通过"，
 * 而模型能力其实没变。所以：只要当日存在一个"连续 3 次全中"的窗口就算通过，
 * 失败批次单独记录、单独展示，不推翻已有结论。
 */

/** 把记录切成批次：一批 = 一次连续 3 次调用。缺 batch 字段的旧记录按 run 序号切 */
export function batches(recs) {
  const out = [];
  let cur = null;
  for (const r of recs) {
    const prevRun = cur ? cur.runs[cur.runs.length - 1].run : null;
    const sameBatch = cur && (r.batch ? r.batch === cur.batch : r.run > prevRun);
    if (!sameBatch) {
      cur = { batch: r.batch || `legacy-${out.length}`, runs: [] };
      out.push(cur);
    }
    cur.runs.push(r);
  }
  return out;
}

/** 单次调用是否达标：无错误、P0 全覆盖、0 虚构 */
export function isFullPass(rec, total) {
  return (
    !rec.error && total > 0 && (rec.p0Covered || []).length === total && (rec.hallucinated || []).length === 0
  );
}

/**
 * @returns {{
 *   pass: boolean, total: number, worst: number, halluc: boolean,
 *   ok: object[], failed: object[], batchCount: number, winning: object|null
 * }}
 */
export function judge(recs) {
  const groups = batches(recs);
  const total = recs.find((r) => !r.error)?.p0Total ?? 0;
  const winning = groups.filter((g) => g.runs.length === 3 && g.runs.every((r) => isFullPass(r, total)));
  const judged = winning.length ? winning[winning.length - 1] : groups[groups.length - 1] || { runs: [] };

  const ok = judged.runs.filter((r) => !r.error);
  const failed = judged.runs.filter((r) => r.error);
  const latest = groups[groups.length - 1] || { runs: [] };
  const latestFailed = latest.runs.filter((r) => r.error);
  const worst = ok.length ? Math.min(...ok.map((r) => (r.p0Covered || []).length)) : 0;
  const halluc = ok.some((r) => (r.hallucinated || []).length > 0);

  return {
    pass: winning.length > 0,
    total,
    worst,
    halluc,
    ok,
    failed,
    latestFailed,
    batchCount: groups.length,
    winning: winning.length ? winning[winning.length - 1] : null,
  };
}
