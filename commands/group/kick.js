/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

const handler = async (m, { conn, who, usedPrefix, command }) => {
  if (!who) {
    return m.reply(`Tag atau reply orang yang ingin dikeluarkan.\nContoh: ${usedPrefix + command} @user`)
  }

  const num = (j) => String(j).split('@')[0].split(':')[0]
  const botNums = [conn.user?.id, conn.user?.lid].filter(Boolean).map(num)
  if (botNums.includes(num(who))) return m.reply('Aku tidak bisa mengeluarkan diriku sendiri.')

  await conn.groupParticipantsUpdate(m.chat, [who], 'remove')
  await conn.sendMessage(
    m.chat,
    { text: `✅ @${num(who)} berhasil dikeluarkan.`, mentions: [who] },
    { quoted: m.raw },
  )
}

handler.command = ['kick', 'dor']
handler.tags = ['group']
handler.help = ['kick @user']
handler.group = true
handler.admin = true
handler.botAdmin = true

export default handler
