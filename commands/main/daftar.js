/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

const handler = async (m, { user, usedPrefix }) => {
  if (user.registered) return m.reply('Kamu sudah terdaftar.')
  user.registered = true
  user.name = m.name || user.name
  user.limit += 20 // bonus pendaftaran
  await m.reply(
    `✅ Pendaftaran berhasil!\n\nNama : ${user.name}\nBonus : +20 limit\n\nKetik *${usedPrefix}menu* untuk melihat fitur.`,
  )
}

handler.command = ['daftar', 'register', 'reg']
handler.tags = ['main']
handler.help = ['daftar']

export default handler
