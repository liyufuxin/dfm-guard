# dfm-guard 演示片 · Remotion 工程

全代码动画。**没有一帧是 AI 生成的视频**：所有运动、排版、转场都由 React 组件按当前帧算出来，
素材是真实工程导出的 SVG 板图（`tools/render-assets.mjs` 生成），图片只作静态素材使用。

- 分辨率 1920×1080，60fps
- 完整片 **3 分 00 秒 12 幕**（`Pilot` composition），从 35 秒样片扩齐
- 每个镜头一个独立 Scene 组件，用 `<Sequence>` 拼时间线
- 颜色 / 文案 / 时间线 / 素材路径 / 动效参数全部集中在 `src/config/`
- 随机元素（颗粒、散点）用固定种子，重复渲染结果一致

---

## 1. 快速开始

```bash
cd video-remotion

# 装依赖（首次）
npm install

# 生成/重建板图素材（改了工程或想换板时跑）
npm run assets

# 打开预览器（可拖动时间轴逐帧看）
npm run dev
```

预览器默认停在 `Pilot` 这个 Composition 上。

### 渲染成 MP4

```bash
# 整片 3 分钟
npx remotion render src/index.ts Pilot out/full.mp4 \
  --browser-executable="C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" \
  --concurrency=4

# 只出一张静帧（校对构图最快的方式）
npx remotion still src/index.ts Pilot out/still.png --frame=180 \
  --browser-executable="C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
```

> `--browser-executable` 指向本机 Edge/Chrome，可以跳过 Remotion 自己下载 headless shell。
> 不写也能跑，但首次会联网下一份浏览器。

`npm run render` 是同一件事的简写。

### 改某一幕的时长

改 `src/config/timeline.ts` 里的 `from/to`（单位秒）以外，还要看这幕的 `scale`：
同一个 Scene 组件从样片复用到整片时，幕变长了、内部节奏要跟着拉慢，否则后段画面是死的。
`scale` 就是把该幕内部所有时间点乘同一个系数（`useTimeScale()`），不用改组件里的每个数字。

---

## 2. 目录

```
video-remotion/
├─ package.json
├─ remotion.config.ts        编码参数（h264 / crf 18 / yuv420p / concurrency）
├─ tsconfig.json
├─ public/assets/            板图素材（SVG）+ manifest.json
└─ src/
   ├─ index.ts               入口，registerRoot
   ├─ Root.tsx               Composition 注册（Pilot）
   ├─ Main.tsx               按 timeline 把 Scene 装进 Sequence
   ├─ config/
   │  ├─ theme.ts            颜色 / 字体 / 字号 / 舞台尺寸 / 动效参数
   │  ├─ timeline.ts         幕表（唯一时间源，秒为单位）
   │  ├─ assets.ts           素材清单 + 缺陷归一化坐标
   │  └─ copy.ts             全部中文文案与数字
   ├─ lib/
   │  ├─ anim.ts             progress / ease / useEnter / useSettle
   │  └─ random.ts           mulberry32 固定种子
   ├─ components/
   │  ├─ Backdrop.tsx        暖黑底 + 暗角 + 固定种子颗粒（Canvas）
   │  ├─ BoardShot.tsx       板图（推拉 / 平移 / 透视 / 视差）
   │  ├─ Kinetic.tsx         逐字入场
   │  ├─ Caption.tsx         左下字幕块（角标 + 主句 + 佐证 + 拉动线）
   │  ├─ Counter.tsx         数值滚动（等宽、不抖动）
   │  ├─ Meter.tsx           SVG 进度尺（实测 vs 限值）
   │  ├─ Terminal.tsx        终端框 + 逐字打字
   │  ├─ Callout.tsx         SVG 引线 + 编号徽标 + 右侧标注
   │  └─ Tag.tsx             角标
   └─ scenes/
      ├─ S01Open.tsx         开场：一句反问 + 板图缓推
      ├─ S02Layers.tsx       层分解：三层 3D 视差拉开
      ├─ S03Zoom.tsx         局部推近：锚点锁定的连续放大 + 数值
      ├─ S04Verdicts.tsx     判定清单 + 计数滚动
      ├─ S05Code.tsx         终端逐字 → 硬切 → 引线标注
      ├─ S06OtherBoard.tsx   换一块别人的板，改 2 行照样指出来
      ├─ S07FiveLines.tsx    9360 行里只动了 5 行：五行可核对的表
      ├─ S08ClosedLoop.tsx   三态卡片 PASS → FAIL(5) → PASS
      ├─ S09Refused.tsx      AI 说「做完了」，六条声明逐条打叉 → REFUSED
      ├─ S10Sources.tsx      15 条规则按三档置信度分开摆
      ├─ S11Matrix.tsx       基线 + 四家模型实测
      └─ S12Reproduce.tsx    一条命令 + 边界清单 + 片名收束
```

---

## 3. 换素材 / 换文案 / 改时长

| 想改什么 | 改哪个文件 |
|---|---|
| 板图换成别的工程 | 跑 `npm run assets`（脚本在 `../tools/render-assets.mjs`，改里面的 `jobs` 表） |
| 文案、数字 | `src/config/copy.ts` |
| 某个镜头几秒 | `src/config/timeline.ts` 的 `PILOT_SCENES` |
| 颜色、字号、缓动 | `src/config/theme.ts` |
| 缺陷在板图上的位置 | `src/config/assets.ts` 的 `DEFECTS[].u/v`（归一化 0–1） |
| 加一个镜头 | 写 `scenes/S06Xxx.tsx` → `Main.tsx` 的 `SCENE_MAP` 登记 → `timeline.ts` 加一行 |

时间轴单位是**秒**，`toFrames()` 负责换算，Scene 里不写绝对帧号。

---

## 4. 素材从哪来

`node ../tools/render-assets.mjs` 产出 20 张 SVG，来源全部是真实工程的几何数据：

| 组 | 素材 | 来源 |
|---|---|---|
| 自家板 | `board-full` / `board-defects` / `board-cu-top` / `board-cu-bottom` / `board-silk` / `board-golden` / `board-blue` | `examples/real-555-*`，40×25mm，425 段走线、16 个过孔、69 个焊盘 |
| 特写 | `zoom-silk` / `zoom-via` / `zoom-width` / `zoom-heat` | 同一块板的 5 处真实缺陷，视野 7mm |
| 外部板三态 | `ext-iot` / `ext-iot-defects` / `ext-iot-fixed` | `linxi27667/agent-eda-flow`（MIT）的 4 层工业 IoT 板 + 我们植入的 2 处 + 修复版 |
| 外部板特写 | `ext-zoom-w01` / `ext-zoom-v02` | 植入的两处，视野 16mm（这块板走线稀，7mm 只剩孤线） |

**为什么外部板只有 3 块**：EDA 客户端里其它工程都不可用 ——
雪花灯、六灯管3D 的 `pcb/` 放的是符号库（`docType: SYMBOL`）不是 PCB；
`BG Primitive Probe` 是 25mm 探测残片（0 焊盘）；各 `*_backup/*.epro2` 解出来只有 `.epru` 封装库。
立创开源广场的 `robots.txt` 明确禁止 AI 抓取，所以走 GitHub（MIT 许可）。

外部板有个格式坑：`outline.box.y` 被写成板高（应为 0），按 outline 取视口会把整块板画到画布外。
`render-assets.mjs` 的 `viewOf()` 会检测这种错位并改用图元 bbox 当视口。

外部板的三态是用 `tools/gen-ext-defects.mjs` 生成的（改 2 行源文件：线宽 8→3mil、钻孔 8→14mil），
闭环由 `test/ext-defects.test.mjs` 守住：植入后必须正好 +2 条、修复后必须回到母本的条数与规则分布。

---

## 5. 技术选择

| 画面元素 | 用什么 | 为什么 |
|---|---|---|
| 板图、标题、字幕、终端、卡片 | DOM/CSS | 排版和文字渲染最省事，缩放不失真 |
| 进度尺、引线、编号徽标、放射线 | SVG | 线宽、端点、路径描边要精确控制 |
| 颗粒、散点 | Canvas | 上万个小点，DOM 会卡 |
| 层分离的 3D 感 | CSS `perspective` + `rotateY` | 这是平面分层，不是立体场景，不需要 Three.js |

**没有用 Three.js**：全片没有立体 Logo、真实透视或光影场景，加它只会拖慢渲染。
如果以后要做板子的 3D 旋转，再在 `BoardShot` 旁边加一个 `BoardThree.tsx`，不要动现有组件。

---

## 6. 已知取舍

- 幕 4 的判定清单只列 3 条 P0，实际共 5 条（P1/P2 靠右侧计数说明）——一行一条会挤爆画面。
- 外部板几何稀疏（走线 0–9 条），只当配角/群板画面，不做特写。
- `zoom-*` 四张特写都是缺陷版生成，坐标来自 `runRules()` 的真实输出。
