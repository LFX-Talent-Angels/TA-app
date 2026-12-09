// Run after `vite build`: three.js must load only with the 3D views, never with the app or the chat.
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const dist = new URL('../dist/', import.meta.url)
const manifest = JSON.parse(readFileSync(new URL('.vite/manifest.json', dist), 'utf8'))
const code = (key) => readFileSync(new URL(manifest[key].file, dist), 'utf8')
// A string three.js keeps through minification.
const hasThree = (key) => code(key).includes('THREE.WebGLRenderer')

/** A chunk and everything it imports statically. */
function closure(key, seen = new Set()) {
  if (seen.has(key)) return seen
  seen.add(key)
  for (const next of manifest[key].imports ?? []) closure(next, seen)
  return seen
}

const eager = [...new Set(['index.html', 'src/pages/chat.tsx'].flatMap((k) => [...closure(k)]))]
const lazy = [...closure('src/components/graph-3d.tsx')].filter((k) => !eager.includes(k))
const leaked = eager.filter(hasThree)
if (leaked.length || !lazy.some(hasThree)) {
  console.error(leaked.length ? `three.js is in an eager chunk: ${leaked.join(', ')}` : 'three.js was not found in the 3D chunk: update this check')
  process.exit(1)
}
const kb = (keys) => (keys.reduce((n, k) => n + gzipSync(code(k)).length, 0) / 1024).toFixed(1)
console.log(`bundle ok (gzip): main ${kb(['index.html'])} kB, chat ${kb(['src/pages/chat.tsx'])} kB, lazy 3D ${kb(lazy)} kB; no three.js outside the 3D chunk`)
