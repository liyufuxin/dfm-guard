import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readRecords } from '../src/reader/epcb2.mjs';
import { buildBoardModel } from '../src/reader/model.mjs';
import { runRules, DEFAULT_PROFILE } from '../src/rules/index.mjs';

/** 与实测 .epcb2 完全一致的记录格式：头部||负载| */
const SRC = [
  '{"type":"LINE","ticket":1,"id":"L1"}||{"netName":"","layerId":1,"startX":10,"startY":26,"endX":30,"endY":26,"width":0.076}|',
  '{"type":"LINE","ticket":2,"id":"L2"}||{"netName":"","layerId":1,"startX":10,"startY":10,"endX":30,"endY":10,"width":0.25}|',
  '{"type":"VIA","ticket":3,"id":"V1"}||{"netName":"","centerX":24,"centerY":34,"holeDiameter":0.3,"viaDiameter":0.34,"viaType":"NORMAL"}|',
  '{"type":"VIA","ticket":4,"id":"V2"}||{"netName":"","centerX":12,"centerY":34,"holeDiameter":0.3,"viaDiameter":0.6,"viaType":"NORMAL"}|',
].join('\n');

test('解析行式记录：头部与负载分离，忽略行尾多余竖线', () => {
  const recs = readRecords(SRC);
  assert.equal(recs.length, 4);
  assert.equal(recs[0].type, 'LINE');
  assert.equal(recs[0].id, 'L1');
  assert.equal(recs[0].payload.width, 0.076);
});

test('空行与坏行不致命', () => {
  const recs = readRecords('\n\nnot json\n{"type":"META","ticket":9}||{"title":"x"}|');
  assert.equal(recs.length, 1);
  assert.equal(recs[0].type, 'META');
});

test('模型收敛：走线/过孔/统计量正确', () => {
  const model = buildBoardModel(readRecords(SRC));
  assert.equal(model.tracks.length, 2);
  assert.equal(model.vias.length, 2);
  assert.equal(model.stats.minTrackWidth, 0.076);
  assert.equal(model.stats.minViaAnnulus, 0.02); // 无浮点噪声
});

test('DFM-W01 命中细线，位置为起点坐标', () => {
  const model = buildBoardModel(readRecords(SRC));
  const { findings } = runRules(model, DEFAULT_PROFILE);
  const w01 = findings.filter((f) => f.ruleId === 'DFM-W01');
  assert.equal(w01.length, 1);
  assert.equal(w01[0].location.x, 10);
  assert.equal(w01[0].location.y, 26);
  assert.equal(w01[0].severity, 'P0');
});

test('DFM-V02 命中破环过孔，不误报正常过孔', () => {
  const model = buildBoardModel(readRecords(SRC));
  const { findings } = runRules(model, DEFAULT_PROFILE);
  const v02 = findings.filter((f) => f.ruleId === 'DFM-V02');
  assert.equal(v02.length, 1);
  assert.deepEqual([v02[0].location.x, v02[0].location.y], [24, 34]);
});

test('全部合规时结论 PASS 且无 P0', () => {
  const clean = '{"type":"LINE","ticket":1,"id":"L1"}||{"layerId":1,"startX":10,"startY":10,"endX":30,"endY":10,"width":0.25}|';
  const model = buildBoardModel(readRecords(clean));
  const { summary, findings } = runRules(model, DEFAULT_PROFILE);
  assert.equal(findings.length, 0);
  assert.equal(summary.P0, 0);
  assert.equal(summary.verdict, 'PASS');
});

test('每条 finding 都带工艺依据链接', () => {
  const model = buildBoardModel(readRecords(SRC));
  const { findings } = runRules(model, DEFAULT_PROFILE);
  for (const f of findings) assert.match(f.ref, /^https?:\/\//);
});
