/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

const handler = async (m, { db, who, text, command, usedPrefix, Func }) => {
  const num = who ? Func.numOf(who) : text.replace(/\D/g, '')
  if (!num) return m.reply(`Contoh: ${usedPrefix + command} 628123456789 (atau tag/reply user)`)

  db.data.owner ||= []
  if (command === 'addowner') {
    if (db.data.owner.includes(num)) return m.reply('Nomor itu sudah menjadi owner.')
    db.data.owner.push(num)
    return m.reply(`✅ ${num} ditambahkan sebagai owner.`)
  }
  db.data.owner = db.data.owner.filter((n) => n !== num)
  await m.reply(`✅ ${num} dihapus dari daftar owner.`)
}

handler.command = ['addowner', 'delowner']
handler.tags = ['owner']
handler.help = ['addowner <nomor>', 'delowner <nomor>']
handler.owner = true

export default handler
