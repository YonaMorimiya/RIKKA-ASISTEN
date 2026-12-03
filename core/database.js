/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

import fs from 'node:fs'
import path from 'node:path'

/**
 * Database JSON ringan tanpa dependensi native.
 * Akses lewat global.db.data (users, chats, settings, owner, lidMapping).
 * Disimpan otomatis tiap 30 detik, saat keluar, dan secara atomik (tulis tmp lalu rename).
 */
export default class Database {
  constructor(file = './database.json') {
    this.file = path.resolve(file)
    this.data = null
    this._last = ''
    this._timer = null
  }

  defaults() {
    return {
      users: {},
      chats: {},
      settings: {},
      owner: [],
      lidMapping: {},
    }
  }

  async init() {
    let loaded = {}
    try {
      if (fs.existsSync(this.file)) {
        loaded = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      }
    } catch (err) {
      const backup = `${this.file}.corrupt-${Date.now()}`
      try { fs.renameSync(this.file, backup) } catch {}
      console.error(`[DB] database.json rusak, dicadangkan ke ${backup}`)
    }

    this.data = { ...this.defaults(), ...loaded }
    this._last = JSON.stringify(this.data)

    this._timer = setInterval(() => this.save(), 30_000)
    this._timer.unref?.()

    process.on('exit', () => this.save())
    for (const sig of ['SIGINT', 'SIGTERM']) {
      process.once(sig, () => {
        this.save()
        process.exit(0)
      })
    }
    return this
  }

  save() {
    if (!this.data) return
    try {
      const json = JSON.stringify(this.data)
      if (json === this._last) return
      const tmp = `${this.file}.tmp`
      fs.writeFileSync(tmp, json)
      fs.renameSync(tmp, this.file)
      this._last = json
    } catch (err) {
      console.error('[DB] Gagal menyimpan:', err.message)
    }
  }
}
