/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

const Func = {
  isUrl(str = '') {
    return /^https?:\/\/[^\s]+$/i.test(String(str).trim())
  },

  sleep(ms) {
    return new Promise((r) => setTimeout(r, ms))
  },

  pickRandom(arr) {
    return arr[Math.floor(Math.random() * arr.length)]
  },

  numOf(jid) {
    return String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '')
  },

  toRupiah(n) {
    return 'Rp ' + Number(n || 0).toLocaleString('id-ID')
  },

  runtime(seconds) {
    seconds = Math.floor(Number(seconds) || 0)
    const d = Math.floor(seconds / 86400)
    const h = Math.floor((seconds % 86400) / 3600)
    const m = Math.floor((seconds % 3600) / 60)
    const s = seconds % 60
    return [d && `${d} hari`, h && `${h} jam`, m && `${m} menit`, (s || !(d || h || m)) && `${s} detik`]
      .filter(Boolean)
      .join(' ')
  },

  formatSize(bytes) {
    if (!bytes) return '0 B'
    const u = ['B', 'KB', 'MB', 'GB', 'TB']
    const i = Math.floor(Math.log(bytes) / Math.log(1024))
    return `${(bytes / 1024 ** i).toFixed(2)} ${u[i]}`
  },

  async getBuffer(url) {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`Gagal mengambil ${url} (${res.status})`)
    return Buffer.from(await res.arrayBuffer())
  },

  wib() {
    return new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB'
  },
}

export default Func
