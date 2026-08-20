// pages/add/add.js
const { format, fixDecimal, parseLocalDate } = require('../../utils/util')
const { emojiCategories } = require('../../utils/emoji')
const app = getApp()

Page({
  data: {
    // 表单数据
    name: '',
    price: 0,
    priceStr: '',
    cat: null,
    date: '',
    status: 'active',
    retiredDate: '',
    soldPrice: 0,
    soldPriceStr: '',
    soldDate: '',
    costRule: 'day',
    useCount: 0,
    useCountStr: '',
    targetMode: 'none',
    targetDaily: 0,
    targetDailyStr: '',
    notes: '',
    icon: '📦',
    assetType: 'asset', // 'asset' | 'wish'

    // UI 状态
    editId: '',
    isEdit: false,
    wishId: '', // 心愿转资产时记录原心愿 ID
    showCatDropdown: false,
    showEmojiPanel: false,
    emojiCatIndex: 0,
    emojiCategories: emojiCategories,
    currentEmojis: emojiCategories[0] ? emojiCategories[0].emojis : [],
    previewVisible: false,
    previewDailyText: '¥0/天',
    previewDays: '0天',
    previewBarPct: 0,
    // 目标预览
    targetPreviewVisible: false,
    targetPreviewCurrent: '',
    targetPreviewTarget: '',
    targetPreviewDate: '',
    targetPreviewRemain: '',

    // 开关 (V1 仅 UI)
    pinned: false,
    excludeTotal: false,
    excludeDaily: false,
    isRetired: false,
    isSold: false,

    // 附属项列表
    accessories: [],

    // 分类列表
    categories: [],

    // 日期选择器弹窗
    showDatePickerPopup: false,
    pickerDateField: 'date',
    pickerDateValue: ''
  },

  onLoad(options) {
    const categories = app.globalData.categories || []
    // 获取系统状态栏高度
    const sysInfo = wx.getSystemInfoSync()
    this.setData({ categories, statusBarHeight: sysInfo.statusBarHeight || 20 })

    if (options && options.id) {
      // 编辑已有资产
      this.setData({ editId: options.id, isEdit: true })
      this.loadAssetData(options.id)
      this.loadAccessories()
      wx.setNavigationBarTitle({ title: '编辑物品' })
    } else if (options && options.wishId) {
      // 从心愿转资产：优先从全局数据查找（避免 emoji 经 URL 编解码后乱码）
      const wish = app.globalData.wishes.find(w => w.id === options.wishId)
      const wishName = wish ? wish.name : (options.wishName || '')
      const wishPrice = wish ? wish.price : (parseFloat(options.wishPrice) || 0)
      const wishIcon = wish ? (wish.icon || '🎁') : (options.wishIcon || '🎁')
      this.setData({
        name: wishName,
        price: wishPrice,
        priceStr: wishPrice ? String(wishPrice) : '',
        icon: wishIcon,
        assetType: 'asset',
        wishId: options.wishId // 记录心愿 ID，保存时删除心愿
      })
      wx.setNavigationBarTitle({ title: '心愿转资产' })
    }
  },

  onShow() {
    // 每次显示时刷新分类列表
    const categories = app.globalData.categories || []
    if (!this.data.isEdit && !this.data.wishId) {
      // 非编辑/非心愿转资产模式，重置表单
      this.setData({
        categories,
        name: '', price: 0, priceStr: '',
        cat: null, date: '',
        status: 'active', retiredDate: '',
        soldPrice: 0, soldPriceStr: '', soldDate: '',
        costRule: 'day',
        useCount: 0,
        useCountStr: '',
        targetMode: 'none',
        targetDaily: 0, targetDailyStr: '',
        notes: '', icon: '📦',
        assetType: 'asset',
        pinned: false, excludeTotal: false, excludeDaily: false,
        previewVisible: false,
        previewDailyText: '¥0.00/天', previewDays: '已服役 0天', previewBarPct: 0
      })
      wx.setNavigationBarTitle({ title: '添加物品' })
    } else {
      this.setData({ categories })
    }
    // 编辑模式下刷新附属项（从附属项页面返回时）
    if (this.data.editId) {
      this.loadAccessories()
    }
  },

  // ═══════════ 加载编辑数据 ═══════════
  loadAssetData(id) {
    const asset = app.globalData.assets.find(a => a.id === id)
    if (!asset) {
      wx.showToast({ title: '物品不存在', icon: 'none' })
      setTimeout(() => wx.navigateBack(), 1500)
      return
    }

    const categories = app.globalData.categories || []
    let cat = categories.find(c => c.name === asset.cat)

    this.setData({
      name: asset.name || '',
      price: asset.price || 0,
      priceStr: asset.price ? String(asset.price) : '',
      cat: cat || (asset.cat ? { id: '-1', name: asset.cat, icon: '📌' } : null),
      date: asset.date || '',
      status: asset.status || 'active',
      isRetired: asset.status === 'retired' || !!asset.isRetired,
      isSold: asset.status === 'sold' || !!asset.isSold,
      retiredDate: asset.retiredDate || '',
      soldPrice: asset.soldPrice || 0,
      soldPriceStr: asset.soldPrice ? String(asset.soldPrice) : '',
      soldDate: asset.soldDate || '',
      costRule: asset.costRule || 'day',
      useCount: asset.useCount || 0,
      useCountStr: asset.useCount ? String(asset.useCount) : '',
      targetMode: (asset.targetMode === 'price' || asset.targetMode === 'date' || asset.targetMode === 'custom') ? 'price' : (asset.targetMode || 'none'),
      targetDaily: asset.targetDaily || 0,
      targetDailyStr: asset.targetDaily ? String(asset.targetDaily) : '',
      notes: asset.notes || '',
      icon: asset.icon || '📦',
      assetType: asset.assetType || 'asset',
      pinned: !!asset.pinned,
      excludeTotal: !!asset.excludeTotal,
      excludeDaily: !!asset.excludeDaily
    })

    this.updatePreview()
    // 编辑模式下，如果有目标日均则显示预览
    if (this.data.targetMode === 'price' && this.data.targetDaily > 0) {
      this.setData({ targetPreviewVisible: true }, () => {
        this.updateTargetPreview()
      })
    }
  },

  // ═══════════ 输入处理 ═══════════
  onNameInput(e) {
    this.setData({ name: e.detail.value })
  },

  onPriceInput(e) {
    const val = e.detail.value
    const price = parseFloat(val) || 0
    this.setData({ price, priceStr: val })
    this.updatePreview()
  },

  onSoldPriceInput(e) {
    const val = e.detail.value
    this.setData({ soldPrice: parseFloat(val) || 0, soldPriceStr: val })
  },

  onUseCountInput(e) {
    const val = e.detail.value
    this.setData({ useCount: parseInt(val) || 0, useCountStr: val })
    this.updatePreview()
  },

  onTargetDailyInput(e) {
    const val = e.detail.value
    this.setData({ targetDaily: parseFloat(val) || 0, targetDailyStr: val }, () => {
      this.updateTargetPreview()
    })
  },

  onNotesInput(e) {
    this.setData({ notes: e.detail.value })
  },

  // ═══════════ 类型选择 ═══════════
  selectType(e) {
    const type = e.currentTarget.dataset.type
    this.setData({ assetType: type })
    if (type === 'wish') {
      this.setData({ status: 'active', previewVisible: false })
    }
  },

  // ═══════════ 分类选择 ═══════════
  toggleCatDropdown() {
    this.setData({ showCatDropdown: !this.data.showCatDropdown })
  },

  selectCat(e) {
    const index = parseInt(e.currentTarget.dataset.index)
    const categories = this.data.categories

    if (index === -1) {
      this.setData({ cat: { id: '-1', name: '未分类', icon: '📌' }, showCatDropdown: false })
    } else {
      this.setData({ cat: categories[index], showCatDropdown: false })
    }
  },

  // ═══════════ 状态选择 ═══════════
  toggleRetired(e) {
    const next = e.detail.value
    const newStatus = next ? (this.data.isSold ? 'sold' : 'retired') : (this.data.isSold ? 'sold' : 'active')
    this.setData({ isRetired: next, status: newStatus, retiredDate: next ? this.data.retiredDate : '' })
    this.updatePreview()
  },

  toggleSold(e) {
    const next = e.detail.value
    const newStatus = next ? 'sold' : (this.data.isRetired ? 'retired' : 'active')
    this.setData({
      isSold: next, status: newStatus,
      soldPrice: next ? this.data.soldPrice : 0,
      soldPriceStr: next ? this.data.soldPriceStr : '',
      soldDate: next ? this.data.soldDate : ''
    })
    this.updatePreview()
  },

  // ═══════════ 成本规则选择 ═══════════
  selectCostRule(e) {
    this.setData({ costRule: e.currentTarget.dataset.rule })
    this.updatePreview()
  },

  // ═══════════ 目标日均模式 ═══════════
  selectTargetMode(e) {
    const mode = e.currentTarget.dataset.mode

    // 按价格模式：自动计算 targetDaily = price / 365
    let updates = { targetMode: mode }
    if (mode === 'price' && this.data.price > 0) {
      const target = parseFloat(fixDecimal(this.data.price / 365))
      updates.targetDaily = target
      updates.targetDailyStr = String(target)
    }

    // 不设定：清空
    if (mode === 'none') {
      updates.targetDaily = 0
      updates.targetDailyStr = ''
      updates.targetPreviewVisible = false
    }

    this.setData(updates, () => {
      this.updateTargetPreview()
    })
  },

  // ═══════════ 日期选择 ═══════════
  showDatePicker(e) {
    const field = e.currentTarget.dataset.field
    const value = this.data[field] || ''
    this.setData({
      showDatePickerPopup: true,
      pickerDateField: field,
      pickerDateValue: value
    })
  },

  hideDatePicker() {
    this.setData({ showDatePickerPopup: false })
  },

  onPickerDateChange(e) {
    this.setData({ pickerDateValue: e.detail.value })
  },

  onPickerPickEnd(e) {
    this.setData({ pickerDateValue: e.detail.value })
  },

  confirmDatePicker() {
    const picker = this.selectComponent('#mainDatePicker')
    const value = picker ? picker.getValue() : this.data.pickerDateValue
    const field = this.data.pickerDateField
    if (value && field) {
      this.setData({
        [field]: value,
        showDatePickerPopup: false
      })
      this.updatePreview()
    } else {
      this.setData({ showDatePickerPopup: false })
    }
  },

  // ═══════════ 开关变更 ═══════════
  onPinnedChange(e) {
    this.setData({ pinned: e.detail.value })
  },
  onExcludeTotalChange(e) {
    this.setData({ excludeTotal: e.detail.value })
  },
  onExcludeDailyChange(e) {
    this.setData({ excludeDaily: e.detail.value })
  },

  // ═══════════ 日均成本预览计算 ═══════════
  updatePreview() {
    const { price, date, status, retiredDate, soldDate, costRule } = this.data

    if (!price || price <= 0) {
      this.setData({
        previewVisible: false,
        previewDailyText: '¥0/天',
        previewDays: '0天',
        previewBarPct: 0
      })
      return
    }

    const now = Date.now()
    const purchaseTime = parseLocalDate(date)
    let endTime = now

    if (status === 'retired' && retiredDate) {
      endTime = parseLocalDate(retiredDate)
    } else if (status === 'sold' && soldDate) {
      endTime = parseLocalDate(soldDate)
    }

    const rawDays = Math.max(0, status === 'sold'
      ? Math.ceil((endTime - purchaseTime) / 86400000) + 1
      : Math.round((endTime - purchaseTime) / 86400000))
    const d = rawDays || 1
    const netPrice = (status === 'sold' && soldPrice) ? price - soldPrice : price
    const dailyCost = netPrice / d

    // 根据成本规则换算
    let displayCost = dailyCost
    let unit = '/天'
    if (costRule === 'time') {
      // 按次：总成本 / 使用次数
      const count = this.data.useCount || 1
      displayCost = price / count
      unit = '/次'
    }

    // 进度条: 价格越高越"值了"的指标 (成本越低越好)
    const barPct = Math.min(100, Math.max(0, 100 - (dailyCost / (price * 0.01)) * 100))

    this.setData({
      previewVisible: true,
      previewDailyText: format.money(displayCost) + unit,
      previewDays: '已服役 ' + rawDays + '天',
      previewBarPct: Math.round(barPct)
    })
  },

  // ═══════════ 目标预览（成本/天 + 预计达成日期）═══════════
  updateTargetPreview() {
    const { price, date, targetDaily, targetMode } = this.data
    if (!price || !date || !targetDaily || targetDaily <= 0 || targetMode === 'none') {
      this.setData({ targetPreviewVisible: false })
      return
    }

    const now = Date.now()
    const purchaseTime = parseLocalDate(date)
    const days = Math.max(1, Math.round((now - purchaseTime) / 86400000))
    const currentDaily = price / days

    const currentText = format.dailyCost(currentDaily) + '/天'
    const targetText = format.dailyCost(targetDaily) + '/天'

    let dateText = ''
    let remainText = ''

    if (currentDaily > targetDaily) {
      const totalNeeded = Math.ceil(price / targetDaily)
      const remain = totalNeeded - days
      if (remain > 0) {
        remainText = remain + '天'
        const targetDate = new Date(now + remain * 86400000)
        dateText = targetDate.getFullYear() + '年' + (targetDate.getMonth() + 1) + '月' + targetDate.getDate() + '日'
      } else {
        remainText = '已达标'
      }
    } else {
      remainText = '已达标'
    }

    this.setData({
      targetPreviewVisible: true,
      targetPreviewCurrent: currentText,
      targetPreviewTarget: targetText,
      targetPreviewDate: dateText,
      targetPreviewRemain: remainText
    })
  },

  // ═══════════ Emoji 选择器 ═══════════
  showEmojiPicker() {
    this.setData({ showEmojiPanel: true })
  },

  hideEmojiPicker() {
    this.setData({ showEmojiPanel: false })
  },

  selectEmojiCat(e) {
    const index = parseInt(e.currentTarget.dataset.index)
    this.setData({
      emojiCatIndex: index,
      currentEmojis: emojiCategories[index] ? emojiCategories[index].emojis : []
    })
  },

  selectEmoji(e) {
    const emoji = e.currentTarget.dataset.emoji
    this.setData({ icon: emoji, showEmojiPanel: false })
  },

  // ═══════════ 保存资产 ═══════════
  saveAsset() {
    const {
      name, price, cat, date, status, retiredDate,
      soldPrice, soldDate, costRule, targetMode,
      targetDaily, notes, icon, assetType,
      editId, pinned, excludeTotal, excludeDaily,
      useCount
    } = this.data

    // 验证必填字段
    if (!name || !name.trim()) {
      wx.showToast({ title: '请输入物品名称', icon: 'none' })
      return
    }
    if (!price || price <= 0) {
      wx.showToast({ title: '请输入有效价格', icon: 'none' })
      return
    }

    // 构建资产数据
    const assetData = {
      name: name.trim(),
      price,
      cat: cat ? cat.name : '',
      date: date || format.date(new Date()),
      status: assetType === 'wish' ? 'active' : status,
      costRule,
      useCount: costRule === 'time' ? useCount : 0,
      targetMode,
      targetDaily: targetMode !== 'none' ? targetDaily : 0,
      notes,
      icon,
      assetType,
      pinned,
      excludeTotal,
      excludeDaily,
      isRetired: this.data.isRetired,
      isSold: this.data.isSold
    }

    // 附加条件字段
    if (this.data.isRetired) {
      assetData.retiredDate = retiredDate || ''
    }
    if (this.data.isSold) {
      assetData.soldPrice = soldPrice || 0
      assetData.soldDate = soldDate || ''
    }

    // 心愿类型使用 addWish
    if (assetType === 'wish') {
      if (editId) {
        // 编辑心愿 (V1 简单处理: 删除旧的添加新的)
        app.deleteWish(editId)
        app.addWish(assetData)
      } else {
        app.addWish(assetData)
      }
      wx.showToast({ title: '心愿已保存', icon: 'success' })
    } else {
      // 如果是从心愿转资产，保存后删除原心愿
      if (this.data.wishId) {
        app.deleteWish(this.data.wishId)
        this.setData({ wishId: '' })
      }
      if (editId) {
        app.updateAsset(editId, assetData)
        wx.showToast({ title: '修改已保存', icon: 'success' })
      } else {
        app.addAsset(assetData)
        wx.showToast({ title: '添加成功', icon: 'success' })
      }
    }

    // 延迟返回，让 toast 显示
    setTimeout(() => {
      wx.navigateBack({
        fail: () => {
          // 如果无法返回 (从 tabbar 进入)，则切换到首页
          wx.switchTab({ url: '/pages/index/index' })
        }
      })
    }, 800)
  },

  // ═══════════ 附属项管理 ═══════════
  loadAccessories() {
    const editId = this.data.editId
    if (!editId) return
    const asset = app.globalData.assets.find(a => a.id === editId)
    if (asset && asset.accessories) {
      const accList = asset.accessories.map(acc => {
        const cost = app.getDailyCost(acc)
        return {
          ...acc,
          dailyCost: cost.dailyCost,
          priceText: format.money(acc.price),
          dailyCostText: format.dailyCost(cost.dailyCost)
        }
      })
      this.setData({ accessories: accList })
    }
  },

  // 快速保存：新增模式下自动保存物品获取 ID，用于添加附属项
  quickSave() {
    const {
      name, price, cat, date, status, retiredDate,
      soldPrice, soldDate, costRule, targetMode,
      targetDaily, notes, icon, assetType,
      pinned, excludeTotal, excludeDaily, useCount
    } = this.data

    if (!name || !name.trim()) {
      wx.showToast({ title: '请先输入物品名称', icon: 'none' })
      return null
    }
    if (!price || price <= 0) {
      wx.showToast({ title: '请先输入有效价格', icon: 'none' })
      return null
    }

    const assetData = {
      name: name.trim(),
      price,
      cat: cat ? cat.name : '',
      date: date || '',
      status: assetType === 'wish' ? 'active' : status,
      costRule,
      useCount: costRule === 'time' ? useCount : 0,
      targetMode,
      targetDaily: targetMode !== 'none' ? targetDaily : 0,
      notes,
      icon,
      assetType,
      pinned,
      excludeTotal,
      excludeDaily,
      isRetired: this.data.isRetired,
      isSold: this.data.isSold
    }

    if (this.data.isRetired) assetData.retiredDate = retiredDate || ''
    if (this.data.isSold) {
      assetData.soldPrice = soldPrice || 0
      assetData.soldDate = soldDate || ''
    }

    const asset = app.addAsset(assetData)
    this.setData({ editId: asset.id, isEdit: true })
    wx.showToast({ title: '物品已保存，可继续编辑', icon: 'none' })
    return asset
  },

  addAccessory() {
    const editId = this.data.editId
    if (!editId) {
      // 新增模式：先自动保存物品获取 ID
      const saveResult = this.quickSave()
      if (!saveResult) return
    }
    wx.navigateTo({
      url: '/pages/accessory/accessory?assetId=' + this.data.editId
    })
  },

  deleteAccessory(e) {
    const index = e.currentTarget.dataset.index
    const acc = this.data.accessories[index]
    wx.showModal({
      title: '确认删除',
      content: '确定要删除 "' + acc.name + '" 吗？',
      success: (res) => {
        if (res.confirm) {
          if (this.data.editId && app.getAccessories(this.data.editId).length > 0) {
            app.deleteAccessory(this.data.editId, acc.id)
          }
          this.loadAccessories()
          wx.showToast({ title: '已删除', icon: 'success' })
        }
      }
    })
  },

  editAccessory(e) {
    const index = e.currentTarget.dataset.index
    const acc = this.data.accessories[index]
    wx.navigateTo({
      url: '/pages/accessory/accessory?assetId=' + this.data.editId + '&editId=' + acc.id
    })
  },

  accItemMore(e) {
    const index = e.currentTarget.dataset.index
    const acc = this.data.accessories[index]
    wx.showActionSheet({
      itemList: ['编辑', '删除'],
      success: (res) => {
        if (res.cancel) return
        if (res.tapIndex === 0) {
          wx.navigateTo({
            url: '/pages/accessory/accessory?assetId=' + this.data.editId + '&editId=' + acc.id
          })
        } else if (res.tapIndex === 1) {
          wx.showModal({
            title: '确认删除',
            content: '确定要删除 "' + acc.name + '" 吗？',
            success: (modalRes) => {
              if (modalRes.confirm) {
                app.deleteAccessory(this.data.editId, acc.id)
                wx.showToast({ title: '已删除', icon: 'success' })
                this.loadAccessories()
              }
            }
          })
        }
      }
    })
  },

  // ═══════════ 返回 ═══════════
  goBack() {
    wx.navigateBack({
      fail: () => {
        wx.switchTab({ url: '/pages/index/index' })
      }
    })
  }
})
