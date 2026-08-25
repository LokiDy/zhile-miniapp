// pages/wish/wish.js
const { format } = require('../../utils/util')
const app = getApp()

Page({
  data: {
    wishes: [],
    showAddForm: false,
    newWishName: '',
    newWishPrice: '',
    totalValue: '¥0',
    scrollHeight: '100vh'
  },

  onLoad() {
    const sysInfo = wx.getSystemInfoSync()
    const tabBarHeight = 50
    this.setData({ scrollHeight: (sysInfo.windowHeight - tabBarHeight) + 'px' })
    this._syncCb = () => this.loadWishes()
    app.onCloudSyncDone(this._syncCb)
  },

  onUnload() {
    app.offCloudSyncDone(this._syncCb)
  },

  onShow() {
    this.loadWishes()
  },

  loadWishes() {
    const wishes = app.globalData.wishes || []

    // 为每个心愿添加格式化价格
    const enriched = wishes.map(w => ({
      ...w,
      priceText: format.money(w.price)
    }))

    this.setData({ wishes: enriched })
    this.computeSummary()
  },

  computeSummary() {
    const wishes = this.data.wishes
    const total = wishes.reduce((sum, w) => sum + (w.price || 0), 0)
    this.setData({
      totalValue: format.money(total)
    })
  },

  // 显示添加表单
  showAdd() {
    this.setData({
      showAddForm: true,
      newWishName: '',
      newWishPrice: ''
    })
  },

  // 隐藏添加表单
  hideAdd() {
    this.setData({
      showAddForm: false,
      newWishName: '',
      newWishPrice: ''
    })
  },

  // 输入心愿名称
  onNameInput(e) {
    this.setData({ newWishName: e.detail.value })
  },

  // 输入心愿价格
  onPriceInput(e) {
    this.setData({ newWishPrice: e.detail.value })
  },

  // 添加心愿
  addWish() {
    const { newWishName, newWishPrice } = this.data
    const name = (newWishName || '').trim()
    const price = parseFloat(newWishPrice)

    // 校验名称
    if (!name) {
      wx.showToast({ title: '请输入心愿名称', icon: 'none' })
      return
    }

    // 校验价格
    if (!newWishPrice || isNaN(price) || price <= 0) {
      wx.showToast({ title: '请输入有效的价格', icon: 'none' })
      return
    }

    // 调用 app 方法添加心愿
    app.addWish({ name, price, icon: '🎁' })

    // 重置表单并刷新
    this.setData({
      showAddForm: false,
      newWishName: '',
      newWishPrice: ''
    })

    this.loadWishes()
    wx.showToast({ title: '已添加心愿', icon: 'success' })
  },

  // 删除心愿
  removeWish(e) {
    const { id, name } = e.currentTarget.dataset

    wx.showModal({
      title: '删除心愿',
      content: '确定要删除「' + name + '」吗？',
      confirmColor: '#EF4444',
      success: (res) => {
        if (res.confirm) {
          app.deleteWish(id)
          this.loadWishes()
          wx.showToast({ title: '已删除', icon: 'success' })
        }
      }
    })
  },

  // 心愿转资产
  convertToAsset(e) {
    const { id, name, price, icon } = e.currentTarget.dataset

    wx.showModal({
      title: '转为资产',
      content: '将「' + name + '」转为资产，心愿将被移除。',
      confirmColor: '#4CAF50',
      confirmText: '继续',
      success: (res) => {
        if (res.confirm) {
          wx.navigateTo({
            url: '/pages/add/add?wishId=' + id + '&wishName=' + encodeURIComponent(name) + '&wishPrice=' + price + '&wishIcon=' + encodeURIComponent(icon || '🎁')
          })
        }
      }
    })
  }
})