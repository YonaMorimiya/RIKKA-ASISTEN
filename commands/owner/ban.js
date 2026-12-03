/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

const handler = async (m, { db, who, command, usedPrefix }) => {
  if (!who) return m.reply(`Tag atau reply user.\nContoh: ${usedPrefix + command} @user`)
  const target = (db.data.users[who] ||= {})
  const ban = command === 'ban'
  target.banned = ban
  await m.reply(`✅ @${who.split('@')[0]} ${ban ? 'dibanned' : 'di-unban'}.`, { mentions: [who] })
}

handler.command = ['ban', 'unban']
handler.tags = ['owner']
handler.help = ['ban @user', 'unban @user']
handler.owner = true

export default handler
