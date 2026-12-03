/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

const handler = async (m, { conn, args, usedPrefix, command }) => {
  const mode = (args[0] || '').toLowerCase()
  if (['open', 'buka'].includes(mode)) {
    await conn.groupSettingUpdate(m.chat, 'not_announcement')
    return m.reply('🔓 Grup dibuka. Semua anggota bisa mengirim pesan.')
  }
  if (['close', 'tutup'].includes(mode)) {
    await conn.groupSettingUpdate(m.chat, 'announcement')
    return m.reply('🔒 Grup ditutup. Hanya admin yang bisa mengirim pesan.')
  }
  return m.reply(`Contoh:\n${usedPrefix + command} open\n${usedPrefix + command} close`)
}

handler.command = ['group', 'grup', 'gc']
handler.tags = ['group']
handler.help = ['group open', 'group close']
handler.group = true
handler.admin = true
handler.botAdmin = true

export default handler
