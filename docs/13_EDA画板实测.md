# EDA 真实画板实测

> 目的：赛事「报名前必做」要求做一块 555 呼吸灯板。
> 真正要拿到的东西不是"板子好看"，而是**一块由 EDA 自己写出、`dfm-guard` 能读的 `.eprj3`**，
> 让第 4 个样本是可复现的真实工程，而不是手写文本。

## 0. 别人为什么能"直接画出来"

看到社群里的成品图时，最初以为是自己不会用某个接口。实际结论：

**他们走的是「放置器件」这条路，从来没碰过裸焊盘图元 API。**

| 路径 | 做法 | 焊盘从哪来 |
|---|---|---|
| **正常路径**（所有人用的） | 原理图放器件 → 转 PCB / 或直接 `pcb_PrimitiveComponent.create` | 由**器件封装**自动生成 |
| 我们之前的路（错的） | 在空板子上逐个 `pcb_PrimitivePad.create` | 手工造，而这个接口在 4.1.126 是坏的 |

`pcb_PrimitivePad.create` 抛 `primitiveId` 空指针只说明"裸焊盘图元建不出来"，
**不代表画不出板**——真实设计里没人手搓焊盘，焊盘是封装的产物。

正确的调用（实测通过）：

```js
const sysLib = await eda.lib_LibrariesList.getSystemLibraryUuid();
const ds = await eda.lib_Device.searchByProperties({ supplierId: 'C504549' }, undefined, undefined, undefined, 1, 1);
const comp = await eda.pcb_PrimitiveComponent.create(
  { libraryUuid: sysLib, uuid: ds[0].uuid },  // 器件条目必须补 libraryUuid，搜索结果里没有
  1,      // 层（1=顶层）
  900, 700,  // 坐标，单位 mil
  0,      // 旋转
  false,  // 锁定
);
// U1 / SOP-8_L5.0-W4.0-P1.27-LS6.0-BL / 8 个焊盘 一次到位
```

## 1. 现在拿到的东西

| 产物 | 位置 | 说明 |
|---|---|---|
| 真实工程 | `examples/real-555-board/` | 4.1.126 写出，`.eprj3` 文件夹工程，362 KB |
| 7 个器件 / 32 个焊盘 | 同上 `pcb/PCB1.epcb2` | 每个焊盘都由真实封装生成，含 4 个插件孔 |
| 板框 40×25mm / 8 段走线 / 3 过孔 / 2 行丝印 | 同上 | 骨架完整：60 LAYER / 53 PRIMITIVE / 16 RULE |

```
dfm-guard check examples/real-555-board
→ PASS  P0=0 P1=0 P2=3
```

器件清单（立创编号 → 器件）：

| 位号 | 器件 | 立创编号 | 封装 |
|---|---|---|---|
| U1 | NE555 | C504549 | SOP-8_L5.0-W4.0-P1.27-LS6.0 |
| R1 | 10 kΩ | C25804 | R0603 |
| R2 | 1.5 kΩ | C22843 | R0603 |
| C1 | 100 nF | C14663 | C0603 |
| LED1 | 红色 LED | C2286 | LED-SMD_L1.6-W0.8 |
| D1 | 1N5819WS | C191023 | SOD-323 |
| USBC1 | Type-C 母座 | C165948 | USB-C_SMD-TYPE-C-31-M-12 |

## 2. 五个坑

### 坑 1：`open --path` 之后必须等约 8 秒

`dmt_Project.getCurrentProjectInfo()` 返回 `undefined`、`getAllPcbsInfo()` 返回 `[]`，
不是工程坏了，是**还没加载完**。

```
open --path xxx.eprj3   → 拿到 sessionId
（立刻 invoke）          → pcbs: []        ← 假失败
（等 8 秒再 invoke）     → Board1/PCB1 都在 ← 真状态
```

这一条曾让整晚的注入实验全部误判为「手写文件不被接受」。
**判断任何"加载失败"之前，先等 8 秒重测。**

### 坑 2：`pcb_PrimitivePad.create` 不可用（但不影响画板）

7 组参数组合全部抛 `Cannot read properties of undefined (reading 'primitiveId')`：

| 试法 | 结果 |
|---|---|
| `{padType:'RECT', width, height}` | `primitiveId` 空指针 |
| 加 `radius:0` | 同上 |
| `ELLIPSE` / `OVAL` / `ROUND` / 裸 `{width,height}` | 同上 |
| `layer=12` 无 hole | 明确报错「MULTI 时 hole 必须不为空」→ 参数校验是通的 |
| hole 传对象 | 报错「hole 必须形如 `[孔类型, 尺寸…]` 数组」 |

结论：**参数校验正常、创建环节空指针**，属官方 alpha 已知范围。
正确做法见 §0——走器件放置，焊盘由封装生成，绕开这个坏接口。

### 坑 3：板框真实类型是 `POLY`，不是 `BOARD`

`path` 是**平铺数组**（不是嵌套一层），另有 10 个字段。
`tools/gen-cases.mjs` 已按真实格式改，板框现在能正确识别。

### 坑 4：手工改 `.epcb2` 会让工程彻底加载不出 PCB

替换整个 PCB 文件后，`getAllPcbsInfo()` 长期返回 `[]`，索引 `profile.pcbs` 键还在但运行期为空。
凡是改几何，都走 API + `pcb_Document.save()`；**不要手改源文件**。

### 坑 5（最关键）：`PAD.centerX/centerY` 是**器件局部坐标**

这条差点让工具在真板上给出满屏假 P0。

真实板里焊盘坐标相对器件原点，必须叠加 `COMPONENT` 的 `(x, y, angle)`：

```
PAD   : {"num":"1","centerX":-75,"centerY":-108.97, ...}      ← 相对 U1 原点
COMPONENT: {"x":900,"y":700,"angle":0,"pinSwapInfo":{"…e25":…}} ← 板坐标 + 焊盘归属
PAD_NET  : id = ["PAD_NET","<器件id>","<焊盘号>","<焊盘局部id>"] ← 焊盘→器件 的权威映射
```

两个要点：
- 焊盘 id **不是全局唯一**（`e27` 在 U1 与 USBC1 里都出现），只能靠 `PAD_NET` 的四元组定位
- `PAD` 与 `PAD_NET` 记录数可能不等（实测 32 / 34），但要按顺序对位，且可用 `padNumber` 交叉校验

修正前工具报 **P0=22**（"焊盘超出板框 3.25mm"），修正后 **P0=1**——唯一的真问题是真的：
丝印压住了 D1 的焊盘。

## 3. 顺带修掉的三个真实缺陷

| # | 缺陷 | 表现 | 修法 |
|---|---|---|---|
| 1 | 空网络被误判短路 | 真板首次运行报 6 条 P0「不同网络短路」，其实那些走线 `netName` 都是空 | 双方网络已知且不同 → P0；任一方为空 → **P2 无法判定** |
| 2 | 焊盘不叠加器件变换 | 焊盘位置全错，E01 满屏 | `model.mjs` 按 `PAD_NET` 对位 + `COMPONENT` 平移旋转 |
| 3 | W02 位置算出 `NaN` | 焊盘 `at` 取了不存在的 `box.cx` | 改用 `box.x + w/2` |

第 2 条新增单测（`test/reader.test.mjs`）：局部 `(+2,0)` 在 angle 0 / 90 下分别落到 `(22,10)` / `(20,12)`；
无 `COMPONENT` 的手写样本必须保持绝对坐标不变。

## 4. 闭环演示：工具查出、改完通过

同一块真板，同一个命令：

```
改前  FAIL  P0=1  丝印「555 BREATH LED」压住焊盘 2，开窗处丝印会被擦除
改后  PASS  P0=0  字号 60→45 mil，位置移到板顶空白区

中间还拦下过一次 P2：字号降到 35 mil 后字高 0.889mm < 1mm，S02 报「印出来糊」
```

这就是要展示的东西：**AI 画完不自证清白，工具按工艺下限逐条判，改完再复检。**

## 5. 还没做的（如实记账）

| 项 | 状态 |
|---|---|
| 原理图与 PCB 的器件关联 | 器件只在 PCB 上放置，未走原理图 → 无网表，走线 `netName` 全空 |
| 555 电路完整连线 | 只画了 8 段走线，未做 R1/R2/C1 与 555 各引脚的完整拓扑 |
| 锂电池与充电 | 只有 Type-C 母座，未接充电 IC |
| 焊盘网络分配 | 依赖网表；`PAD_NET.padNet` 目前全为空，故 W02 走 P2 降级分支 |

要把上面四项补齐，需要在原理图里放器件再"转 PCB"，让 EDA 生成网表——
这条路径的接口（`SCH_SourcePrimitiveComponent.add`，写盘级、不触发渲染）已确认存在，
下一步按它做。
