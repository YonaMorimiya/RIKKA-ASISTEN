/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

const handler = async (m, { conn, text }) => {
  const members = (m.metadata?.participants || []).map((p) => p.id)
  const content = text || m.quoted?.text
  if (!content) return m.reply('Tulis pesan atau reply pesan yang ingin disebarkan.')
  await conn.sendMessage(m.chat, { text: content, mentions: members }, { quoted: m.raw })
}

handler.command = ['hidetag', 'ht', 'pengumuman']
handler.tags = ['group']
handler.help = ['hidetag <pesan>']
handler.group = true
handler.admin = true

export default handler
