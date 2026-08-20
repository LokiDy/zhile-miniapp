// components/asset-card/asset-card.js
const { format, fixDecimal } = require('../../utils/util')
const app = getApp()

Component({
  properties: {
    item: {
      type: Object,
      value: {}
    }
  },

  data: {
    priceText: '',
    daysText: '',
    dailyText: '',
    statusText: '',
    showProgress: false,
    progressPct: 0,
    progressColor: '#4CAF50',
    estDaysText: ''
  },

  lifetimes: {
    attached() {
      this.computeData()
    }
  },

  pageLifetimes: {
    show() {
      this.computeData()
    }
  },

  observers: {
    'item': function(item) {
      if (!item || !item.id) return
      this.computeData()
    }
  },

  methods: {
    computeData() {
      const item = this.data.item
      if (!item || !item.id) return

      const cost = app.getDailyCost(item)
      const days = cost.days

      // 含附属项的日均成本
      let mainDaily = days > 0 ? (cost.netPrice !== undefined ? cost.netPrice : item.price) / days : 0
      if (item.accessories && item.accessories.length > 0) {
        item.accessories.forEach(acc => {
          const accPrice = acc.price || 0
          if (acc.dateMode === 'main') {
            mainDaily += days > 0 ? accPrice / days : 0
          } else {
            const accCost = app.getDailyCost(acc, item.date)
            mainDaily += accCost.days > 0 ? accPrice / accCost.days : 0
          }
        })
      }
      // 含附属项的总价
      let totalPrice = cost.netPrice !== undefined ? cost.netPrice : item.price
      if (item.accessories && item.accessories.length > 0) {
        item.accessories.forEach(acc => { if (!acc.excludeTotal) totalPrice += (acc.price || 0) })
        totalPrice = parseFloat(fixDecimal(totalPrice))
      }

      let displayCost = mainDaily
      let unit = '/天'
      if (item.costRule === 'time') {
        const count = item.useCount || 1
        displayCost = item.price / count
        unit = '/次'
      }

      let estDaysText = ''
      let showProgress = false
      let progressPct = 0

      if (item.targetDaily && item.targetDaily > 0 && displayCost > 0) {
        const pct = Math.min(100, Math.round((item.targetDaily / displayCost) * 100))
        showProgress = true
        progressPct = pct

        if (displayCost > item.targetDaily) {
          const totalNeeded = Math.ceil(totalPrice / item.targetDaily)
          const remain = totalNeeded - days
          estDaysText = remain > 0 ? remain + '天' : '已达标'
        } else {
          estDaysText = '已达标'
        }
      }

      // 已卖出物品净价为0时显示"保本"
      const isSold = item.isSold || item.status === 'sold'
      const netPrice = cost.netPrice !== undefined ? cost.netPrice : item.price
      let priceText = format.money(totalPrice)
      if (isSold && Math.abs(netPrice) < 0.01) {
        priceText = '保本'
      }

      this.setData({
        priceText,
        daysText: '已服役 ' + days + '天',
        dailyText: format.dailyCost(displayCost) + unit,
        statusText: { active: '服役中', retired: '已退役', sold: '已卖出' }[item.status] || '服役中',
        showProgress,
        progressPct,
        progressColor: '#4CAF50',
        estDaysText
      })
    },

    onTap() {
      const id = this.data.item.id
      if (id) {
        wx.navigateTo({ url: '/pages/detail/detail?id=' + id })
      }
    }
  }
})
