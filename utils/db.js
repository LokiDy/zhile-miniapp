// utils/db.js — 云数据库封装层
// 本地优先 + 云端后台同步，所有方法返回 Promise

// 懒加载数据库实例（等 wx.cloud.init 完成后再取）
let _db = null
function getDb() {
  if (!_db) _db = wx.cloud.database()
  return _db
}

// 集合名
const COLLECTIONS = {
  ASSETS: 'assets',
  WISHES: 'wishes',
  CATEGORIES: 'categories',
  SETTINGS: 'settings'
}

// 新增单条文档
function add(collection, data) {
  return getDb().collection(collection).add({ data }).then(res => res._id)
}

// 按 id 查询单条文档（id 是业务自定义字段，非 _id）
function getById(collection, id) {
  return getDb().collection(collection).where({ id }).get().then(res => res.data[0] || null)
}

// 获取当前用户全部文档（_openid 自动隔离，分页拉取避免 20 条限制）
async function getAll(collection) {
  const MAX_LIMIT = 20
  const countRes = await getDb().collection(collection).count()
  const total = countRes.total
  if (total === 0) return []

  const batchTimes = Math.ceil(total / MAX_LIMIT)
  const tasks = []
  for (let i = 0; i < batchTimes; i++) {
    const promise = getDb().collection(collection).skip(i * MAX_LIMIT).limit(MAX_LIMIT).get()
    tasks.push(promise)
  }
  const results = await Promise.all(tasks)
  return results.reduce((acc, cur) => acc.concat(cur.data), [])
}

// 按 id 更新（浅合并）
function updateById(collection, id, data) {
  return getDb().collection(collection).where({ id }).update({ data })
}

// 按 id 删除
function removeById(collection, id) {
  return getDb().collection(collection).where({ id }).remove()
}

// 批量新增（迁移用，每批最多 20 条）
async function batchAdd(collection, items) {
  const results = []
  for (let i = 0; i < items.length; i += 20) {
    const batch = items.slice(i, i + 20)
    const tasks = batch.map(item => getDb().collection(collection).add({ data: item }))
    const res = await Promise.all(tasks)
    results.push(...res)
  }
  return results
}

// Settings 专用：获取或创建
async function getSettings() {
  const res = await getDb().collection(COLLECTIONS.SETTINGS).get()
  return res.data[0] || null
}

async function saveSettings(settings) {
  const existing = await getSettings()
  if (existing) {
    await getDb().collection(COLLECTIONS.SETTINGS).doc(existing._id).update({ data: settings })
  } else {
    await getDb().collection(COLLECTIONS.SETTINGS).add({ data: settings })
  }
}

// 检查云端是否有数据（判断是否需要迁移）
async function hasCloudData() {
  const res = await getDb().collection(COLLECTIONS.ASSETS).count()
  return res.total > 0
}

module.exports = {
  COLLECTIONS,
  add,
  getById,
  getAll,
  updateById,
  removeById,
  batchAdd,
  getSettings,
  saveSettings,
  hasCloudData
}
