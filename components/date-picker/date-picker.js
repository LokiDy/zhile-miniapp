Component({
  properties: {
    value: {
      type: String,
      value: ''
    }
  },

  data: {
    years: [],
    months: [],
    days: [],
    yearIdx: 0,
    monthIdx: 0,
    dayIdx: 0,
    _pendingDateStr: ''
  },

  attached() {
    this._initArrays()
    this._initFromValue(this.properties.value)
  },

  observers: {
    'value': function (val) {
      if (val) {
        this._initFromValue(val)
      }
    }
  },

  methods: {
    _initArrays() {
      const years = []
      for (let y = 2000; y <= 2040; y++) {
        years.push(y)
      }
      const months = []
      for (let m = 1; m <= 12; m++) {
        months.push(m)
      }
      this.setData({ years, months })
    },

    _initFromValue(value) {
      let year, month, day
      if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
        const parts = value.split('-')
        year = parseInt(parts[0], 10)
        month = parseInt(parts[1], 10)
        day = parseInt(parts[2], 10)
      } else {
        const now = new Date()
        year = now.getFullYear()
        month = now.getMonth() + 1
        day = now.getDate()
      }

      const { years, months } = this.data
      let yearIdx = years.indexOf(year)
      if (yearIdx === -1) yearIdx = years.length - 1
      let monthIdx = months.indexOf(month)
      if (monthIdx === -1) monthIdx = 0

      const totalDays = this.getDaysInMonth(year, month)
      let days = []
      for (let d = 1; d <= totalDays; d++) days.push(d)
      let dayIdx = (day <= totalDays) ? day - 1 : totalDays - 1

      this.setData({ yearIdx, monthIdx, days, dayIdx })
    },

    getDaysInMonth(year, month) {
      const daysInMonth = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
      if (month === 2 && this._isLeapYear(year)) {
        return 29
      }
      return daysInMonth[month - 1] || 31
    },

    _isLeapYear(year) {
      return (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0)
    },

    _recalcDays(yearIdx, monthIdx, preserveDay) {
      const { years, months } = this.data
      const year = years[yearIdx]
      const month = months[monthIdx]
      const totalDays = this.getDaysInMonth(year, month)
      const days = []
      for (let d = 1; d <= totalDays; d++) days.push(d)
      const dayIdx = (preserveDay <= totalDays) ? preserveDay - 1 : totalDays - 1
      return { days, dayIdx }
    },

    onColumnChange(e) {
      const val = e.detail.value
      const { years, months, days, yearIdx, monthIdx, dayIdx } = this.data

      const newYearIdx = val[0]
      const newMonthIdx = val[1]
      const newDayIdx = val[2]

      let updates = {}

      if (newYearIdx !== yearIdx) {
        updates.yearIdx = newYearIdx
      }
      if (newMonthIdx !== monthIdx) {
        updates.monthIdx = newMonthIdx
      }

      // 年或月变化时重新计算天数
      if (updates.yearIdx !== undefined || updates.monthIdx !== undefined) {
        const finalYearIdx = updates.yearIdx !== undefined ? updates.yearIdx : yearIdx
        const finalMonthIdx = updates.monthIdx !== undefined ? updates.monthIdx : monthIdx
        const preserveDay = days[dayIdx] || 1
        const dayResult = this._recalcDays(finalYearIdx, finalMonthIdx, preserveDay)
        updates.days = dayResult.days
        updates.dayIdx = dayResult.dayIdx
      } else if (newDayIdx !== dayIdx) {
        updates.dayIdx = newDayIdx
      }

      if (Object.keys(updates).length > 0) {
        // 同步计算 date string 并缓存到 _pendingDateStr
        const tmpYear = updates.yearIdx !== undefined ? updates.yearIdx : yearIdx
        const tmpMonth = updates.monthIdx !== undefined ? updates.monthIdx : monthIdx
        const tmpDayIdx = updates.dayIdx !== undefined ? updates.dayIdx : dayIdx
        const tmpDays = updates.days !== undefined ? updates.days : days
        const pendingStr = years[tmpYear] + '-' + String(months[tmpMonth]).padStart(2, '0') + '-' + String(tmpDays[tmpDayIdx]).padStart(2, '0')
        updates._pendingDateStr = pendingStr

        this.setData(updates)
        setTimeout(() => {
          this.triggerEvent('change', { value: pendingStr })
        }, 50)
      }
    },

    onPickEnd() {
      // pickend 时 _pendingDateStr 已在 onColumnChange 中缓存，直接用
      const str = this.data._pendingDateStr || this.getDateStr()
      this.triggerEvent('pickend', { value: str })
    },

    getDateStr() {
      const { years, yearIdx, months, monthIdx, days, dayIdx } = this.data
      const year = years[yearIdx]
      const month = String(months[monthIdx]).padStart(2, '0')
      const day = String(days[dayIdx]).padStart(2, '0')
      return year + '-' + month + '-' + day
    },

    getValue() {
      // 优先返回缓存的最新值
      return this.data._pendingDateStr || this.getDateStr()
    }
  }
})
