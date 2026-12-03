/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

const handler = async (m, { settings, args, usedPrefix, command }) => {
  const opt = (args[0] || '').toLowerCase()
  if (opt === 'self') settings.self = true
  else if (opt === 'public') settings.self = false
  else {
    return m.reply(
      `Mode saat ini: *${settings.self ? 'SELF (hanya owner)' : 'PUBLIC'}*\n\n` +
        `${usedPrefix + command} self\n${usedPrefix + command} public`,
    )
  }
  await m.reply(`✅ Bot sekarang dalam mode *${settings.self ? 'SELF' : 'PUBLIC'}*.`)
}

handler.command = ['mode', 'botmode']
handler.tags = ['owner']
handler.help = ['mode self', 'mode public']
handler.owner = true

export default handler
