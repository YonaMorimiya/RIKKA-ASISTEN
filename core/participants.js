/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

/**
 * Sambutan member masuk/keluar. Aktifkan per grup dengan perintah: .welcome on
 * Template bisa diubah: chat.sWelcome / chat.sBye ( @user, @group, @desc )
 */
export default async function participants(data, conn, db) {
  const chat = db.data.chats[data.id]
  if (!chat?.welcome) return
  if (data.action !== 'add' && data.action !== 'remove') return

  let meta = null
  try { meta = await conn.groupMetadata(data.id) } catch {}

  for (const p of data.participants || []) {
    const jid = typeof p === 'string' ? p : p.id
    const shown = (typeof p === 'object' && p.phoneNumber) || jid
    const number = String(shown).split('@')[0]

    const template =
      data.action === 'add'
        ? chat.sWelcome || 'Selamat datang @user di *@group* 👋'
        : chat.sBye || 'Sampai jumpa @user 👋'

    const text = template
      .replace(/@user/gi, `@${number}`)
      .replace(/@group/gi, meta?.subject || 'grup')
      .replace(/@desc/gi, meta?.desc || '')

    await conn
      .sendMessage(data.id, { text, mentions: [jid] })
      .catch(() => {})
  }
}
