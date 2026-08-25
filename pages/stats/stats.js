// pages/stats/stats.js
const { format, fixDecimal, parseLocalDate } = require('../../utils/util')
const app = getApp()

// Chart colors
const CAT_COLORS = ['#4CAF50', '#06B6D4', '#FF9800', '#9C27B0', '#E91E63', '#00BCD4', '#FF5722', '#795548']

Page({
  data: {
    scrollHeight: '100vh',
    activeTab: 'trends',
    timeFilter: 'all',
    // Trend page
    trend: {
      totalValueText: '¥0.00',
      totalCount: 0,
      // 资产状态
      statusMode: 'money', // money | count
      activeValue: 0,
      retiredValue: 0,
      soldValue: 0,
      activePct: 0,
      retiredPct: 0,
      soldPct: 0,
      activeValueText: '¥0.00',
      retiredValueText: '¥0.00',
      soldValueText: '¥0.00',
      activeCount: 0,
      retiredCount: 0,
      soldCount: 0,
      activeCountPct: 0,
      retiredCountPct: 0,
      soldCountPct: 0,
      // 新增资产
      newTotalText: '¥0.00',
      newCount: 0,
      // 平均成本
      avgDailyText: '¥0.00/天'
    },
    // Insight page
    insight: {
      smartCards: [],
      // 日均排行
      rankMode: 'highest', // highest | lowest
      rankList: [],
      rankTotalText: '¥0.00',
      rankTotalCount: 0,
      // 目标进度
      targetTab: 'ongoing', // ongoing | achieved
      targetList: [],
      // 资产类型分布
      catDist: [],
      // 持有时长
      holdGroups: [],
      // 保值率
      retainList: []
    },
    // 图表 tooltip
    tooltip: { chart: '', x: 0, y: 0, label: '', value: '' }
  },

  onLoad() {
    const sysInfo = wx.getSystemInfoSync()
    const tabBarHeight = 50
    this.setData({ scrollHeight: (sysInfo.windowHeight - tabBarHeight) + 'px' })
    this._syncCb = () => {
      this.computeTrendData()
      this.computeInsightData()
      setTimeout(() => { this.drawAllCharts() }, 300)
    }
    app.onCloudSyncDone(this._syncCb)
  },

  onUnload() {
    app.offCloudSyncDone(this._syncCb)
  },

  onShow() {
    this.computeTrendData()
    this.computeInsightData()
    setTimeout(() => {
      this.drawAllCharts()
    }, 300)
  },

  // ── Tab Switching ──
  switchTab(e) {
    const tab = e.currentTarget.dataset.tab
    if (tab === this.data.activeTab) return
    this.setData({ activeTab: tab })
    if (tab === 'trends') {
      setTimeout(() => { this.drawAllCharts() }, 300)
    }
  },

  // ── Time Filter ──
  selectTime(e) {
    const filter = e.currentTarget.dataset.filter
    if (filter === this.data.timeFilter) return
    this.setData({ timeFilter: filter })
    this.computeTrendData()
    setTimeout(() => { this.drawAllCharts() }, 100)
  },

  // ── 资产状态 金额/数量 切换 ──
  switchStatusMode() {
    const mode = this.data.trend.statusMode === 'money' ? 'count' : 'money'
    this.setData({ 'trend.statusMode': mode })
    setTimeout(() => { this.drawStatusChart() }, 50)
  },

  // ── 图表点击 - canvas 内绘制 tooltip ──
  onChartTap(e) {
    const chartType = e.currentTarget.dataset.chart
    const touch = e.changedTouches && e.changedTouches[0] ? e.changedTouches[0] : (e.touches && e.touches[0] ? e.touches[0] : null)
    if (!touch) return

    const cp = this._chartPoints && this._chartPoints[chartType]
    if (!cp) return

    const data = this._trendChartData
    if (!data) return

    // 资产状态堆叠柱状图点击
    if (chartType === 'status') {
      const query = wx.createSelectorQuery()
      query.select('#chartArea-status').boundingClientRect()
      query.exec((res) => {
        if (!res || !res[0]) return
        const areaRect = res[0]
        const clickX = touch.clientX - areaRect.left
        const idx = Math.floor((clickX - cp.pad.left) / cp.groupW)
        const clampedIdx = Math.max(0, Math.min(cp.labels.length - 1, idx))

        const fullLabels = data.statusData.fullLabels || cp.labels
        const dateLabel = fullLabels[clampedIdx] || cp.labels[clampedIdx]
        const isMoney = cp.isMoney
        const activeVal = isMoney ? format.money(cp.av[clampedIdx]) : (cp.av[clampedIdx] + '件')
        const retiredVal = isMoney ? format.money(cp.rv[clampedIdx]) : (cp.rv[clampedIdx] + '件')
        const soldVal = isMoney ? format.money(cp.sv[clampedIdx]) : (cp.sv[clampedIdx] + '件')

        this._tooltipInfo = { chartType, idx: clampedIdx, label: dateLabel, value: activeVal, statusVals: { activeVal, retiredVal, soldVal, isMoney } }
        this._redrawChart(chartType, clampedIdx, dateLabel, activeVal)

        clearTimeout(this._tooltipTimer)
        this._tooltipTimer = setTimeout(() => {
          this._tooltipInfo = null
          this._redrawChart(chartType)
        }, 3000)
      })
      return
    }

    if (!cp.points || cp.points.length === 0) return

    let labels, values, fullLabels, formatter
    if (chartType === 'value' && data.valueTrend) {
      labels = data.valueTrend.labels
      values = data.valueTrend.values
      fullLabels = data.valueTrend.fullLabels
      formatter = (v) => format.money(v)
    } else if (chartType === 'new' && data.newByMonth) {
      labels = data.newByMonth.labels
      values = data.newByMonth.values
      fullLabels = data.newByMonth.fullLabels
      formatter = (v) => format.money(v)
    } else if (chartType === 'daily' && data.dailyCostTrend) {
      labels = data.dailyCostTrend.labels
      values = data.dailyCostTrend.values
      fullLabels = data.dailyCostTrend.fullLabels || labels
      formatter = (v) => format.dailyCost(v) + '/天'
    } else return

    if (!labels || labels.length === 0) return

    const query = wx.createSelectorQuery()
    query.select('#chartArea-' + chartType).boundingClientRect()
    query.exec((res) => {
      if (!res || !res[0]) return
      const areaRect = res[0]
      const clickX = touch.clientX - areaRect.left

      const padLeft = 12
      const areaW = areaRect.width - padLeft - 12

      let idx = 0
      if (chartType === 'new' && cp.groupW) {
        const groupW = areaW / labels.length
        idx = Math.floor((clickX - padLeft) / groupW)
        idx = Math.max(0, Math.min(labels.length - 1, idx))
      } else {
        const spacing = areaW / (labels.length - 1 || 1)
        idx = Math.round((clickX - padLeft) / spacing)
        idx = Math.max(0, Math.min(labels.length - 1, idx))
      }

      const label = fullLabels ? (fullLabels[idx] || labels[idx]) : labels[idx]

      // 资产总值：tooltip 直接显示累计总值
      let value
      if (chartType === 'value' && data.valueTrend && data.valueTrend.itemValues) {
        const cumVal = values[idx]
        value = format.money(cumVal)
      } else {
        value = formatter(values[idx])
      }

      // 保存 tooltip 信息并重绘
      this._tooltipInfo = { chartType, idx, label, value }
      this._redrawChart(chartType, idx, label, value)

      clearTimeout(this._tooltipTimer)
      this._tooltipTimer = setTimeout(() => {
        this._tooltipInfo = null
        this._redrawChart(chartType)
      }, 3000)
    })
  },

  // 重绘图表 + canvas tooltip
  _redrawChart(chartType, tipIdx, tipLabel, tipValue) {
    if (chartType === 'value') this.drawValueTrendChart(tipIdx, tipLabel, tipValue)
    else if (chartType === 'new') this.drawNewAssetsChart(tipIdx, tipLabel, tipValue)
    else if (chartType === 'daily') this.drawDailyCostTrendChart(tipIdx, tipLabel, tipValue)
    else if (chartType === 'status') this._drawStatusTooltip(tipIdx, tipLabel, tipValue)
  },

  // ── 日均排行 最高/最低 切换 ──
  switchRankMode() {
    const mode = this.data.insight.rankMode === 'highest' ? 'lowest' : 'highest'
    this.setData({ 'insight.rankMode': mode })
    this._buildRankList()
  },

  // ── 目标进度 Tab ──
  switchTargetTab(e) {
    const tab = e.currentTarget.dataset.tab
    if (tab === this.data.insight.targetTab) return
    this.setData({ 'insight.targetTab': tab })
  },

  // ═══════════ 趋势数据计算 ═══════════
  computeTrendData() {
    const assets = app.globalData.assets.filter(a => a.assetType !== 'wish')
    const timeFilter = this.data.timeFilter
    let filtered = assets
    if (timeFilter !== 'all') {
      const now = new Date()
      const nowTs = now.getTime()
      let days = 0
      if (timeFilter === 'month') {
        // 本月
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime()
        filtered = assets.filter(a => {
          const t = this._getAssetTime(a)
          return t >= monthStart
        })
      } else {
        days = timeFilter === '7d' ? 7 : timeFilter === '30d' ? 30 : timeFilter === '90d' ? 90 : 365
        const cutoff = nowTs - days * 86400000
        filtered = assets.filter(a => {
          const t = this._getAssetTime(a)
          return t >= cutoff
        })
      }
    }

    // 总资产 = 所有物品购买价总和（含附属项），但 sold 用净价
    let totalValue = 0
    filtered.forEach(a => {
      if (a.excludeTotal) return
      let price = a.price || 0
      if (a.isSold || a.status === 'sold') {
        const cost = app.getDailyCost(a)
        price = cost.netPrice
      }
      if (a.accessories && a.accessories.length > 0) {
        a.accessories.forEach(acc => { if (!acc.excludeTotal) price += (acc.price || 0) })
      }
      totalValue += price
    })

    // 是否存在某状态的物品（不管 excludeTotal，用于显示状态行）
    const hasRetired = filtered.some(a => (a.isRetired || a.status === 'retired') && !(a.isSold || a.status === 'sold'))
    const hasSold = filtered.some(a => (a.isSold || a.status === 'sold'))
    const hasActive = filtered.some(a => !(a.isRetired || a.status === 'retired') && !(a.isSold || a.status === 'sold'))

    // 资产状态分布（排除 excludeTotal，不计入资产的物品不参与金额和百分比）
    const soldAssets = filtered.filter(a => (a.isSold || a.status === 'sold') && !a.excludeTotal)
    const retiredAssets = filtered.filter(a => (a.isRetired || a.status === 'retired') && !(a.isSold || a.status === 'sold') && !a.excludeTotal)
    const activeAssets = filtered.filter(a => !(a.isRetired || a.status === 'retired') && !(a.isSold || a.status === 'sold') && !a.excludeTotal)

    const activeValue = activeAssets.reduce((s, a) => {
      let p = a.price || 0
      if (a.accessories && a.accessories.length > 0) {
        a.accessories.forEach(acc => { if (!acc.excludeTotal) p += (acc.price || 0) })
      }
      return s + p
    }, 0)
    const retiredValue = retiredAssets.reduce((s, a) => {
      let p = a.price || 0
      if (a.accessories && a.accessories.length > 0) {
        a.accessories.forEach(acc => { if (!acc.excludeTotal) p += (acc.price || 0) })
      }
      return s + p
    }, 0)
    const soldValue = soldAssets.reduce((s, a) => {
      let p = app.getDailyCost(a).netPrice
      if (a.accessories && a.accessories.length > 0) {
        a.accessories.forEach(acc => { if (!acc.excludeTotal) p += (acc.price || 0) })
      }
      return s + p
    }, 0)

    const totalMoney = activeValue + retiredValue + soldValue || 1
    const totalCount = filtered.filter(a => !a.excludeTotal).length || 1

    // 新增资产（含附属项，包含所有物品）
    const newTotal = filtered.reduce((s, a) => {
      let price = a.price || 0
      if (a.accessories && a.accessories.length > 0) {
        a.accessories.forEach(acc => { if (!acc.excludeTotal) price += (acc.price || 0) })
      }
      return s + price
    }, 0)
    const newCount = filtered.length

    // 综合日均成本 = 各物品日均之和（区分附属项类型）
    let totalDailyCost = 0
    filtered.forEach(a => {
      if (a.excludeTotal || a.excludeDaily) return
      if (a.price && a.price > 0) {
        const cost = app.getDailyCost(a)
        let daily = cost.days > 0 ? (cost.netPrice !== undefined ? cost.netPrice : a.price) / cost.days : 0
        if (a.accessories && a.accessories.length > 0) {
          a.accessories.forEach(acc => {
            if (acc.excludeDaily) return
            const accPrice = acc.price || 0
            if (acc.dateMode === 'main') {
              daily += cost.days > 0 ? accPrice / cost.days : 0
            } else {
              const accCost = app.getDailyCost(acc, a.date)
              daily += accCost.days > 0 ? accPrice / accCost.days : 0
            }
          })
        }
        totalDailyCost += daily
      }
    })
    const avgDaily = totalDailyCost

    this.setData({
      'trend.totalValueText': format.money(totalValue),
      'trend.totalCount': filtered.filter(a => !a.excludeTotal).length,
      // 是否显示某状态行
      'trend.hasActive': hasActive,
      'trend.hasRetired': hasRetired,
      'trend.hasSold': hasSold,
      // 金额
      'trend.activeValue': activeValue,
      'trend.retiredValue': retiredValue,
      'trend.soldValue': soldValue,
      'trend.activePct': fixDecimal(Math.round((activeValue / totalMoney) * 100 * 100) / 100),
      'trend.retiredPct': fixDecimal(Math.round((retiredValue / totalMoney) * 100 * 100) / 100),
      'trend.soldPct': fixDecimal(Math.round((soldValue / totalMoney) * 100 * 100) / 100),
      'trend.activeValueText': format.money(activeValue),
      'trend.retiredValueText': format.money(retiredValue),
      'trend.soldValueText': format.money(soldValue),
      // 数量
      'trend.activeCount': activeAssets.length,
      'trend.retiredCount': retiredAssets.length,
      'trend.soldCount': soldAssets.length,
      'trend.activeCountPct': fixDecimal(Math.round((activeAssets.length / totalCount) * 100 * 100) / 100),
      'trend.retiredCountPct': fixDecimal(Math.round((retiredAssets.length / totalCount) * 100 * 100) / 100),
      'trend.soldCountPct': fixDecimal(Math.round((soldAssets.length / totalCount) * 100 * 100) / 100),
      // 新增
      'trend.newTotalText': format.money(newTotal),
      'trend.newCount': newCount,
      // 平均
      'trend.avgDailyText': format.dailyCost(avgDaily) + '/天'
    })

    // 缓存图表数据
    this._trendChartData = {
      valueTrend: this._computeValueTrend(assets),
      statusData: this._computeStatusData(),
      newByMonth: this._computeNewByMonth(filtered),
      dailyCostTrend: this._computeDailyCostTrend(filtered)
    }
  },

  _getAssetTime(a) {
    return a.date ? new Date(a.date.split('-')[0], parseInt(a.date.split('-')[1]) - 1, parseInt(a.date.split('-')[2] || 1)).getTime() : (a.createdAt || Date.now())
  },

  // 资产总值趋势 - 从最早购买日到今天，按月累计
  _computeValueTrend(assets) {
    if (assets.length === 0) return { labels: [], values: [], fullLabels: [], itemValues: [] }

    // 按购买日期排序，排除不计入总资产的物品
    const sorted = [...assets].filter(a => !a.excludeTotal).sort((a, b) => this._getAssetTime(a) - this._getAssetTime(b))

    const labels = []
    const fullLabels = []
    const values = []
    const itemValues = []  // 每个点对应的物品价值（tooltip用）
    let cumulative = 0

    sorted.forEach(a => {
      const t = this._getAssetTime(a)
      const d = new Date(t)
      labels.push((d.getMonth() + 1) + '.' + d.getDate())
      fullLabels.push(d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日')
      // sold 物品用净价
      let val = ((a.isSold || a.status === 'sold') && a.soldPrice) ? (a.price - a.soldPrice) : (a.price || 0)
      // 加上附属项总价
      if (a.accessories && a.accessories.length > 0) {
        a.accessories.forEach(acc => { if (!acc.excludeTotal) val += (acc.price || 0) })
      }
      itemValues.push(val)
      cumulative += val
      values.push(cumulative)
    })

    // 延伸到今天（水平线）—— 重新计算最新总值
    let todayValue = 0
    assets.forEach(a => {
      if (a.excludeTotal) return
      let val = ((a.isSold || a.status === 'sold') && a.soldPrice) ? (a.price - a.soldPrice) : (a.price || 0)
      if (a.accessories && a.accessories.length > 0) {
        a.accessories.forEach(acc => { if (!acc.excludeTotal) val += (acc.price || 0) })
      }
      todayValue += val
    })
    if (sorted.length === 0) return { labels: [], values: [], fullLabels: [], itemValues: [] }
    const lastTime = this._getAssetTime(sorted[sorted.length - 1])
    const now = new Date()
    if (now.getTime() - lastTime > 86400000) {
      labels.push('今天')
      fullLabels.push(now.getFullYear() + '年' + (now.getMonth() + 1) + '月' + now.getDate() + '日')
      values.push(todayValue)
      itemValues.push(null)  // 今天不是购买日，无单独物品价值
    }

    this._replaceTodayLabel(labels, fullLabels)
    return { labels, values, fullLabels, itemValues }
  },

  // 资产状态 - 按日期的堆叠柱状图数据（7组：最近6个购买日 + 今天）
  _computeStatusData() {
    const assets = app.globalData.assets
    if (assets.length === 0) return null

    // 收集所有购买日期，排序后取最近6个
    const purchaseDates = [...new Set(assets.map(a => a.date).filter(Boolean))].sort()
    const recent6 = purchaseDates.length > 6 ? purchaseDates.slice(-6) : purchaseDates

    // 加上今天
    const now = new Date()
    const todayStr = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0')
    const finalPoints = [...recent6]
    if (finalPoints[finalPoints.length - 1] !== todayStr) {
      finalPoints.push(todayStr)
    }

    const labels = []
    const fullLabels = []
    const activeValues = []
    const retiredValues = []
    const soldValues = []
    const activeCounts = []
    const retiredCounts = []
    const soldCounts = []

    finalPoints.forEach(dateStr => {
      const tp = new Date(dateStr.replace(/-/g, '/')).getTime()
      const d = new Date(dateStr.replace(/-/g, '/'))
      labels.push((d.getMonth() + 1) + '.' + d.getDate())
      fullLabels.push(d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日')

      let av = 0, rv = 0, sv = 0, ac = 0, rc = 0, sc = 0
      assets.forEach(a => {
        if (a.excludeTotal) return
        if (this._getAssetTime(a) > tp) return // 还没购买
        let price = a.price || 0
        if (a.accessories && a.accessories.length > 0) {
          a.accessories.forEach(acc => { if (!acc.excludeTotal) price += (acc.price || 0) })
        }

        // 判断在这个时间点的状态（sold 优先）
        let status = 'active'
        const isR = a.isRetired || a.status === 'retired'
        const isS = a.isSold || a.status === 'sold'
        if (isS) {
          // sold：看购买日（购买即卖出）
          const pt = this._getAssetTime(a)
          if (pt <= tp) status = 'sold'
        }
        if (status === 'active' && isR) {
          // retired：直接看购买日（购买即退役）
          const pt = this._getAssetTime(a)
          if (pt <= tp) status = 'retired'
        }

        if (status === 'active') { av += price; ac++ }
        else if (status === 'retired') { rv += price; rc++ }
        else if (status === 'sold') {
          sc++  // 数量无条件计入
          const netPrice = a.soldPrice ? (price - a.soldPrice) : price
          if (netPrice > 0) { sv += netPrice }
        }
      })

      activeValues.push(av)
      retiredValues.push(rv)
      soldValues.push(sv)
      activeCounts.push(ac)
      retiredCounts.push(rc)
      soldCounts.push(sc)
    })

    this._replaceTodayLabel(labels, fullLabels)
    return { labels, fullLabels, activeValues, retiredValues, soldValues, activeCounts, retiredCounts, soldCounts }
  },

  // 将标签数组中最后一个今天日期替换为"今天"
  _replaceTodayLabel(labels, fullLabels) {
    const now = new Date()
    const todayStr = (now.getMonth() + 1) + '.' + now.getDate()
    if (labels.length > 0 && labels[labels.length - 1] === todayStr) {
      labels[labels.length - 1] = '今天'
      fullLabels[fullLabels.length - 1] = now.getFullYear() + '年' + (now.getMonth() + 1) + '月' + now.getDate() + '日'
    }
  },

  // 从 n 个点中选取 maxN 个等距索引（首尾必选）
  _pickEvenIndices(total, maxN) {
    if (total <= maxN) return Array.from({ length: total }, (_, i) => i)
    const indices = [0]
    const step = (total - 1) / (maxN - 1)
    for (let i = 1; i < maxN - 1; i++) {
      indices.push(Math.round(i * step))
    }
    indices.push(total - 1)
    return indices
  },

  // 新增资产 - 按购买日期柱状图（最近7个购买日）
  _computeNewByMonth(filtered) {
    const sorted = [...filtered].sort((a, b) => this._getAssetTime(a) - this._getAssetTime(b))
    const recent7 = sorted.length > 7 ? sorted.slice(-7) : sorted

    if (recent7.length === 0) return { labels: [], values: [], avg: 0, fullLabels: [] }

    const labels = []
    const fullLabels = []
    const values = []
    recent7.forEach(a => {
      const t = this._getAssetTime(a)
      const d = new Date(t)
      labels.push((d.getMonth() + 1) + '.' + d.getDate())
      fullLabels.push(d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日')
      let price = a.price || 0
      if (a.accessories && a.accessories.length > 0) {
        a.accessories.forEach(acc => { if (!acc.excludeTotal) price += (acc.price || 0) })
      }
      values.push(price)
    })
    const avg = values.length > 0 ? values.reduce((s, v) => s + v, 0) / values.length : 0
    return { labels, values, avg, fullLabels }
  },

  // 日均成本趋势 - 所有已购入物品各自的日均成本之和
  // 新物品加入时日均跳升（因为多了高日均的新物品），之后所有物品日均都在递减
  _computeDailyCostTrend(filtered) {
    const pricedAssets = filtered.filter(a => a.price && a.price > 0)
    if (pricedAssets.length === 0) return { labels: [], values: [], fullLabels: [] }

    const now = new Date()
    const todayStr = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0')
    const nowTs = parseLocalDate(todayStr)

    // 按购买时间排序
    const sorted = [...pricedAssets].sort((a, b) => this._getAssetTime(a) - this._getAssetTime(b))

    const firstTime = this._getAssetTime(sorted[0])

    // 以每个购买日和卖出/退役日为关键时间点，确保能清晰展示每次购买后的跳升和卖出后的变化
    const purchaseTimes = sorted.map(a => this._getAssetTime(a))
    const keyTimes = new Set()
    keyTimes.add(firstTime)
    purchaseTimes.forEach(t => keyTimes.add(t))
    purchaseTimes.forEach(t => {
      keyTimes.add(t - 86400000 * 3)
      keyTimes.add(t + 86400000 * 3)
    })
    // 加入卖出日期和退役日期作为关键时间点
    sorted.forEach(a => {
      const isS = a.isSold || a.status === 'sold'
      const isR = a.isRetired || a.status === 'retired'
      if (isS && a.soldDate) {
        const st = parseLocalDate(a.soldDate)
        keyTimes.add(st)
        keyTimes.add(st - 86400000)
        keyTimes.add(st + 86400000)
      }
      if (isR && a.retiredDate && !isS) {
        const rt = parseLocalDate(a.retiredDate)
        keyTimes.add(rt)
        keyTimes.add(rt - 86400000)
        keyTimes.add(rt + 86400000)
      }
    })
    keyTimes.add(nowTs)

    const sortedTimes = [...keyTimes].sort((a, b) => a - b)
    const timePoints = sortedTimes.filter(t => t >= firstTime && t <= nowTs)

    // 购买日、卖出日、退役日和今天必须保留，其他中间点可抽样
    const soldTimes = []
    const retiredTimes = []
    sorted.forEach(a => {
      const isS = a.isSold || a.status === 'sold'
      const isR = a.isRetired || a.status === 'retired'
      if (isS && a.soldDate) soldTimes.push(parseLocalDate(a.soldDate))
      if (isR && a.retiredDate && !isS) retiredTimes.push(parseLocalDate(a.retiredDate))
    })
    const mustKeep = new Set([firstTime, nowTs, ...purchaseTimes, ...soldTimes, ...retiredTimes])

    let finalPoints
    if (timePoints.length <= 20) {
      finalPoints = timePoints
    } else {
      // 分离必保留点和可选点
      const keepList = timePoints.filter(t => mustKeep.has(t))
      const optionalList = timePoints.filter(t => !mustKeep.has(t))
      // 从可选点中均匀抽样
      const maxOptional = 20 - keepList.length
      let sampledOptional = optionalList
      if (optionalList.length > maxOptional && maxOptional > 0) {
        const step = (optionalList.length - 1) / (maxOptional - 1)
        sampledOptional = []
        for (let i = 0; i < maxOptional; i++) {
          sampledOptional.push(optionalList[Math.round(i * step)])
        }
      }
      // 合并并排序
      finalPoints = [...keepList, ...sampledOptional].sort((a, b) => a - b)
    }

    // 计算某个物品截至时间点 tp 的日均成本（区分附属项类型）
    const getDailyCostAt = (asset, tp) => {
      const purchaseTime = this._getAssetTime(asset)
      if (purchaseTime > tp) return 0

      let endTime = tp
      const isRetired = asset.isRetired || asset.status === 'retired'
      const isSold = asset.isSold || asset.status === 'sold'
      if (isSold && asset.soldDate) {
        const soldTime = parseLocalDate(asset.soldDate)
        if (soldTime <= tp) endTime = soldTime
      } else if (isRetired && asset.retiredDate) {
        const retiredTime = parseLocalDate(asset.retiredDate)
        if (retiredTime <= tp) endTime = retiredTime
      }

      let days = Math.max(1, Math.ceil((endTime - purchaseTime) / 86400000) + 1)

      let price = asset.price || 0
      if (isSold && asset.soldPrice) {
        price = price - asset.soldPrice
      }
      let daily = price / days

      // 附属项日均（按类型分别计算）
      if (asset.accessories && asset.accessories.length > 0) {
        asset.accessories.forEach(acc => {
          if (acc.excludeTotal || acc.excludeDaily) return
          const accPrice = acc.price || 0
          if (acc.dateMode === 'main') {
            // 跟随主物品：用主物品天数分摊，不受附属项自身购买时间限制
            daily += accPrice / days
          } else {
            // 独立购买时间：检查附属项是否在 tp 之前购买
            const accPurchaseTime = this._getAssetTime(acc) || purchaseTime
            if (accPurchaseTime > tp) return
            let accEnd = tp
            const accIsRetired = acc.isRetired || acc.status === 'retired'
            const accIsSold = acc.isSold || acc.status === 'sold'
            if (accIsSold && acc.soldDate) {
              const st = parseLocalDate(acc.soldDate)
              if (st <= tp) accEnd = st
            } else if (accIsRetired && acc.retiredDate) {
              const rt = parseLocalDate(acc.retiredDate)
              if (rt <= tp) accEnd = rt
            }
            const accDays = Math.max(1, Math.ceil((accEnd - accPurchaseTime) / 86400000) + 1)
            daily += accPrice / accDays
          }
        })
      }

      return daily
    }

    const labels = []
    const fullLabels = []
    const values = []

    finalPoints.forEach(tp => {
      const d = new Date(tp)
      labels.push((d.getMonth() + 1) + '.' + d.getDate())
      fullLabels.push(d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日')

      // 所有已购入且计入总资产的物品的日均成本之和
      let totalDaily = 0
      sorted.forEach(a => {
        if (a.excludeTotal || a.excludeDaily) return
        if (this._getAssetTime(a) <= tp) {
          totalDaily += getDailyCostAt(a, tp)
        }
      })
      values.push(totalDaily)
    })

    this._replaceTodayLabel(labels, fullLabels)
    return { labels, values, fullLabels }
  },

  // ═══════════ 洞悉数据计算 ═══════════
  computeInsightData() {
    const assets = app.globalData.assets.filter(a => a.assetType !== 'wish')

    // 智能发现
    this._computeSmartCards(assets)
    // 日均排行
    this._buildRankList()
    // 目标进度
    this._computeTargets(assets)
    // 资产类型分布
    this._computeCatDist(assets)
    // 持有时长
    this._computeHoldGroups(assets)
    // 保值率
    this._computeRetainList(assets)
  },

  // 智能发现 - 4个小卡片
  _computeSmartCards(assets) {
    const pricedAssets = assets.filter(a => a.price && a.price > 0 && !a.excludeDaily)
    let cards = []

    // 最高日均成本
    if (pricedAssets.length > 0) {
      const withCost = pricedAssets.map(a => {
        const cost = app.getDailyCost(a)
        let daily = cost.days > 0 ? (cost.netPrice !== undefined ? cost.netPrice : a.price) / cost.days : 0
        if (a.accessories && a.accessories.length > 0) {
          a.accessories.forEach(acc => {
            if (acc.excludeDaily) return
            const accPrice = acc.price || 0
            if (acc.dateMode === 'main') {
              daily += cost.days > 0 ? accPrice / cost.days : 0
            } else {
              const accCost = app.getDailyCost(acc, a.date)
              daily += accCost.days > 0 ? accPrice / accCost.days : 0
            }
          })
        }
        return { asset: a, days: cost.days, dailyCost: daily }
      })
        .sort((a, b) => b.dailyCost - a.dailyCost)
      cards.push({
        icon: '↑',
        label: '最高日均成本',
        name: withCost[0].asset.name,
        value: format.dailyCost(withCost[0].dailyCost) + '/天'
      })
      // 最低日均成本
      cards.push({
        icon: '↓',
        label: '最低日均成本',
        name: withCost[withCost.length - 1].asset.name,
        value: format.dailyCost(withCost[withCost.length - 1].dailyCost) + '/天'
      })
    }

    // 持有最久
    if (assets.length > 0) {
      const withDays = assets.map(a => ({ asset: a, ...app.getDailyCost(a) }))
        .sort((a, b) => b.days - a.days)
      cards.push({
        icon: '⏳',
        label: '持有最久',
        name: withDays[0].asset.name,
        value: withDays[0].days + '天'
      })
    }

    // 占比最高分类
    const catMap = {}
    assets.forEach(a => {
      const cat = a.cat || '未分类'
      catMap[cat] = (catMap[cat] || 0) + (a.price || 0)
    })
    const total = Object.values(catMap).reduce((s, v) => s + v, 0) || 1
    const catEntries = Object.entries(catMap).sort((a, b) => b[1] - a[1])
    if (catEntries.length > 0) {
      cards.push({
        icon: '🏷',
        label: '占比最高分类',
        name: catEntries[0][0],
        value: fixDecimal(Math.round((catEntries[0][1] / total) * 100 * 100) / 100) + '%'
      })
    }

    this.setData({ 'insight.smartCards': cards })
  },

  // 日均排行
  _buildRankList() {
    const assets = app.globalData.assets
    const pricedAssets = assets.filter(a => a.price && a.price > 0 && !a.excludeDaily)
      .map(a => {
        const cost = app.getDailyCost(a)
        let daily = cost.days > 0 ? (cost.netPrice !== undefined ? cost.netPrice : a.price) / cost.days : 0
        if (a.accessories && a.accessories.length > 0) {
          a.accessories.forEach(acc => {
            if (acc.excludeDaily) return
            const accPrice = acc.price || 0
            if (acc.dateMode === 'main') {
              daily += cost.days > 0 ? accPrice / cost.days : 0
            } else {
              const accCost = app.getDailyCost(acc, a.date)
              daily += accCost.days > 0 ? accPrice / accCost.days : 0
            }
          })
        }
        return { asset: a, days: cost.days, dailyCost: daily }
      })
      .sort((a, b) => b.dailyCost - a.dailyCost)

    const rankMode = this.data.insight.rankMode
    const list = rankMode === 'highest' ? pricedAssets.slice(0, 10) : pricedAssets.reverse().slice(0, 10)

    const totalDaily = pricedAssets.reduce((s, x) => s + x.dailyCost, 0)

    this.setData({
      'insight.rankList': list.map(x => ({
        name: x.asset.name,
        days: x.days,
        costText: format.dailyCost(x.dailyCost) + '/天'
      })),
      'insight.rankTotalText': format.dailyCost(totalDaily),
      'insight.rankTotalCount': pricedAssets.length
    })
  },

  // 目标进度
  _computeTargets(assets) {
    const withTarget = assets.filter(a => a.targetDaily && a.targetDaily > 0 && !a.excludeDaily)
      .map(a => {
        const cost = app.getDailyCost(a)
        let daily = cost.days > 0 ? (cost.netPrice !== undefined ? cost.netPrice : a.price) / cost.days : 0
        if (a.accessories && a.accessories.length > 0) {
          a.accessories.forEach(acc => {
            if (acc.excludeDaily) return
            const accPrice = acc.price || 0
            if (acc.dateMode === 'main') {
              daily += cost.days > 0 ? accPrice / cost.days : 0
            } else {
              const accCost = app.getDailyCost(acc, a.date)
              daily += accCost.days > 0 ? accPrice / accCost.days : 0
            }
          })
        }
        const dailyCost = daily
        const pct = Math.min(100, (a.targetDaily / dailyCost) * 100)
        const achieved = pct >= 100
        const targetMode = a.targetMode || 'daily'
        let targetLabel = ''
        if (targetMode === 'monthly') {
          targetLabel = format.money(a.targetDaily * 30) + '/月'
        } else if (targetMode === 'yearly') {
          targetLabel = format.money(a.targetDaily * 365) + '/年'
        } else {
          targetLabel = format.money(a.targetDaily) + '/天'
        }
        return {
          name: a.name,
          pct: fixDecimal(Math.round(pct * 100) / 100),
          achieved,
          targetLabel,
          currentText: format.dailyCost(dailyCost) + '/天'
        }
      })

    this.setData({ 'insight.targetList': withTarget })
  },

  // 资产类型分布
  _computeCatDist(assets) {
    const catMap = {}
    assets.forEach(a => {
      const cat = a.cat || '未分类'
      catMap[cat] = (catMap[cat] || 0) + 1
    })
    const total = assets.length || 1
    const catList = Object.entries(catMap)
      .sort((a, b) => b[1] - a[1])
      .map(([name, count], idx) => ({
        name,
        count,
        pct: fixDecimal(Math.round((count / total) * 100 * 100) / 100),
        color: CAT_COLORS[idx % CAT_COLORS.length]
      }))
    this.setData({ 'insight.catDist': catList })
  },

  // 持有时长
  _computeHoldGroups(assets) {
    const groups = [
      { label: '6个月内', min: 0, max: 180, count: 0 },
      { label: '6月-1年', min: 180, max: 365, count: 0 },
      { label: '1-3年', min: 365, max: 1095, count: 0 },
      { label: '>3年', min: 1095, max: Infinity, count: 0 }
    ]
    assets.forEach(a => {
      const cost = app.getDailyCost(a)
      const days = cost.days
      groups.forEach(g => {
        if (days >= g.min && days < g.max) g.count++
      })
    })
    const total = assets.length || 1
    const maxCount = Math.max(...groups.map(g => g.count), 1)
    this.setData({
      'insight.holdGroups': groups.map(g => ({
        ...g,
        pct: fixDecimal(Math.round((g.count / total) * 100 * 100) / 100),
        barPct: Math.round((g.count / maxCount) * 100)
      }))
    })
  },

  // 保值率
  _computeRetainList(assets) {
    const soldAssets = assets.filter(a => (a.isSold || a.status === 'sold') && a.soldPrice && a.soldPrice > 0)
    const list = soldAssets.map(a => {
      const buyPrice = a.price || 0
      const sellPrice = a.soldPrice || 0
      const retainRate = buyPrice > 0 ? fixDecimal(Math.round((sellPrice / buyPrice) * 100 * 100) / 100) : '0'
      return {
        name: a.name,
        buyPrice: format.money(buyPrice),
        sellPrice: format.money(sellPrice),
        retainRate: retainRate
      }
    })
    this.setData({ 'insight.retainList': list })
  },

  // ═══════════ 图表绘制 ═══════════
  drawAllCharts() {
    if (this.data.activeTab !== 'trends') return
    this.drawValueTrendChart()
    this.drawStatusChart()
    this.drawNewAssetsChart()
    this.drawDailyCostTrendChart()
  },

  // 通用：获取 canvas 2d context
  _getCanvasCtx(canvasId, callback) {
    const query = wx.createSelectorQuery()
    query.select('#' + canvasId)
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res || !res[0] || !res[0].node) return
        const { node, width, height } = res[0]
        const dpr = wx.getSystemInfoSync().pixelRatio
        node.width = width * dpr
        node.height = height * dpr
        const ctx = node.getContext('2d')
        ctx.scale(dpr, dpr)
        callback(ctx, width, height)
      })
  },

  // 通用：Y轴数值格式化（0, 10, 100, 1k, w）
  _formatYLabel(val) {
    if (val >= 10000) return Math.round(val / 10000) + 'w'
    if (val >= 1000) return Math.round(val / 1000) + 'k'
    return Math.round(val).toString()
  },

  // 通用：绘制网格线 + 右侧Y轴标签
  _drawGridY(ctx, w, h, pad, maxVal) {
    ctx.strokeStyle = '#f0f0f0'
    ctx.lineWidth = 0.5
    ctx.font = '9px -apple-system, BlinkMacSystemFont, sans-serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    for (let i = 0; i <= 3; i++) {
      const y = pad.top + ((h - pad.top - pad.bottom) / 3) * i
      ctx.beginPath()
      ctx.moveTo(pad.left, y)
      ctx.lineTo(w - pad.right, y)
      ctx.stroke()
      const val = maxVal - (maxVal / 3) * i
      ctx.fillStyle = '#ccc'
      ctx.fillText(this._formatYLabel(val), w - pad.right + 4, y)
    }
  },

  // 通用：绘制无数据占位
  _drawEmpty(ctx, w, h) {
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = '#ccc'
    ctx.font = '13px -apple-system, BlinkMacSystemFont, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('暂无数据', w / 2, h / 2)
  },

  // 在 canvas 上绘制 tooltip（白底气泡）
  _drawCanvasTooltip(ctx, pointX, pointY, value, label, w, h) {
    if (!pointX || !pointY) return
    ctx.save()

    const text1 = String(value || '')
    const text2 = String(label || '')
    const fontSize1 = 13
    const fontSize2 = 10
    const padding = 8
    const lineHeight = 18

    ctx.font = 'bold ' + fontSize1 + 'px -apple-system, BlinkMacSystemFont, sans-serif'
    const tw1 = ctx.measureText(text1).width
    ctx.font = fontSize2 + 'px -apple-system, BlinkMacSystemFont, sans-serif'
    const tw2 = ctx.measureText(text2).width

    const boxW = Math.max(tw1, tw2) + padding * 2
    const boxH = lineHeight * 2 + padding

    // tooltip 位置：在数据点上方
    let bx = pointX - boxW / 2
    let by = pointY - boxH - 10
    // 边界修正
    if (bx < 4) bx = 4
    if (bx + boxW > w - 4) bx = w - 4 - boxW
    if (by < 4) by = pointY + 14

    // 白底圆角矩形 + 阴影
    ctx.shadowColor = 'rgba(0,0,0,0.15)'
    ctx.shadowBlur = 8
    ctx.shadowOffsetY = 2
    ctx.fillStyle = '#fff'
    const r = 6
    ctx.beginPath()
    ctx.moveTo(bx + r, by)
    ctx.lineTo(bx + boxW - r, by)
    ctx.arcTo(bx + boxW, by, bx + boxW, by + r, r)
    ctx.lineTo(bx + boxW, by + boxH - r)
    ctx.arcTo(bx + boxW, by + boxH, bx + boxW - r, by + boxH, r)
    ctx.lineTo(bx + r, by + boxH)
    ctx.arcTo(bx, by + boxH, bx, by + boxH - r, r)
    ctx.lineTo(bx, by + r)
    ctx.arcTo(bx, by, bx + r, by, r)
    ctx.closePath()
    ctx.fill()

    // 小三角
    ctx.shadowColor = 'transparent'
    ctx.fillStyle = '#fff'
    const arrowX = pointX
    ctx.beginPath()
    ctx.moveTo(arrowX - 4, by + boxH)
    ctx.lineTo(arrowX, by + boxH + 5)
    ctx.lineTo(arrowX + 4, by + boxH)
    ctx.closePath()
    ctx.fill()

    // 第一行：数值（黑色粗体）
    ctx.fillStyle = '#1a1a1a'
    ctx.font = 'bold ' + fontSize1 + 'px -apple-system, BlinkMacSystemFont, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    ctx.fillText(text1, bx + boxW / 2, by + padding)

    // 第二行：日期（灰色）
    ctx.fillStyle = '#999'
    ctx.font = fontSize2 + 'px -apple-system, BlinkMacSystemFont, sans-serif'
    ctx.fillText(text2, bx + boxW / 2, by + padding + lineHeight)

    // 数据点高亮圆圈
    ctx.strokeStyle = '#4CAF50'
    ctx.lineWidth = 2
    ctx.fillStyle = '#fff'
    ctx.beginPath()
    ctx.arc(pointX, pointY, 4, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()

    ctx.restore()
  },

  // 颜色解析
  _parseColor(hex) {
    return {
      r: parseInt(hex.slice(1, 3), 16),
      g: parseInt(hex.slice(3, 5), 16),
      b: parseInt(hex.slice(5, 7), 16)
    }
  },

  // ── 1. 资产总值面积折线图 ──
  drawValueTrendChart(tipIdx, tipLabel, tipValue) {
    const data = this._trendChartData ? this._trendChartData.valueTrend : null
    if (!data) return
    this._getCanvasCtx('valueTrendChart', (ctx, w, h) => {
      if (!data.values || data.values.length === 0) { this._drawEmpty(ctx, w, h); return }
      this._drawAreaLine(ctx, w, h, data, '#4CAF50', 'value')
      if (tipIdx !== undefined && tipIdx !== null) {
        const cp = this._chartPoints && this._chartPoints.value
        if (cp && cp.points[tipIdx]) {
          const p = cp.points[tipIdx]
          this._drawCanvasTooltip(ctx, p.x, p.y, tipValue, tipLabel, w, h)
        }
      }
    })
  },

  _drawAreaLine(ctx, w, h, data, color, chartType) {
    const pad = { top: 16, right: 36, bottom: 28, left: 20 }
    const cw = w - pad.left - pad.right
    const ch = h - pad.top - pad.bottom
    ctx.clearRect(0, 0, w, h)

    const maxVal = Math.max(...data.values) || 1
    const count = data.values.length
    const spacing = cw / (count - 1 || 1)

    const points = data.values.map((v, i) => ({
      x: pad.left + spacing * i,
      y: pad.top + ch - (v / maxVal) * ch
    }))

    // 保存点坐标供 tooltip 使用
    if (chartType) {
      this._chartPoints = this._chartPoints || {}
      this._chartPoints[chartType] = { points, pad, cw, ch, w, h, maxVal }
    }

    const { r, g, b } = this._parseColor(color)

    // 网格线 + Y轴标签（右侧）
    this._drawGridY(ctx, w, h, pad, maxVal)

    // 渐变填充
    const grad = ctx.createLinearGradient(0, pad.top, 0, pad.top + ch)
    grad.addColorStop(0, `rgba(${r},${g},${b},0.25)`)
    grad.addColorStop(1, `rgba(${r},${g},${b},0.02)`)

    ctx.beginPath()
    ctx.moveTo(points[0].x, pad.top + ch)
    for (let i = 0; i < points.length; i++) {
      if (i === 0) {
        ctx.lineTo(points[i].x, points[i].y)
      } else {
        const prev = points[i - 1]
        const cpx = (prev.x + points[i].x) / 2
        ctx.bezierCurveTo(cpx, prev.y, cpx, points[i].y, points[i].x, points[i].y)
      }
    }
    ctx.lineTo(points[points.length - 1].x, pad.top + ch)
    ctx.closePath()
    ctx.fillStyle = grad
    ctx.fill()

    // 线条
    ctx.beginPath()
    for (let i = 0; i < points.length; i++) {
      if (i === 0) {
        ctx.moveTo(points[i].x, points[i].y)
      } else {
        const prev = points[i - 1]
        const cpx = (prev.x + points[i].x) / 2
        ctx.bezierCurveTo(cpx, prev.y, cpx, points[i].y, points[i].x, points[i].y)
      }
    }
    ctx.strokeStyle = color
    ctx.lineWidth = 2.5
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.stroke()

    // 最后一个点大圆
    const last = points[points.length - 1]
    ctx.beginPath()
    ctx.arc(last.x, last.y, 5, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    ctx.beginPath()
    ctx.arc(last.x, last.y, 2.5, 0, Math.PI * 2)
    ctx.fillStyle = '#fff'
    ctx.fill()

    // X轴标签（灰色，等距5个）
    ctx.fillStyle = '#999'
    ctx.font = '10px -apple-system, BlinkMacSystemFont, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    const xIndices = this._pickEvenIndices(points.length, 5)
    xIndices.forEach(i => {
      if (data.labels[i]) {
        ctx.fillText(data.labels[i], points[i].x, pad.top + ch + 8)
      }
    })
  },

  // ── 2. 资产状态堆叠柱状图 ──
  drawStatusChart() {
    this._getCanvasCtx('statusChart', (ctx, w, h) => {
      const trend = this.data.trend
      const data = this._trendChartData ? this._trendChartData.statusData : null
      if (!data || !data.labels || data.labels.length === 0) { this._drawEmpty(ctx, w, h); return }

      const isMoney = trend.statusMode === 'money'
      const av = isMoney ? data.activeValues : data.activeCounts
      const rv = isMoney ? data.retiredValues : data.retiredCounts
      const sv = isMoney ? data.soldValues : data.soldCounts
      const labels = data.labels

      // 计算每个时间点的堆叠总值
      const totals = av.map((_, i) => av[i] + rv[i] + sv[i])
      const maxVal = Math.max(...totals) || 1

      const pad = { top: 16, right: 36, bottom: 28, left: 8 }
      const cw = w - pad.left - pad.right
      const ch = h - pad.top - pad.bottom
      ctx.clearRect(0, 0, w, h)

      const barCount = labels.length
      const groupW = cw / barCount
      const barW = Math.min(24, groupW * 0.6)
      const colors = ['#4CAF50', '#FF9800', '#9E9E9E']

      // 网格线 + 右侧Y轴标签
      this._drawGridY(ctx, w, h, pad, maxVal)

      // 绘制堆叠柱
      const barCenters = []
      totals.forEach((total, i) => {
        const x = pad.left + groupW * i + (groupW - barW) / 2
        const baseY = pad.top + ch
        barCenters.push({ x: x + barW / 2, y: baseY, total })

        const segments = [
          { val: av[i], color: colors[0] },
          { val: rv[i], color: colors[1] },
          { val: sv[i], color: colors[2] }
        ]

        let currentY = baseY
        segments.forEach(seg => {
          if (seg.val <= 0) return
          const barH = Math.max(1, (seg.val / maxVal) * ch)
          const y = currentY - barH

          ctx.fillStyle = seg.color
          ctx.beginPath()
          ctx.rect(x, y, barW, barH)
          ctx.fill()

          currentY = y
        })

        // X轴标签
        ctx.fillStyle = '#999'
        ctx.font = '10px -apple-system, BlinkMacSystemFont, sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'top'
        const step = Math.max(1, Math.floor(barCount / 6))
        if (i % step === 0 || i === barCount - 1) {
          ctx.fillText(labels[i], x + barW / 2, pad.top + ch + 8)
        }
      })

      // 保存柱子坐标供点击使用
      this._chartPoints = this._chartPoints || {}
      this._chartPoints.status = { barCenters, pad, cw, ch, w, h, maxVal, barW, groupW, labels, av, rv, sv, isMoney }
    })
  },

  _drawStatusTooltip(tipIdx, tipLabel, tipValue) {
    this._getCanvasCtx('statusChart', (ctx, w, h) => {
      // 先重绘柱状图
      this.drawStatusChartSync(ctx, w, h)
      // 再绘制 tooltip
      const cp = this._chartPoints && this._chartPoints.status
      if (!cp || !cp.barCenters || tipIdx === undefined) return
      const bc = cp.barCenters[tipIdx]
      if (!bc) return

      const info = this._tooltipInfo && this._tooltipInfo.statusVals
      if (!info) {
        this._drawCanvasTooltip(ctx, bc.x, bc.y, tipValue, tipLabel, w, h)
        return
      }

      // 多行 tooltip：日期 + 三种状态（白底样式）
      ctx.save()

      const lines = [
        { text: tipLabel, color: '#1a1a1a', bold: true, size: 12 },
        { text: '服役中 ' + info.activeVal, color: '#4CAF50', bold: false, size: 11 },
        { text: '已退役 ' + info.retiredVal, color: '#FF9800', bold: false, size: 11 },
        { text: '已卖出 ' + info.soldVal, color: '#9E9E9E', bold: false, size: 11 }
      ]

      const lineH = 18
      const padding = 8
      // 测量实际文字宽度
      let maxTextW = 0
      lines.forEach(l => {
        ctx.font = (l.bold ? 'bold ' : '') + l.size + 'px -apple-system, BlinkMacSystemFont, sans-serif'
        const tw = ctx.measureText(l.text).width
        if (tw > maxTextW) maxTextW = tw
      })
      const boxW = maxTextW + padding * 2
      const boxH = lines.length * lineH + padding * 2 - 6

      let bx = bc.x - boxW / 2
      let by = bc.y - boxH - 10
      if (bx < 4) bx = 4
      if (bx + boxW > w - 4) bx = w - 4 - boxW
      if (by < 4) by = bc.y + 14

      // 白底圆角矩形 + 阴影
      ctx.shadowColor = 'rgba(0,0,0,0.15)'
      ctx.shadowBlur = 8
      ctx.shadowOffsetY = 2
      ctx.fillStyle = '#fff'
      const r = 6
      ctx.beginPath()
      ctx.moveTo(bx + r, by)
      ctx.lineTo(bx + boxW - r, by)
      ctx.arcTo(bx + boxW, by, bx + boxW, by + r, r)
      ctx.lineTo(bx + boxW, by + boxH - r)
      ctx.arcTo(bx + boxW, by + boxH, bx + boxW - r, by + boxH, r)
      ctx.lineTo(bx + r, by + boxH)
      ctx.arcTo(bx, by + boxH, bx, by + boxH - r, r)
      ctx.lineTo(bx, by + r)
      ctx.arcTo(bx, by, bx + r, by, r)
      ctx.closePath()
      ctx.fill()

      // 小三角
      ctx.shadowColor = 'transparent'
      ctx.fillStyle = '#fff'
      const arrowX = bc.x
      ctx.beginPath()
      ctx.moveTo(arrowX - 4, by + boxH)
      ctx.lineTo(arrowX, by + boxH + 5)
      ctx.lineTo(arrowX + 4, by + boxH)
      ctx.closePath()
      ctx.fill()

      // 绘制文字
      lines.forEach((l, i) => {
        ctx.fillStyle = l.color
        ctx.font = (l.bold ? 'bold ' : '') + l.size + 'px -apple-system, BlinkMacSystemFont, sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'top'
        ctx.fillText(l.text, bx + boxW / 2, by + padding + i * lineH)
      })

      ctx.restore()
    })
  },

  drawStatusChartSync(ctx, w, h) {
    // 同步绘制版本，供 tooltip 叠加使用
    const trend = this.data.trend
    const data = this._trendChartData ? this._trendChartData.statusData : null
    if (!data || !data.labels || data.labels.length === 0) { this._drawEmpty(ctx, w, h); return }

    const isMoney = trend.statusMode === 'money'
    const av = isMoney ? data.activeValues : data.activeCounts
    const rv = isMoney ? data.retiredValues : data.retiredCounts
    const sv = isMoney ? data.soldValues : data.soldCounts
    const labels = data.labels

    const totals = av.map((_, i) => av[i] + rv[i] + sv[i])
    const maxVal = Math.max(...totals) || 1

    const pad = { top: 16, right: 36, bottom: 28, left: 8 }
    const cw = w - pad.left - pad.right
    const ch = h - pad.top - pad.bottom
    ctx.clearRect(0, 0, w, h)

    const barCount = labels.length
    const groupW = cw / barCount
    const barW = Math.min(24, groupW * 0.6)
    const colors = ['#4CAF50', '#FF9800', '#9E9E9E']

    this._drawGridY(ctx, w, h, pad, maxVal)

    const barCenters = []
    totals.forEach((total, i) => {
      const x = pad.left + groupW * i + (groupW - barW) / 2
      const baseY = pad.top + ch
      barCenters.push({ x: x + barW / 2, y: baseY, total })
      const segments = [
        { val: av[i], color: colors[0] },
        { val: rv[i], color: colors[1] },
        { val: sv[i], color: colors[2] }
      ]
      let currentY = baseY
      segments.forEach(seg => {
        if (seg.val <= 0) return
        const barH = Math.max(1, (seg.val / maxVal) * ch)
        const y = currentY - barH
        ctx.fillStyle = seg.color
        ctx.beginPath()
        ctx.rect(x, y, barW, barH)
        ctx.fill()
        currentY = y
      })
      ctx.fillStyle = '#999'
      ctx.font = '10px -apple-system, BlinkMacSystemFont, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      const step = Math.max(1, Math.floor(barCount / 6))
      if (i % step === 0 || i === barCount - 1) {
        ctx.fillText(labels[i], x + barW / 2, pad.top + ch + 8)
      }
    })

    this._chartPoints = this._chartPoints || {}
    this._chartPoints.status = { barCenters, pad, cw, ch, w, h, maxVal, barW, groupW, labels, av, rv, sv, isMoney }
  },

  // ── 3. 新增资产柱状图 ──
  drawNewAssetsChart(tipIdx, tipLabel, tipValue) {
    const data = this._trendChartData ? this._trendChartData.newByMonth : null
    if (!data) return
    this._getCanvasCtx('newAssetsChart', (ctx, w, h) => {
      if (!data.values || data.values.length === 0) { this._drawEmpty(ctx, w, h); return }
      this._drawBar(ctx, w, h, data, '#9C27B0', 'new')
      if (tipIdx !== undefined && tipIdx !== null) {
        const cp = this._chartPoints && this._chartPoints.new
        if (cp && cp.points[tipIdx]) {
          const p = cp.points[tipIdx]
          this._drawCanvasTooltip(ctx, p.x, p.y, tipValue, tipLabel, w, h)
        }
      }
    })
  },

  _drawBar(ctx, w, h, data, color, chartType) {
    const pad = { top: 16, right: 36, bottom: 28, left: 8 }
    const cw = w - pad.left - pad.right
    const ch = h - pad.top - pad.bottom
    ctx.clearRect(0, 0, w, h)

    const maxVal = Math.max(...data.values) || 1
    const count = data.values.length
    const groupW = cw / count
    const barW = Math.min(24, groupW * 0.5)

    // 保存柱子中心点坐标供 tooltip 使用
    if (chartType) {
      this._chartPoints = this._chartPoints || {}
      const barPoints = []
      for (let i = 0; i < count; i++) {
        const barH = Math.max(2, (data.values[i] / maxVal) * ch)
        barPoints.push({
          x: pad.left + groupW * i + groupW / 2,
          y: pad.top + ch - barH
        })
      }
      this._chartPoints[chartType] = { points: barPoints, pad, cw, ch, w, h, maxVal, groupW }
    }

    // 网格线 + 右侧Y轴标签
    this._drawGridY(ctx, w, h, pad, maxVal)

    const { r, g, b } = this._parseColor(color)

    data.values.forEach((v, i) => {
      const barH = Math.max(2, (v / maxVal) * ch)
      const x = pad.left + groupW * i + (groupW - barW) / 2
      const y = pad.top + ch - barH
      const radius = Math.min(4, barW / 2)

      const barGrad = ctx.createLinearGradient(0, y, 0, pad.top + ch)
      barGrad.addColorStop(0, `rgba(${r},${g},${b},0.9)`)
      barGrad.addColorStop(1, `rgba(${r},${g},${b},0.4)`)

      ctx.beginPath()
      ctx.moveTo(x + radius, y)
      ctx.lineTo(x + barW - radius, y)
      ctx.quadraticCurveTo(x + barW, y, x + barW, y + radius)
      ctx.lineTo(x + barW, pad.top + ch)
      ctx.lineTo(x, pad.top + ch)
      ctx.lineTo(x, y + radius)
      ctx.quadraticCurveTo(x, y, x + radius, y)
      ctx.closePath()
      ctx.fillStyle = barGrad
      ctx.fill()
    })

    // 均值虚线
    if (data.avg > 0 && maxVal > 0) {
      const avgY = pad.top + ch - (data.avg / maxVal) * ch
      ctx.beginPath()
      ctx.setLineDash([4, 4])
      ctx.moveTo(pad.left, avgY)
      ctx.lineTo(w - pad.right, avgY)
      ctx.strokeStyle = '#6366F1'
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.setLineDash([])
      ctx.fillStyle = '#6366F1'
      ctx.font = '10px -apple-system, BlinkMacSystemFont, sans-serif'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'bottom'
      ctx.fillText('平均', pad.left + 2, avgY - 3)
    }

    // X轴标签
    ctx.fillStyle = '#999'
    ctx.font = '10px -apple-system, BlinkMacSystemFont, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    const step = Math.max(1, Math.floor(count / 6))
    for (let i = 0; i < count; i += step) {
      if (data.labels[i]) ctx.fillText(data.labels[i], pad.left + groupW * i + groupW / 2, pad.top + ch + 8)
    }
    if (count > 0 && data.labels[count - 1]) {
      ctx.fillText(data.labels[count - 1], pad.left + groupW * (count - 1) + groupW / 2, pad.top + ch + 8)
    }
  },

  // ── 4. 平均成本折线图 ──
  drawDailyCostTrendChart(tipIdx, tipLabel, tipValue) {
    const data = this._trendChartData ? this._trendChartData.dailyCostTrend : null
    if (!data) return
    this._getCanvasCtx('dailyCostChart', (ctx, w, h) => {
      if (!data.values || data.values.length === 0) { this._drawEmpty(ctx, w, h); return }
      const avg = data.values.reduce((s, v) => s + v, 0) / data.values.length
      this._drawLineWithAvg(ctx, w, h, data, '#6366F1', avg, 'daily')
      if (tipIdx !== undefined && tipIdx !== null) {
        const cp = this._chartPoints && this._chartPoints.daily
        if (cp && cp.points[tipIdx]) {
          const p = cp.points[tipIdx]
          this._drawCanvasTooltip(ctx, p.x, p.y, tipValue, tipLabel, w, h)
        }
      }
    })
  },

  _drawLineWithAvg(ctx, w, h, data, color, avg, chartType) {
    const pad = { top: 16, right: 36, bottom: 28, left: 20 }
    const cw = w - pad.left - pad.right
    const ch = h - pad.top - pad.bottom
    ctx.clearRect(0, 0, w, h)

    const maxVal = Math.max(...data.values) || 1
    const count = data.values.length
    const spacing = cw / (count - 1 || 1)

    const points = data.values.map((v, i) => ({
      x: pad.left + spacing * i,
      y: pad.top + ch - (v / maxVal) * ch
    }))

    // 保存点坐标供 tooltip 使用
    if (chartType) {
      this._chartPoints = this._chartPoints || {}
      this._chartPoints[chartType] = { points, pad, cw, ch, w, h, maxVal }
    }

    // 网格线 + 右侧Y轴标签
    this._drawGridY(ctx, w, h, pad, maxVal)

    const { r, g, b } = this._parseColor(color)

    // 渐变填充
    const grad = ctx.createLinearGradient(0, pad.top, 0, pad.top + ch)
    grad.addColorStop(0, `rgba(${r},${g},${b},0.2)`)
    grad.addColorStop(1, `rgba(${r},${g},${b},0.02)`)

    ctx.beginPath()
    ctx.moveTo(points[0].x, pad.top + ch)
    for (let i = 0; i < points.length; i++) {
      if (i === 0) {
        ctx.lineTo(points[i].x, points[i].y)
      } else {
        const prev = points[i - 1]
        const cpx = (prev.x + points[i].x) / 2
        ctx.bezierCurveTo(cpx, prev.y, cpx, points[i].y, points[i].x, points[i].y)
      }
    }
    ctx.lineTo(points[points.length - 1].x, pad.top + ch)
    ctx.closePath()
    ctx.fillStyle = grad
    ctx.fill()

    // 线
    ctx.beginPath()
    for (let i = 0; i < points.length; i++) {
      if (i === 0) {
        ctx.moveTo(points[i].x, points[i].y)
      } else {
        const prev = points[i - 1]
        const cpx = (prev.x + points[i].x) / 2
        ctx.bezierCurveTo(cpx, prev.y, cpx, points[i].y, points[i].x, points[i].y)
      }
    }
    ctx.strokeStyle = color
    ctx.lineWidth = 2.5
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.stroke()

    // 点
    points.forEach(p => {
      ctx.beginPath()
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
    })

    // 均值虚线
    if (avg > 0) {
      const avgY = pad.top + ch - (avg / maxVal) * ch
      ctx.beginPath()
      ctx.setLineDash([4, 4])
      ctx.moveTo(pad.left, avgY)
      ctx.lineTo(w - pad.right, avgY)
      ctx.strokeStyle = '#4CAF50'
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.setLineDash([])
      ctx.fillStyle = '#4CAF50'
      ctx.font = '10px -apple-system, BlinkMacSystemFont, sans-serif'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'bottom'
      ctx.fillText('均值 ' + format.dailyCost(avg), pad.left + 2, avgY - 3)
    }

    // X轴
    ctx.fillStyle = '#999'
    ctx.font = '10px -apple-system, BlinkMacSystemFont, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    const step = Math.max(1, Math.floor(points.length / 6))
    for (let i = 0; i < points.length; i += step) {
      if (data.labels[i]) ctx.fillText(data.labels[i], points[i].x, pad.top + ch + 8)
    }
  }
})
