# 「值千金」小程序软件开发设计文档（SDD）

> 版本：v1.0.0 上线版
> 最后更新：2026-07-20
> 适用范围：微信小程序（WeChat Mini Program）+ 微信云开发（CloudBase）

---

## 目录

1. [产品概述](#1-产品概述)
2. [系统架构](#2-系统架构)
3. [数据模型](#3-数据模型)
4. [模块设计](#4-模块设计)
5. [核心计算公式](#5-核心计算公式)
6. [云端同步策略](#6-云端同步策略)
7. [设计系统（Design Tokens）](#7-设计系统design-tokens)
8. [样式清单](#8-样式清单)
9. [层级（z-index）规范](#9-层级z-index规范)

---

## 1. 产品概述

### 1.1 产品定位

「值千金」是一款**个人资产日均成本追踪工具**，核心理念是"让每一笔消费都值得"。用户通过记录购买物品及其附属项，自动计算「日均成本」并可视化成本下降趋势，辅助消费决策。

### 1.2 核心能力

- 资产 CRUD（含附属项嵌套）
- 日均成本实时计算（支持按天/按次两种规则）
- 成本曲线 Canvas 可视化（对数 Y 轴 + tooltip）
- 目标日均进度追踪
- 心愿清单管理（含一键转资产）
- 趋势统计（4 张图表 + 6 类洞悉）
- 本地优先 + 云端后台同步（支持多端、离线可用）

### 1.3 技术栈

| 层 | 技术 |
|---|---|
| 视图 | WXML + WXSS + 原生 Component |
| 逻辑 | JavaScript（ES6+）|
| 图表 | Canvas 2D API（自绘，无第三方库）|
| 存储 | wx.setStorageSync（本地）+ wx.cloud.database（云端）|
| 云开发 | 云开发环境 `cloud1-d4gydx64n7e97444c` |

---

## 2. 系统架构

### 2.1 目录结构

```
zhile-miniapp/
├── app.js                    # 全局逻辑、数据中枢、云端同步
├── app.json                  # 路由配置、tabBar
├── app.wxss                  # 全局样式、Design Tokens 定义
├── pages/
│   ├── index/                # 首页（资产总览）
│   ├── wish/                 # 心愿页
│   ├── add/                  # 添加/编辑资产
│   ├── detail/               # 资产详情
│   ├── accessory/            # 附属项编辑
│   ├── stats/                # 趋势统计
│   └── settings/             # 设置
├── components/
│   ├── asset-card/           # 可复用资产卡片
│   └── date-picker/          # 自定义三列日期选择器
├── utils/
│   ├── util.js               # 格式化、日期解析、曲线工具
│   └── db.js                 # 云数据库封装（分页拉取、CRUD）
└── assets/                   # tabBar 图标、二维码图片
```

### 2.2 数据流

```
┌─────────────┐    local-first    ┌──────────────┐
│   UI Pages  │ ◄───────────────► │  app.js      │
│             │                   │  globalData  │
└─────────────┘                   └──────┬───────┘
       ▲                                  │
       │ setData                          │ saveLocalData()
       │                                  ▼
       │                          ┌──────────────┐
       │                          │  本地缓存     │
       │                          │ wx.storage   │
       │                          └──────────────┘
       │                                  │
       │ onCloudSyncDone(cb)              │ fire-and-forget
       │                                  ▼
       │                          ┌──────────────┐
       └────────────────────────  │  云数据库     │
                                  │ utils/db.js  │
                                  └──────────────┘
```

### 2.3 启动流程

1. `wx.cloud.init()` 初始化云开发
2. `loadLocalData()` 同步读取本地缓存（0ms 渲染）
3. `computeStatusCounts()` 预计算状态分布
4. `syncFromCloud()` 异步拉取云端数据（不阻塞启动）
5. 页面通过 `onCloudSyncDone(cb)` 注册回调，同步完成后刷新 UI

---

## 3. 数据模型

### 3.1 Asset（资产）

```js
{
  id: string,              // 业务 ID（Date.now().toString(36) + random9）
  name: string,            // 物品名称
  price: number,           // 购买价格
  cat: string,             // 分类名称（关联 categories.name）
  date: string,            // 购买日期 YYYY-MM-DD
  status: 'active'|'retired'|'sold',
  isRetired: boolean,      // 状态布尔标记（冗余，快速判断）
  isSold: boolean,
  retiredDate: string,
  soldPrice: number,
  soldDate: string,
  costRule: 'day'|'time',  // 按天 / 按次
  useCount: number,        // costRule='time' 时有效
  targetMode: 'none'|'price',
  targetDaily: number,     // 目标日均成本
  notes: string,
  icon: string,            // Emoji
  assetType: 'asset'|'wish',
  pinned: boolean,
  excludeTotal: boolean,   // 排除总价值统计
  excludeDaily: boolean,   // 排除日均统计
  accessories: Accessory[],
  createdAt: number,       // 时间戳（排序用）
  updatedAt: number        // 时间戳（云端冲突判据）
}
```

### 3.2 Accessory（附属项，嵌入 asset.accessories）

```js
{
  id: string,
  name: string,
  price: number,
  date: string,
  dateMode: 'main'|'independent',  // 跟随主物品日期 / 独立日期
  status: 'active'|'retired'|'sold',
  retiredDate: string,
  soldPrice: number,
  soldDate: string,
  excludeTotal: boolean,
  icon: string
}
```

### 3.3 Wish（心愿）

```js
{ id, name, price, icon, createdAt, updatedAt }
```

### 3.4 Category（分类）

```js
{ id, name, createdAt, updatedAt }
```

### 3.5 Settings（偏好）

```js
{
  thousandSeparator: boolean,
  decimalPlaces: 0|1|2,
  sortPrefs: { currentCat, currentStatus, sortField, sortOrder } | null
}
```

### 3.6 云数据库 Collections

| 集合名 | 权限 | 说明 |
|---|---|---|
| `assets` | 仅创建者可读写 | 资产（含嵌套 accessories）|
| `wishes` | 仅创建者可读写 | 心愿 |
| `categories` | 仅创建者可读写 | 分类 |
| `settings` | 仅创建者可读写 | 偏好（单文档模式）|

> **重要**：集合必须在云开发控制台手动创建，云函数 `add()` 不支持隐式建表。

---

## 4. 模块设计

### 4.1 首页（index）

**职责**：资产总览、分类/状态筛选、排序、卡片列表展示。

**关键方法**：
- `applyFilters()`：分类筛选 → 状态筛选 → 排序 → 重算总览（含状态分布联动）
- `sortAssets(assets, field, order)`：支持 6 个排序字段（createdAt/date/days/price/dailyCost/status）
- `confirmSort()`：排序偏好写入 settings 并同步云端

**UI 元素**：
- 顶部总览（总价值、总日均、总数 + 状态分布条）
- 分类筛选横向滚动条
- 状态筛选 Tab（全部/服役中/已退役/已卖出）
- 资产卡片网格（2 列，flex 布局）
- 右下角 FAB 添加按钮（胶囊形）

### 4.2 心愿页（wish）

**职责**：心愿清单展示、新增（底部 sheet）、删除、转资产。

**关键方法**：
- `addWish()`：校验后调用 `app.addWish()`
- `convertToAsset(e)`：弹窗确认 → 跳转 add 页携带 wishId（通过 globalData 查找避免 URL 编码问题）

### 4.3 添加/编辑资产页（add）

**职责**：资产/心愿的新增与编辑，含分类选择、状态管理、成本规则、目标日均、附属项管理、实时预览。

**关键方法**：
- `updatePreview()`：实时计算日均预览（含按次模式）
- `updateTargetPreview()`：目标进度预览（剩余天数 + 预计达成日期）
- `selectTargetMode(e)`：price 模式下自动算 `targetDaily = price / 365`
- `quickSave()`：新增模式下自动保存以获取 editId，便于直接添加附属项

### 4.4 资产详情页（detail）

**职责**：单资产完整详情，含成本曲线 Canvas 绘制、目标进度、附属项标注、卖出/退役时间点。

**关键方法**：
- `computeAll()`：计算主物品 + 附属项合计日均/总价
- `generateCurve(asset, maxPoints=40, totalPrice)`：生成成本曲线（关键点采样 + 均匀插值）
- `computeTarget(asset, dailyCost, days)`：目标进度计算
- `drawChart()` / `_renderChart(ctx, ...)`：Canvas 2D 绘制（对数 Y 轴 + tooltip）
- `onChartTouch(e)`：触摸交互 → 找最近点 → 重绘 tooltip

### 4.5 附属项编辑页（accessory）

**职责**：附属项 CRUD，支持两种日期模式（main/independent）、独立退役/卖出。

**关键方法**：
- `loadAccessoryData(assetId, accessoryId)`
- `onRetiredChange / onSoldChange`：退役/卖出互斥
- `selectDateMode(e)`：选择日期模式
- `saveAccessory()`：区分新增/编辑

### 4.6 趋势统计页（stats）

**职责**：双 Tab 设计——趋势（4 张图表）+ 洞悉（6 类聚合）。

**趋势 Tab 图表**：
1. 资产总值面积图（按购买日累计，延伸到今天）
2. 资产状态堆叠柱状图（金额/数量切换，最近 6 个购买日 + 今天）
3. 新增资产柱状图（最近 7 个购买日，附均值虚线）
4. 日均成本趋势折线图（关键点采样 + 均匀抽样，附平均虚线）

**洞悉 Tab 模块**：
1. 智能卡片（最高/最低日均、持有最久、占比最高分类）
2. 日均排行 Top10（最高/最低切换）
3. 目标进度（ongoing/achieved）
4. 分类分布饼图
5. 持有时长分桶（<180/180-365/365-1095/>1095 天）
6. 保值率列表

### 4.7 设置页（settings）

**职责**：分类管理（CRUD）、偏好设置（千分位、小数位数）、反馈入口。

### 4.8 资产卡片组件（asset-card）

**职责**：可复用卡片组件，接收 `item` 属性，自动计算含附属项的总价/日均/目标进度。

### 4.9 日期选择器组件（date-picker）

**职责**：自定义三列（年/月/日）选择器，处理跨月天数变化、闰年、缓存最新值。

---

## 5. 核心计算公式

### 5.1 日均成本（`app.getDailyCost`）

```
endTime  = (isSold && soldDate)     ? soldDate
         : (isRetired && retiredDate) ? retiredDate
         : today

rawDays  = max(1, ceil((endTime - purchaseTime) / 86400000) + 1)

netPrice = (isSold && soldPrice) ? (price - soldPrice) : price

dailyCost = netPrice / rawDays
```

**状态优先级**：`sold > retired > active`

### 5.2 含附属项日均成本

```
mainDaily = (netPrice ?? price) / days

for acc in accessories (where !acc.excludeDaily):
  if acc.dateMode === 'main':
    mainDaily += accPrice / days                    // 跟随主物品
  else:
    mainDaily += accPrice / accCost.days            // 独立日期
```

### 5.3 含附属项总价

```
totalPrice = (netPrice ?? price)
           + Σ acc.price  (where !acc.excludeTotal)
```

### 5.4 成本曲线生成（`detail.js#generateCurve`）

**关键点集合**：
```
keyDays = {1, totalDays, activeDays, soldDays, soldDays-1}
        ∪ {acc.day, acc.removeDay, acc.day+1 for acc in accessories}
```

**采样**：在相邻关键点间用 `step = (nextKd - kd)/(gaps+1)` 均匀插值，限制总点数 ≤ 40。

**每点 cost 计算**：
```
mainPrice = (i >= soldDays) ? netPrice : price
mainCost  = (i <= activeDays) ? mainPrice / i : mainPrice / activeDays

for acc (where acc.day <= i < acc.removeDay):
  if acc.dateMode === 'main':
    accCost = acc.price / (i<=activeDays ? i : activeDays)
  else:
    accCost = acc.price / max(1, i - acc.day + 1)

curve.push({ day: i, cost: mainCost + Σ accCost })
```

**Y 轴对数变换**：
```
y = pad.top + chartH - ((log10(cost) - yMin) / (yMax - yMin)) * chartH
```

### 5.5 目标进度（`detail.js#computeTarget`）

```
dailyRounded = round(dailyCost * 100) / 100
pctRaw       = (dailyRounded > 0) ? targetDaily / dailyRounded * 100 : 100
pct          = fixDecimal(min(100, round(pctRaw * 100) / 100))

颜色：
  pct >= 100  →  #4CAF50 (绿)
  pct >= 70   →  #FF9800 (橙)
  else        →  #9E9E9E (灰)

totalDaysNeeded = ceil(price / targetDaily)
estDays         = totalDaysNeeded - days
estDate         = now + estDays * 86400000
```

### 5.6 资产状态分布

```
isS = isSold || status === 'sold'
isR = isRetired || status === 'retired'

if (isS)        → sold
else if (isR)   → retired
else            → active

pct = round(count / total * 100 * 100) / 100   // 精度 2 位
```

### 5.7 按次模式日均

```
displayCost = price / useCount
unit = '/次'
```

### 5.8 进度条（值千金率，add.js）

```
barPct = min(100, max(0, 100 - (dailyCost / (price * 0.01)) * 100))
```

### 5.9 保值率（stats.js）

```
retainRate = fixDecimal(round((soldPrice / buyPrice) * 100 * 100) / 100)   // %
```

### 5.10 持有时长分桶

| 桶 | 范围（天）|
|---|---|
| 短期 | `[0, 180)` |
| 中期 | `[180, 365)` |
| 长期 | `[365, 1095)` |
| 资深 | `[1095, ∞)` |

### 5.11 日均成本趋势采样（`stats.js#_computeDailyCostTrend`）

```
keyTimes = {firstTime, nowTs}
         ∪ purchaseTimes
         ∪ {t ± 3d for t in purchaseTimes}
         ∪ soldDates
         ∪ retiredDates

必保留点：firstTime, nowTs, purchaseTimes, soldTimes, retiredTimes
其他点抽样到 total ≤ 20

对每个 tp：
  totalDaily += getDailyCostAt(asset, tp)   // 仅当 asset 已购入
```

### 5.12 综合日均成本（趋势页）

```
avgDaily = Σ (for each asset where !excludeTotal && !excludeDaily):
  daily = (netPrice ?? price) / days
  for acc (where !acc.excludeDaily):
    if acc.dateMode === 'main':  daily += accPrice / days
    else:                         daily += accPrice / accCost.days
```

### 5.13 状态金额百分比

```
totalMoney = activeValue + retiredValue + soldValue || 1
pct = round(value / totalMoney * 100 * 100) / 100   // 精度 2 位
```

### 5.14 Y 轴标签格式化

```
if (val >= 10000)  return (val/10000).toFixed(1) + 'w'
if (val >= 1000)   return (val/1000).toFixed(1) + 'k'
return val.toString()
```

### 5.15 金额格式化

```
money(n):
  dp = settings.decimalPlaces ?? 2
  result = '¥' + round(n).toFixed(dp)   // 四舍五入
  if settings.thousandSeparator:
    result = addThousandSep(result)      // 千分位逗号
  return result
```

### 5.16 闰年判定

```
isLeapYear(y) = (y % 4 === 0 && y % 100 !== 0) || (y % 400 === 0)
```

---

## 6. 云端同步策略

### 6.1 架构：本地优先 + 后台同步

**写入路径**（fire-and-forget）：
```
本地操作 → app.saveLocalData()       // 同步落盘
        → app._cloudAdd/Update/Remove  // 异步写云端（失败仅 console）
```

**启动同步**（`syncFromCloud`）：
```
1. if (!zhile_cloud_migrated):
     migrateLocalToCloud()           // 首次迁移
     setStorageSync('zhile_cloud_migrated', true)
     return                          // 本地已是最新，无需再拉

2. Promise.all([
     getAll(ASSETS),
     getAll(WISHES),
     getAll(CATEGORIES),
     getSettings()
   ])
3. _mergeCloudData(localArr, cloudArr)  // 合并
4. saveLocalData() + computeStatusCounts()
5. _notifySyncDone()                   // 触发页面刷新
```

### 6.2 合并算法（`_mergeCloudData`）

```
merged = {}
for item in localArr: merged[item.id] = item

for item in cloudArr:
  strip {_id, _openid}
  local = merged[item.id]
  if !local:                              merged[id] = item     // 云端新增
  elif item.updatedAt >= local.updatedAt: merged[id] = item     // 云端较新
  else:                                                          // 保留本地

return Object.values(merged).sort((a,b) => b.createdAt - a.createdAt)
```

**冲突解决**：以 `updatedAt` 时间戳为唯一判据，相同则云端胜出。

### 6.3 分页拉取（`db.js#getAll`）

```
total = (await db.count()).total
batchTimes = ceil(total / 20)
tasks = [for i in batchTimes: db.skip(i*20).limit(20).get()]
results = await Promise.all(tasks)
return results.reduce((acc, cur) => acc.concat(cur.data), [])
```

### 6.4 同步回调机制

- 页面 `onLoad` 时 `app.onCloudSyncDone(cb)` 注册回调
- 页面 `onUnload` 时 `app.offCloudSyncDone(cb)` 注销
- 同步完成后 `_notifySyncDone()` 遍历回调并触发页面 `refreshData / loadWishes / computeTrendData` 等

---

## 7. 设计系统（Design Tokens）

所有 Design Tokens 在 [app.wxss](file:///e:/trae/design/zhile-miniapp/app.wxss) `page` 选择器下定义。

### 7.1 中性色（Neutral）

| Token | 值 | 用途 |
|---|---|---|
| `--n950` | `#0a0a0a` | 最深文字（标题）|
| `--n900` | `#1a1a1a` | 主文字、主按钮 |
| `--n800` | `#2d2d2d` | 深色背景渐变 |
| `--n700` | `#333333` | 次要文字 |
| `--n600` | `#555555` | 辅助文字 |
| `--n500` | `#666666` | 标签文字 |
| `--n400` | `#999999` | 占位符、禁用 |
| `--n300` | `#cccccc` | 分隔符 |
| `--n200` | `#e0e0e0` | 边框 |
| `--n150` | `#eeeeee` | 浅分隔 |
| `--n100` | `#f0f0f0` | 浅背景 |
| `--n50`  | `#f5f5f5` | 页面背景 |

### 7.2 语义色（Semantic）

| Token | 值 | 语义 |
|---|---|---|
| `--accent` | `#4CAF50` | 品牌绿、成功、服役中 |
| `--accent-light` | `#E8F5E9` | 绿色浅底 |
| `--accent-dark` | `#388E3C` | 绿色深色（文字）|
| `--accent-gradient-end` | `#66BB6A` | 渐变终止色 |
| `--accent-light-active` | `#C8E6C9` | 绿色按下态 |
| `--orange` | `#FF9800` | 橙、退役、警告 |
| `--orange-light` | `#FFF3E0` | 橙色浅底 |
| `--orange-gradient-end` | `#FFC107` | 橙色渐变终止 |
| `--red` | `#EF4444` | 红、删除、排除 |
| `--red-bg` | `#FEF2F2` | 红色浅底 |
| `--red-bg-active` | `#FECACA` | 红色按下态 |
| `--blue` | `#3B82F6` | 蓝（CAT_COLORS 备用）|
| `--blue-bg` | `#EFF6FF` | 蓝色浅底 |
| `--purple-light` | `#F3E5F5` | 紫色浅底 |
| `--sold-gray` | `#9E9E9E` | 已卖出灰 |

**颜色语义规范**：
- 绿 = 品牌/成功/服役中
- 橙 = 退役/警告
- 灰（`--sold-gray`）= 已卖出
- 红 = 删除/排除
- 靛蓝（`#6366F1`）= 成本相关（曲线、标记点）
- 紫（`#9C27B0`）= 新增资产
- 青（`#06B6D4`）= 分类色（避免与蓝冲突）

### 7.3 背景与卡片

| Token | 值 | 用途 |
|---|---|---|
| `--bg` | `#f5f5f5` | 页面背景 |
| `--card` | `#FFFFFF` | 卡片背景 |
| `--card-hover` | `#FAFAFA` | 卡片悬停 |

### 7.4 阴影（Shadow）

| Token | 值 | 用途 |
|---|---|---|
| `--sh-xs` | `0 1px 2px rgba(0,0,0,0.04)` | 轻微（小按钮）|
| `--sh-sm` | `0 1px 4px rgba(0,0,0,0.06)` | 卡片默认 |
| `--sh-md` | `0 4px 12px rgba(0,0,0,0.08)` | 浮层 |
| `--sh-lg` | `0 12px 40px rgba(0,0,0,0.12)` | 模态框 |

### 7.5 圆角（Radius）

| Token | 值 | 用途 |
|---|---|---|
| `--r-sm` | `8px` | 小元素 |
| `--r-md` | `10px` | 输入框 |
| `--r-lg` | `12px` | 卡片 |
| `--r-xl` | `16px` | 大卡片、sheet |
| `--r-pill` | `999px` | 胶囊、FAB |

### 7.6 间距（Spacing）

| Token | 值 | 用途 |
|---|---|---|
| `--sp1` | `4px` | 最小 |
| `--sp1_5` | `6px` | 半步长 |
| `--sp2` | `8px` | 紧凑 |
| `--sp3` | `12px` | 常规 |
| `--sp3_5` | `14px` | 半步长 |
| `--sp4` | `16px` | 标准 |
| `--sp5` | `20px` | 宽松 |
| `--sp6` | `24px` | 区块 |
| `--sp8` | `32px` | 大区块 |
| `--sp10` | `40px` | 最大、FAB bottom |

### 7.7 字体（Font）

| Token | 值 | 用途 |
|---|---|---|
| `--ff` | `-apple-system, ...` | 字体族 |
| `--fs-xxs` | `10px` | 极小 |
| `--fs-xs` | `11px` | 超小 |
| `--fs-sm` | `12px` | 小 |
| `--fs-label` | `13px` | 标签 |
| `--fs-caption` | `14px` | 说明 |
| `--fs-body` | `14px` | 正文 |
| `--fs-md` | `15px` | 中 |
| `--fs-lg` | `18px` | 大 |
| `--fs-xl` | `22px` | 标题 |
| `--fs-2xl` | `24px` | 大标题 |
| `--fs-3xl` | `30px` | 超大 |
| `--fs-hero` | `36px` | 英雄 |
| `--fs-empty` | `48px` | 空状态图标 |

---

## 8. 样式清单

### 8.1 全局通用类（app.wxss）

| 类名 | 用途 | 关键属性 |
|---|---|---|
| `.card` | 通用卡片 | `bg:--card; radius:--r-lg; padding:--sp6; shadow:--sh-sm` |
| `.section-label` | 区块标签 | `fs:--fs-label; color:--n500; padding:--sp5 --sp4 --sp2` |
| `.pill` | 胶囊标签 | `padding:--sp1 --sp3; radius:--r-pill; fs:--fs-label` |
| `.divider` | 分隔线 | `height:1px; bg:--n100; margin:--sp3 0` |
| `.btn` | 按钮基类 | `inline-flex; padding:--sp3 --sp6; radius:--r-pill; fw:600` |
| `.btn-primary` | 主按钮 | `bg:--n900; color:--card` |
| `.btn-secondary` | 次按钮 | `bg:--n100; color:--n900` |
| `.btn-ghost` | 幽灵按钮 | `color:--n600` |
| `.tag` | 标签基类 | `inline-flex; padding:3px 12px; radius:--r-pill` |
| `.tag-active` | 服役中标签 | `bg:--accent-light; color:--accent-dark` |
| `.tag-retired` | 退役标签 | `bg:--orange-light; color:--orange` |
| `.tag-sold` | 已卖出标签 | `bg:--n100; color:--sold-gray` |
| `.form-input` | 表单输入框 | `padding:--sp3 --sp4; radius:--r-md; bg:--n50; border:1.5px transparent` |
| `.form-input-focus` | 输入框聚焦 | `border-color:--n400; bg:--card` |
| `.toast` | Toast 提示 | `fixed; top/left:50%; bg:rgba(0,0,0,0.75); padding:20px 32px` |
| `.empty-state` | 空状态 | `text-align:center; padding:--sp10 --sp6; color:--n500` |
| `.empty-icon` | 空状态图标 | `fs:--fs-empty; mb:--sp3` |
| `.flex-center` | 居中 flex | `flex; center center` |
| `.flex-between` | 两端对齐 | `flex; center space-between` |
| `.flex-col` | 纵向 flex | `flex; column` |
| `.safe-bottom` | 安全区底部 | `padding-bottom:env(safe-area-inset-bottom)` |
| `.page` | 页面容器 | `min-height:100vh; bg:--bg` |

### 8.2 共享组件类（跨页面复用）

| 类名 | 用途 | 关键属性 |
|---|---|---|
| `.page-header` | 吸顶模糊头部 | `sticky; top:0; z:100; bg:rgba(245,245,245,0.85); backdrop-filter:blur(16px)` |
| `.page-header-bar` | 头部工具栏 | `flex; space-between; padding:--sp3 --sp4; height:44px` |
| `.page-header-title` | 头部标题 | `fs:--fs-lg; fw:700; color:--n900` |
| `.page-header-back` | 返回按钮 | `40×40; radius:50%; bg:--card; shadow:--sh-xs` |
| `.page-header-save` | 保存按钮 | `padding:--sp2 --sp5; radius:--r-pill; bg:--n900` |
| `.fab-add` | 浮动添加按钮 | `fixed; right:--sp5; bottom:--sp10; h:48px; radius:--r-pill; gradient bg` |
| `.fab-icon` | FAB 加号 | `16×16; ::before/::after 画十字` |
| `.fab-text` | FAB 文字 | `fs:--fs-caption; fw:600; color:--card` |
| `.mask` | 遮罩层 | `fixed; inset:0; z:500; bg:rgba(0,0,0,0.4); opacity:0 → 1` |
| `.sheet` | 底部弹层 | `fixed; bottom:0; z:501; radius:--r-xl --r-xl 0 0; translateY(100% → 0)` |
| `.sheet-header` | sheet 头部 | `flex; space-between; padding:--sp4 --sp5 --sp2` |
| `.sheet-title` | sheet 标题 | `fs:--fs-lg; fw:700` |
| `.sheet-close` | 关闭按钮 | `32×32; radius:50%; color:--n400` |
| `.form-section` | 表单区块 | `bg:--card; radius:--r-lg; margin:0 --sp4 --sp3; shadow:--sh-sm` |
| `.form-row` | 表单行 | `flex; padding:--sp3_5 --sp4; border-bottom:0.5px --n200; min-height:48px` |
| `.form-label` | 表单标签 | `fs:--fs-caption; fw:500; color:--n700` |
| `.switch-sm` | 小开关 | `transform:scale(0.8); origin:right center` |
| `.switch-md` | 中开关 | `40×22 !important; transform:scale(0.9)` |
| `.section-title` | 区块标题 | `fs:--fs-label; fw:600; color:--n500; padding:--sp4 --sp4 --sp2` |
| `.modal` | 模态框 | `fixed; center; z:1000; radius:--r-xl; shadow:--sh-lg` |

### 8.3 页面私有样式

#### 首页（index.wxss）

| 类名 | 用途 |
|---|---|
| `.page-index` | 首页容器 |
| `.summary-card` | 总览卡片 |
| `.summary-amount` | 总价值数字 |
| `.summary-meta` | 总览副信息 |
| `.status-bar` | 状态分布条 |
| `.status-bar-seg` | 状态分布段（绿/橙/灰）|
| `.cat-scroll` | 分类横向滚动 |
| `.cat-item` | 分类项 |
| `.cat-item.active` | 选中分类 |
| `.filter-tabs` | 状态筛选 Tab |
| `.filter-tab` | 单个 Tab |
| `.asset-grid` | 资产网格（flex 2 列）|
| `.asset-card` | 资产卡片 |
| `.asset-card.has-progress` | 有进度条的卡片（padding-bottom:28px）|
| `.ac-header` | 卡片头部 |
| `.ac-icon` | 卡片图标 |
| `.ac-name` | 物品名 |
| `.ac-status-dot` | 状态点 |
| `.ac-price` | 价格 |
| `.ac-daily` | 日均成本 |
| `.ac-days` | 天数 |
| `.ac-progress` | 进度条（absolute 定位）|
| `.ac-progress-bar` | 进度条轨道 |
| `.ac-progress-fill` | 进度条填充 |
| `.ac-progress-label` | 进度条标签 |

#### 心愿页（wish.wxss）

| 类名 | 用途 |
|---|---|
| `.page-wish` | 心愿页容器 |
| `.wish-summary` | 心愿总览 |
| `.wish-list` | 心愿列表 |
| `.wish-item` | 心愿卡片 |
| `.wish-icon` | 心愿图标 |
| `.wish-name` | 心愿名 |
| `.wish-price` | 心愿价格 |
| `.wish-actions` | 操作按钮区 |
| `.add-wish-sheet` | 添加心愿底部 sheet |
| `.awa-handle` | sheet 顶部把手 |
| `.form-field` | 表单字段 |

#### 添加页（add.wxss）

| 类名 | 用途 |
|---|---|
| `.page-add` | 添加页容器 |
| `.add-section` | 表单区块 |
| `.cat-dropdown` | 分类下拉 |
| `.cat-option` | 分类选项 |
| `.emoji-trigger` | Emoji 触发器 |
| `.emoji-panel` | Emoji 面板 |
| `.status-switch` | 状态开关组 |
| `.preview-card` | 预览卡片 |
| `.preview-row` | 预览行 |
| `.preview-bar` | 预览进度条 |
| `.target-preview` | 目标预览 |
| `.accessory-list` | 附属项列表 |
| `.accessory-item` | 附属项项 |

#### 详情页（detail.wxss）

| 类名 | 用途 |
|---|---|
| `.page-detail` | 详情页容器 |
| `.detail-header` | 头部 |
| `.detail-icon` | 大图标 |
| `.detail-name` | 物品名 |
| `.detail-meta` | 元信息 |
| `.price-card` | 价格卡片 |
| `.chart-card` | 图表卡片 |
| `.chart-canvas` | Canvas |
| `.tooltip` | 图表 tooltip |
| `.target-card` | 目标卡片 |
| `.target-progress` | 目标进度条 |
| `.acc-list` | 附属项列表 |
| `.acc-item` | 附属项项 |

#### 趋势页（stats.wxss）

| 类名 | 用途 |
|---|---|
| `.page-stats` | 趋势页容器 |
| `.tab-bar` | 顶部 Tab |
| `.tab-item` | Tab 项 |
| `.stat-card` | 统计卡片 |
| `.stat-card-header` | 卡片头部 |
| `.stat-card-metrics` | 指标行 |
| `.stat-metric` | 单指标 |
| `.sm-label` | 指标标签 |
| `.sm-value` | 指标值 |
| `.chart-area` | 图表区域 |
| `.chart-canvas` | Canvas |
| `.chart-tooltip` | 图表 tooltip |
| `.status-mode-switch` | 金额/数量切换 |
| `.status-detail` | 状态详情行 |
| `.status-detail-row` | 单行 |
| `.sd-dot` | 状态点 |
| `.sd-dot-active/retired/sold` | 三色点 |
| `.sd-label` | 标签 |
| `.sd-value` | 值 |
| `.sd-pct` | 百分比 |

#### 设置页（settings.wxss）

| 类名 | 用途 |
|---|---|
| `.page-settings` | 设置页容器 |
| `.settings-section` | 设置区块 |
| `.settings-row` | 设置行 |
| `.cat-list` | 分类列表 |
| `.cat-item` | 分类项 |
| `.cat-count` | 分类计数 |
| `.feedback-card` | 反馈卡片 |
| `.qr-image` | 二维码图片 |

#### 资产卡片组件（asset-card.wxss）

| 类名 | 用途 |
|---|---|
| `.asset-card` | 卡片根 |
| `.ac-top` | 顶部行 |
| `.ac-icon-wrap` | 图标容器 |
| `.ac-info` | 信息区 |
| `.ac-name-row` | 名称行 |
| `.ac-name` | 物品名 |
| `.ac-price` | 价格 |
| `.ac-bottom` | 底部行 |
| `.ac-daily` | 日均 |
| `.ac-days` | 天数 |
| `.ac-progress` | 进度条 |

#### 日期选择器组件（date-picker.wxss）

| 类名 | 用途 |
|---|---|
| `.date-picker` | 选择器根 |
| `.picker-col` | 列 |
| `.picker-item` | 项 |

---

## 9. 层级（z-index）规范

| 层级 | z-index | 用途 |
|---|---|---|
| 内容层 | `auto` | 普通卡片、列表 |
| 吸顶头部 | `100` | `.page-header` |
| FAB | `100` | `.fab-add` |
| 遮罩 | `500` | `.mask` |
| 底部弹层 | `501` | `.sheet` |
| 模态遮罩 | `900` | `.modal-mask` |
| 模态框 | `1000` | `.modal` |
| Toast | `9999` | `.toast` |

---

## 10. 上线检查清单

### 10.1 云开发配置

- [x] 云环境 ID：`cloud1-d4gydx64n7e97444c`
- [x] 4 个集合手动创建：`assets` / `wishes` / `categories` / `settings`
- [x] 集合权限：仅创建者可读写
- [x] `wx.cloud.init()` 在 `app.js#onLaunch` 调用

### 10.2 数据完整性

- [x] 本地缓存 key：`zhile_assets` / `zhile_wishes` / `zhile_categories` / `zhile_settings` / `zhile_cloud_migrated`
- [x] 云端合并以 `updatedAt` 为冲突判据
- [x] 首次迁移由 `zhile_cloud_migrated` 标志位控制（仅执行一次）

### 10.3 主题一致性

- [x] 所有页面使用 app.wxss 的 Design Tokens
- [x] 颜色语义统一（绿=品牌、橙=退役、灰=已卖出、红=删除、靛蓝=成本、紫=新增）
- [x] Canvas 颜色与 CSS 变量语义保持一致
- [x] 间距统一使用 `--sp1` ~ `--sp10`

### 10.4 交互完整性

- [x] 首页卡片等宽、间隙统一、有/无进度条高度独立
- [x] FAB 位置统一（`bottom: --sp10`）
- [x] 心愿页添加表单改为底部 sheet
- [x] 所有 tabBar 页面注册 `onCloudSyncDone` 回调

---

**文档结束**
