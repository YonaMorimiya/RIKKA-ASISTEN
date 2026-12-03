/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

import Func from './core/function.js'

const PREFIX_RE = /^[°•π÷×¶∆£¢€¥®™+✓=|/~!?@#%^&.©]/

const { numOf } = Func

/** Isi properti yang belum ada dengan nilai default (tanpa menimpa data lama). */
const fill = (obj, defaults) => {
  for (const [k, v] of Object.entries(defaults)) {
    const bad = typeof v === 'number' && !Number.isFinite(obj[k])
    if (!(k in obj) || bad) obj[k] = v !== null && typeof v === 'object' ? structuredClone(v) : v
  }
  return obj
}

const userDefaults = (m) => ({
  name: m.name || 'User',
  registered: false,
  banned: false,
  premium: false,
  customPrefix: null,
  limit: global.defaultLimit ?? 100,
  money: 0,
  exp: 0,
  level: 1,
  lastDaily: 0,
  totalChat: 0,
  commandTotal: 0,
})

const chatDefaults = {
  mute: false,
  banchat: false,
  welcome: false,
  antilink: false,
  sWelcome: '',
  sBye: '',
  customPrefix: null,
  bannedPlugin: [],
}

const settingDefaults = {
  self: false,
  autoread: true,
  gconly: false,
  pvonly: false,
  maintenance: false,
}

const matchCommand = (h, command) => {
  const c = h.command
  if (c instanceof RegExp) return c.test(command)
  if (Array.isArray(c)) {
    return c.some((x) => (x instanceof RegExp ? x.test(command) : String(x).toLowerCase() === command))
  }
  if (typeof c === 'string') return c.toLowerCase() === command
  return false
}

export default async function handler(m, conn, store, cmd) {
  if (!m?.sender || m.isBot) return

  const db = global.db
  if (!db?.data) return

  // ---------- data user / chat / setting ----------
  const user = fill((db.data.users[m.sender] ||= {}), userDefaults(m))
  const chat = fill((db.data.chats[m.chat] ||= {}), chatDefaults)
  const settings = fill((db.data.settings ||= {}), settingDefaults)

  if (m.name) user.name = m.name
  user.totalChat++

  // ---------- peran ----------
  const senderNums = [m.sender, m.senderRaw].map(numOf)
  const botNums = [conn.user?.id, conn.user?.lid].map(numOf).filter(Boolean)
  const ownerNums = [
    ...(global.owner || [])
      .filter((o) => (Array.isArray(o) ? o[2] !== false : true))
      .map((o) => numOf(Array.isArray(o) ? o[0] : o)),
    ...(db.data.owner || []).map(numOf),
  ]

  const isOwner = m.fromMe || senderNums.some((n) => [...ownerNums, ...botNums].includes(n))
  const isPremium = isOwner || Boolean(user.premium)

  const participants = m.metadata?.participants || []
  const hasNum = (p, nums) =>
    [p.id, p.lid, p.phoneNumber, p.jid].some((x) => x && nums.includes(numOf(x)))
  const isAdminOf = (nums) => participants.some((p) => p.admin && hasNum(p, nums))

  const isAdmin = m.isGroup && isAdminOf(senderNums)
  const isBotAdmin = m.isGroup && isAdminOf(botNums)

  // ---------- parsing prefix & perintah ----------
  const raw = (m.text || '').trim()
  const custom = user.customPrefix || (m.isGroup ? chat.customPrefix : null)
  let prefix = null
  if (custom && raw.startsWith(custom)) prefix = custom
  else if (PREFIX_RE.test(raw)) prefix = raw[0]

  const body = prefix ? raw.slice(prefix.length).trim() : ''
  const cmdName = body.split(/\s+/)[0] || ''
  const command = cmdName.toLowerCase()
  const text = body.slice(cmdName.length).trim()
  const args = text ? text.split(/\s+/) : []

  const who = m.mentionedJid?.[0] || m.quoted?.sender || null

  const ctx = {
    conn, store, db, cmd, Func,
    user, chat, group: chat, settings,
    isOwner, isPremium, isAdmin, isBotAdmin,
    usedPrefix: prefix || '', command, text, args, who,
  }

  // ---------- penjaga global ----------
  if (settings.self && !isOwner) return
  if (settings.maintenance && !isOwner) return
  if (settings.gconly && !m.isGroup && !isOwner) return
  if (settings.pvonly && m.isGroup && !isOwner) return
  if (chat.banchat && !isOwner) return
  if (chat.mute && !isAdmin && !isOwner) return
  if (user.banned && !isOwner) return

  if (settings.autoread) conn.readMessages([m.key]).catch(() => {})

  const plugins = Object.entries(cmd.plugins)

  // ---------- hook before ----------
  for (const [, h] of plugins) {
    if (typeof h?.before !== 'function') continue
    try {
      if ((await h.before(m, ctx)) === false) return
    } catch (err) {
      console.error('[before]', err)
    }
  }

  // ---------- hook onMessage (jalan di setiap pesan) ----------
  for (const [, h] of plugins) {
    if (typeof h?.onMessage !== 'function') continue
    try {
      await h.onMessage(m, ctx)
    } catch (err) {
      console.error('[onMessage]', err)
    }
  }

  if (!command) return

  // ---------- eksekusi perintah ----------
  for (const [path, h] of plugins) {
    if (typeof h !== 'function') continue
    if (!matchCommand(h, command)) continue

    m.plugin = path.split(/[\\/]/).pop()

    try {
      if (m.isGroup && chat.bannedPlugin?.includes(m.plugin)) {
        await m.reply(`🚫 Fitur *${m.plugin.replace(/\.js$/, '')}* dinonaktifkan di grup ini.`)
        continue
      }
      if (h.owner && !isOwner) { await m.reply('Perintah ini hanya untuk Owner Bot.'); continue }
      if (h.premium && !isPremium) { await m.reply('Perintah ini hanya untuk pengguna Premium.'); continue }
      if (h.group && !m.isGroup) { await m.reply('Perintah ini hanya bisa dipakai di grup.'); continue }
      if (h.private && m.isGroup) { await m.reply('Perintah ini hanya bisa dipakai di chat pribadi.'); continue }
      if (h.admin && !isAdmin && !isOwner) { await m.reply('Perintah ini hanya untuk admin grup.'); continue }
      if (h.botAdmin && !isBotAdmin) { await m.reply('Jadikan bot sebagai admin dulu untuk memakai perintah ini.'); continue }
      if (h.register && !user.registered) {
        await m.reply(`Kamu harus daftar dulu.\nKetik: *${prefix}daftar*`)
        continue
      }

      const cost = h.limit ? (h.limit === true ? 1 : Number(h.limit)) : 0
      if (cost && !isPremium && user.limit < cost) {
        await m.reply(`Limit harianmu habis (butuh ${cost}). Limit direset setiap hari.`)
        continue
      }

      await h(m, ctx)

      if (cost && !isPremium) user.limit -= cost
      user.commandTotal++
    } catch (err) {
      console.error(`[ERROR] ${m.plugin}:`, err)
      await m.reply(`❌ Terjadi kesalahan:\n${err?.message || err}`).catch(() => {})
    }
  }
}
