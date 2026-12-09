/**
 * AI 解读层：把结构化报告交给大模型，换成人话整改清单。
 *
 * 设计约束（这几条决定了评审信不信这个功能）：
 *  1. **模型不许碰数据**：报告由规则引擎生成，模型只做「排序 + 解释 + 给改法」，
 *     不允许新增报告里没有的违规 —— 否则 AI 幻觉会被当成工具结论。
 *  2. **只依赖 OpenAI 兼容接口**：DeepSeek / MiniMax / Moonshot / 智谱 / SiliconFlow
 *     都能用同一套 `/chat/completions`，用户换厂商只改 baseUrl + model。
 *  3. **没有 key 就明说**，不静默降级成"看起来像 AI 其实没调"的假输出。
 */

const PROVIDERS = {
  deepseek: { baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', env: 'DEEPSEEK_API_KEY' },
  minimax: { baseUrl: 'https://api.minimax.chat/v1', model: 'MiniMax-Text-01', env: 'MINIMAX_API_KEY' },
  moonshot: { baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k', env: 'MOONSHOT_API_KEY' },
  zhipu: { baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-plus', env: 'ZHIPU_API_KEY' },
  siliconflow: { baseUrl: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen2.5-72B-Instruct', env: 'SILICONFLOW_API_KEY' },
  openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', env: 'OPENAI_API_KEY' },
};

export function providerInfo(name) {
  const p = PROVIDERS[name];
  if (!p) throw new Error(`未知厂商：${name}。可选：${Object.keys(PROVIDERS).join(' / ')}`);
  return p;
}

export const SYSTEM_PROMPT = `你是资深 PCB 工艺工程师，负责把自动检查结果翻译成工程师能直接执行的整改清单。

硬性规则：
1. 只能使用输入 JSON 报告中出现的事实（规则ID、坐标、实测值、阈值、层级）。禁止新增、推测或夸大任何违规。
2. 报告中没有的问题不要提；如果某项信息不足，明确写"报告中未提供"。
3. 按 P0 → P1 → P2 排序，先说最该改的。每条给：改哪里（坐标/焊盘号/层）、改成多少、为什么。
4. 数值一律带单位，坐标格式 (x, y)mm，直接引用报告数值，不要四舍五入到失真。
5. 如果 P0 为 0，明确说"该工艺档位下可以直接下单"，但仍提示 heuristic 类结论需人工复核。
6. 不要说"建议联系工厂确认一切"这类空话；只在涉及加价档或极限工艺时才提。
7. 结尾给一段 3 行以内的"给不懂工艺的人的说明"。

输出 Markdown，不要输出 JSON。`;

/** 构造请求体（纯函数，便于测试） */
export function buildRequestBody(report, { model = 'deepseek-chat' } = {}) {
  const compact = {
    project: report.project,
    process: report.process,
    summary: report.summary,
    findings: report.findings.map((f) => ({
      ruleId: f.ruleId,
      severity: f.severity,
      evidence: f.evidence,
      layer: f.layer,
      location: f.location,
      measured: f.measured,
      threshold: f.threshold,
      message: f.message,
      suggestion: f.suggestion,
      ref: f.ref,
    })),
  };
  return {
    model,
    temperature: 0.2,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content: `以下是一次 DFM 检查的完整结果，请按规则整理成整改清单：\n\n\`\`\`json\n${JSON.stringify(compact, null, 2)}\n\`\`\``,
      },
    ],
  };
}

/**
 * 调用 OpenAI 兼容接口。没有 key 时抛出可操作的错误，不做假降级。
 * @returns {Promise<{text:string, provider:string, model:string, usage?:object}>}
 */
export async function interpret(report, { provider = 'deepseek', apiKey, model, baseUrl, timeoutMs = 60000 } = {}) {
  const info = providerInfo(provider);
  const key = apiKey || process.env[info.env];
  if (!key) {
    throw new Error(
      `未找到 ${info.env}。先设置环境变量再跑 --ai ${provider}，例如：\n` +
        `  Windows PowerShell: $env:${info.env}="sk-..."\n` +
        `  bash: export ${info.env}=sk-...\n` +
        `没有 key 时本工具不会伪造 AI 输出 —— 报告本身已经是完整结论。`
    );
  }
  const url = `${(baseUrl || info.baseUrl).replace(/\/$/, '')}/chat/completions`;
  const body = buildRequestBody(report, { model: model || info.model });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`${provider} 接口返回 ${res.status}：${detail.slice(0, 300)}`);
    }
    const json = await res.json();
    const text = json?.choices?.[0]?.message?.content;
    if (!text) throw new Error(`${provider} 返回结构异常，缺少 choices[0].message.content`);
    return { text: text.trim(), provider, model: body.model, usage: json.usage };
  } finally {
    clearTimeout(timer);
  }
}

export { PROVIDERS };
