/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

const LINK_RE = /chat\.whatsapp\.com\/[A-Za-z0-9]{10,}/i

const handler = async (m, { chat, args, usedPrefix, command }) => {
  const opt = (args[0] || '').toLowerCase()
  if (opt === 'on') chat.antilink = true
  else if (opt === 'off') chat.antilink = false
  else {
    return m.reply(`Antilink: *${chat.antilink ? 'AKTIF' : 'MATI'}*\n\n${usedPrefix + command} on / off`)
  }
  await m.reply(`✅ Antilink ${chat.antilink ? 'diaktifkan' : 'dimatikan'}.`)
}

// Jalan di setiap pesan (bukan hanya saat ada perintah)
handler.onMessage = async (m, { conn, chat, isAdmin, isOwner, isBotAdmin }) => {
  if (!m.isGroup || !chat.antilink || m.fromMe) return
  if (!LINK_RE.test(m.text || '')) return
  if (isAdmin || isOwner || !isBotAdmin) return

  await conn.sendMessage(m.chat, { delete: m.key }).catch(() => {})
  await conn.sendMessage(m.chat, {
    text: `🚫 @${m.sender.split('@')[0]} dilarang mengirim link grup di sini.`,
    mentions: [m.sender],
  })
}

handler.command = ['antilink']
handler.tags = ['group']
handler.help = ['antilink on', 'antilink off']
handler.group = true
handler.admin = true

export default handler
