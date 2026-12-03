/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

import fs from 'node:fs'

const handler = async (m, { conn, cmd, usedPrefix, text, user }) => {
  const filter = text.toLowerCase()
  const groups = {}

  for (const p of Object.values(cmd.plugins)) {
    if (!p?.help || !p.tags) continue
    const tag = String(Array.isArray(p.tags) ? p.tags[0] : p.tags).toLowerCase()
    if (filter && tag !== filter) continue
    ;(groups[tag] ||= []).push(...[].concat(p.help))
  }

  const names = Object.keys(groups).sort()
  if (!names.length) {
    return m.reply(filter ? `Kategori *${filter}* tidak ditemukan.` : 'Belum ada perintah.')
  }

  let out = `Halo *${user.name || m.name || 'Kak'}* 👋\n`
  out += `Aku *${global.botname}*, asisten WhatsApp.\n`
  out += `Limit: ${user.limit}\n`

  for (const name of names) {
    out += `\n\n╭─「 *${name.toUpperCase()}* 」\n`
    for (const h of [...new Set(groups[name])].sort()) out += `│ ${usedPrefix}${h}\n`
    out += '╰────────────'
  }
  out += `\n\nKetik *${usedPrefix}menu <kategori>* untuk melihat satu kategori.\n_${global.footer}_`

  const img = './media/menu.jpg'
  if (!filter && fs.existsSync(img)) {
    return conn.sendMessage(m.chat, { image: fs.readFileSync(img), caption: out }, { quoted: m.raw })
  }
  return m.reply(out)
}

handler.command = ['menu', 'help', 'bantuan']
handler.tags = ['main']
handler.help = ['menu [kategori]']

export default handler
