/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

import readline from 'node:readline'
import pino from 'pino'
import chalk from 'chalk'
import {
  makeWASocket,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  Browsers,
  DisconnectReason,
} from 'baileys'

import './settings.js'
import Database from './core/database.js'
import PluginsLoad from './core/loadPlugins.js'
import serialize from './core/serialize.js'
import participantsHandler from './core/participants.js'
import Func from './core/function.js'
import handler from './handler.js'

// ---------------------------------------------------------------
//  Inisialisasi database & plugin (sekali saja, tidak diulang saat reconnect)
// ---------------------------------------------------------------
const db = new Database('./database.json')
await db.init()
global.db = db

const Plugins = new PluginsLoad('./commands')
await Plugins.load()

const store = { groupMetadata: {}, contacts: {} }

const ask = (q) =>
  new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
    rl.question(q, (a) => { rl.close(); resolve(a) })
  })

// ---------------------------------------------------------------
//  Reset limit harian (tengah malam WIB)
// ---------------------------------------------------------------
let lastDay = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
setInterval(() => {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
  if (today === lastDay) return
  lastDay = today
  for (const u of Object.values(db.data.users)) {
    if (!u.premium) u.limit = global.defaultLimit ?? 100
  }
  console.log(chalk.cyan('[TASK] Limit harian direset.'))
}, 60_000).unref()

// ---------------------------------------------------------------
//  Koneksi WhatsApp
// ---------------------------------------------------------------
async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('sessions')
  const { version } = await fetchLatestBaileysVersion()

  const conn = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: Browsers.ubuntu('Chrome'),
    syncFullHistory: false,
    markOnlineOnConnect: false,
    getMessage: async () => undefined,
  })

  conn.store = store
  conn.ev.on('creds.update', saveCreds)

  // ---- login via pairing code ----
  if (!conn.authState.creds.registered) {
    let number = String(global.botnumber || '').replace(/\D/g, '')
    if (!number) number = (await ask('Masukkan nomor bot (contoh 628123456789): ')).replace(/\D/g, '')
    await Func.sleep(3000)
    try {
      const custom = /^[A-Za-z0-9]{8}$/.test(global.custompairing || '') ? global.custompairing : undefined
      const code = await conn.requestPairingCode(number, custom)
      console.log(chalk.green(`\n[✓] Kode Pairing: ${chalk.bold.white(code?.match(/.{1,4}/g)?.join('-') || code)}`))
      console.log('    Buka WhatsApp > Perangkat tertaut > Tautkan dengan nomor telepon.\n')
    } catch (err) {
      console.log(chalk.red(`[✗] Gagal meminta kode pairing: ${err.message}`))
      process.exit(1)
    }
  }

  // ---- status koneksi ----
  conn.ev.on('connection.update', ({ connection, lastDisconnect }) => {
    if (connection === 'connecting') {
      console.log(chalk.yellow('[+] Menghubungkan ke WhatsApp...'))
    } else if (connection === 'open') {
      console.log(chalk.green(`[+] Terhubung sebagai ${conn.user?.id}`))
    } else if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode
      const loggedOut = code === DisconnectReason.loggedOut
      console.log(chalk.red(`[✗] Koneksi terputus (${code}). ${loggedOut ? 'Logout.' : 'Menyambung ulang...'}`))
      if (loggedOut) {
        console.log(chalk.red("[!] Hapus folder 'sessions' lalu jalankan ulang untuk login baru."))
      } else {
        setTimeout(startBot, 3000)
      }
    }
  })

  // ---- pemetaan LID -> nomor ----
  conn.ev.on('lid-mapping.update', (updates) => {
    db.data.lidMapping ||= {}
    for (const { lid, pn } of updates || []) if (lid && pn) db.data.lidMapping[lid] = pn
  })

  // ---- pesan masuk ----
  conn.ev.on('messages.upsert', ({ messages, type }) => {
    if (type !== 'notify') return
    for (const raw of messages) {
      ;(async () => {
        if (!raw.message) return
        const jid = raw.key.remoteJid
        if (!jid || jid === 'status@broadcast' || jid.endsWith('@newsletter')) return

        const m = await serialize(raw, conn, store)
        if (!m || m.isBot) return

        const preview = (m.text || `[${m.mtype}]`).slice(0, 60).replace(/\n/g, ' ')
        console.log(
          `${chalk.gray(new Date().toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta' }))} ` +
            `${chalk.cyan(m.isGroup ? 'GRUP' : 'PRIV')} ${chalk.yellow(m.name || m.sender.split('@')[0])}: ${preview}`,
        )

        await handler(m, conn, store, Plugins)
      })().catch((err) => console.error(chalk.red('[messages.upsert]'), err))
    }
  })

  // ---- anggota grup ----
  conn.ev.on('group-participants.update', async (data) => {
    delete store.groupMetadata[data.id]
    try {
      await participantsHandler(data, conn, db)
    } catch (err) {
      console.error(chalk.red('[participants]'), err)
    }
  })
  conn.ev.on('groups.update', (updates) => {
    for (const u of updates) delete store.groupMetadata[u.id]
  })

  return conn
}

process.on('unhandledRejection', (err) => console.error(chalk.red('[unhandledRejection]'), err))
process.on('uncaughtException', (err) => console.error(chalk.red('[uncaughtException]'), err))

await startBot()
