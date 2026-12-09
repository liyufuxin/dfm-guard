/**
 * 工程装载：接受 .eprj3 索引文件路径或其所在目录，返回板级模型。
 * 纯文件读取，不启动编辑器、不登录。
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { basename, dirname, join, extname } from 'node:path';
import { readRecords } from './epcb2.mjs';
import { buildBoardModel } from './model.mjs';
import { buildSchematicPage, buildSchematicModel } from './esch2.mjs';

/** 把用户给的路径归一化成工程目录 */
export function resolveProjectDir(inputPath) {
  if (!existsSync(inputPath)) {
    throw new Error(`路径不存在：${inputPath}`);
  }
  const st = statSync(inputPath);
  if (st.isDirectory()) {
    const index = readdirSync(inputPath).find((f) => f.endsWith('.eprj3'));
    if (!index) throw new Error(`目录里找不到 .eprj3 索引文件：${inputPath}`);
    return { dir: inputPath, indexFile: join(inputPath, index) };
  }
  if (extname(inputPath) !== '.eprj3') {
    throw new Error(`不是 .eprj3 工程：${inputPath}`);
  }
  return { dir: dirname(inputPath), indexFile: inputPath };
}

/** 读取工程索引（boards / pcb_count 等） */
export function readProjectIndex(indexFile) {
  return JSON.parse(readFileSync(indexFile, 'utf8'));
}

/** 找到工程内所有 .epcb2 */
export function listPcbFiles(projectDir) {
  const pcbDir = join(projectDir, 'pcb');
  if (!existsSync(pcbDir)) return [];
  return readdirSync(pcbDir)
    .filter((f) => f.endsWith('.epcb2'))
    .map((f) => ({ name: basename(f, '.epcb2'), path: join(pcbDir, f) }));
}

/**
 * 找到工程内所有原理图页 .esch2。
 * 目录形态是 sch/<原理图名>/<页名>.esch2，.ecfg 是原理图容器配置，不是页。
 */
export function listSchematicPages(projectDir) {
  const schDir = join(projectDir, 'sch');
  if (!existsSync(schDir)) return [];
  const out = [];
  for (const sub of readdirSync(schDir, { withFileTypes: true })) {
    if (!sub.isDirectory()) continue;
    const dir = join(schDir, sub.name);
    for (const f of readdirSync(dir)) {
      if (f.endsWith('.esch2')) {
        out.push({ schematic: sub.name, page: basename(f, '.esch2'), path: join(dir, f) });
      }
    }
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/**
 * 读取工程的原理图侧模型。
 * 没有原理图不是错误——「PCB 有器件但没有原理图」正是 DFM-N01 要报的情况，
 * 所以这里返回空模型而不是抛异常。
 */
export function loadSchematic(projectDir) {
  const files = listSchematicPages(projectDir);
  const pages = files.map((f) => buildSchematicPage(readRecords(readFileSync(f.path, 'utf8'))));
  const model = buildSchematicModel(pages);
  const toPosix = (p) => String(p).replaceAll('\\', '/');
  return { ...model, files: files.map((f) => toPosix(f.path)) };
}

/** 读取并构建指定（或第一个）PCB 的模型 */
export function loadBoard(inputPath, { pcbName } = {}) {
  const { dir, indexFile } = resolveProjectDir(inputPath);
  const index = readProjectIndex(indexFile);
  const files = listPcbFiles(dir);
  if (!files.length) {
    throw new Error(
      `工程里没有 PCB 源文件（${join(dir, 'pcb')} 为空）。先在 EDA 中为工程创建 PCB 并保存。`
    );
  }
  const target = pcbName ? files.find((f) => f.name === pcbName) : files[0];
  if (!target) throw new Error(`找不到 PCB：${pcbName}，现有：${files.map((f) => f.name).join(', ')}`);

  const text = readFileSync(target.path, 'utf8');
  const records = readRecords(text);
  const model = buildBoardModel(records);
  // 报告要跨平台可比：Windows 的 path.join 产出反斜杠，会让同一工程在
  // Linux CI 与本地 Windows 生成不同 JSON，导致快照 diff 永远失败。
  const toPosix = (p) => String(p).replaceAll('\\', '/');
  const schematic = loadSchematic(dir);
  // 规则引擎只看 model：把原理图侧挂进模型，DFM-N01 才能判「有没有来源」
  model.schematic = schematic;
  return {
    project: {
      dir: toPosix(dir),
      name: index.name || basename(dir),
      pcb: target.name,
      pcbFile: toPosix(target.path),
      pcbCount: index.pcb_count || files.length,
      byteLength: Buffer.byteLength(text, 'utf8'),
      schematicPages: schematic.pageCount,
      schematicComponents: schematic.components.length,
    },
    recordCount: records.length,
    model,
    schematic,
  };
}
