// pages/detail/detail.js
const { format, fixDecimal, generateCostCurve, generateAreaPath, parseLocalDate } = require('../../utils/util')
const app = getApp()

Page({
  data: {
    asset: {},
    id: '',
    statusBarHeight: 20,
    // Display texts
    dailyCostText: '¥0/天',
    priceText: '¥0',
    daysText: '0天',
    purchaseDateCN: '',
    soldPriceText: '',
    soldDateText: '',
    retiredDateText: '',
    // Chart
    chartDays: 0,
    chartCurve: [],
    showTooltip: false,
    tooltipX: 0,
    tooltipY: 0,
    tooltipDay: 0,
    tooltipCost: '',
    tooltipDate: '',
    // Target progress
    showTarget: false,
    progressPct: 0,
    progressColor: '#4CAF50',
    currentDailyText: '',
    startDailyText: '',
    targetDailyText: '',
    estDays: 0,
    estDaysText: '',
    estDate: ''
  },

  onLoad(options) {
    if (!options.id) {
      wx.showToast({ title: '参数错误', icon: 'none' })
      wx.navigateBack()
      return
    }

    const id = options.id
    const asset = app.globalData.assets.find(a => a.id === id)

    if (!asset) {
      wx.showToast({ title: '物品不存在', icon: 'none' })
      wx.navigateBack()
      return
    }

    const sysInfo = wx.getSystemInfoSync()
    this.setData({ asset, id, statusBarHeight: sysInfo.statusBarHeight || 20 })
    this.computeAll()
    this.loadAccessories()
  },

  onShow() {
    const { id } = this.data
    if (id) {
      const asset = app.globalData.assets.find(a => a.id === id)
      if (asset) {
        this.setData({ asset })
        this.computeAll()
      }
    }
    this.loadAccessories()
    this.drawChart()
  },

  onReady() {
    this.drawChart()
  },

  // ── 中文日期格式 ──
  formatDateCN(dateStr) {
    if (!dateStr) return ''
    const d = new Date(dateStr)
    if (isNaN(d.getTime())) return dateStr
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日'
  },

  // ── Compute all metrics ──
  computeAll() {
    const { asset } = this.data
    if (!asset) return

    // 主物品日均成本
    const costResult = app.getDailyCost(asset)
    const mainDailyCost = costResult.netPrice !== undefined ? costResult.netPrice / costResult.days : (asset.price || 0) / costResult.days

    // 计算附属项日均（按类型分别计算）
    let accTotalPrice = 0
    let accTotalDaily = 0
    if (asset.accessories && asset.accessories.length > 0) {
      asset.accessories.forEach(acc => {
        if (acc.excludeTotal) return
        const accPrice = acc.price || 0
        accTotalPrice += accPrice

        let accDays, accDaily
        if (acc.dateMode === 'main') {
          // 主物品类型：用主物品天数
          accDays = costResult.days
        } else {
          // 附加项类型：用自身独立天数
          const accCost = app.getDailyCost(acc, asset.date)
            accDays = accCost.days
          }
          accDaily = accDays > 0 ? accPrice / accDays : 0
        accTotalDaily += accDaily
      })
    }

    // 合计：主物品 + 附属项
    const totalNetPrice = costResult.netPrice !== undefined ? costResult.netPrice : asset.price
    const allTotalPrice = parseFloat(fixDecimal(totalNetPrice + accTotalPrice))
    const allDailyCost = mainDailyCost + accTotalDaily

    const days = costResult.days
    const dailyCostText = format.dailyCost(allDailyCost) + '/天'
    const priceText = format.money(allTotalPrice)
    const originalPriceText = format.money(asset.price)
    const daysText = days + '天'
    const purchaseDateCN = this.formatDateCN(asset.date)

    const isRetired = asset.isRetired || asset.status === 'retired'
    const isSold = asset.isSold || asset.status === 'sold'

    let soldPriceText = ''
    let soldDateText = ''
    if (isSold) {
      soldPriceText = format.money(asset.soldPrice)
      soldDateText = this.formatDateCN(asset.soldDate)
    }

    let retiredDateText = ''
    if (isRetired) {
      retiredDateText = this.formatDateCN(asset.retiredDate)
    }

    // Cost curve (使用含附属项的总价)
    const curve = this.generateCurve(asset, 40, allTotalPrice)
    const chartDays = curve.length > 0 ? curve[curve.length - 1].day : 0

    // Target progress (使用含附属项的日均)
    const target = this.computeTarget(asset, allDailyCost, days)

    this.setData({
      dailyCostText,
      priceText,
      originalPriceText,
      daysText,
      purchaseDateCN,
      soldPriceText,
      soldDateText,
      retiredDateText,
      chartDays,
      chartCurve: curve,
      showTarget: target.show,
      progressPct: target.pct,
      progressColor: target.color,
      currentDailyText: target.currentText,
      startDailyText: target.startText,
      targetDailyText: target.targetText,
      estDays: target.estDays,
      estDaysText: target.estDaysText,
      estDate: target.estDate || ''
    })

    this.drawChart()
  },

  // ── 成本曲线 ──
  generateCurve(asset, maxPoints, totalPrice) {
    // 用原价判断是否生成曲线（已卖出物品净价可能为0但卖出前有成本）
    const rawPrice = asset.price || totalPrice
    if (!rawPrice || rawPrice <= 0) return []
    const isSold = asset.isSold || asset.status === 'sold'
    const isRetired = asset.isRetired || asset.status === 'retired'
    let netPrice = totalPrice
    if (isSold && asset.soldPrice) {
      netPrice = totalPrice - asset.soldPrice
    }

    const now = new Date()
    const todayStart = parseLocalDate(now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0'))
    const purchaseTime = parseLocalDate(asset.date)

    const todayDays = Math.max(1, Math.ceil((todayStart - purchaseTime) / 86400000) + 1)
    let activeDays = todayDays
    if (isSold && asset.soldDate) {
      activeDays = Math.max(1, Math.ceil((parseLocalDate(asset.soldDate) - purchaseTime) / 86400000) + 1)
    } else if (isRetired && asset.retiredDate) {
      activeDays = Math.max(1, Math.ceil((parseLocalDate(asset.retiredDate) - purchaseTime) / 86400000) + 1)
    }

    // 构建附属项添加时间列表（转换为相对于主物品购买日的天数）
    const accEvents = []
    if (asset.accessories && asset.accessories.length > 0) {
      asset.accessories.forEach(acc => {
        if (acc.excludeTotal) return
        const accDate = (acc.dateMode === 'main') ? asset.date : (acc.date || asset.date)
        if (!accDate) return
        const accTime = parseLocalDate(accDate)
        const accDay = Math.max(1, Math.ceil((accTime - purchaseTime) / 86400000) + 1)
        // 退役/卖出的附属项
        let removeDay = null
        if (acc.status === 'retired' && acc.retiredDate) {
          const rt = parseLocalDate(acc.retiredDate)
          removeDay = Math.max(1, Math.ceil((rt - purchaseTime) / 86400000) + 1)
        } else if (acc.status === 'sold' && acc.soldDate) {
          const st = parseLocalDate(acc.soldDate)
          removeDay = Math.max(1, Math.ceil((st - purchaseTime) / 86400000) + 1)
        }
        // 附属项自身天数（附加项类型用自身日期，主物品类型用主物品天数）
        let accDays
        if (acc.dateMode === 'main') {
          accDays = activeDays // 和主物品相同天数
        } else {
          const accCost = app.getDailyCost(acc, asset.date)
          accDays = accCost.days
        }
        accEvents.push({ day: accDay, price: acc.price || 0, removeDay, accDays, dateMode: acc.dateMode })
      })
    }

    // 按添加天数排序
    accEvents.sort((a, b) => a.day - b.day)

    // sold/retired 物品：曲线画到今天，退役/卖出日后成本水平延伸
    const totalDays = todayDays

    // 卖出天数（用于关键时间点收集和后续日均计算）
    const soldDays = (isSold && asset.soldDate)
      ? Math.max(1, Math.ceil((parseLocalDate(asset.soldDate) - purchaseTime) / 86400000) + 1)
      : Infinity

    // 收集关键时间点（必须精确落在曲线上的点）
    const keyDays = new Set([1, totalDays, activeDays])
    if (soldDays !== Infinity && soldDays > 0) keyDays.add(soldDays)
    if (soldDays !== Infinity) keyDays.add(Math.max(1, soldDays - 1)) // 卖出前一天（尖峰前）
    accEvents.forEach(e => {
      keyDays.add(e.day)           // 附属项添加日
      if (e.removeDay) keyDays.add(e.removeDay) // 附属项移除日
      keyDays.add(e.day + 1)       // 添加后第1天（尖峰）
    })

    // 在关键点之间均匀采样
    const sortedKeyDays = [...keyDays].sort((a, b) => a - b).filter(d => d >= 1 && d <= totalDays)
    const curve = []
    const maxBetween = Math.max(1, Math.floor(maxPoints / (sortedKeyDays.length + 1)))

    // 生成所有采样点
    const allDays = new Set()
    for (let k = 0; k < sortedKeyDays.length; k++) {
      const kd = sortedKeyDays[k]
      allDays.add(kd)
      // 当前关键点到下一个关键点之间采样
      const nextKd = k + 1 < sortedKeyDays.length ? sortedKeyDays[k + 1] : null
      if (nextKd && nextKd - kd > 1) {
        const gaps = Math.min(maxBetween, nextKd - kd - 1)
        const step = (nextKd - kd) / (gaps + 1)
        for (let g = 1; g <= gaps; g++) {
          allDays.add(Math.round(kd + g * step))
        }
      }
      // 第一个关键点之前采样
      if (k === 0 && kd > 1) {
        const gaps = Math.min(maxBetween, kd - 1)
        const step = kd / (gaps + 1)
        for (let g = 1; g <= gaps; g++) {
          allDays.add(Math.round(g * step))
        }
      }
    }

    const sortedDays = [...allDays].sort((a, b) => a - b)

    // 计算每个点的日均成本
    // 已卖出物品：卖出日之前用原价计算，卖出日及之后用净价（可能为0）
    sortedDays.forEach(i => {
      // 卖出日之前按原价，卖出日及之后按净价
      const mainPrice = (i >= soldDays)
        ? ((isSold && asset.soldPrice) ? asset.price - asset.soldPrice : asset.price)
        : asset.price
      const mainCost = i <= activeDays ? mainPrice / i : mainPrice / activeDays

      let accDailySum = 0
      accEvents.forEach(e => {
        if (i >= e.day && (e.removeDay === null || i < e.removeDay)) {
          if (e.dateMode === 'main') {
            accDailySum += e.price / (i <= activeDays ? i : activeDays)
          } else {
            const selfDays = Math.max(1, i - e.day + 1)
            accDailySum += e.price / selfDays
          }
        }
      })

      curve.push({ day: i, cost: mainCost + accDailySum })
    })

    return curve
  },

  // ── Target Progress ──
  computeTarget(asset, dailyCost, days) {
    const result = {
      show: false, pct: 0, color: '#4CAF50',
      currentText: '', startText: '', targetText: '',
      estDays: 0, estDaysText: '', estDate: ''
    }

    if (!asset.targetDaily || asset.targetDaily <= 0 || !asset.price || asset.price <= 0) {
      return result
    }

    result.show = true
    result.currentText = format.dailyCost(dailyCost) + '/天'
    result.startText = format.dailyCost(asset.price)
    result.targetText = format.dailyCost(asset.targetDaily) + '/天'

    // Progress: targetDaily / dailyCost * 100
    // 日均成本先四舍五入到2位，再用它算进度，结果截断到2位
    const dailyRounded = Math.round(dailyCost * 100) / 100
    const pctRaw = dailyRounded > 0 ? asset.targetDaily / dailyRounded * 100 : 100
    result.pct = fixDecimal(Math.min(100, Math.round(pctRaw * 100) / 100))

    const pct = Math.min(100, pctRaw)

    if (pct >= 100) result.color = '#4CAF50'
    else if (pct >= 70) result.color = '#FF9800'
    else result.color = '#9E9E9E'

    // Estimated days: totalDaysNeeded = price / targetDaily, remaining = totalNeeded - currentDays
    if (dailyCost > asset.targetDaily) {
      const totalDaysNeeded = Math.ceil(asset.price / asset.targetDaily)
      const estDays = totalDaysNeeded - days
      result.estDays = estDays > 0 ? estDays : 0
      result.estDaysText = result.estDays > 0 ? result.estDays + '天' : '已达标'

      if (result.estDays > 0) {
        const targetDate = new Date(Date.now() + result.estDays * 86400000)
        result.estDate = targetDate.getFullYear() + '年' + (targetDate.getMonth() + 1) + '月' + targetDate.getDate() + '日'
      } else {
        result.estDate = ''
      }
    } else {
      result.estDays = 0
      result.estDaysText = '已达标'
      result.estDate = 'achieved'
    }

    return result
  },

  // ── Draw Chart ──
  drawChart() {
    const { chartCurve, asset } = this.data
    if (!chartCurve || chartCurve.length === 0) return

    const query = wx.createSelectorQuery()
    query.select('#costChart')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res || !res[0] || !res[0].node) {
          this.drawChartOld()
          return
        }

        const { node, width, height } = res[0]
        const dpr = wx.getSystemInfoSync().pixelRatio
        node.width = width * dpr
        node.height = height * dpr
        const ctx = node.getContext('2d')
        ctx.scale(dpr, dpr)
        this._renderChart(ctx, width, height, chartCurve, asset)
      })
  },

  drawChartOld() {
    const { chartCurve, asset } = this.data
    if (!chartCurve || chartCurve.length === 0) return

    const ctx = wx.createCanvasContext('costChart', this)
    const sys = wx.getSystemInfoSync()
    const width = sys.windowWidth - 32
    const height = 220
    this._renderChart(ctx, width, height, chartCurve, asset)
    ctx.draw()
  },

  _renderChart(ctx, width, height, curve, asset, tipPoint) {
    const pad = { top: 20, right: 44, bottom: 34, left: 12 }
    const chartW = width - pad.left - pad.right
    const chartH = height - pad.top - pad.bottom

    if (curve.length === 0) return

    const maxCost = curve[0].cost

    // 所有值都为0时，显示提示而非空白曲线
    if (maxCost <= 0) {
      ctx.font = '14px -apple-system, BlinkMacSystemFont, sans-serif'
      ctx.fillStyle = '#999'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('日均成本为 ¥0，无曲线', width / 2, height / 2)
      return
    }
    const maxDay = curve[curve.length - 1].day
    const minDay = curve[0].day
    const dayRange = maxDay - minDay || 1

    // ── 对数 Y 轴 ──
    const yMax = Math.log10(Math.max(1, maxCost)) * 1.05
    const yMin = -0.1 // 略低于 0 的 log 位置
    const yRange = yMax - yMin

    const toX = (day) => pad.left + ((day - minDay) / dayRange) * chartW
    const toY = (cost) => {
      const logCost = cost > 0 ? Math.log10(cost) : yMin
      const y = pad.top + chartH - ((logCost - yMin) / yRange) * chartH
      return Math.max(pad.top, Math.min(pad.top + chartH, y))
    }

    // Clear
    ctx.clearRect(0, 0, width, height)

    // ── Y 轴刻度（对数，右侧显示，和趋势页风格一致）──
    ctx.strokeStyle = '#e8e8e8'
    ctx.lineWidth = 0.5
    ctx.font = '9px -apple-system, BlinkMacSystemFont, sans-serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'

    const yPowers = []
    for (let p = 0; p <= Math.ceil(yMax); p++) {
      yPowers.push(Math.pow(10, p))
    }
    // 选出在图表范围内的刻度，最多显示 4 个
    const yVisible = yPowers.filter(v => {
      const y = toY(v)
      return y >= pad.top && y <= pad.top + chartH
    })
    // 如果超过4个，均匀取4个
    let ySelected = yVisible
    if (ySelected.length > 4) {
      const step = Math.floor(ySelected.length / 4)
      ySelected = ySelected.filter((_, i) => i % step === 0).slice(0, 4)
    }
    ySelected.forEach(val => {
      const y = toY(val)
      // 底部太近的跳过
      if (y > pad.top + chartH - 4) return
      ctx.beginPath()
      ctx.moveTo(pad.left, y)
      ctx.lineTo(pad.left + chartW, y)
      ctx.stroke()
      let label
      if (val >= 10000) label = Math.round(val / 10000) + 'w'
      else if (val >= 1000) label = Math.round(val / 1000) + 'k'
      else label = val.toString()
      ctx.fillStyle = '#aaa'
      // 顶部刻度标签画在图表内部下方，避免超出
      const labelY = y <= pad.top + 12 ? y + 12 : y
      ctx.fillText(label, pad.left + chartW + 4, labelY)
    })
    // 底线
    ctx.beginPath()
    ctx.moveTo(pad.left, pad.top + chartH)
    ctx.lineTo(pad.left + chartW, pad.top + chartH)
    ctx.stroke()

    // ── 绘制渐变填充 ──
    const gradient = ctx.createLinearGradient(0, pad.top, 0, pad.top + chartH)
    gradient.addColorStop(0, 'rgba(76, 175, 80, 0.3)')
    gradient.addColorStop(1, 'rgba(76, 175, 80, 0.02)')

    ctx.beginPath()
    ctx.moveTo(toX(curve[0].day), pad.top + chartH)
    curve.forEach(p => ctx.lineTo(toX(p.day), toY(p.cost)))
    ctx.lineTo(toX(curve[curve.length - 1].day), pad.top + chartH)
    ctx.closePath()
    ctx.fillStyle = gradient
    ctx.fill()

    // ── 绘制曲线 ──
    ctx.beginPath()
    ctx.moveTo(toX(curve[0].day), toY(curve[0].cost))
    for (let i = 1; i < curve.length; i++) {
      ctx.lineTo(toX(curve[i].day), toY(curve[i].cost))
    }
    ctx.strokeStyle = '#6366F1'
    ctx.lineWidth = 2.5
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.stroke()

    // ── 附属项加入标注 ──
    if (asset.accessories && asset.accessories.length > 0) {
      const purchaseTime = parseLocalDate(asset.date)
      asset.accessories.forEach(acc => {
        if (acc.excludeTotal) return
        if (acc.dateMode === 'main') return
        const accDate = acc.date || asset.date
        if (!accDate) return
        const accTime = parseLocalDate(accDate)
        const accDay = Math.max(1, Math.ceil((accTime - purchaseTime) / 86400000) + 1)
        // 找到曲线中对应天数的点
        const point = curve.find(p => p.day >= accDay) || curve[curve.length - 1]
        if (!point) return
        const ax = toX(accDay)
        let ay = toY(point.cost)
        ay = Math.max(pad.top + 8, Math.min(pad.top + chartH - 8, ay))
        // 标记点
        ctx.beginPath()
        ctx.arc(ax, ay, 3, 0, Math.PI * 2)
        ctx.fillStyle = '#6366F1'
        ctx.fill()
        // 标注文字
        const priceStr = format.money(acc.price)
        ctx.font = '9px -apple-system, sans-serif'
        ctx.fillStyle = '#6366F1'
        ctx.textAlign = 'center'
        ctx.fillText('+' + priceStr + ' 附加项', ax, ay - 8)
      })
    }

    // ── 目标虚线 ──
    if (asset.targetDaily && asset.targetDaily > 0) {
      const targetY = toY(asset.targetDaily)
      if (targetY > pad.top && targetY < pad.top + chartH) {
        ctx.beginPath()
        ctx.setLineDash([5, 4])
        ctx.moveTo(pad.left, targetY)
        ctx.lineTo(pad.left + chartW, targetY)
        ctx.strokeStyle = 'rgba(76, 175, 80, 0.6)'
        ctx.lineWidth = 1.5
        ctx.stroke()
        ctx.setLineDash([])

        ctx.fillStyle = '#4CAF50'
        ctx.font = '9px -apple-system, sans-serif'
        ctx.textAlign = 'left'
        ctx.fillText('目标 ' + format.dailyCost(asset.targetDaily), pad.left + 4, targetY - 4)
      }
    }

    // ── 当前点（最后一个点 = 今天）──
    const last = curve[curve.length - 1]
    const lastX = toX(last.day)
    let lastY = toY(last.cost)
    // 限制在图表区域内
    lastY = Math.max(pad.top + 4, Math.min(pad.top + chartH - 4, lastY))
    ctx.beginPath()
    ctx.arc(lastX, lastY, 4, 0, Math.PI * 2)
    ctx.fillStyle = '#4CAF50'
    ctx.fill()
    ctx.beginPath()
    ctx.arc(lastX, lastY, 2, 0, Math.PI * 2)
    ctx.fillStyle = '#fff'
    ctx.fill()

    // ── 已卖出/已退役标记（在对应日期位置）──
    if ((asset.isSold || asset.status === 'sold') && asset.soldDate) {
      const soldTime = parseLocalDate(asset.soldDate)
      const soldDays = Math.ceil((soldTime - parseLocalDate(asset.date)) / 86400000) + 1
      const soldX = toX(soldDays)
      let soldY = toY(curve.find(p => p.day >= soldDays) ? (curve.find(p => p.day >= soldDays).cost) : last.cost)
      soldY = Math.max(pad.top + 4, Math.min(pad.top + chartH - 4, soldY))
      // 卖出日标记点
      ctx.beginPath()
      ctx.arc(soldX, soldY, 4, 0, Math.PI * 2)
      ctx.fillStyle = '#6366F1'
      ctx.fill()
      ctx.beginPath()
      ctx.arc(soldX, soldY, 2, 0, Math.PI * 2)
      ctx.fillStyle = '#fff'
      ctx.fill()
      // 标签
      ctx.font = '10px -apple-system, sans-serif'
      ctx.fillStyle = '#999'
      ctx.textAlign = 'center'
      ctx.fillText('已卖出', soldX, soldY + 16)
    }
    if ((asset.isRetired || asset.status === 'retired') && asset.retiredDate) {
      const retiredTime = parseLocalDate(asset.retiredDate)
      const retiredDays = Math.ceil((retiredTime - parseLocalDate(asset.date)) / 86400000) + 1
      const retiredX = toX(retiredDays)
      let retiredY = toY(curve.find(p => p.day >= retiredDays) ? (curve.find(p => p.day >= retiredDays).cost) : last.cost)
      retiredY = Math.max(pad.top + 4, Math.min(pad.top + chartH - 4, retiredY))
      ctx.beginPath()
      ctx.arc(retiredX, retiredY, 4, 0, Math.PI * 2)
      ctx.fillStyle = '#6366F1'
      ctx.fill()
      ctx.beginPath()
      ctx.arc(retiredX, retiredY, 2, 0, Math.PI * 2)
      ctx.fillStyle = '#fff'
      ctx.fill()
      ctx.font = '10px -apple-system, sans-serif'
      ctx.fillStyle = '#999'
      ctx.textAlign = 'center'
      ctx.fillText('已退役', retiredX, retiredY + 16)
    }

    // ── X 轴标签（基于曲线数据点的 day 值，最多 7 个）
    const purchaseTime = parseLocalDate(asset.date)
    const xLabels = this._pickXLabels(curve, maxDay, purchaseTime)
    ctx.font = '10px -apple-system, BlinkMacSystemFont, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    xLabels.forEach(({ day, label }) => {
      const x = toX(day)
      const y = pad.top + chartH + 8
      // 白色背景避免被曲线填充覆盖
      const textW = ctx.measureText(label).width
      ctx.fillStyle = '#fff'
      ctx.fillRect(x - textW / 2 - 2, y - 1, textW + 4, 14)
      ctx.fillStyle = day === maxDay ? '#666' : '#999'
      ctx.fillText(label, x, y)
    })

    // Store for tooltip
    this._chartPoints = curve.map(p => ({ x: toX(p.day), y: toY(p.cost), day: p.day, cost: p.cost }))
    this._chartWidth = width
    this._chartHeight = height

    // ── Canvas Tooltip ──
    if (tipPoint) {
      const px = tipPoint.x
      const py = tipPoint.y
      const cost = tipPoint.cost
      const day = tipPoint.day

      const purchaseTime = parseLocalDate(asset.date)
      const pointDate = new Date(purchaseTime + (day - 1) * 86400000)
      const dateStr = pointDate.getFullYear() + '/' +
        String(pointDate.getMonth() + 1).padStart(2, '0') + '/' +
        String(pointDate.getDate()).padStart(2, '0')
      const valueStr = format.dailyCost(cost) + '/天'
      const dateCN = pointDate.getFullYear() + '年' + (pointDate.getMonth() + 1) + '月' + pointDate.getDate() + '日'
      const labelStr = dateCN

      // 限制 py 在图表区域内
      const clampedY = Math.max(pad.top + 4, Math.min(pad.top + chartH - 4, py))

      ctx.save()

      const fontSize1 = 13
      const fontSize2 = 10
      const padding = 8
      const lineHeight = 18

      ctx.font = 'bold ' + fontSize1 + 'px -apple-system, BlinkMacSystemFont, sans-serif'
      const tw1 = ctx.measureText(valueStr).width
      ctx.font = fontSize2 + 'px -apple-system, BlinkMacSystemFont, sans-serif'
      const tw2 = ctx.measureText(labelStr).width

      const boxW = Math.max(tw1, tw2) + padding * 2
      const boxH = lineHeight * 2 + padding

      let bx = px - boxW / 2
      let by = clampedY - boxH - 10
      if (bx < 4) bx = 4
      if (bx + boxW > width - 4) bx = width - 4 - boxW
      if (by < 4) by = clampedY + 14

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
      ctx.beginPath()
      ctx.moveTo(px - 4, by + boxH)
      ctx.lineTo(px, by + boxH + 5)
      ctx.lineTo(px + 4, by + boxH)
      ctx.closePath()
      ctx.fill()

      // 第一行：数值
      ctx.fillStyle = '#1a1a1a'
      ctx.font = 'bold ' + fontSize1 + 'px -apple-system, BlinkMacSystemFont, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      ctx.fillText(valueStr, bx + boxW / 2, by + padding)

      // 第二行：日期
      ctx.fillStyle = '#999'
      ctx.font = fontSize2 + 'px -apple-system, BlinkMacSystemFont, sans-serif'
      ctx.fillText(labelStr, bx + boxW / 2, by + padding + lineHeight)

      // 数据点高亮圆圈
      ctx.strokeStyle = '#4CAF50'
      ctx.lineWidth = 2
      ctx.fillStyle = '#fff'
      ctx.beginPath()
      ctx.arc(px, clampedY, 4, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()

      ctx.restore()
    }
  },

  // 从曲线数据点中均匀选取横坐标标签（最多 7 个，首尾必选）
  _pickXLabels(curve, totalDays, purchaseTime) {
    if (!curve || curve.length === 0) return []
    if (curve.length <= 7) {
      return curve.map(p => ({
        day: p.day,
        label: p.day === totalDays ? '今天' : this._dayToMD(p.day, purchaseTime)
      }))
    }
    // 均匀选 7 个点
    const step = (curve.length - 1) / 6
    const picked = []
    for (let i = 0; i < 7; i++) {
      const idx = Math.min(curve.length - 1, Math.round(i * step))
      const p = curve[idx]
      picked.push({
        day: p.day,
        label: p.day === totalDays ? '今天' : this._dayToMD(p.day, purchaseTime)
      })
    }
    return picked
  },

  // ── 动态生成 X 轴标签 ──
  _generateXLabelsDate(totalDays, purchaseTime) {
    if (totalDays <= 7) {
      const labels = []
      for (let i = 1; i <= totalDays; i++) {
        labels.push({ day: i, label: this._dayToMD(i, purchaseTime) })
      }
      return labels
    }

    const result = [{ day: 1, label: this._dayToMD(1, purchaseTime) }]

    // 按月变化节点生成候选日期
    const startDate = new Date(purchaseTime)
    const endDate = new Date(purchaseTime + (totalDays - 1) * 86400000)

    if (totalDays <= 90) {
      for (let d = 15; d < totalDays; d += 15) {
        result.push({ day: d, label: this._dayToMD(d, purchaseTime) })
      }
    } else if (totalDays <= 365) {
      const startMonth = startDate.getMonth()
      const startYear = startDate.getFullYear()
      for (let m = 1; m <= 12; m++) {
        const targetDate = new Date(startYear, startMonth + m, 1)
        const day = Math.round((targetDate - startDate) / 86400000) + 1
        if (day > 1 && day < totalDays) result.push({ day, label: this._dayToMD(day, purchaseTime) })
      }
    } else if (totalDays <= 730) {
      const startMonth = startDate.getMonth()
      const startYear = startDate.getFullYear()
      for (let m = 3; m <= 24; m += 3) {
        const targetDate = new Date(startYear, startMonth + m, 1)
        const day = Math.round((targetDate - startDate) / 86400000) + 1
        if (day > 1 && day < totalDays) result.push({ day, label: this._dayToMD(day, purchaseTime) })
      }
    } else {
      const startMonth = startDate.getMonth()
      const startYear = startDate.getFullYear()
      for (let m = 6; m <= 120; m += 6) {
        const targetDate = new Date(startYear, startMonth + m, 1)
        const day = Math.round((targetDate - startDate) / 86400000) + 1
        if (day > 1 && day < totalDays) result.push({ day, label: this._dayToMD(day, purchaseTime) })
      }
    }

    result.push({ day: totalDays, label: '今天' })

    // 去重并按 day 排序
    const unique = []
    const daySet = new Set()
    result.forEach(item => {
      if (!daySet.has(item.day)) {
        daySet.add(item.day)
        unique.push(item)
      }
    })
    const sorted = unique.sort((a, b) => a.day - b.day)

    // 均匀选取最多 7 个（首尾必选）
    if (sorted.length <= 7) return sorted
    const picked = [sorted[0], sorted[sorted.length - 1]]
    const step = (sorted.length - 1) / 6
    for (let i = 1; i <= 5; i++) {
      const idx = Math.min(sorted.length - 2, Math.round(i * step))
      if (!picked.includes(sorted[idx])) picked.push(sorted[idx])
    }
    return picked.sort((a, b) => a.day - b.day)
  },

  // 第 N 天对应的日期字符串（第1天 = 购买日）
  _dayToMD(day, purchaseTime) {
    const d = new Date(purchaseTime + (day - 1) * 86400000)
    const m = d.getMonth() + 1
    const dd = String(d.getDate()).padStart(2, '0')
    return m + '.' + dd
  },

  // 带年份的日期标签
  _dayToYMD(day, purchaseTime) {
    const d = new Date(purchaseTime + (day - 1) * 86400000)
    const y = d.getFullYear()
    const m = d.getMonth() + 1
    const dd = String(d.getDate()).padStart(2, '0')
    return y + '.' + m + '.' + dd
  },

  // ── Chart Touch ──
  onChartTouch(e) {
    if (!this._chartPoints || !e.touches || !e.touches.length) {
      // 隐藏 tooltip：重绘不带 tooltip
      if (this._lastTipPoint) {
        this._lastTipPoint = null
        this.drawChart()
      }
      return
    }

    const touch = e.touches[0]
    const query = wx.createSelectorQuery()
    query.select('#chartContainer')
      .boundingClientRect((rect) => {
        if (!rect) return
        const x = touch.clientX - rect.left

        let nearest = this._chartPoints[0]
        let minDist = Infinity
        for (const p of this._chartPoints) {
          const dist = Math.abs(p.x - x)
          if (dist < minDist) { minDist = dist; nearest = p }
        }

        if (minDist < 30) {
          this._lastTipPoint = nearest
          // 重绘图表 + canvas tooltip
          this._redrawDetailChart(nearest)
        } else {
          if (this._lastTipPoint) {
            this._lastTipPoint = null
            this.drawChart()
          }
        }
      }).exec()
  },

  // 重绘详情图表 + tooltip
  _redrawDetailChart(tipPoint) {
    const { chartCurve, asset } = this.data
    if (!chartCurve || chartCurve.length === 0) return

    const query = wx.createSelectorQuery()
    query.select('#costChart')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res || !res[0] || !res[0].node) {
          // 旧版 canvas
          const ctx = wx.createCanvasContext('costChart', this)
          const sys = wx.getSystemInfoSync()
          const width = sys.windowWidth - 32
          const height = 220
          this._renderChart(ctx, width, height, chartCurve, asset, tipPoint)
          ctx.draw()
          return
        }
        const { node, width, height } = res[0]
        const dpr = wx.getSystemInfoSync().pixelRatio
        node.width = width * dpr
        node.height = height * dpr
        const ctx = node.getContext('2d')
        ctx.scale(dpr, dpr)
        this._renderChart(ctx, width, height, chartCurve, asset, tipPoint)
      })
  },

  // ── Actions ──
  goBack() { wx.navigateBack({ delta: 1 }) },

  goEdit() {
    wx.navigateTo({ url: '/pages/add/add?id=' + this.data.id })
  },

  deleteAsset() {
    const { asset } = this.data
    wx.showModal({
      title: '确认删除',
      content: '确定要删除「' + asset.name + '」吗？此操作不可撤销。',
      confirmText: '删除',
      confirmColor: '#EF4444',
      success: (res) => {
        if (res.confirm) {
          app.deleteAsset(asset.id)
          wx.navigateBack({
            delta: 1,
            fail: () => { wx.switchTab({ url: '/pages/index/index' }) }
          })
        }
      }
    })
  },

  // ── Accessories ──
  loadAccessories() {
    const asset = this.data.asset
    if (!asset || !asset.accessories || asset.accessories.length === 0) {
      this.setData({ accessories: [], accDailyCostText: '', accTotalPriceText: '' })
      return
    }
    
    let totalDaily = 0
    let totalPrice = 0
    const accList = asset.accessories.map(acc => {
      let dailyCost = 0
      let days = 0
      
      // Calculate daily cost based on dateMode
      if (acc.dateMode === 'main' && asset.date) {
        // Use main asset's purchase date
        const mainPurchaseTime = parseLocalDate(asset.date)
        const todayStr = new Date().getFullYear() + '-' + String(new Date().getMonth() + 1).padStart(2, '0') + '-' + String(new Date().getDate()).padStart(2, '0')
        let endTime = parseLocalDate(todayStr)
        if (acc.status === 'retired' && acc.retiredDate) endTime = parseLocalDate(acc.retiredDate)
        else if (acc.status === 'sold' && acc.soldDate) endTime = parseLocalDate(acc.soldDate)
        days = Math.max(1, Math.ceil((endTime - mainPurchaseTime) / 86400000) + 1)
        dailyCost = (acc.price || 0) / days
      } else {
        // Use accessory's own date
        const cost = app.getDailyCost(acc, asset.date)
        dailyCost = cost.dailyCost
        days = cost.days
      }
      
      if (!acc.excludeTotal) {
        totalDaily += dailyCost
        totalPrice += (acc.price || 0)
      }
      
      return {
        ...acc,
        dailyCost,
        dailyCostText: format.dailyCost(dailyCost),
        priceText: format.money(acc.price || 0)
      }
    })
    
    this.setData({
      accessories: accList,
      accDailyCostText: format.dailyCost(totalDaily),
      accTotalPriceText: format.money(totalPrice)
    })

    // 重新计算含附属项的总价、日均和曲线
    this.computeAll()
  },

  editAccessory(e) {
    const index = e.currentTarget.dataset.index
    const acc = this.data.accessories[index]
    wx.navigateTo({
      url: '/pages/accessory/accessory?assetId=' + this.data.asset.id + '&editId=' + acc.id
    })
  },

  accItemMore(e) {
    const index = e.currentTarget.dataset.index
    const acc = this.data.accessories[index]
    const itemList = ['编辑', '删除']
    wx.showActionSheet({
      itemList,
      success: (res) => {
        if (res.cancel) return
        if (res.tapIndex === 0) {
          this.editAccessory(e)
        } else if (res.tapIndex === 1) {
          wx.showModal({
            title: '确认删除',
            content: '确定要删除 "' + acc.name + '" 吗？',
            success: (modalRes) => {
              if (modalRes.confirm) {
                app.deleteAccessory(this.data.asset.id, acc.id)
                wx.showToast({ title: '已删除', icon: 'success' })
                this.loadAccessories()
              }
            }
          })
        }
      }
    })
  }
})
