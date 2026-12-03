/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

import {
  getContentType,
  extractMessageContent,
  jidNormalizedUser,
  downloadMediaMessage,
  isJidGroup,
} from 'baileys'
import pino from 'pino'

const silent = pino({ level: 'silent' })

const unwrap = (message) => extractMessageContent(message) || message || {}

const safeJson = (str) => {
  try { return JSON.parse(str) } catch { return null }
}

/** Ambil teks dari berbagai tipe pesan (teks, caption, balasan tombol/list). */
const extractText = (msg) => {
  if (!msg) return ''
  if (typeof msg === 'string') return msg
  return (
    msg.text ||
    msg.caption ||
    msg.selectedButtonId ||
    msg.singleSelectReply?.selectedRowId ||
    msg.selectedId ||
    safeJson(msg.nativeFlowResponseMessage?.paramsJson)?.id ||
    ''
  )
}

/** Metadata grup dengan cache 5 menit. */
export async function getGroupMetadata(conn, store, jid) {
  const cached = store.groupMetadata[jid]
  if (cached && Date.now() - cached._ts < 5 * 60 * 1000) return cached
  try {
    const meta = await conn.groupMetadata(jid)
    meta._ts = Date.now()
    store.groupMetadata[jid] = meta
    return meta
  } catch {
    return cached || null
  }
}

/** Ubah LID (@lid) menjadi nomor (@s.whatsapp.net) bila memungkinkan. */
const lidToPn = async (lid, conn, alt) => {
  if (!lid?.endsWith('@lid')) return lid
  if (alt && alt.endsWith('@s.whatsapp.net')) {
    const pn = jidNormalizedUser(alt)
    cacheLid(lid, pn)
    return pn
  }
  const mapped = global.db?.data?.lidMapping?.[lid]
  if (mapped) return mapped
  try {
    const pn = await conn.signalRepository?.lidMapping?.getPNForLID?.(lid)
    if (pn) {
      const clean = jidNormalizedUser(pn)
      cacheLid(lid, clean)
      return clean
    }
  } catch {}
  return lid
}

const cacheLid = (lid, pn) => {
  if (!global.db?.data) return
  global.db.data.lidMapping ||= {}
  global.db.data.lidMapping[lid] = pn
}

export default async function serialize(raw, conn, store) {
  if (!raw?.message || !raw.key) return null

  const key = raw.key
  const m = {}

  m.raw = raw
  m.key = key
  m.id = key.id
  m.chat = key.remoteJid
  m.from = m.chat
  m.fromMe = Boolean(key.fromMe)
  m.isGroup = isJidGroup(m.chat)
  m.isNewsletter = m.chat?.endsWith('@newsletter')
  m.isBot = /^BAE5/.test(key.id || '') && key.id.length === 16
  m.name = raw.pushName || ''
  m.pushName = m.name

  // ---- pengirim ----
  const rawSender = jidNormalizedUser(
    key.fromMe ? conn.user.id : key.participant || key.remoteJid,
  )
  m.senderRaw = rawSender
  m.sender = await lidToPn(rawSender, conn, key.participantAlt || key.remoteJidAlt || key.participantPn)

  // ---- isi pesan ----
  m.message = unwrap(raw.message)
  m.mtype = getContentType(m.message)
  m.msg = m.message?.[m.mtype]
  m.text = extractText(m.msg)
  m.mime = m.msg?.mimetype || ''

  const ctx = (typeof m.msg === 'object' && m.msg?.contextInfo) || {}
  m.mentionedJid = ctx.mentionedJid || []
  m.expiration = ctx.expiration || 0

  // ---- pesan yang di-reply ----
  if (ctx.quotedMessage) {
    const qmsg = unwrap(ctx.quotedMessage)
    const qtype = getContentType(qmsg)
    const qcontent = qmsg?.[qtype]
    const qParticipant = ctx.participant || m.chat
    const qSender = await lidToPn(jidNormalizedUser(qParticipant), conn)

    m.quoted = {
      id: ctx.stanzaId,
      key: {
        remoteJid: m.chat,
        id: ctx.stanzaId,
        participant: ctx.participant,
        fromMe: jidNormalizedUser(qParticipant) === jidNormalizedUser(conn.user.id),
      },
      sender: qSender,
      message: qmsg,
      mtype: qtype,
      msg: qcontent,
      text: extractText(qcontent),
      mime: qcontent?.mimetype || '',
    }
    m.quoted.download = () =>
      downloadMediaMessage(
        { key: m.quoted.key, message: ctx.quotedMessage },
        'buffer',
        {},
        { logger: silent, reuploadRequest: conn.updateMediaMessage },
      )
  }

  m.download = () =>
    downloadMediaMessage(
      { key, message: raw.message },
      'buffer',
      {},
      { logger: silent, reuploadRequest: conn.updateMediaMessage },
    )

  // ---- helper balasan ----
  m.reply = (content, options = {}) =>
    conn.sendMessage(
      m.chat,
      typeof content === 'string' ? { text: content, ...options } : content,
      { quoted: raw },
    )
  m.react = (emoji) => conn.sendMessage(m.chat, { react: { text: emoji, key } })

  if (m.isGroup) m.metadata = await getGroupMetadata(conn, store, m.chat)

  return m
}
