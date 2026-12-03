/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

import axios from 'axios'
import * as cheerio from 'cheerio'
import https from 'https'

const agent = new https.Agent({ family: 4, keepAlive: true })

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

const isHttp = (u) => typeof u === 'string' && /^https?:\/\//i.test(u)

// ---------------------------------------------------------------
//  Ekstraksi data slide dari JSON halaman TikTok
// ---------------------------------------------------------------
function extractImageUrlsFromImagePost(imagePost) {
  if (!imagePost || typeof imagePost !== 'object') return []
  const list = Array.isArray(imagePost.images)
    ? imagePost.images
    : Array.isArray(imagePost.imagePost?.images)
      ? imagePost.imagePost.images
      : []

  const urls = []
  for (const img of list) {
    const candidates = [
      img?.imageURL?.urlList?.[0],
      img?.imageURL?.urlList?.[1],
      img?.displayImage?.urlList?.[0],
      img?.displayImage?.urlList?.[1],
      img?.imageURL?.url,
      img?.displayImage?.url,
      img?.url,
    ]
    const picked = candidates.find(isHttp)
    if (picked && !urls.includes(picked)) urls.push(picked)
  }
  return urls
}

function extractAudioUrlFromItem(item) {
  const raw = item?.music?.playUrl || item?.musicInfo?.playUrl || ''
  if (isHttp(raw)) return raw
  if (raw && typeof raw === 'object') {
    const picked = raw.urlList?.[0] || raw.url_list?.[0] || raw.url || ''
    if (isHttp(picked)) return picked
  }
  return ''
}

// ---------------------------------------------------------------
//  Sumber 3: tikwm.com
// ---------------------------------------------------------------
async function fetchFromTikwmFallback(tiktokUrl) {
  try {
    const body = new URLSearchParams({ url: tiktokUrl, hd: '1' })
    const res = await axios.post('https://www.tikwm.com/api/', body, {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'User-Agent': UA,
        Referer: 'https://www.tikwm.com/',
      },
      httpsAgent: agent,
      timeout: 20000,
    })

    const d = res.data?.data
    if (!d || typeof d !== 'object') return null

    const rawImages = Array.isArray(d.images) ? d.images : Array.isArray(d.photo) ? d.photo : []
    const images = rawImages.map((u) => (typeof u === 'string' ? u : u?.url || '')).filter(isHttp)

    if (images.length > 0) {
      return {
        status: true,
        type: 'slide',
        deskripsi: d.title || '',
        images,
        video_url: '',
        audio_url: d.music || d.music_info?.play || '',
      }
    }

    const videoUrl = d.hdplay || d.play || ''
    if (videoUrl) {
      return {
        status: true,
        type: 'video',
        deskripsi: d.title || '',
        images: [],
        video_url: videoUrl,
        audio_url: d.music || d.music_info?.play || '',
      }
    }
  } catch {}
  return null
}

// ---------------------------------------------------------------
//  Sumber 2: scraping halaman TikTok langsung (khusus slide)
// ---------------------------------------------------------------
async function resolveFinalUrl(url) {
  try {
    const res = await axios.get(url, {
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      httpsAgent: agent,
      maxRedirects: 10,
      timeout: 15000,
      validateStatus: (s) => s >= 200 && s < 400,
    })
    const finalUrl = res.request?.res?.responseUrl || res.config?.url || url
    return { finalUrl, html: typeof res.data === 'string' ? res.data : '' }
  } catch {
    return { finalUrl: url, html: '' }
  }
}

function sliceScriptJson(html, openTag) {
  const idx = html.indexOf(openTag)
  if (idx === -1) return ''
  const start = idx + openTag.length
  const end = html.indexOf('</script>', start)
  return end === -1 ? '' : html.slice(start, end)
}

async function scrapeTiktokSlideFallback(tiktokUrl) {
  const { finalUrl, html: initialHtml } = await resolveFinalUrl(tiktokUrl)
  let html = initialHtml

  if (!html) {
    const response = await axios.get(finalUrl, {
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      httpsAgent: agent,
      maxRedirects: 10,
      timeout: 15000,
    })
    html = String(response.data || '')
  }

  const jsonText =
    sliceScriptJson(html, '<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">') ||
    sliceScriptJson(html, '<script id="SIGI_STATE" type="application/json">')

  if (jsonText) {
    try {
      const data = JSON.parse(jsonText)
      let found = null
      const visited = new Set()

      const walk = (node) => {
        if (found || !node || typeof node !== 'object' || visited.has(node)) return
        visited.add(node)

        const item = node.itemStruct || (node.itemModule && Object.values(node.itemModule)[0])
        if (item && typeof item === 'object') {
          const imgs = extractImageUrlsFromImagePost(item.imagePost)
          if (imgs.length > 0) {
            found = { deskripsi: item.desc || '', images: imgs, audio_url: extractAudioUrlFromItem(item) }
            return
          }
        }

        if (node.imagePost && typeof node.imagePost === 'object') {
          const imgs = extractImageUrlsFromImagePost(node.imagePost)
          if (imgs.length > 0) {
            found = { deskripsi: node.desc || '', images: imgs, audio_url: extractAudioUrlFromItem(node) }
            return
          }
        }

        for (const key of Object.keys(node)) {
          walk(node[key])
          if (found) return
        }
      }

      walk(data)
      if (found) return found
    } catch {}
  }

  const rawMatches = html.match(/https?:\/\/[^\s"'<>]+/gi) || []
  const cleaned = rawMatches.filter((u) => {
    if (!/tiktokcdn/i.test(u)) return false
    if (!/\.(jpe?g|png|webp)(\?|$)/i.test(u)) return false
    if (/avatar|profile|crop|100x100/i.test(u)) return false
    return /photomode|image|slide|tos-/i.test(u)
  })

  const uniqueImgs = [...new Set(cleaned)]
  if (uniqueImgs.length > 0) return { deskripsi: '', images: uniqueImgs, audio_url: '' }
  return null
}

// ---------------------------------------------------------------
//  Sumber 1: ssstik.io, lalu fallback ke dua sumber di atas
// ---------------------------------------------------------------
async function TtDl(tiktokUrl) {
  try {
    const homeRes = await axios.get('https://ssstik.io/id', {
      headers: { 'User-Agent': UA },
      httpsAgent: agent,
      timeout: 15000,
    })

    let token = ''
    const match = String(homeRes.data || '').match(/s_tt\s*=\s*['"]([^'"]+)['"]/)
    if (match) token = match[1]
    else token = cheerio.load(homeRes.data || '')('input[name="tt"]').val() || ''

    if (token) {
      const payload = new URLSearchParams()
      payload.append('id', tiktokUrl)
      payload.append('locale', 'id')
      payload.append('tt', token)

      const dlRes = await axios.post('https://ssstik.io/abc?url=dl', payload, {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          Origin: 'https://ssstik.io',
          Referer: 'https://ssstik.io/id',
          'User-Agent': UA,
          'Hx-Request': 'true',
          'Hx-Target': 'target',
          'Hx-Current-Url': 'https://ssstik.io/id',
          'Hx-Trigger': '_gcaptcha_pt',
        },
        httpsAgent: agent,
        timeout: 20000,
      })

      const $ = cheerio.load(dlRes.data || '')
      const deskripsi = $('p.maintext').text().trim() || $('p').first().text().trim()

      let noWatermarkLink = ''
      let mp3Link = ''
      const slideImages = []
      const seen = new Set()

      $('img').each((_, el) => {
        const src = $(el).attr('data-src') || $(el).attr('src') || ''
        if (!isHttp(src)) return
        if (/ssstik|logo|avatar|icon|captcha|static/i.test(src)) return
        if (/tiktokcdn|photomode|images/i.test(src) && !seen.has(src)) {
          seen.add(src)
          slideImages.push(src)
        }
      })

      $('a').each((_, el) => {
        const label = $(el).text().trim().toLowerCase()
        const href = $(el).attr('href')
        if (!href || href === '#') return

        if (label.includes('tanpa tanda air') || label.includes('without watermark')) {
          if (!noWatermarkLink) noWatermarkLink = href
        }
        if (label.includes('mp3') || label.includes('audio')) mp3Link = href
        if (
          (label.includes('slide') || label.includes('foto') || label.includes('photo')) &&
          /\.(jpe?g|png|webp)/i.test(href) &&
          !seen.has(href)
        ) {
          seen.add(href)
          slideImages.push(href)
        }
      })

      if (!noWatermarkLink && slideImages.length === 0) {
        noWatermarkLink = $('a.pure-button').first().attr('href') || ''
      }

      if (slideImages.length > 0) {
        return { status: true, type: 'slide', deskripsi, images: slideImages, video_url: '', audio_url: mp3Link }
      }
      if (noWatermarkLink) {
        return { status: true, type: 'video', deskripsi, video_url: noWatermarkLink, audio_url: mp3Link }
      }
    }
  } catch {}

  const slide = await scrapeTiktokSlideFallback(tiktokUrl).catch(() => null)
  if (slide?.images?.length) {
    return {
      status: true,
      type: 'slide',
      deskripsi: slide.deskripsi || '',
      images: slide.images,
      video_url: '',
      audio_url: slide.audio_url || '',
    }
  }

  const tikwm = await fetchFromTikwmFallback(tiktokUrl)
  if (tikwm) return tikwm

  return { status: false, message: 'Media slide/video tidak ditemukan pada link TikTok tersebut.' }
}

async function downloadBuffer(url) {
  const res = await axios.get(url, {
    responseType: 'arraybuffer',
    httpsAgent: agent,
    headers: { 'User-Agent': UA, Referer: 'https://www.tiktok.com/' },
    timeout: 30000,
  })
  return Buffer.from(res.data)
}

// ---------------------------------------------------------------
//  Handler plugin
// ---------------------------------------------------------------
const handler = async (m, { conn, text, command, usedPrefix }) => {
  if (!text) {
    return m.reply(
      `Cara penggunaan:\n\n${usedPrefix + command} <link tiktok>\n\n` +
        `Contoh:\n${usedPrefix + command} https://vt.tiktok.com/ZSQv1jB3h/`,
    )
  }
  if (!text.includes('tiktok.com')) {
    return m.reply('❌ URL tidak valid! Masukkan tautan TikTok yang benar.')
  }

  await m.reply('🎬 Sedang mengunduh media TikTok, mohon tunggu...')

  const targetUrl = text.trim().split(/\s+/)[0]
  const res = await TtDl(targetUrl)

  const isSlide = res.status && res.type === 'slide' && res.images?.length > 0
  if (!res.status || (!isSlide && !res.video_url)) {
    throw new Error(res.message || 'Gagal mengunduh media TikTok.')
  }

  let caption = '🎬 *TikTok Downloader*\n\n'
  if (res.deskripsi) caption += `📝 *Deskripsi:* ${res.deskripsi}\n`
  caption = caption.trim()

  if (isSlide) {
    for (let i = 0; i < res.images.length; i++) {
      const cap = i === 0 ? caption : `Slide ${i + 1}/${res.images.length}`
      let image
      try {
        image = await downloadBuffer(res.images[i])
      } catch {
        image = { url: res.images[i] }
      }
      await conn.sendMessage(m.chat, { image, caption: cap }, { quoted: m.raw })
    }
  } else {
    await conn.sendMessage(m.chat, { video: { url: res.video_url }, caption }, { quoted: m.raw })
  }

  if (res.audio_url) {
    try {
      const audio = await downloadBuffer(res.audio_url)
      await conn.sendMessage(m.chat, { audio, mimetype: 'audio/mpeg', ptt: false }, { quoted: m.raw })
    } catch {
      // audio opsional, abaikan jika gagal
    }
  }
}

handler.command = ['tiktok', 'tt', 'ttdl', 'tiktokdl']
handler.tags = ['downloader']
handler.help = ['tiktok <link>']
handler.limit = 1

export default handler
