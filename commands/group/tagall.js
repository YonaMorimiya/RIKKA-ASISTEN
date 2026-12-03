/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

const handler = async (m, { conn, text }) => {
  const members = (m.metadata?.participants || []).map((p) => p.id)
  let out = `📢 *TAG ALL*\n${text ? `\n${text}\n` : ''}\n`
  out += members.map((jid, i) => `${i + 1}. @${jid.split('@')[0]}`).join('\n')
  await conn.sendMessage(m.chat, { text: out, mentions: members }, { quoted: m.raw })
}

handler.command = ['tagall', 'all']
handler.tags = ['group']
handler.help = ['tagall [pesan]']
handler.group = true
handler.admin = true

export default handler
