/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

const COOLDOWN = 24 * 60 * 60 * 1000

const handler = async (m, { user, Func }) => {
  const left = user.lastDaily + COOLDOWN - Date.now()
  if (left > 0) return m.reply(`⏳ Hadiah harian sudah diambil. Coba lagi dalam *${Func.runtime(left / 1000)}*.`)

  const money = 5000 + Math.floor(Math.random() * 5000)
  const exp = 50 + Math.floor(Math.random() * 50)
  user.money += money
  user.exp += exp
  user.lastDaily = Date.now()

  // naik level setiap 1000 exp
  const newLevel = Math.floor(user.exp / 1000) + 1
  const up = newLevel > user.level
  user.level = Math.max(user.level, newLevel)

  await m.reply(
    `🎁 *Hadiah Harian*\n\n💰 +${Func.toRupiah(money)}\n✨ +${exp} EXP` +
      (up ? `\n\n🎉 Naik ke level *${user.level}*!` : ''),
  )
}

handler.command = ['daily', 'harian']
handler.tags = ['rpg']
handler.help = ['daily']
handler.rpg = true

export default handler
