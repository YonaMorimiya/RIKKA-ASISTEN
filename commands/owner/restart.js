/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

const handler = async (m, { db }) => {
  await m.reply('♻️ Memulai ulang bot... (butuh pm2/systemd agar otomatis menyala lagi)')
  db.save()
  setTimeout(() => process.exit(0), 1000)
}

handler.command = ['restart']
handler.tags = ['owner']
handler.help = ['restart']
handler.owner = true

export default handler
