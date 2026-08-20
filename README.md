# 值了 zhile

> 让每一笔消费都值得 —— 个人资产日均成本追踪工具

「值了」是一款微信小程序，核心理念是帮你算清"这件东西到底值不值"。通过记录购买的物品及其附属配件，自动计算「日均成本」并可视化成本下降趋势，辅助消费决策。

买了个 2000 块的耳机用了 365 天，日均成本 5.5 元 —— 这笔消费就「值了」。

---

## 功能特性

### 核心能力

- **资产管理**：记录物品价格、购买日期、分类、状态，支持嵌套附属项（耳机套、保护壳等）
- **日均成本计算**：支持「按天」和「按次」两种成本规则，含附属项独立/跟随主物品日期计算
- **成本曲线可视化**：Canvas 2D 自绘对数 Y 轴曲线，支持触摸 tooltip 交互
- **目标日均追踪**：设定目标日均成本，实时显示进度和预计达成日期
- **心愿清单**：想买的东西先记着，一键转为资产开始追踪
- **趋势统计**：4 张图表（总值面积图 / 状态堆叠柱状图 / 新增柱状图 / 日均折线图）+ 6 类洞悉聚合
- **本地优先 + 云端同步**：支持多端同步、离线可用，以 `updatedAt` 时间戳解决冲突

### 页面一览

| 页面 | 职责 |
|---|---|
| 首页 (index) | 资产总览、分类/状态筛选、6 字段排序、卡片网格 |
| 心愿 (wish) | 心愿清单、底部 sheet 新增、一键转资产 |
| 添加 (add) | 资产/心愿新增编辑、实时预览、附属项管理 |
| 详情 (detail) | 成本曲线 Canvas、目标进度、附属项标注 |
| 附属项 (accessory) | 附属项 CRUD，支持独立日期模式 |
| 趋势 (stats) | 双 Tab 设计：趋势图表 + 洞悉聚合 |
| 设置 (settings) | 分类管理、偏好设置（千分位/小数位） |

---

## 技术栈

| 层 | 技术 |
|---|---|
| 视图 | WXML + WXSS + 原生 Component |
| 逻辑 | JavaScript (ES6+) |
| 图表 | Canvas 2D API（自绘，零第三方依赖）|
| 存储 | wx.setStorageSync（本地）+ wx.cloud.database（云端）|
| 后端 | 微信云开发 CloudBase（无独立服务器）|

**零第三方依赖**，全部代码原生实现，包含自绘 Canvas 图表、自定义日期选择器、资产卡片组件。

---

## 目录结构

```
zhile-miniapp/
├── app.js                    # 全局逻辑、数据中枢、云端同步
├── app.json                  # 路由配置、tabBar
├── app.wxss                  # 全局样式、Design Tokens 定义
├── pages/
│   ├── index/                # 首页（资产总览）
│   ├── wish/                 # 心愿页
│   ├── add/                  # 添加/编辑资产
│   ├── detail/               # 资产详情（成本曲线）
│   ├── accessory/            # 附属项编辑
│   ├── stats/                # 趋势统计
│   └── settings/             # 设置
├── components/
│   ├── asset-card/           # 可复用资产卡片
│   └── date-picker/          # 自定义三列日期选择器
├── utils/
│   ├── util.js               # 格式化、日期解析、曲线工具
│   ├── db.js                 # 云数据库封装（分页拉取、CRUD）
│   └── emoji.js              # Emoji 数据
├── assets/                   # tabBar 图标
├── SDD.md                    # 软件开发设计文档（完整）
└── 隐私政策.txt               # 隐私保护指引参考文本
```

---

## 快速开始

### 环境要求

- 微信开发者工具（最新稳定版）
- 微信小程序账号（[注册地址](https://mp.weixin.qq.com/)）
- 微信云开发环境（开发者工具内一键开通，个人主体免费）

### 运行步骤

1. **克隆仓库**

```bash
git clone https://github.com/your-username/zhile-miniapp.git
```

2. **导入项目**

打开微信开发者工具 → 导入项目 → 选择仓库目录 → 在「AppID」栏填入你自己的小程序 AppID（会覆盖 `project.config.json` 中的默认值）。

3. **开通云开发（可选，但推荐）**

开发者工具工具栏 → 点击「云开发」→ 开通 → 记住你的**环境 ID**。

> 不想开云开发也行，小程序会自动降级为纯本地模式，数据只存在本机。

4. **替换云环境 ID**

打开 `app.js`，将第 9 行的环境 ID 替换为上一步拿到的值：

```js
wx.cloud.init({ env: '你的云环境ID', traceUser: false })
```

5. **创建数据库集合**

云开发控制台 → 数据库 → 点击「+」手动创建以下 4 个集合，每个集合的「权限设置」改为「仅创建者可读写」：

| 集合名 | 权限 |
|---|---|
| `assets` | 仅创建者可读写 |
| `wishes` | 仅创建者可读写 |
| `categories` | 仅创建者可读写 |
| `settings` | 仅创建者可读写 |

6. **运行**

点击「编译」，模拟器中即可预览。首次启动会自动初始化默认分类。

---

## 核心设计

### 日均成本公式

```
endTime  = sold > retired > active 三态优先级
rawDays  = max(1, ceil((endTime - purchaseTime) / 86400000) + 1)
netPrice = (isSold && soldPrice) ? (price - soldPrice) : price
dailyCost = netPrice / rawDays
```

### 成本曲线生成

关键点采样 + 均匀插值，限制总点数 ≤ 40，Y 轴对数变换避免早期高值压扁曲线：

```
y = padTop + chartH - ((log10(cost) - yMin) / (yMax - yMin)) * chartH
```

### 云端同步策略

本地优先架构，写入 fire-and-forget，启动时异步拉取云端数据合并：

```
写入：本地操作 → saveLocalData() → _cloudAdd/Update/Remove（异步，失败仅日志）
启动：syncFromCloud() → 首次迁移 → getAll 分页拉取 → _mergeCloudData（updatedAt 判据）
```

完整设计文档见 [SDD.md](SDD.md)，包含数据模型、16 个计算公式、设计系统 Design Tokens、样式清单等。

---

## 设计系统

项目内置完整的 Design Tokens 体系（定义在 `app.wxss` 的 `page` 选择器）：

- **中性色** 12 级（`--n50` ~ `--n950`）
- **语义色**：绿=品牌/服役中、橙=退役、灰=已卖出、红=删除、靛蓝=成本
- **间距** 10 级（`--sp1` 4px ~ `--sp10` 40px）
- **圆角** 5 级（`--r-sm` 8px ~ `--r-pill` 999px）
- **阴影** 4 级（`--sh-xs` ~ `--sh-lg`）
- **z-index 规范** 7 层（内容层 → 吸顶头部 → FAB → 遮罩 → 弹层 → 模态 → Toast）

---

## 开发指南

### 本地开发

无需登录、无需鉴权，打开即用。数据存储在本地缓存，云开发可选（未开通时自动降级为纯本地模式）。

### 调试技巧

- 清除本地缓存：开发者工具 → 清除全部缓存
- 测试云端同步冲突：两台设备登录同账号，分别修改同一条资产
- Canvas 图表调试：在 `detail.js` 的 `drawChart()` 加断点查看采样点

### 代码风格

- 页面逻辑统一用 `Page({})`，组件用 `Component({})`
- 数据流：UI → `setData` → `app.globalData` → `saveLocalData()` → 云端异步
- 云端回调：页面 `onLoad` 注册 `app.onCloudSyncDone(cb)`，`onUnload` 注销

---

## 贡献

欢迎提交 Issue 和 PR。参与贡献请阅读 [贡献指南](CONTRIBUTING.md)。

### 贡献者

- 感谢所有让这个项目变得更好的人

---

## 开源协议

[MIT License](LICENSE) - 自由使用、修改、分发。

---

## 致谢

「值了」的灵感来自一个朴素的问题：这件东西买了这么久，到底值不值？

希望这个工具能帮你回答同样的问题。
