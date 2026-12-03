/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

import os from 'node:os'
import Func from '../../core/function.js'

const handler = async (m) => {
  const start = performance.now()
  const used = process.memoryUsage().rss
  const ms = (performance.now() - start).toFixed(2)

  await m.reply(
    `🏓 *Pong!*\n\n` +
      `⚡ Respon : ${ms} ms\n` +
      `⏱️ Uptime : ${Func.runtime(process.uptime())}\n` +
      `💾 RAM    : ${Func.formatSize(used)} / ${Func.formatSize(os.totalmem())}\n` +
      `🖥️ Node   : ${process.version}`,
  )
}

handler.command = ['ping', 'speed']
handler.tags = ['main']
handler.help = ['ping']

export default handler
