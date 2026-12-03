/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

import axios from 'axios'

const handler = async (m, { conn, text, usedPrefix, command, Func }) => {
  if (!Func.isUrl(text)) return m.reply(`Contoh: ${usedPrefix + command} https://example.com`)

  const res = await axios.get(text, {
    responseType: 'arraybuffer',
    timeout: 30_000,
    maxContentLength: 50 * 1024 * 1024,
    headers: { 'User-Agent': 'Mozilla/5.0' },
  })
  const type = String(res.headers['content-type'] || '')
  const buf = Buffer.from(res.data)

  if (type.includes('image')) return conn.sendMessage(m.chat, { image: buf }, { quoted: m.raw })
  if (type.includes('video')) return conn.sendMessage(m.chat, { video: buf }, { quoted: m.raw })
  if (type.includes('audio')) return conn.sendMessage(m.chat, { audio: buf, mimetype: type }, { quoted: m.raw })
  if (type.includes('json')) return m.reply(JSON.stringify(JSON.parse(buf.toString()), null, 2).slice(0, 4000))
  return m.reply(buf.toString('utf8').slice(0, 4000))
}

handler.command = ['get', 'fetch']
handler.tags = ['tools']
handler.help = ['get <url>']
handler.limit = 1

export default handler
