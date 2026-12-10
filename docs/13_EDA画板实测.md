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

### 坑 6（更隐蔽）：`PAD` 记录是**封装定义**，id 跨封装重复

坑 5 修好之后仍不对。实测数据：

```
PAD 记录 53 条，但唯一 id 只有 36 个 —— e15 出现 4 次、e16 出现 3 次
PAD_NET 记录 69 条，三元组 (器件id, 焊盘号, padId) 唯一
```

源文件按 `DOCHEAD` 分块（`SYMBOL` / `FOOTPRINT` / `DEVICE` / `PCB`），`e7`、`e15` 这类 id
是**封装文档内部**的图元编号，不同封装必然重号。`e15` 同时存在于 LED、C0603、C0805、ESOP-8 四个封装里。

所以「按 `PAD_NET` 的 padId 查 `PAD` 记录」是错的，必须按 **(封装块 uuid, padId)** 查。
器件到封装块的链路：

```
COMPONENT.attrs.DeviceName.uuid  →  DEVICE 块 uuid
DEVICE.META.attributes.FootprintName.uuid  →  FOOTPRINT 块 uuid
(FOOTPRINT 块 uuid, padId)  →  PAD 记录（局部几何）
```

踩坑时的表现极具欺骗性：C1 是 0805，却被套上了 0603 的焊盘几何，
工具据此报出 8 条 P0「GND 走线与 THRESH 焊盘重叠 0.39mm」——**而板子本身完全正确**。
EDA 自己的 DRC 一条都没报。

修法：`model.mjs` 先扫一遍分块建 `deviceUuid → footprintUuid` 映射，
焊盘按 `(footprintUuid, padId)` 索引；同一焊盘的重复登记按三元组判重
（SW1 四个机械脚 `num` 同为 `"4"`，但 `padId` 各为 `e18`~`e21`，按二元组判重会把四个脚并成一个）。

**验收方式**：把 reader 解析出的 69 个焊盘坐标与 EDA API 读回的真实坐标逐个比对——
`69/69 匹配，最大偏差 0.05 mil，网络 0 不一致`。这类"离线解析器"必须用在线 API 交叉验证，
否则错得越像真的越难发现。

### 坑 7：位号丝印是 `ATTR`，不是 `STRING`

`DFM-S01` / `DFM-S02` 原本只扫 `STRING` 记录。但真实工程的位号是
**挂在器件上的 `ATTR`**（`layerId=3` + `valueVisible=true` + 带 `x/y/fontSize`），
`STRING` 记录数为 0。

后果：修好坑 6 之后工具给出 `PASS P0=0`——**一个假的 PASS**。
丝印规则对真实板完全失效，18 个位号一个都没被检查。

修法：`ATTR` 分支里把「落在丝印层 + `valueVisible` + 有坐标字号」的属性收进 `model.texts`，
并带上 `componentId`（来自 `parentId`）。改完立刻报出 4 条 P0 + 3 条 P1 的真实丝印压焊盘。

这也说明一件事：**规则报 0 条时，先确认它真的看到了数据，再相信结论。**

### 坑 8：多边形焊盘的 `path` 与 `centerX/Y` 同系，且单位是 mil

`defaultPad.padType === 'POLYGON'` 时，`path` 顶点**不是相对焊盘中心的偏移**，
而是和 `centerX/centerY` 同一坐标系（都相对封装原点），并且单位是 **mil**。

实测 `e35`（USBC1 的 A1B12）：`path` 顶点 x∈[-137.8, -114.2]、y∈[71.8, 123.0]，
中心恰为 `centerX=-125.98` / `centerY=97.405`。旧代码既叠加了焊盘中心、又当成 mm，
包围盒被推到 `(78.7, 129.9)mm`——**板外**。

后果：`DFM-E01`（铜到板边）对这类焊盘完全失效。因为包围盒飘到板外后，
到板边四条窄带的距离反而变大，规则一声不响地跳过。USBC1 的 4 个屏蔽焊盘就是这样漏检的。

修法：`boxFromRect(mil2mm(poly.box.x), ...)`，不再叠加焊盘中心。

### 坑 9：`pcb_PrimitiveLine.delete` 一次删不干净

清空 411 条走线后重新布线，板上却出现 438 条——新旧两套并存。
`getAllPrimitiveId()` 会返回已失效的 id，单次遍历删完仍有残留。

修法：循环删到列表为空（最多 6 轮）。落盘脚本已改成 `clearAll()`。

不清干净的后果很隐蔽：新旧两版走线叠在一起，DRC 报「LEDA 与 QC 短路」，
而实际是**旧版 LEDA 与新版 QC 交叉**——看上去像布线器算错了，其实是没删干净。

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

## 5. 官方同步链路在 4.1.126 CLI 下不落地（如实记账）

原理图已画完（18 器件 / 57 引线 / 57 网络标签 / 9 个 No-Connect），
按正路应该走 `pcb_Document.importChanges` 把网表同步到 PCB。实测结论：

| 接口 | 返回 | 实际效果 |
|---|---|---|
| `pcb_Document.importChanges({force:true})` | `true` | **不落地**。走线/过孔/焊盘网络数量前后完全一致 |
| `pcb_Net.setNetlist('JLCEDA', netlist)` | `true` | **不落地**。`nets` 仍只有 `["VCC","GND"]`，焊盘网络不变 |

为了排除是工程本身的问题，做过一次**对照实验**：按官方文档示例新建 `Schematic2` + `PCB` +
`Board2`，放 1 个器件再 `importChanges`——同样 `imported: true, count: 0`。
结论是接口在这个 CLI 版本下不落地，与工程内容无关。（对照产物已删除，工程恢复为
`Board1` / `Schematic1` / `PCB1`。）

**绕行方案（已验证可行）**：不走同步链路，直接建立器件身份与网络：

```
器件身份：pcb_PrimitiveComponent.modify(id, { designator, uniqueId })
          uniqueId 取原理图 ATTR{key:"Unique ID"}（形如 gge3），与原理图器件一一对应
焊盘网络：pcb_PrimitivePad.modify(pinId, { net })  → 落盘为 PAD_NET.padNet
走线过孔：pcb_PrimitiveLine.create(net, layer, ...) / pcb_PrimitiveVia.create(net, ...)
```

**代价**：EDA 的 DRC 会常驻 1 条 `Netlist Error — PCB and schematic netlist does not match`。
这是流程性提示（EDA 认为 PCB 与原理图没有建立官方同步关系），不是电气缺陷。
在 GUI 里手动点一次「导入变更」即可消除；CLI 环境下无法消除。

## 6. 补齐结果

原「还没做的」四项现在的状态：

| 项 | 状态 |
|---|---|
| 原理图与 PCB 的器件关联 | ✅ 18 个器件全部通过 `Unique ID` 关联，`DFM-N01` 已消失 |
| 555 电路完整连线 | ✅ 15 个网络全部布通，199 段走线 + 16 过孔，间距与连接错误 0 条 |
| 锂电池与充电 | ✅ TP4056 + PROG 4.7k（≈250mA）+ PH2.0 电池座 + 电源开关 |
| 焊盘网络分配 | ✅ 69 个焊盘网络全部写入，W02 从 P2 降级分支回到可判定 |

电路：LMC555 无稳态，f ≈ 1.44/((10k+2×68k)×10µF) ≈ 0.99 Hz 呼吸灯，
SS8050 驱动 LED，Type-C 5V 供电 + TP4056 充电。

布线用自写的两层 A*（`work/route.mjs`），按网络分别计算间距场，
顶层走信号、GND 走底层铺铜 + 过孔。两个实测要点：

- **过孔必须被上下两层走线真实穿越，DRC 才认作连接**。只在过孔位置放一个孔、
  两端各接一条线，EDA 会报 `Connection Error`。落盘时在每个过孔上叠两条 16mil 短线
  （铜皮完全落在过孔盘内），连接错误即清零。
- 走线距离要算到**铜皮边缘**而非中心线；距离场影响半径必须 ≥ 最大需求 + 最大半线宽/过孔半径，
  否则障碍物边缘会漏掉。

## 7. 最终结论

```
EDA DRC   ：间距 0 / 连接 0 / 仅 1 条网表不同步（流程性）
dfm-guard ：PASS  P0=0  P1=0  P2=0   （12 条规则全开）
```

**这个 PASS 是真的**，因为：
- 焊盘几何经 69/69 与 EDA API 读回值逐个比对（最大偏差 0.05 mil）
- 丝印盲区已补，18 个位号全部纳入检查（修完立刻报出 7 条真实问题）
- 过程中拦下过 8 条 W02 误报——查明是 reader 的 bug 而非板子问题，没有靠改阈值掩盖

从「真实板 PASS 但其实是空的」到「PASS 且每一项都验过」，中间差的不是代码量，
是**对每一条 0 结果的怀疑**。

补完 12 条规则后又抓到一轮：新加的 `DFM-V03`（盘中孔）在自家板上报出 9 条——
布线器当时对同网络焊盘放行了过孔，孔壁压进焊盘 0.09–0.14mm，回流时会吸锡。
收紧布线器的过孔避让（孔壁到任意焊盘 ≥0.2mm）重布后归零。
**工具在自己身上也能咬出问题，这比任何 demo 都有说服力。**

