/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

import { Sticker, StickerTypes } from 'wa-sticker-formatter'

const handler = async (m, { conn, args, usedPrefix, command }) => {
  // media bisa dari pesan itu sendiri (caption) atau dari pesan yang di-reply
  const src = /image|video/.test(m.mime) ? m : m.quoted && /image|video/.test(m.quoted.mime) ? m.quoted : null
  if (!src) {
    return m.reply(`Kirim/reply gambar atau video dengan caption *${usedPrefix + command}*\nTambahkan *crop* untuk memotong persegi.`)
  }
  if (/video/.test(src.mime) && (src.msg?.seconds || 0) > 10) {
    return m.reply('Durasi video maksimal 10 detik.')
  }

  await global.loading(m, conn)
  try {
    const buffer = await src.download()
    const sticker = new Sticker(buffer, {
      pack: global.packname,
      author: global.author,
      type: args.includes('crop') ? StickerTypes.CROPPED : StickerTypes.FULL,
      quality: 60,
    })
    await conn.sendMessage(m.chat, { sticker: await sticker.toBuffer() }, { quoted: m.raw })
  } finally {
    await global.loading(m, conn, true)
  }
}

handler.command = ['s', 'sticker', 'stiker']
handler.tags = ['tools']
handler.help = ['sticker', 's']
handler.limit = 1

export default handler
