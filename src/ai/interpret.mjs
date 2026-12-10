/**
 * AI 解读层：把结构化报告交给大模型，换成人话整改清单。
 *
 * 设计约束（这几条决定了评审信不信这个功能）：
 *  1. **模型不许碰数据**：报告由规则引擎生成，模型只做「排序 + 解释 + 给改法」，
 *     不允许新增报告里没有的违规 —— 否则 AI 幻觉会被当成工具结论。
 *  2. **两种协议覆盖全部主流厂商**：
 *       - OpenAI 兼容 `/chat/completions`：DeepSeek / 智谱 / SiliconFlow / Moonshot /
 *         阿里百炼 / MiniMax / OpenAI / Gemini（Google 官方提供 OpenAI 兼容端点）
 *       - Anthropic 原生 `/v1/messages`：请求体与返回结构都不同，不能用「兼容」糊过去
 *     换厂商只改注册表一行，业务代码不感知。
 *  3. **没有 key 就明说**，不静默降级成"看起来像 AI 其实没调"的假输出。
 */

/**
 * api: 'openai' | 'anthropic' —— 决定请求路径、鉴权头、返回解析方式
 * region: 仅用于文档与横评表分组，不参与运行逻辑
 */
const PROVIDERS = {
  deepseek: {
    api: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    env: 'DEEPSEEK_API_KEY',
    region: 'CN',
  },
  zhipu: {
    api: 'openai',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4-plus',
    env: 'ZHIPU_API_KEY',
    region: 'CN',
  },
  siliconflow: {
    api: 'openai',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'Qwen/Qwen3.6-27B',
    env: 'SILICONFLOW_API_KEY',
    region: 'CN',
  },
  moonshot: {
    api: 'openai',
    baseUrl: 'https://api.moonshot.cn/v1',
    model: 'moonshot-v1-8k',
    env: 'MOONSHOT_API_KEY',
    region: 'CN',
  },
  minimax: {
    api: 'openai',
    baseUrl: 'https://api.minimax.chat/v1',
    model: 'MiniMax-Text-01',
    env: 'MINIMAX_API_KEY',
    region: 'CN',
  },
  dashscope: {
    // 阿里云百炼（通义千问）。OpenAI 兼容端点必须带 /compatible-mode 前缀，
    // 官方原生端点是 /api/v1/services/aigc/text-generation/generation，两者不通用。
    api: 'openai',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    env: 'DASHSCOPE_API_KEY',
    region: 'CN',
  },
  openai: {
    api: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    env: 'OPENAI_API_KEY',
    region: 'US',
  },
  anthropic: {
    api: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    model: 'claude-sonnet-4-20250514',
    env: 'ANTHROPIC_API_KEY',
    region: 'US',
  },
  gemini: {
    // Google 官方 OpenAI 兼容端点，路径必须以 /v1beta/openai 结尾
    api: 'openai',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
    env: 'GEMINI_API_KEY',
    region: 'US',
  },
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

/** 把报告压成模型可见的最小事实集：字段与 buildReport 的输出一一对应，不新增推断 */
function compactReport(report) {
  return {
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
}

function userPrompt(report) {
  return `以下是一次 DFM 检查的完整结果，请按规则整理成整改清单：\n\n\`\`\`json\n${JSON.stringify(
    compactReport(report),
    null,
    2
  )}\n\`\`\``;
}

/** 构造 OpenAI 兼容请求体（纯函数，便于测试） */
export function buildRequestBody(report, { model = 'deepseek-chat' } = {}) {
  return {
    model,
    temperature: 0.2,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: userPrompt(report) },
    ],
  };
}

/**
 * 构造 Anthropic 请求体。
 * 差异点（照官方 Messages API）：
 *   - system 是顶层字段，不是 messages 里的一条
 *   - max_tokens 必填
 *   - 返回是 content 数组，不是 choices[]
 */
export function buildAnthropicBody(report, { model = 'claude-sonnet-4-20250514', maxTokens = 4096 } = {}) {
  return {
    model,
    max_tokens: maxTokens,
    temperature: 0.2,
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: userPrompt(report) }],
  };
}

/**
 * 调用模型。没有 key 时抛出可操作的错误，不做假降级。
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

  const root = (baseUrl || info.baseUrl).replace(/\/$/, '');
  const modelName = model || info.model;
  const anthropic = info.api === 'anthropic';

  const url = anthropic ? `${root}/messages` : `${root}/chat/completions`;
  const headers = anthropic
    ? { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' }
    : { 'content-type': 'application/json', authorization: `Bearer ${key}` };
  const body = anthropic
    ? buildAnthropicBody(report, { model: modelName })
    : buildRequestBody(report, { model: modelName });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`${provider} 接口返回 ${res.status}：${detail.slice(0, 300)}`);
    }
    const json = await res.json();
    const text = anthropic
      ? (json?.content || [])
          .filter((b) => b?.type === 'text')
          .map((b) => b.text)
          .join('')
      : json?.choices?.[0]?.message?.content;
    if (!text || !String(text).trim()) {
      throw new Error(
        `${provider} 返回结构异常，缺少${anthropic ? ' content[].text' : ' choices[0].message.content'}`
      );
    }
    return { text: String(text).trim(), provider, model: modelName, usage: json.usage };
  } finally {
    clearTimeout(timer);
  }
}

export { PROVIDERS };
