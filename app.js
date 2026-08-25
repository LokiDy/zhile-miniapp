// app.js
const { parseLocalDate } = require('./utils/util')
const cloud = require('./utils/db')
App({
  onLaunch() {
    // 初始化云开发
    if (wx.cloud) {
      try {
        wx.cloud.init({ env: 'cloud1-d4gydx64n7e97444c', traceUser: false })
        this.cloudReady = true
      } catch (e) {
        console.warn('云开发初始化失败，使用本地存储模式', e)
        this.cloudReady = false
      }
    }

    // 加载本地缓存数据
    this.loadLocalData()
    this.globalData.statusCounts = { active: 0, retired: 0, sold: 0 }
    this.computeStatusCounts()

    // 云端同步（异步，不阻塞启动）
    if (this.cloudReady) {
      this.syncFromCloud()
    }
  },

  // 加载本地缓存
  loadLocalData() {
    try {
      const assets = wx.getStorageSync('zhile_assets') || []
      const wishes = wx.getStorageSync('zhile_wishes') || []
      const categories = wx.getStorageSync('zhile_categories') || this.getDefaultCategories()
      const settings = wx.getStorageSync('zhile_settings') || { thousandSeparator: false, decimalPlaces: 2, sortPrefs: null }
      this.globalData.assets = assets
      this.globalData.wishes = wishes
      this.globalData.categories = categories
      this.globalData.settings = settings
    } catch (e) {
      console.error('读取本地缓存失败', e)
      this.globalData.assets = []
      this.globalData.wishes = []
      this.globalData.categories = this.getDefaultCategories()
    }
  },

  // 保存数据到本地
  saveLocalData() {
    try {
      wx.setStorageSync('zhile_assets', this.globalData.assets)
      wx.setStorageSync('zhile_wishes', this.globalData.wishes)
      wx.setStorageSync('zhile_categories', this.globalData.categories)
      wx.setStorageSync('zhile_settings', this.globalData.settings || { thousandSeparator: false, decimalPlaces: 2, sortPrefs: null })
    } catch (e) {
      console.error('保存本地缓存失败', e)
    }
  },

  // 默认分类
  getDefaultCategories() {
    return [
      { id: '1', name: '电子产品', icon: '📱' },
      { id: '2', name: '家居家电', icon: '🏠' },
      { id: '3', name: '电器', icon: '🔌' },
      { id: '4', name: '出行工具', icon: '🚗' },
      { id: '5', name: '服饰箱包', icon: '👜' },
      { id: '6', name: '其他', icon: '📦' },
    ]
  },

  // 添加资产
  addAsset(asset) {
    const assets = this.globalData.assets
    asset.id = this.generateId()
    asset.createdAt = Date.now()
    asset.updatedAt = Date.now()
    asset.status = asset.status || 'active'
    asset.accessories = asset.accessories || []
    assets.unshift(asset)
    this.globalData.assets = assets
    this.saveLocalData()
    this.computeStatusCounts()
    this._cloudAdd(cloud.COLLECTIONS.ASSETS, asset)
    return asset
  },

  // 更新资产
  updateAsset(id, data) {
    const assets = this.globalData.assets
    const idx = assets.findIndex(a => a.id === id)
    if (idx !== -1) {
      Object.assign(assets[idx], data, { updatedAt: Date.now() })
      this.globalData.assets = assets
      this.saveLocalData()
      this.computeStatusCounts()
      this._cloudUpdate(cloud.COLLECTIONS.ASSETS, id, assets[idx])
      return assets[idx]
    }
    return null
  },

  // 删除资产
  deleteAsset(id) {
    const assets = this.globalData.assets.filter(a => a.id !== id)
    this.globalData.assets = assets
    this.saveLocalData()
    this.computeStatusCounts()
    this._cloudRemove(cloud.COLLECTIONS.ASSETS, id)
  },

  // 添加附属项
  addAccessory(assetId, accessory) {
    const asset = this.globalData.assets.find(a => a.id === assetId)
    if (!asset) return null
    if (!Array.isArray(asset.accessories)) asset.accessories = []
    accessory.id = this.generateId()
    accessory.createdAt = Date.now()
    accessory.icon = accessory.icon || '📦'
    asset.accessories.push(accessory)
    asset.updatedAt = Date.now()
    this.saveLocalData()
    this._cloudUpdate(cloud.COLLECTIONS.ASSETS, assetId, asset)
    return accessory
  },

  // 更新附属项
  updateAccessory(assetId, accessoryId, data) {
    const asset = this.globalData.assets.find(a => a.id === assetId)
    if (!asset || !Array.isArray(asset.accessories)) return null
    const idx = asset.accessories.findIndex(a => a.id === accessoryId)
    if (idx !== -1) {
      Object.assign(asset.accessories[idx], data)
      asset.updatedAt = Date.now()
      this.saveLocalData()
      this._cloudUpdate(cloud.COLLECTIONS.ASSETS, assetId, asset)
      return asset.accessories[idx]
    }
    return null
  },

  // 删除附属项
  deleteAccessory(assetId, accessoryId) {
    const asset = this.globalData.assets.find(a => a.id === assetId)
    if (!asset || !Array.isArray(asset.accessories)) return false
    const len = asset.accessories.length
    asset.accessories = asset.accessories.filter(a => a.id !== accessoryId)
    if (asset.accessories.length < len) {
      asset.updatedAt = Date.now()
      this.saveLocalData()
      this._cloudUpdate(cloud.COLLECTIONS.ASSETS, assetId, asset)
      return true
    }
    return false
  },

  // 获取附属项列表
  getAccessories(assetId) {
    const asset = this.globalData.assets.find(a => a.id === assetId)
    if (!asset || !Array.isArray(asset.accessories)) return []
    return asset.accessories
  },

  // 添加心愿
  addWish(wish) {
    const wishes = this.globalData.wishes
    wish.id = this.generateId()
    wish.createdAt = Date.now()
    wish.updatedAt = Date.now()
    wishes.unshift(wish)
    this.globalData.wishes = wishes
    this.saveLocalData()
    this._cloudAdd(cloud.COLLECTIONS.WISHES, wish)
    return wish
  },

  // 删除心愿
  deleteWish(id) {
    const wishes = this.globalData.wishes.filter(w => w.id !== id)
    this.globalData.wishes = wishes
    this.saveLocalData()
    this._cloudRemove(cloud.COLLECTIONS.WISHES, id)
  },

  // 心愿转资产（删除心愿并创建资产）
  wishToAsset(wishId, assetData) {
    this.deleteWish(wishId)
    return this.addAsset(assetData)
  },

  // 统计状态数量
  computeStatusCounts() {
    const assets = this.globalData.assets
    this.globalData.statusCounts = {
      active: assets.filter(a => !(a.isRetired || a.status === 'retired') && !(a.isSold || a.status === 'sold')).length,
      retired: assets.filter(a => (a.isRetired || a.status === 'retired') && !(a.isSold || a.status === 'sold')).length,
      sold: assets.filter(a => a.isSold || a.status === 'sold').length,
    }
  },

  // 获取资产总览
  getAssetSummary() {
    const assets = this.globalData.assets
    const totalValue = assets.reduce((sum, a) => {
      if (a.excludeTotal) return sum
      let price = a.price || 0
      if ((a.isSold || a.status === 'sold') && a.soldPrice) {
        price = a.price - a.soldPrice
      }
      if (a.accessories && a.accessories.length > 0) {
        a.accessories.forEach(acc => { if (!acc.excludeTotal) price += (acc.price || 0) })
      }
      return sum + price
    }, 0)
    const totalDailyCost = assets.reduce((sum, a) => {
      if (a.excludeTotal || a.excludeDaily) return sum
      const cost = this.getDailyCost(a)
      let daily = cost.days > 0 ? (cost.netPrice !== undefined ? cost.netPrice : a.price) / cost.days : 0
      if (a.accessories && a.accessories.length > 0) {
        a.accessories.forEach(acc => {
          if (acc.excludeTotal || acc.excludeDaily) return
          const accPrice = acc.price || 0
          if (acc.dateMode === 'main') {
            daily += cost.days > 0 ? accPrice / cost.days : 0
          } else {
            const accCost = this.getDailyCost(acc, a.date)
            daily += accCost.days > 0 ? accPrice / accCost.days : 0
          }
        })
      }
      return sum + daily
    }, 0)
    return {
      totalCount: assets.length,
      totalValue,
      totalDailyCost,
      ...this.globalData.statusCounts
    }
  },

  // 计算日均成本
  // active/retired: price / days
  // sold: (price - soldPrice) / days（净成本）
  _todayStr() {
    const d = new Date()
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
  },

  getDailyCost(asset, fallbackDate) {
    if (!asset.price || asset.price <= 0) return { dailyCost: 0, days: 0, netPrice: 0 }

    const todayStart = parseLocalDate(this._todayStr())
    const purchaseTime = parseLocalDate(asset.date || fallbackDate || '')
    let endTime = todayStart

    const isRetired = asset.isRetired || asset.status === 'retired'
    const isSold = asset.isSold || asset.status === 'sold'

    // sold 优先于 retired 确定生命周期结束时间
    if (isSold && asset.soldDate) {
      endTime = parseLocalDate(asset.soldDate)
    } else if (isRetired && asset.retiredDate) {
      endTime = parseLocalDate(asset.retiredDate)
    }

    const rawDays = Math.max(1, Math.ceil((endTime - purchaseTime) / 86400000) + 1)

    let netPrice = asset.price
    if (isSold && asset.soldPrice) {
      netPrice = asset.price - asset.soldPrice
    }
    const dailyCost = netPrice / rawDays

    return {
      dailyCost,
      days: rawDays,
      netPrice,
      purchaseTime,
      endTime
    }
  },

  // 生成唯一 ID
  generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2, 9)
  },

  // ═══════════ 云端同步（本地优先，云端后台写入） ═══════════

  // 云端新增（fire-and-forget，失败仅 console）
  _cloudAdd(collection, data) {
    if (!this.cloudReady) return
    cloud.add(collection, data).catch(err => console.error('云端新增失败:', collection, err))
  },

  // 云端更新（同步完整文档）
  _cloudUpdate(collection, id, data) {
    if (!this.cloudReady) return
    cloud.updateById(collection, id, data).catch(err => console.error('云端更新失败:', collection, id, err))
  },

  // 云端删除
  _cloudRemove(collection, id) {
    if (!this.cloudReady) return
    cloud.removeById(collection, id).catch(err => console.error('云端删除失败:', collection, id, err))
  },

  // 云端保存设置
  _cloudSaveSettings() {
    if (!this.cloudReady) return
    cloud.saveSettings(this.globalData.settings).catch(err => console.error('云端设置同步失败:', err))
  },

  // 从云端同步（启动时调用）
  async syncFromCloud() {
    try {
      const migrated = wx.getStorageSync('zhile_cloud_migrated')
      if (!migrated) {
        // 首次使用：判断云端是否已有数据
        const hasData = await cloud.hasCloudData()
        if (hasData) {
          // 云端已有数据（其他设备上传），拉取并合并到本地
          console.log('[同步] 首次使用，云端已有数据，拉取中...')
          await this._fetchAndMergeCloudData()
        } else {
          // 云端无数据，上传本地数据
          console.log('[同步] 首次使用，云端无数据，上传本地数据...')
          await this.migrateLocalToCloud()
        }
        wx.setStorageSync('zhile_cloud_migrated', true)
        this._notifySyncDone()
        return
      }

      // 非首次：拉取云端最新数据并合并
      console.log('[同步] 拉取云端最新数据...')
      await this._fetchAndMergeCloudData()
      this._notifySyncDone()
    } catch (e) {
      console.error('云端同步失败，使用本地数据', e)
    }
  },

  // 拉取云端数据并合并到本地（以云端为准，云端删除的本地也删除）
  async _fetchAndMergeCloudData() {
    const [cloudAssets, cloudWishes, cloudCategories, cloudSettings] = await Promise.all([
      cloud.getAll(cloud.COLLECTIONS.ASSETS),
      cloud.getAll(cloud.COLLECTIONS.WISHES),
      cloud.getAll(cloud.COLLECTIONS.CATEGORIES),
      cloud.getSettings()
    ])

    console.log('[同步] 云端数据量:', {
      assets: cloudAssets.length,
      wishes: cloudWishes.length,
      categories: cloudCategories.length,
      hasSettings: !!cloudSettings
    })

    // 合并云端数据到本地（以云端为准：增、改、删都同步）
    // 云端有数据时以云端为准做全量同步（含删除）；云端为空时保留本地（避免首次迁移误判）
    this.globalData.assets = this._mergeCloudData(this.globalData.assets, cloudAssets, cloudAssets.length > 0)
    this.globalData.wishes = this._mergeCloudData(this.globalData.wishes, cloudWishes, cloudWishes.length > 0)
    if (cloudCategories.length > 0) {
      this.globalData.categories = this._mergeCloudData(this.globalData.categories, cloudCategories, true)
    }
    if (cloudSettings) {
      const { _id, _openid, ...settingsData } = cloudSettings
      this.globalData.settings = settingsData
    }

    this.saveLocalData()
    this.computeStatusCounts()

    // 补传：本地有但云端缺失的数据（解决 fire-and-forget 丢失问题）
    // 注意：以云端为准模式下，补传仅用于修复云端数据丢失，不会恢复已删除的数据
    this._backfillMissing(cloud.COLLECTIONS.ASSETS, this.globalData.assets, cloudAssets)
    this._backfillMissing(cloud.COLLECTIONS.WISHES, this.globalData.wishes, cloudWishes)
    this._backfillMissing(cloud.COLLECTIONS.CATEGORIES, this.globalData.categories, cloudCategories)
  },

  // 补传本地有但云端缺失的数据
  _backfillMissing(collection, localArr, cloudArr) {
    const cloudIds = new Set(cloudArr.map(item => item.id))
    let missing = 0
    localArr.forEach(item => {
      if (!cloudIds.has(item.id)) {
        missing++
        console.log('[补传] 上传缺失数据:', collection, item.id, item.name || '')
        this._cloudAdd(collection, item)
      }
    })
    if (missing > 0) {
      console.log(`[补传] ${collection} 补传 ${missing} 条`)
    }
  },

  // 手动触发重新同步（设置页调用）
  async manualSync() {
    if (!this.cloudReady) {
      return { success: false, message: '云开发未就绪' }
    }
    try {
      // 清除迁移标记，强制重新走首次同步逻辑
      wx.removeStorageSync('zhile_cloud_migrated')
      await this.syncFromCloud()
      const { assets, wishes, categories } = this.globalData
      return {
        success: true,
        message: `同步完成：${assets.length} 件资产、${wishes.length} 个心愿、${categories.length} 个分类`
      }
    } catch (e) {
      console.error('手动同步失败', e)
      return { success: false, message: '同步失败: ' + (e.message || e) }
    }
  },

  // 云端同步完成回调机制（页面注册后，同步完成时触发刷新）
  _syncCallbacks: [],
  onCloudSyncDone(cb) {
    this._syncCallbacks.push(cb)
  },
  offCloudSyncDone(cb) {
    this._syncCallbacks = this._syncCallbacks.filter(fn => fn !== cb)
  },
  _notifySyncDone() {
    this._syncCallbacks.forEach(cb => {
      try { cb() } catch (e) { console.error('同步回调执行失败', e) }
    })
  },

  // 首次迁移：上传本地数据到云端
  async migrateLocalToCloud() {
    try {
      const hasData = await cloud.hasCloudData()
      if (hasData) return // 云端已有数据，跳过迁移

      const { assets, wishes, categories, settings } = this.globalData
      if (assets.length > 0) await cloud.batchAdd(cloud.COLLECTIONS.ASSETS, assets)
      if (wishes.length > 0) await cloud.batchAdd(cloud.COLLECTIONS.WISHES, wishes)
      if (categories.length > 0) await cloud.batchAdd(cloud.COLLECTIONS.CATEGORIES, categories)
      if (settings) await cloud.saveSettings(settings)
    } catch (e) {
      console.error('数据迁移失败', e)
    }
  },

  // 合并本地与云端数据
  // cloudHasData=true 时以云端为准：云端没有的，本地也删除（增删改全同步）
  // cloudHasData=false 时仅做增量合并（用于首次迁移云端无数据的场景，避免误删）
  _mergeCloudData(localArr, cloudArr, cloudHasData) {
    const merged = {}
    // 先放本地
    localArr.forEach(item => { merged[item.id] = item })
    // 用云端覆盖（云端 updatedAt 较大者胜出）
    cloudArr.forEach(item => {
      // 剥离云数据库元字段
      if (item._id || item._openid) {
        const { _id, _openid, ...data } = item
        item = data
      }
      const local = merged[item.id]
      if (!local) {
        merged[item.id] = item // 云端新增
      } else if ((item.updatedAt || 0) >= (local.updatedAt || 0)) {
        merged[item.id] = item // 云端较新
      }
      // 否则保留本地（本地较新）
    })
    // 以云端为准：本地有但云端没有的，删除
    if (cloudHasData) {
      const cloudIds = new Set(cloudArr.map(item => item.id))
      Object.keys(merged).forEach(id => {
        if (!cloudIds.has(id)) {
          delete merged[id]
        }
      })
    }
    // 保持原有排序（createdAt 降序）
    return Object.values(merged).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  },

  globalData: {
    assets: [],
    wishes: [],
    categories: [],
    statusCounts: { active: 0, retired: 0, sold: 0 },
    settings: {
      thousandSeparator: false,
      decimalPlaces: 2,
      sortPrefs: null
    }
  }
})
