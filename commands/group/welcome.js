/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

const handler = async (m, { chat, args, usedPrefix, command }) => {
  const opt = (args[0] || '').toLowerCase()
  if (opt === 'on') chat.welcome = true
  else if (opt === 'off') chat.welcome = false
  else {
    return m.reply(
      `Welcome: *${chat.welcome ? 'AKTIF' : 'MATI'}*\n\n` +
        `${usedPrefix + command} on / off\n\n` +
        `Template (edit lewat owner di database) mendukung @user, @group, @desc.`,
    )
  }
  await m.reply(`✅ Welcome/bye ${chat.welcome ? 'diaktifkan' : 'dimatikan'}.`)
}

handler.command = ['welcome']
handler.tags = ['group']
handler.help = ['welcome on', 'welcome off']
handler.group = true
handler.admin = true

export default handler
