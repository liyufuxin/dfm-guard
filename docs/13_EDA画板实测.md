# EDA 真实画板实测（2026-12-09 夜）

> 目的：赛事「报名前必做」提示词要求做一块锂电池供电的 555 呼吸灯板。
> 这一晚的目标不是把灯板做完，而是**打通「EDA 自己写出可复现工程」这条路**，
> 让 `dfm-guard` 的第 4 个样本是 EDA 真实产出，而不是手写文本。

## 1. 已经拿到的东西

| 产物 | 位置 | 说明 |
|---|---|---|
| 真实工程（EDA 写出） | `examples/real-555-board/` | 4.1.126 用 `pcb_*` API 画成，`.eprj3` 文件夹工程 |
| 板框 + 5 走线 + 3 过孔 + 2 丝印 | 同上 `pcb/PCB1.epcb2` | 34.8 KB，含完整骨架 60 LAYER / 53 PRIMITIVE / 16 RULE |

`dfm-guard check examples/real-555-board` 直接可读，结论 **PASS（P0=0，P2=3）**。

### 板子参数（都是 API 真实写的，不是手写 JSON）

| 项 | 值 |
|---|---|
| 板框 | 40 × 25 mm，layer 11，线宽 10 mil |
| 电源走线 | VCC 顶层 30 mil / GND 底层 30 mil，各 1175 mil 长 |
| 信号走线 | 3 段 10 mil，两层折线 |
| 过孔 | 3 个，孔径 12 mil / 外径 24 mil |
| 丝印 | `555 BREATH LED`（60 mil）、`+5V  GND`（40 mil） |

## 2. 四个坑（都踩过，都有明确结论）

### 坑 1：`open --path` 之后必须等约 8 秒

`dmt_Project.getCurrentProjectInfo()` 会返回 `undefined`，`getAllPcbsInfo()` 返回 `[]`。
不是工程坏了，是**工程还没加载完**。

```
open --path xxx.eprj3   → 拿到 sessionId
（立刻 invoke）          → pcbs: []        ← 假失败
（等 8 秒再 invoke）     → Board1/PCB1 都在 ← 真状态
```

这一条曾让我误判为「手写 `.epcb2` 不被接受」，白花了两个小时。
**判断任何「加载失败」之前，先等 8 秒重测。**

### 坑 2：`pcb_PrimitivePad.create` 在 4.1.126 不可用

试过 7 组参数组合，全部抛 `Cannot read properties of undefined (reading 'primitiveId')`：

| 试法 | 结果 |
|---|---|
| `{padType:'RECT', width, height}` | `primitiveId` 空指针 |
| `{padType:'RECT', width, height, radius:0}` | 同上 |
| `{padType:'ELLIPSE', width, height}` | 同上 |
| `{padType:'OVAL'}` / `ROUND` / 裸 `{width,height}` | 同上 |
| `layer=12`（MULTI）无 hole | 明确报错「MULTI 时 hole 必须不为空」，说明参数校验是通的 |
| hole 传对象 `{holeType,width,height}` | 报错「hole 必须形如 `[孔类型, 尺寸…]` 的数组」 |

结论：
- 参数**校验**正常（能给出精准的错误信息），但**创建**环节内部空指针
- 无孔焊盘 / 有孔焊盘同样失败 → 不是 hole 的问题
- `doc format --class-name TPadDef` 明确 `RECT` 的 `radius` 是必填（`additionalProperties:false`），我们手写的字段是对的
- **本版本的裸焊盘 API 不可用**，属官方 alpha 已知范围

因此这块真实板**没有焊盘**。`V01/V02/R01/S01` 四条规则对它只能空过。
要补齐焊盘，只能在 GUI 里手放元件，或等官方修 API。

### 坑 3：板框的真实记录类型是 `POLY`，不是 `BOARD`

用 `pcb_PrimitivePolyline.create('', 11, polygon, 10, false)` 画完后，磁盘上是：

```json
{"type":"POLY","ticket":426,"id":"de73a9299260c42e"}||{"partitionId":"","groupId":0,"netName":"","layerId":11,"width":10,"path":[0,0,"L",0,984.252,1574.8032,984.252,1574.8032,0,0,0],"locked":false,"zIndex":-1,"specialColor":null,"polyType":"NORMAL"}|
```

对比我们 `tools/gen-cases.mjs` 原本写的：

```json
{"type":"BOARD","id":"BOARD"}||{"path":[[0,0,"L",w,0,w,h,0,h,0,0]]}
```

三处不同：

| 项 | 我们 | 真实 |
|---|---|---|
| 类型 | `BOARD` | **`POLY`** |
| path 形态 | `[[...]]` 嵌套一层 | **`[...]` 平铺** |
| 字段 | 只有 path | 11 个字段（partitionId/groupId/netName/layerId/width/locked/zIndex/specialColor/polyType） |

**这是「手写工程 EDA 打不开」的一个确证原因。**

### 坑 4：手工改 `.epcb2` 会让工程彻底加载不出 PCB

测过两次：把手工拼接的文件写进已有工程 → 重开 → `getAllPcbsInfo()` 返回 `[]`，
索引里 `profile.pcbs` 键还在，但运行时列表为空。

**恢复备份的原始文件也救不回来** —— 因为那次失败的 `session close --destroy` 已经把索引写坏了。

> 顺带发现：所有 CLI 建出来的工程索引都是 `pcb_count:0 / boards:[]`，这**是正常形态**，
> 不要拿它当判断依据（我一开始拿它当证据，方向错了）。

**结论：`.eprj3` 文件夹工程不是「随便改磁盘文件」的格式。** 要走 API 改，让 EDA 自己写盘。

## 3. 顺带修掉的一个真实缺陷：空网络被误判为短路

拿真实板子跑第一遍，报了 **6 条 P0「同层重叠 / 间距不足，不同网络」**。
仔细看：我画的走线和过孔 `netName` 都是空串（API 传 `''`，没分配网络）。

原实现 `if (a.net && b.net && a.net === b.net) continue;` —— 空网络不命中这条，
于是两个空网络被当成「不同网络」判短路。

真实世界里，画完还没分配网络的板子极多（DRC 跑之前的状态）。
按原逻辑，这类板子会满屏 P0，等于工具不可用。

**修法（`src/rules/index.mjs` W02）：**

| 情况 | 判定 |
|---|---|
| 双方网络已知且相同 | 跳过（同网络允许重叠） |
| 双方网络已知且不同，间距不足 | **P0**（原语义不变） |
| **任一方网络为空** | **P2**，「一方未分配网络，无法判定是否短路」，并提示先分配网络 |

P0 名额优先给已确认的缺陷（排序时 `netKnown` 优先），未确认的最多列 3 条。

修完：真实板子 `PASS / P0=0 / P2=3`，case2 仍是 `P0=4 {S01,V02,W01,W02}`，
36 条单测全绿，三份快照同步更新。

## 4. 还没做的

| 项 | 状态 | 卡在 |
|---|---|---|
| 555 电路本体（元件 + 焊盘） | 未做 | `pcb_PrimitivePad.create` 不可用 |
| 锂电池供电 + Type-C 充电电路 | 未做 | 同上 |
| 原理图内部连线 | 未做 | 需要器件库，CLI 无 `placeDevice` 可用路径 |
| 真实板进入 `cases/` 成为第 4 个快照案例 | 待定 | 无焊盘 → 只能覆盖 3/8 条规则，作为快照案例价值不足 |

现在的 `examples/real-555-board` 定位是**「EDA 真实产出、工具可读」的存在性证明**，
不是「完整的 555 灯板」。这一点在 README 里如实写明，不夸大。
