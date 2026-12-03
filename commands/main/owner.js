/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

const handler = async (m, { conn }) => {
  const owners = (global.owner || []).filter((o) => (Array.isArray(o) ? o[2] !== false : true))
  const contacts = owners.map((o) => {
    const num = String(Array.isArray(o) ? o[0] : o).replace(/\D/g, '')
    const name = (Array.isArray(o) && o[1]) || 'Owner'
    return {
      displayName: name,
      vcard:
        'BEGIN:VCARD\nVERSION:3.0\n' +
        `FN:${name}\n` +
        `item1.TEL;waid=${num}:+${num}\n` +
        'item1.X-ABLabel:Owner\nEND:VCARD',
    }
  })
  if (!contacts.length) return m.reply('Owner belum diatur di settings.js')

  await conn.sendMessage(
    m.chat,
    { contacts: { displayName: 'Owner Bot', contacts } },
    { quoted: m.raw },
  )
}

handler.command = ['owner', 'creator']
handler.tags = ['main']
handler.help = ['owner']

export default handler
