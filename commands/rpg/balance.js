/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

const handler = async (m, { user, Func }) => {
  await m.reply(
    `👤 *${user.name}*\n\n` +
      `💰 Uang   : ${Func.toRupiah(user.money)}\n` +
      `✨ EXP    : ${user.exp}\n` +
      `📊 Level  : ${user.level}\n` +
      `🎫 Limit  : ${user.limit}\n` +
      `⭐ Premium: ${user.premium ? 'Ya' : 'Tidak'}`,
  )
}

handler.command = ['balance', 'bal', 'me', 'profile']
handler.tags = ['rpg']
handler.help = ['balance']
handler.rpg = true

export default handler
