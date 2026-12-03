<div align="center">

<img src="media/menu.jpg" alt="Rikka Bot" width="100%" />

# ✨ Rikka Bot

**Bot WhatsApp berbasis plugin yang simpel, cepat, dan gampang diutak-atik.**
Satu perintah = satu file. Edit, simpan, langsung jalan. Tanpa restart.

<br />

![Node.js](https://img.shields.io/badge/Node.js-22%2B-3c873a?style=for-the-badge&logo=node.js&logoColor=white)
![ESM](https://img.shields.io/badge/Module-ESM-f7df1e?style=for-the-badge&logo=javascript&logoColor=black)
![Baileys](https://img.shields.io/badge/Baileys-WhatsApp%20Web-25d366?style=for-the-badge&logo=whatsapp&logoColor=white)
![Plugin](https://img.shields.io/badge/Arsitektur-Plugin-38bdf8?style=for-the-badge)
![License](https://img.shields.io/badge/License-MIT-0ea5e9?style=for-the-badge)

[Fitur](#-fitur) · [Mulai Cepat](#-mulai-cepat) · [Bikin Plugin](#-bikin-plugin-sendiri) · [Struktur](#-struktur-project) · [FAQ](#-faq)

</div>

---

## 🌸 Kenapa Rikka?

Banyak bot WhatsApp bikin pusing karena semua kode numpuk di satu file raksasa.
Rikka dibuat sebaliknya: inti bot kecil dan rapi, sedangkan fiturnya dipisah jadi plugin.

- 🧩 **Plugin-based**: tambah fitur cukup dengan membuat satu file di `commands/`.
- 🔥 **Hot-reload**: ubah plugin saat bot menyala, perubahannya langsung aktif.
- 🪶 **Ringan**: database JSON tanpa dependensi native, jadi tidak ada drama kompilasi di hosting.
- 🔐 **Login pakai pairing code**: tidak perlu scan QR.
- 🛡️ **Sistem izin lengkap**: owner, premium, admin grup, bot admin, registrasi, dan limit harian.
- 🆔 **Siap LID**: pengirim otomatis dipetakan dari `@lid` ke nomor WhatsApp.

## 🎀 Fitur

| Kategori | Perintah | Keterangan |
|---|---|---|
| 🏠 **main** | `menu` `ping` `owner` `daftar` | Menu otomatis dari plugin yang terpasang |
| 🛠️ **tools** | `sticker` (`.s`) `get` | Gambar/video jadi stiker, ambil isi URL |
| 📥 **downloader** | `tiktok` | Video tanpa watermark, slide foto, dan audio |
| 🔎 **stalk** | `mlbb` | Profil Mobile Legends + poster koleksi skin |
| 👥 **group** | `hidetag` `tagall` `kick` `promote` `demote` `group` `linkgc` `welcome` `antilink` | Manajemen grup |
| 👑 **owner** | `mode` `ban` `unban` `addowner` `delowner` `restart` | Kontrol penuh untuk pemilik bot |
| 🎮 **rpg** | `balance` `daily` | Contoh sistem ekonomi sederhana |

> Ketik `.menu` di WhatsApp untuk melihat daftar perintah, atau `.menu group` untuk satu kategori saja.

## 🚀 Mulai Cepat

### Yang perlu disiapkan

- [Node.js](https://nodejs.org) **versi 22 atau lebih baru**
- [ffmpeg](https://ffmpeg.org) terpasang di sistem (dipakai untuk stiker video)
- Satu nomor WhatsApp untuk dijadikan bot

### Pasang & jalankan

```bash
# 1. Ambil project
git clone https://github.com/USERNAME/rikka-bot.git
cd rikka-bot

# 2. Pasang dependensi
npm install

# 3. Atur owner & nama bot
nano settings.js

# 4. Nyalakan!
npm start
```

### Login pertama kali

1. Jalankan `npm start`. Kalau `botnumber` di `settings.js` kosong, bot akan menanyakan nomornya.
2. Bot menampilkan **kode pairing** 8 karakter di terminal.
3. Di HP, buka **WhatsApp → Perangkat tertaut → Tautkan dengan nomor telepon**, lalu masukkan kodenya.
4. Selesai. Sesi tersimpan di folder `sessions/`, jadi login berikutnya otomatis.

### Biar jalan terus di server

```bash
npm i -g pm2
pm2 start index.js --name rikka
pm2 save && pm2 startup
```

> Perintah `.restart` membutuhkan pm2 atau systemd supaya bot menyala lagi otomatis.

## ⚙️ Pengaturan

Semua ada di `settings.js`:

```js
global.owner = [['6281234567890', 'Nama Kamu', true]]  // nomor, nama, aktif
global.botname = 'Rikka'
global.botnumber = ''            // kosongkan untuk ditanya lewat terminal
global.custompairing = 'RIKKABOT' // 8 karakter huruf/angka, atau kosongkan untuk acak
global.defaultLimit = 100        // jatah limit harian per user
```

Gambar `media/menu.jpg` otomatis dipakai bot sebagai gambar pembuka perintah `.menu`,
jadi kamu bisa menggantinya dengan gambarmu sendiri.

## 🧩 Bikin Plugin Sendiri

Buat file baru, misalnya `commands/tools/echo.js`. Begitu disimpan, plugin langsung aktif.

```js
const handler = async (m, { text, usedPrefix, command }) => {
  if (!text) return m.reply(`Contoh: ${usedPrefix + command} halo`)
  await m.reply(`Kamu menulis: ${text}`)
}

handler.command = ['echo', 'ulang']  // nama perintah (string, array, atau RegExp)
handler.tags = ['tools']             // kategori di menu
handler.help = ['echo <teks>']       // teks yang muncul di menu

export default handler
```

### Pembatas akses (opsional)

Pasang di plugin sesuai kebutuhan:

| Properti | Artinya |
|---|---|
| `handler.owner = true` | Hanya owner bot |
| `handler.premium = true` | Hanya pengguna premium |
| `handler.group = true` | Hanya di grup |
| `handler.private = true` | Hanya di chat pribadi |
| `handler.admin = true` | Hanya admin grup |
| `handler.botAdmin = true` | Bot harus jadi admin dulu |
| `handler.register = true` | User wajib `.daftar` |
| `handler.limit = 2` | Memotong 2 limit tiap dipakai |

### Hook tambahan

```js
// Jalan sebelum perintah diproses. Return false untuk menghentikan.
handler.before = async (m, ctx) => { /* ... */ }

// Jalan di SETIAP pesan, bukan hanya saat ada perintah.
handler.onMessage = async (m, ctx) => { /* ... */ }
```

Contoh nyata ada di `commands/group/antilink.js`: satu file yang punya perintah sekaligus pemantau pesan.

### Yang tersedia di plugin

<details>
<summary><b>Objek pesan <code>m</code></b></summary>

| Properti | Isi |
|---|---|
| `m.chat` | ID chat tujuan |
| `m.sender` | Nomor pengirim |
| `m.text` | Teks pesan |
| `m.isGroup` | `true` jika di grup |
| `m.quoted` | Pesan yang di-reply (punya `.text`, `.sender`, `.download()`) |
| `m.mentionedJid` | Daftar user yang di-tag |
| `m.metadata` | Info grup (jika di grup) |
| `m.reply(teks)` | Membalas pesan |
| `m.react(emoji)` | Memberi reaksi |
| `m.download()` | Mengunduh media pesan |

</details>

<details>
<summary><b>Konteks (argumen kedua)</b></summary>

`conn` · `text` · `args` · `usedPrefix` · `command` · `user` · `chat` · `settings` · `db` ·
`isOwner` · `isAdmin` · `isBotAdmin` · `isPremium` · `who` · `cmd` · `Func`

</details>

## 📁 Struktur Project

```
rikka-bot/
├── index.js            # koneksi WhatsApp, pairing, reconnect, event
├── handler.js          # parsing prefix, cek izin, eksekusi plugin
├── settings.js         # pengaturan global
├── core/
│   ├── database.js     # database JSON (disimpan otomatis)
│   ├── loadPlugins.js  # pemuat plugin + hot-reload
│   ├── serialize.js    # merapikan pesan Baileys jadi objek `m`
│   ├── participants.js # sambutan member masuk/keluar
│   └── function.js     # fungsi bantu (Func)
├── commands/           # semua plugin, dikelompokkan per kategori
│   ├── main/
│   ├── tools/
│   ├── downloader/
│   ├── group/
│   ├── owner/
│   ├── rpg/
│   └── stalk/
└── media/
    └── menu.jpg        # gambar menu & banner README
```

## ❓ FAQ

<details>
<summary><b>Prefix apa saja yang bisa dipakai?</b></summary>

`.` `!` `#` `/` `,` `+` `-` dan beberapa simbol lain. Daftar lengkapnya ada di `PREFIX_RE` pada `handler.js`.
Setiap user atau grup juga bisa punya prefix kustom.

</details>

<details>
<summary><b>Bot tidak membalas sama sekali?</b></summary>

Cek tiga hal: mode bot (`.mode public` bila sedang `self`), apakah chat di-mute atau di-ban, dan apakah
kamu sudah memakai prefix yang benar. Error plugin juga muncul di terminal.

</details>

<details>
<summary><b>Stiker video gagal dibuat?</b></summary>

Pastikan `ffmpeg` sudah terpasang. Cek dengan `ffmpeg -version`.

</details>

<details>
<summary><b>Plugin <code>mlbb</code> error?</b></summary>

Plugin ini butuh Node.js 22+ dan paket `@napi-rs/canvas` (sudah ada di `package.json`).
Kalau fiturnya tidak dipakai, hapus saja `commands/stalk/mlbb.js`.

</details>

<details>
<summary><b>Bagaimana cara logout atau ganti nomor?</b></summary>

Hentikan bot, hapus folder `sessions/`, lalu jalankan lagi untuk pairing ulang.

</details>

## 🔒 Catatan Keamanan

- Folder `sessions/` dan file `database.json` sudah masuk `.gitignore`. **Jangan pernah di-upload** ke GitHub.
- Jangan menaruh token atau API key di `settings.js` kalau repo-nya publik. Pakai environment variable
  (`process.env.NAMA_VARIABEL`).
- Gunakan bot dengan bijak dan patuhi [ketentuan layanan WhatsApp](https://www.whatsapp.com/legal/terms-of-service).

## 🤝 Kontribusi

Punya ide fitur atau menemukan bug? Silakan buka **issue** atau kirim **pull request**.
Untuk plugin baru, cukup tambahkan satu file di `commands/<kategori>/`.

## 💖 Terima Kasih

- [Baileys](https://github.com/WhiskeySockets/Baileys) untuk library WhatsApp Web-nya
- Semua yang sudah mencoba dan memberi masukan

<div align="center">

<sub>Dibuat dengan ☕ dan sedikit kesabaran. Kalau repo ini membantu, jangan lupa kasih ⭐</sub>

</div>
