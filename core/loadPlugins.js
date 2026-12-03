/*
* Rikka Base
* © Lizetta Morimiya
* 03 Desember 2026
*/

import { readdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import chokidar from 'chokidar'

const isPluginFile = (p) => p.endsWith('.js') || p.endsWith('.mjs')

export async function importModule(modulePath) {
  // query ?t= memaksa Node mengimpor ulang file saat hot-reload
  const url = pathToFileURL(modulePath).href + `?t=${Date.now()}`
  const mod = await import(url)
  return mod && 'default' in mod ? mod.default : mod
}

export default class PluginsLoad {
  constructor(directory) {
    if (!directory) throw new Error('Direktori plugin harus ditentukan!')
    this.directory = resolve(directory)
    this.plugins = {}
    this.watcher = null
  }

  async scan(dir = this.directory) {
    let items = []
    try {
      items = readdirSync(dir, { withFileTypes: true })
    } catch (err) {
      console.error(`[!] Gagal memindai ${dir}:`, err.message)
      return
    }
    for (const item of items) {
      const p = join(dir, item.name)
      if (item.isDirectory()) await this.scan(p)
      else if (item.isFile() && isPluginFile(p)) await this.add(p)
    }
  }

  async add(p) {
    const pluginPath = resolve(p)
    try {
      const data = await importModule(pluginPath)
      if (typeof data !== 'function' && typeof data !== 'object') {
        console.warn(`[!] Plugin ${pluginPath} tidak mengekspor format yang valid.`)
        return null
      }
      this.plugins[pluginPath] = data
      return data
    } catch (err) {
      delete this.plugins[pluginPath]
      console.error(`[-] GAGAL MEMUAT PLUGIN: ${pluginPath}\n`, err)
      return null
    }
  }

  async load() {
    this.plugins = {}
    await this.scan()
    console.log(`[i] Memuat ${Object.keys(this.plugins).length} plugin.`)

    if (this.watcher) await this.watcher.close()

    this.watcher = chokidar.watch(this.directory, {
      ignored: /(^|[\/\\])\../,
      persistent: true,
      ignoreInitial: true,
      awaitWriteFinish: { stabilityThreshold: 300, pollInterval: 100 },
    })

    const onChange = async (path) => {
      if (!isPluginFile(path)) return
      console.log(`[+] Plugin diperbarui: ${path}`)
      await this.add(path)
    }

    this.watcher
      .on('add', onChange)
      .on('change', onChange)
      .on('unlink', (path) => {
        const key = resolve(path)
        if (key in this.plugins) {
          delete this.plugins[key]
          console.log(`[-] Plugin dihapus: ${path}`)
        }
      })
      .on('error', (err) => console.error('[!] Watcher error:', err))
  }
}
