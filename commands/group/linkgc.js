/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

const handler = async (m, { conn }) => {
  const code = await conn.groupInviteCode(m.chat)
  await m.reply(`🔗 Link grup:\nhttps://chat.whatsapp.com/${code}`)
}

handler.command = ['linkgc', 'linkgrup']
handler.tags = ['group']
handler.help = ['linkgc']
handler.group = true
handler.admin = true
handler.botAdmin = true

export default handler
