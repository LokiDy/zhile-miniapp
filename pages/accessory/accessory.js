// pages/accessory/accessory.js
const { format } = require('../../utils/util')
const app = getApp()

// 常用 emoji 列表（简单 ActionSheet 用）
const COMMON_EMOJIS = ['📦', '🎮', '📱', '💻', '🎧', '📷', '⌨️', '🖱️', '🕹️', '🔌', '🔌', '🔋', '💼', '👕', '👟', '🎒', '🏠', '🎮']

Page({
  data: {
    // 表单数据
    name: '',
    price: 0,
    priceStr: '',
    date: '',
    dateText: '',
    status: 'active',
    retiredDate: '',
    retiredDateText: '',
    soldPrice: 0,
    soldPriceStr: '',
    soldDate: '',
    soldDateText: '',
    excludeTotal: false,
    icon: '📦',
    dateMode: 'main',

    // 路由参数
    editId: '',
    assetId: '',
    statusBarHeight: 20,

    // 日期选择器弹窗
    showDatePickerPopup: false,
    pickerDateField: 'date',
    pickerDateValue: ''
  },

  onLoad(options) {
    // 获取系统状态栏高度
    const sysInfo = wx.getSystemInfoSync()
    this.setData({ statusBarHeight: sysInfo.statusBarHeight || 20 })

    if (options) {
      // 获取所属资产 ID
      this.setData({ assetId: options.assetId || '' })

      // 编辑模式：加载已有附属项数据
      if (options.editId) {
        this.setData({ editId: options.editId })
        this.loadAccessoryData(options.assetId, options.editId)
      }
    }
  },

  // ═══════════ 加载编辑数据 ═══════════
  loadAccessoryData(assetId, accessoryId) {
    const accessories = app.getAccessories(assetId)
    const item = accessories.find(a => a.id === accessoryId)
    if (!item) {
      wx.showToast({ title: '附加项不存在', icon: 'none' })
      setTimeout(() => wx.navigateBack(), 1500)
      return
    }

    this.setData({
      name: item.name || '',
      price: item.price || 0,
      priceStr: item.price ? String(item.price) : '',
      date: item.date || '',
      dateText: item.date ? this.formatDateCN(item.date) : '',
      status: item.status || 'active',
      retiredDate: item.retiredDate || '',
      retiredDateText: item.retiredDate ? this.formatDateCN(item.retiredDate) : '',
      soldPrice: item.soldPrice || 0,
      soldPriceStr: item.soldPrice ? String(item.soldPrice) : '',
      soldDate: item.soldDate || '',
      soldDateText: item.soldDate ? this.formatDateCN(item.soldDate) : '',
      excludeTotal: !!item.excludeTotal,
      icon: item.icon || '📦',
      dateMode: item.dateMode || 'main'
    })
  },

  // ═══════════ 输入处理 ═══════════
  onNameInput(e) {
    this.setData({ name: e.detail.value })
  },

  onPriceInput(e) {
    const val = e.detail.value
    this.setData({ price: parseFloat(val) || 0, priceStr: val })
  },

  onDateChange(e) {
    const val = e.detail.value
    this.setData({ date: val, dateText: this.formatDateCN(val) })
  },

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
    // 直接从组件获取最新值，避免 setTimeout 延迟问题
    const picker = this.selectComponent('#mainDatePicker')
    const value = picker ? picker.getValue() : this.data.pickerDateValue
    const field = this.data.pickerDateField
    if (value && field) {
      const update = {
        [field]: value,
        showDatePickerPopup: false
      }
      if (field === 'date') {
        update.dateText = this.formatDateCN(value)
      } else if (field === 'soldDate') {
        update.soldDateText = this.formatDateCN(value)
      } else if (field === 'retiredDate') {
        update.retiredDateText = this.formatDateCN(value)
      }
      this.setData(update)
    } else {
      this.setData({ showDatePickerPopup: false })
    }
  },

  onSoldPriceInput(e) {
    const val = e.detail.value
    this.setData({ soldPrice: parseFloat(val) || 0, soldPriceStr: val })
  },

  // ═══════════ 开关变更 ═══════════
  onRetiredChange(e) {
    const checked = e.detail.value
    if (checked) {
      // 设为退役时，清除卖出状态
      this.setData({
        status: 'retired',
        soldPrice: 0,
        soldPriceStr: '',
        soldDate: ''
      })
    } else {
      this.setData({ status: 'active' })
    }
  },

  onSoldChange(e) {
    const checked = e.detail.value
    if (checked) {
      // 设为卖出时，清除退役状态
      this.setData({ status: 'sold' })
    } else {
      this.setData({
        status: 'active',
        soldPrice: 0,
        soldPriceStr: '',
        soldDate: ''
      })
    }
  },

  onExcludeTotalChange(e) {
    this.setData({ excludeTotal: e.detail.value })
  },

  // ═══════════ 日均计算日期模式 ═══════════
  selectDateMode(e) {
    this.setData({ dateMode: e.currentTarget.dataset.mode })
  },

  // ═══════════ Emoji 选择器 ═══════════
  showEmojiPicker() {
    wx.showActionSheet({
      itemList: COMMON_EMOJIS,
      success: (res) => {
        if (!res.cancel && res.tapIndex >= 0) {
          this.setData({ icon: COMMON_EMOJIS[res.tapIndex] })
        }
      }
    })
  },

  // ═══════════ 日期格式化 ═══════════
  formatDateCN(date) {
    if (!date) return ''
    const parts = date.split('-')
    return parts[0] + '年' + parseInt(parts[1]) + '月' + parseInt(parts[2]) + '日'
  },

  // ═══════════ 保存附属项 ═══════════
  saveAccessory() {
    const {
      name, price, date, status, retiredDate,
      soldPrice, soldDate, excludeTotal, icon,
      dateMode, editId, assetId
    } = this.data

    // 验证必填字段
    if (!name || !name.trim()) {
      wx.showToast({ title: '请输入附加物名称', icon: 'none' })
      return
    }
    if (!price || price <= 0) {
      wx.showToast({ title: '请输入有效价格', icon: 'none' })
      return
    }
    if (!assetId) {
      wx.showToast({ title: '缺少所属资产信息', icon: 'none' })
      return
    }

    // 构建附属项数据
    const accessoryData = {
      name: name.trim(),
      price,
      date: date || format.date(new Date()),
      status,
      excludeTotal,
      icon,
      dateMode
    }

    // 附加条件字段
    if (status === 'retired') {
      accessoryData.retiredDate = retiredDate || ''
    }
    if (status === 'sold') {
      accessoryData.soldPrice = soldPrice || 0
      accessoryData.soldDate = soldDate || ''
    }

    if (editId) {
      // 编辑模式
      app.updateAccessory(assetId, editId, accessoryData)
      wx.showToast({ title: '修改已保存', icon: 'success' })
    } else {
      // 新增模式
      app.addAccessory(assetId, accessoryData)
      wx.showToast({ title: '添加成功', icon: 'success' })
    }

    // 延迟返回，让 toast 显示
    setTimeout(() => {
      wx.navigateBack({
        fail: () => {
          wx.switchTab({ url: '/pages/index/index' })
        }
      })
    }, 800)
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
