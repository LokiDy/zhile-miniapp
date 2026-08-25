// pages/settings/settings.js
const app = getApp()

Page({
  data: {
    scrollHeight: '100vh',
    categories: [],
    catCounts: {},
    showAddCat: false,
    newCatName: '',
    showFeedbackModal: false,
    // 偏好设置
    thousandSeparator: false,
    decimalPlaces: 2,
    decimalOptions: ['不保留', '保留1位', '保留2位'],
    decimalPlacesIndex: 2,
    decimalPlacesText: '保留2位'
  },

  onLoad() {
    const sysInfo = wx.getSystemInfoSync()
    const tabBarHeight = 50
    this.setData({ scrollHeight: (sysInfo.windowHeight - tabBarHeight) + 'px' })

    this._syncCb = () => {
      this.loadCategories()
      this.loadSettings()
    }
    app.onCloudSyncDone(this._syncCb)
  },

  onUnload() {
    app.offCloudSyncDone(this._syncCb)
  },

  onShow() {
    this.loadCategories()
    this.loadSettings()
  },

  // ─── 加载偏好设置 ───
  loadSettings() {
    const settings = app.globalData.settings || { thousandSeparator: false, decimalPlaces: 2 }
    const dp = settings.decimalPlaces !== undefined ? settings.decimalPlaces : 2
    const texts = ['不保留', '保留1位', '保留2位']
    this.setData({
      thousandSeparator: !!settings.thousandSeparator,
      decimalPlaces: dp,
      decimalPlacesIndex: dp,
      decimalPlacesText: texts[dp]
    })
  },

  // ─── 切换千分位 ───
  toggleThousandSeparator(e) {
    const val = !!e.detail.value
    app.globalData.settings = app.globalData.settings || {}
    app.globalData.settings.thousandSeparator = val
    app.saveLocalData()
    this.setData({ thousandSeparator: val })
  },

  // ─── 小数位数选择 ───
  onDecimalChange(e) {
    const idx = parseInt(e.detail.value)
    const val = idx // 0, 1, or 2
    const texts = ['不保留', '保留1位', '保留2位']
    app.globalData.settings = app.globalData.settings || {}
    app.globalData.settings.decimalPlaces = val
    app.saveLocalData()
    app._cloudSaveSettings()
    this.setData({
      decimalPlaces: val,
      decimalPlacesIndex: idx,
      decimalPlacesText: texts[idx]
    })
  },

  // ─── 加载分类数据 ───
  loadCategories() {
    const categories = app.globalData.categories || []
    const catCounts = this.computeCatCounts()
    this.setData({ categories, catCounts })
  },

  // ─── 统计各分类下资产数 ───
  computeCatCounts() {
    const assets = app.globalData.assets || []
    const counts = {}
    assets.forEach(a => {
      // 资产的 cat 字段存储分类名称，匹配分类的 name
      const catName = a.cat || ''
      if (catName) {
        counts[catName] = (counts[catName] || 0) + 1
      }
    })
    return counts
  },

  // ─── 切换添加分类表单 ───
  toggleAddCat() {
    const showAddCat = !this.data.showAddCat
    this.setData({
      showAddCat,
      newCatName: ''
    })
  },

  // ─── 新分类名称输入 ───
  onNewCatNameInput(e) {
    this.setData({ newCatName: e.detail.value })
  },

  // ─── 添加分类 ───
  addCategory() {
    const { newCatName, categories } = this.data

    if (!newCatName || !newCatName.trim()) {
      wx.showToast({ title: '请输入分类名称', icon: 'none' })
      return
    }

    const name = newCatName.trim()

    // 检查重复
    if (categories.some(c => c.name === name)) {
      wx.showToast({ title: '分类名称已存在', icon: 'none' })
      return
    }

    const newCat = {
      id: app.generateId(),
      name
    }

    categories.push(newCat)
    app.globalData.categories = categories
    app.saveLocalData()
    app._cloudAdd('categories', newCat)

    this.setData({
      categories,
      catCounts: this.computeCatCounts(),
      showAddCat: false,
      newCatName: ''
    })

    wx.showToast({ title: '分类已添加', icon: 'success' })
  },

  // ─── 删除分类 ───
  deleteCategory(e) {
    const { id, name } = e.currentTarget.dataset
    const count = this.data.catCounts[name] || 0

    const msg = count > 0
      ? `分类「${name}」下有 ${count} 件资产，删除后这些资产将变为未分类。确定删除吗？`
      : `确定删除分类「${name}」吗？`

    wx.showModal({
      title: '删除分类',
      content: msg,
      confirmText: '删除',
      confirmColor: '#EF4444',
      success: (res) => {
        if (res.confirm) {
          const categories = this.data.categories.filter(c => c.id !== id)
          app.globalData.categories = categories
          app.saveLocalData()
          app._cloudRemove('categories', id)

          this.setData({
            categories,
            catCounts: this.computeCatCounts()
          })

          wx.showToast({ title: '已删除', icon: 'success' })
        }
      }
    })
  },

  // ─── 开始编辑分类 ───
  startEditCat(e) {
    const { id, name } = e.currentTarget.dataset
    this.setData({
      editingCatId: id,
      editingCatName: name
    })
  },

  // ─── 编辑分类名称输入 ───
  onEditCatNameInput(e) {
    this.setData({ editingCatName: e.detail.value })
  },

  // ─── 确认编辑 ───
  confirmEditCat() {
    const { editingCatId, editingCatName, categories } = this.data

    if (!editingCatName || !editingCatName.trim()) {
      wx.showToast({ title: '名称不能为空', icon: 'none' })
      return
    }

    const name = editingCatName.trim()
    const idx = categories.findIndex(c => c.id === editingCatId)
    if (idx === -1) return

    // 检查重复（排除自身）
    if (categories.some((c, i) => i !== idx && c.name === name)) {
      wx.showToast({ title: '分类名称已存在', icon: 'none' })
      return
    }

    categories[idx].name = name
    categories[idx].updatedAt = Date.now()

    app.globalData.categories = categories
    app.saveLocalData()
    app._cloudUpdate('categories', editingCatId, categories[idx])

    this.setData({
      categories,
      editingCatId: '',
      editingCatName: ''
    })

    wx.showToast({ title: '已保存', icon: 'success' })
  },

  // ─── 取消编辑 ───
  cancelEditCat() {
    this.setData({
      editingCatId: '',
      editingCatName: ''
    })
  },

  // ─── 反馈弹窗 ───
  showFeedback() {
    this.setData({ showFeedbackModal: true })
  },

  hideFeedback() {
    this.setData({ showFeedbackModal: false })
  }
})
