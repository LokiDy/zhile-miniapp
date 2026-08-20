// utils/util.js

// ── 全局偏好设置（实时从 app.globalData.settings 读取）──
function getSettings() {
  try { return getApp().globalData.settings || {} } catch(e) { return {} }
}

// ── 解析日期字符串为本地时间戳（避免 UTC 时区问题）──
function parseLocalDate(dateStr) {
  if (!dateStr) return Date.now()
  const parts = dateStr.split('-')
  const d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]), 0)
  return d.getTime()
}

// ── 四舍五入到 N 位小数 ──
function truncDecimal(n, dp) {
  // toFixed 本身就是四舍五入
  return parseFloat(n.toFixed(dp))
}

// ── 千分位格式化 ──
function addThousandSep(str) {
  const parts = str.split('.')
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return parts.join('.')
}

// ── 根据用户设置格式化小数位数 ──
function fixDecimal(val) {
  const dp = (getSettings().decimalPlaces !== undefined) ? getSettings().decimalPlaces : 2
  if (dp === 0) return Math.round(val).toString()
  return val.toFixed(dp)
}

const format = {
  // 格式化金额：四舍五入到 decimalPlaces 位小数，可选千分位
  money(n) {
    if (n === undefined || n === null || isNaN(n)) return '¥0'
    const dp = getSettings().decimalPlaces !== undefined ? getSettings().decimalPlaces : 2
    const useThousand = !!getSettings().thousandSeparator
    let result
    if (dp === 0) {
      result = '¥' + Math.round(truncDecimal(n, 0))
    } else {
      result = '¥' + truncDecimal(n, dp).toFixed(dp)
    }
    return useThousand ? addThousandSep(result) : result
  },

  // 格式化天数：直接返回数字+天，不换算年月
  days(d) {
    return d + '天'
  },

  // 格式化日期 (ISO格式: 2025-10-03)
  date(d) {
    if (!d) return ''
    const date = new Date(d)
    const y = date.getFullYear()
    const m = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return y + '-' + m + '-' + day
  },

  // 相对日期
  relative(d) {
    if (!d) return ''
    const now = Date.now()
    const diff = now - new Date(d).getTime()
    const days = Math.floor(diff / 86400000)
    if (days === 0) return '今天'
    if (days === 1) return '昨天'
    if (days < 7) return days + '天前'
    if (days < 30) return Math.floor(days / 7) + '周前'
    if (days < 365) return Math.floor(days / 30) + '个月前'
    return Math.floor(days / 365) + '年前'
  },

  // 格式化日均成本：四舍五入到用户设置的小数位数，可选千分位
  dailyCost(n) {
    if (n === undefined || n === null || isNaN(n)) return '¥0'
    const dp = getSettings().decimalPlaces !== undefined ? getSettings().decimalPlaces : 2
    const useThousand = !!getSettings().thousandSeparator
    let result
    if (dp === 0) {
      result = '¥' + Math.round(truncDecimal(n, 0))
    } else {
      result = '¥' + truncDecimal(n, dp).toFixed(dp)
    }
    return useThousand ? addThousandSep(result) : result
  }
}

// 生成成本曲线数据（简单除法：price / day）
function generateCostCurve(asset, points = 30) {
  if (!asset.price || asset.price <= 0) return []

  const now = Date.now()
  const purchaseTime = parseLocalDate(asset.date)
  let endTime = now

  if (asset.status === 'retired' && asset.retiredDate) {
    endTime = parseLocalDate(asset.retiredDate)
  } else if (asset.status === 'sold' && asset.soldDate) {
    endTime = parseLocalDate(asset.soldDate)
  }

  const totalDays = Math.max(1, Math.round((endTime - purchaseTime) / 86400000))
  const step = Math.max(1, Math.floor(totalDays / points))
  const curve = []

  for (let i = 1; i <= totalDays; i += step) {
    curve.push({ day: i, cost: asset.price / i })
  }

  // 确保最后一个点
  const lastCost = asset.price / totalDays
  if (curve.length === 0 || curve[curve.length - 1].day !== totalDays) {
    curve.push({ day: totalDays, cost: lastCost })
  }

  return curve
}

// 生成 SVG 面积图路径
function generateAreaPath(curve, width, height, padding = 10) {
  if (!curve.length) return ''

  const maxCost = Math.max(...curve.map(c => c.cost))
  const minDay = Math.min(...curve.map(c => c.day))
  const maxDay = Math.max(...curve.map(c => c.day))
  const dayRange = maxDay - minDay || 1
  const costRange = maxCost || 1

  const chartW = width - padding * 2
  const chartH = height - padding * 2

  const points = curve.map(c => ({
    x: padding + ((c.day - minDay) / dayRange) * chartW,
    y: padding + chartH - (c.cost / costRange) * chartH
  }))

  // Area path
  let path = `M ${points[0].x},${padding + chartH}`
  points.forEach(p => {
    path += ` L ${p.x},${p.y}`
  })
  path += ` L ${points[points.length - 1].x},${padding + chartH} Z`

  return { path, points, maxCost, minDay, maxDay }
}

module.exports = { format, fixDecimal, generateCostCurve, generateAreaPath, parseLocalDate }
