/** Package a finished Vite build as a self-contained file for offline rehearsals. */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'

const read = file => readFileSync(resolve('dist', file))
const text = file => read(file).toString('utf8')
const data = (file, type) => 'data:' + type + ';base64,' + read(file).toString('base64')
const bundle = ext => text('assets/' + readdirSync('dist/assets').find(name => name.startsWith('index-') && name.endsWith(ext)))
const css = bundle('.css').replace(/url\(\.\/([\w.-]+\.woff2)\)/g,
  (_, file) => 'url(' + data('assets/' + file, 'font/woff2') + ')')

let workers = 0
const js = bundle('.js')
  .replace(/new URL\(new URL\(\x60([\w.-]+\.js)\x60,import\.meta\.url\)\.href,\x60\x60\+import\.meta\.url\)/g, (_, file) => {
    workers++
    if (/\b(?:import|export)\s*[({*]/.test(text('assets/' + file))) throw new Error('Expected standalone worker')
    const encoded = read('assets/' + file).toString('base64')
    return 'URL.createObjectURL(new Blob([Uint8Array.from(atob("' + encoded + '"), c => c.charCodeAt(0))], {type:"text/javascript"}))'
  })
  // Vite emitted two self-contained scripts. Classic workers also load on a file URL offline.
  .replaceAll(')),{type:`module`})', ')))')
  .replaceAll('\r\n', '\n')
if (workers !== 2 || js.includes('import.meta.url') || /<\/script/i.test(js)) {
  throw new Error('The production asset layout changed. Check worker URLs before packaging.')
}
const hash = createHash('sha256').update(js).digest('base64')
const policy = "default-src 'none'; script-src 'sha256-" + hash + "'; worker-src blob:; style-src 'unsafe-inline'; font-src data:; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'"
const credits = ['LICENSE','THIRD_PARTY_NOTICES.md', ...readdirSync('dist/licenses').map(name => 'dist/licenses/' + name)]
  .map(file => readFileSync(file,'utf8')).join('\n\n').replaceAll('&','&amp;').replaceAll('<','&lt;')
const page = text('index.html')
  .replace(/<meta http-equiv="Content-Security-Policy".*?>/, () => '<meta http-equiv="Content-Security-Policy" content="' + policy + '">')
  .replace('./icon.svg', () => data('icon.svg', 'image/svg+xml'))
  .replace(/<link rel="preload".*?>/, '')
  .replace(/<script type="module"[^>]*><\/script>/, () => '<script type="module">' + js + '</script>')
  .replace(/<link rel="stylesheet".*?>/, () => '<style>' + css + '</style>')
  .replace('</body>', () => '<template id="licenses"><pre>' + credits + '</pre></template></body>')
writeFileSync('LastLock.html', page)
