// pages/index/index.js
const { format, fixDecimal } = require('../../utils/util')
const app = getApp()

// 读取排序偏好（兼容旧版独立 storage key 和新版 settings.sortPrefs）
function loadSortPrefs() {
  const settings = app.globalData.settings || {}
  if (settings.sortPrefs) {
    return settings.sortPrefs
  }
  // 旧版迁移：从独立 key 读取一次，之后由 confirmSort 写入 settings
  const legacy = {
    currentCat: wx.getStorageSync('zhile_sort_cat') || 'all',
    currentStatus: wx.getStorageSync('zhile_sort_status') || 'all',
    sortField: wx.getStorageSync('zhile_sort_field') || 'createdAt',
    sortOrder: wx.getStorageSync('zhile_sort_order') || 'desc'
  }
  return legacy
}

Page({
  data: Object.assign({
    assets: [],
    filteredAssets: [],
    categories: [],
    showSortPanel: false,
    scrollHeight: '100vh',
    summary: {
      totalCount: 0,
      totalValue: 0,
      totalDailyCost: 0,
      active: 0,
      retired: 0,
      sold: 0
    },
    statusCounts: { active: 0, retired: 0, sold: 0 },
    activePct: 0,
    retiredPct: 0,
    soldPct: 0
  }, loadSortPrefs()),

  onLoad() {
    // 计算 scroll-view 高度（扣除 tabbar）
    const sysInfo = wx.getSystemInfoSync()
    const tabBarHeight = 50 // tabBar 约 50px
    this.setData({ scrollHeight: (sysInfo.windowHeight - tabBarHeight) + 'px' })
    this.refreshData()
    this._syncCb = () => this.refreshData()
    app.onCloudSyncDone(this._syncCb)
  },

  onUnload() {
    app.offCloudSyncDone(this._syncCb)
  },

  onShow() {
    this.refreshData()
  },

  refreshData() {
    const { categories } = app.globalData
    const summary = app.getAssetSummary()
    app.computeStatusCounts()
    const counts = app.globalData.statusCounts
    const total = app.globalData.assets.length || 1

    // 每次创建新数组引用，确保 wx:for 重新渲染子组件
    const assets = app.globalData.assets.map(a => ({ ...a }))

    this.setData({
      assets,
      categories,
      summary: {
        ...summary,
        filteredCount: summary.active,
        totalValueText: format.money(summary.totalValue),
        totalDailyText: format.dailyCost(summary.totalDailyCost)
      },
      statusCounts: counts,
      activePct: fixDecimal(Math.round((counts.active / total) * 100 * 100) / 100),
      retiredPct: fixDecimal(Math.round((counts.retired / total) * 100 * 100) / 100),
      soldPct: fixDecimal(Math.round((counts.sold / total) * 100 * 100) / 100),
      filteredAssets: []
    })

    this.applyFilters()
  },

  selectCat(e) {
    const cat = e.currentTarget.dataset.cat
    this.setData({ currentCat: cat })
    this.applyFilters()
  },

  selectStatus(e) {
    const status = e.currentTarget.dataset.status
    this.setData({ currentStatus: status })
    this.applyFilters()
  },

  applyFilters() {
    let { assets, currentCat, currentStatus, sortField, sortOrder } = this.data

    // 分类筛选
    let catFiltered = assets
    if (currentCat !== 'all') {
      if (currentCat === '未分类') {
        catFiltered = assets.filter(a => !a.cat || a.cat === '未分类')
      } else {
        catFiltered = assets.filter(a => a.cat === currentCat)
      }
    }

    // 状态筛选（sold > retired > active 优先级，在分类筛选基础上）
    let filtered = catFiltered
    if (currentStatus !== 'all') {
      filtered = filtered.filter(a => {
        const isS = a.isSold || a.status === 'sold'
        const isR = a.isRetired || a.status === 'retired'
        if (currentStatus === 'sold') return isS
        if (currentStatus === 'retired') return isR && !isS
        if (currentStatus === 'active') return !isR && !isS
        return true
      })
    }

    // 后续基于 filtered（最终展示的资产）处理
    assets = filtered

    // 排序
    assets = this.sortAssets(assets, sortField, sortOrder)

    // 父页面直接计算每个资产的展示数据
    assets = assets.map(a => {
      const cost = app.getDailyCost(a)
      const days = cost.days
      let totalPrice = cost.netPrice !== undefined ? cost.netPrice : a.price
      let unit = '/天'

      // 附属项总价累加（排除不计入总价的）
      if (a.accessories && a.accessories.length > 0) {
        a.accessories.forEach(acc => {
          if (!acc.excludeTotal) totalPrice += (acc.price || 0)
        })
        totalPrice = parseFloat(fixDecimal(totalPrice))
      }

      // 总日均 = 各部分日均之和（区分附属项类型）
      let displayCost = days > 0 ? (cost.netPrice !== undefined ? cost.netPrice : a.price) / days : 0
      if (a.accessories && a.accessories.length > 0) {
        a.accessories.forEach(acc => {
          if (acc.excludeDaily) return
          const accPrice = acc.price || 0
          if (acc.dateMode === 'main') {
            displayCost += days > 0 ? accPrice / days : 0
          } else {
            const accCost = app.getDailyCost(acc, a.date)
            displayCost += accCost.days > 0 ? accPrice / accCost.days : 0
          }
        })
      }

      const item = {
        ...a,
        priceText: format.money(totalPrice),
        daysText: days + '天',
        dailyText: format.dailyCost(displayCost) + unit,
        statusText: { active: '服役中', retired: '已退役', sold: '已卖出' }[a.status] || '服役中'
      }
      if (a.targetDaily && a.targetDaily > 0 && cost.dailyCost > 0) {
        item.showProgress = true
        item.progressPct = Math.min(100, Math.round((a.targetDaily / cost.dailyCost) * 100))
        if (cost.dailyCost > a.targetDaily) {
          const remain = Math.ceil(a.price / a.targetDaily) - cost.days
          item.estDaysText = remain > 0 ? remain + '天' : '已达标'
        } else {
          item.estDaysText = '已达标'
        }
      } else {
        item.showProgress = false
        item.estDaysText = ''
      }
      return item
    })

    this.setData({ filteredAssets: assets })

    // 联动更新总览小卡片
    // totalCount = 当前分类筛选后的总数（不含状态筛选），filteredCount = 应用所有筛选后的数量
    const totalAssets = catFiltered.length
    const filteredCount = assets.length
    const filteredTotalValue = assets.reduce((sum, a) => {
      if (a.excludeTotal) return sum
      let price = a.price || 0
      if ((a.isSold || a.status === 'sold') && a.soldPrice) {
        price = a.price - a.soldPrice
      }
      // 加上附属项总价
      if (a.accessories && a.accessories.length > 0) {
        a.accessories.forEach(acc => { if (!acc.excludeTotal) price += (acc.price || 0) })
      }
      return sum + price
    }, 0)
    const filteredTotalDaily = assets.reduce((sum, a) => {
      if (a.excludeTotal || a.excludeDaily) return sum
      const cost = app.getDailyCost(a)
      let daily = cost.days > 0 ? (cost.netPrice !== undefined ? cost.netPrice : a.price) / cost.days : 0
      if (a.accessories && a.accessories.length > 0) {
        a.accessories.forEach(acc => {
          const accPrice = acc.price || 0
          if (acc.dateMode === 'main') {
            daily += cost.days > 0 ? accPrice / cost.days : 0
          } else {
            const accCost = app.getDailyCost(acc, a.date)
            daily += accCost.days > 0 ? accPrice / accCost.days : 0
          }
        })
      }
      return sum + daily
    }, 0)
    // 状态分布按筛选后的资产重算（sold > retired > active 优先级，与筛选逻辑一致）
    const filteredStatusCounts = { active: 0, retired: 0, sold: 0 }
    assets.forEach(a => {
      const isS = a.isSold || a.status === 'sold'
      const isR = a.isRetired || a.status === 'retired'
      if (isS) filteredStatusCounts.sold++
      else if (isR) filteredStatusCounts.retired++
      else filteredStatusCounts.active++
    })
    const statusBase = filteredCount || 1
    this.setData({
      'summary.filteredCount': filteredCount,
      'summary.totalCount': totalAssets,
      'summary.totalValueText': format.money(filteredTotalValue),
      'summary.totalDailyText': format.dailyCost(filteredTotalDaily),
      'summary.active': filteredStatusCounts.active,
      'summary.retired': filteredStatusCounts.retired,
      'summary.sold': filteredStatusCounts.sold,
      activePct: fixDecimal(Math.round((filteredStatusCounts.active / statusBase) * 100 * 100) / 100),
      retiredPct: fixDecimal(Math.round((filteredStatusCounts.retired / statusBase) * 100 * 100) / 100),
      soldPct: fixDecimal(Math.round((filteredStatusCounts.sold / statusBase) * 100 * 100) / 100)
    })
  },

  sortAssets(assets, field, order) {
    return [...assets].sort((a, b) => {
      let va, vb
      switch (field) {
        case 'createdAt':
          va = a.createdAt || 0
          vb = b.createdAt || 0
          break
        case 'date':
          va = a.date ? new Date(a.date.replace(/-/g, '/')).getTime() || 0 : 0
          vb = b.date ? new Date(b.date.replace(/-/g, '/')).getTime() || 0 : 0
          break
        case 'days': {
          const ca = app.getDailyCost(a)
          const cb = app.getDailyCost(b)
          va = ca.days || 0
          vb = cb.days || 0
          break
        }
        case 'price': {
          const pa = app.getDailyCost(a)
          const pb = app.getDailyCost(b)
          va = Math.abs(pa.netPrice !== undefined ? pa.netPrice : a.price) || 0
          vb = Math.abs(pb.netPrice !== undefined ? pb.netPrice : b.price) || 0
          if (a.accessories && a.accessories.length > 0) {
            a.accessories.forEach(acc => { va += Math.abs(acc.price || 0) })
          }
          if (b.accessories && b.accessories.length > 0) {
            b.accessories.forEach(acc => { vb += Math.abs(acc.price || 0) })
          }
          break
        }
        case 'dailyCost': {
          const da = app.getDailyCost(a)
          const db = app.getDailyCost(b)
          let pa = da.netPrice !== undefined ? da.netPrice : a.price
          let pb = db.netPrice !== undefined ? db.netPrice : b.price
          if (a.accessories && a.accessories.length > 0) {
            a.accessories.forEach(acc => { pa += (acc.price || 0) })
          }
          if (b.accessories && b.accessories.length > 0) {
            b.accessories.forEach(acc => { pb += (acc.price || 0) })
          }
          va = da.days > 0 ? pa / da.days : 0
          vb = db.days > 0 ? pb / db.days : 0
          break
        }
        case 'status':
          const order2 = { active: 0, retired: 1, sold: 2 }
          va = order2[a.status] !== undefined ? order2[a.status] : 0
          vb = order2[b.status] !== undefined ? order2[b.status] : 0
          break
        default:
          va = a.createdAt || 0
          vb = b.createdAt || 0
      }
      va = va || 0
      vb = vb || 0
      if (va === vb) {
        // 次要排序：createdAt（确保稳定排序）
        const ca = a.createdAt || 0
        const cb = b.createdAt || 0
        return order === 'desc' ? cb - ca : ca - cb
      }
      return order === 'desc' ? vb - va : va - vb
    })
  },

  // 排序弹窗
  showSort() {
    this.setData({ showSortPanel: true })
  },
  hideSort() {
    this.setData({ showSortPanel: false })
  },
  selectSortField(e) {
    this.setData({ sortField: e.currentTarget.dataset.field })
  },
  selectSortOrder(e) {
    this.setData({ sortOrder: e.currentTarget.dataset.order })
  },
  confirmSort() {
    const { sortField, sortOrder, currentCat, currentStatus } = this.data
    // 写入 settings.sortPrefs 并同步到云端（跨设备持久化）
    app.globalData.settings = app.globalData.settings || {}
    app.globalData.settings.sortPrefs = { currentCat, currentStatus, sortField, sortOrder }
    app.saveLocalData()
    app._cloudSaveSettings()
    this.applyFilters()
    this.hideSort()
  },

  goAdd() {
    wx.navigateTo({ url: '/pages/add/add' })
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id
    if (id) {
      wx.navigateTo({ url: '/pages/detail/detail?id=' + id })
    }
  }
})
