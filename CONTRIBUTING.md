# 贡献指南

感谢你对「值千金」项目的关注！欢迎任何形式的贡献。

## 行为准则

请保持友善和尊重，我们欢迎所有背景的贡献者。

---

## 如何贡献

### 提交 Issue

发现 Bug 或有新功能想法？请提交 Issue：

- **Bug 报告**：描述问题、复现步骤、预期行为、实际行为、环境信息（开发者工具版本、基础库版本、机型）
- **功能建议**：描述使用场景、期望效果，最好附上简单草图

### 提交 Pull Request

1. **Fork** 本仓库
2. 创建分支：`git checkout -b feature/your-feature` 或 `fix/your-fix`
3. 提交修改：`git commit -m 'feat: 添加xxx功能'`
4. 推送分支：`git push origin feature/your-feature`
5. 提交 PR，描述改动内容

### Commit 规范

| 前缀 | 用途 | 示例 |
|---|---|---|
| `feat` | 新功能 | `feat: 添加资产导出功能` |
| `fix` | Bug 修复 | `fix: 修复闰年日期计算错误` |
| `style` | 样式调整 | `style: 调整卡片间距` |
| `refactor` | 重构 | `refactor: 抽取曲线采样逻辑` |
| `docs` | 文档 | `docs: 更新 README` |
| `chore` | 杂项 | `chore: 添加 .gitignore` |

---

## 开发规范

### 代码风格

- 页面用 `Page({})`，组件用 `Component({})`
- 方法名用驼峰命名，私有方法加 `_` 前缀（如 `_renderChart`）
- WXSS 类名用 kebab-case（如 `.asset-card`）
- 注释用中文，关键计算逻辑必须写注释说明公式来源

### 设计规范

- 颜色使用 `app.wxss` 中的 Design Tokens（`var(--n900)`），不要硬编码颜色值
- 间距使用 `--sp1` ~ `--sp10`，不要写魔法数字
- 新增 UI 遵循现有设计语言：卡片圆角 `--r-lg`、阴影 `--sh-sm`

### 测试清单

提交前请在真机上验证：

- [ ] 首页资产列表正常渲染
- [ ] 添加/编辑资产流程完整
- [ ] 详情页成本曲线绘制正常
- [ ] 趋势页 4 张图表渲染正常
- [ ] 云端同步正常（多端数据一致）
- [ ] 空数据状态展示正常
- [ ] 无控制台报错

---

## 项目结构说明

详见 [README.md](README.md) 的目录结构和 [SDD.md](SDD.md) 的完整设计文档。

如果有任何疑问，欢迎在 Issue 中讨论。
