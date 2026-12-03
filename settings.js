/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

// =====================================================
//  PENGATURAN BOT  (edit sesuai kebutuhan)
// =====================================================

// [nomor, nama, aktif]
global.owner = [
  ['6281234567890', 'Owner', true],
]

global.botname = 'Rikka'
global.author = 'Rikka Bot'
global.packname = 'Rikka Sticker'
global.footer = 'Rikka Asisten'

// Nomor yang dipakai sebagai bot (format internasional tanpa +).
// Boleh dikosongkan, nanti ditanya lewat terminal saat pertama login.
global.botnumber = process.env.BOT_NUMBER || ''

// Kode pairing custom: harus tepat 8 karakter huruf/angka. Kosongkan untuk kode acak.
global.custompairing = 'RIKKABOT'

// Limit harian per user
global.defaultLimit = 100

// Reaksi loading: global.loading(m, conn) lalu global.loading(m, conn, true) untuk menghapus
global.loading = (m, conn, back = false) =>
  conn.sendMessage(m.chat, { react: { text: back ? '' : '🕒', key: m.key } })

if (!Array.prototype.getRandom) {
  Object.defineProperty(Array.prototype, 'getRandom', {
    value: function () { return this[Math.floor(Math.random() * this.length)] },
    enumerable: false, configurable: true, writable: true,
  })
}

global.toRupiah = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID')
