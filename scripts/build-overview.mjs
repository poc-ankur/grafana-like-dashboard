/**
 * Builds docs/overview.html from README.md, so the page used for presenting can
 * never say something the README does not.
 *
 *   npm run build:overview
 *
 * GitHub allows no scrolling areas inside a README. This page adds them: a
 * section menu that stays in view, the README's folded screenshots as galleries
 * that scroll sideways, and tall pictures in a fixed-height frame. Pictures are
 * embedded, so the one file can be emailed and opened without a connection.
 *
 * It reads only the Markdown this README uses, and stops at anything else
 * rather than printing it wrongly.
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const lines = readFileSync(`${ROOT}README.md`, 'utf8').split(/\r?\n/)

const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
/** GitHub's rule for heading anchors, so the README's own links work here too. */
const slug = (s) => s.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s/g, '-')

/** Links to other files are left as text: they would not travel with the page. */
const inline = (s) =>
  escape(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, text, to) => (/^(#|https?:)/.test(to) ? `<a href="${to}">${text}</a>` : text))

/** Width and height, so the page does not jump while pictures load. */
function sizeOf(bytes, path) {
  if (path.endsWith('.png')) return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
  for (let i = 2; i < bytes.length; i += 2 + bytes.readUInt16BE(i + 2)) {
    if (bytes[i + 1] >= 0xc0 && bytes[i + 1] <= 0xc3) return [bytes.readUInt16BE(i + 7), bytes.readUInt16BE(i + 5)]
  }
  throw new Error(`No size in ${path}`)
}

let pictures = 0
function figure(line, caption) {
  const [, alt, path] = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(line)
  const bytes = readFileSync(ROOT + path)
  const [width, height] = sizeOf(bytes, path)
  const type = path.endsWith('.png') ? 'png' : 'jpeg'
  const tall = height > width * 1.6
  const img = `<img src="data:image/${type};base64,${bytes.toString('base64')}" alt="${escape(alt)}" width="${width}" height="${height}">`
  pictures++
  const frame = tall
    ? `<div class="tall" tabindex="0" role="region" aria-label="${escape(alt)}, scrolls down">${img}</div>`
    : `<button type="button" class="zoom" aria-label="Enlarge: ${escape(alt)}">${img}</button>`
  return `<figure${tall ? ' class="is-tall"' : ''}>${frame}<figcaption>${caption ?? escape(alt)}${tall ? ' <em>Scroll inside the picture.</em>' : ''}</figcaption></figure>`
}

function table(rows) {
  const cells = (row, tag) => row.slice(1, -1).split('|').map((c) => `<${tag}>${inline(c.trim())}</${tag}>`).join('')
  return `<div class="table" tabindex="0" role="region" aria-label="Table: ${escape(rows[0].slice(1, -1).split('|').map((c) => c.trim()).join(', '))}"><table><thead><tr>${cells(rows[0], 'th')}</tr></thead><tbody>${rows
    .slice(2)
    .map((r) => `<tr>${cells(r, 'td')}</tr>`)
    .join('')}</tbody></table></div>`
}

const menu = []
const out = []
let gallery = null // the folded part being read: its title and pictures
let caption = null

for (let i = 0; i < lines.length; i++) {
  const line = lines[i]
  const run = (test) => {
    const from = i
    while (i + 1 < lines.length && test(lines[i + 1])) i++
    return lines.slice(from, i + 1)
  }
  if (!line.trim()) continue
  if (line === '<details>') gallery = { title: '', figures: [] }
  else if (line.startsWith('<summary>')) gallery.title = line.replace(/<\/?summary>/g, '')
  else if (line === '</details>') {
    const name = escape(gallery.title)
    out.push(`<section class="gallery" aria-label="${name}"><div class="gallery-head"><h4>${name}</h4><span><button type="button" data-step="-1" aria-label="Previous picture">←</button><button type="button" data-step="1" aria-label="Next picture">→</button></span></div><div class="strip" tabindex="0" role="region" aria-label="${name}, scrolls sideways">${gallery.figures.join('')}</div></section>`)
    gallery = null
  } else if (line.startsWith('![')) {
    if (gallery) gallery.figures.push(figure(line, caption))
    else out.push(figure(line))
    caption = null
  } else if (gallery) caption = inline(line)
  else if (/^#{1,3} /.test(line)) {
    const level = line.indexOf(' ')
    const text = line.slice(level + 1)
    if (level > 1) menu.push({ level, text })
    out.push(`<h${level} id="${slug(text)}">${escape(text)}</h${level}>`)
  } else if (line.startsWith('|')) out.push(table(run((l) => l.startsWith('|'))))
  else if (line.startsWith('> ')) out.push(`<blockquote>${inline(line.slice(2))}</blockquote>`)
  else if (line.startsWith('- ')) out.push(`<ul>${run((l) => l.startsWith('- ')).map((l) => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>`)
  else if (line.startsWith('```')) {
    const code = run((l) => l !== '```').slice(1)
    i++
    out.push(`<pre tabindex="0"><code>${escape(code.join('\n'))}</code></pre>`)
  } else if (/^[<#*\d]/.test(line) && !line.startsWith('**')) throw new Error(`README line ${i + 1} is not supported: ${line}`)
  else out.push(`<p>${inline(line)}</p>`)
}

const css = `
:root{color-scheme:light;--ink:#0f1729;--muted:#55607a;--line:#dde1ec;--soft:#f4f5fb;--accent:#5b3fd6;--weak:#ece8fd}
*{box-sizing:border-box}
html{scroll-behavior:smooth;scroll-padding-top:24px}
body{margin:0;font:16px/1.6 "Segoe UI",system-ui,-apple-system,Arial,sans-serif;color:var(--ink);background:#fff}
.page{display:grid;grid-template-columns:264px minmax(0,1fr)}
nav{position:sticky;top:0;height:100vh;overflow-y:auto;padding:28px 16px;border-right:1px solid var(--line);background:var(--soft)}
nav p{margin:0 12px 12px;font-weight:700}
nav a{display:block;padding:6px 12px;border-radius:8px;color:var(--muted);text-decoration:none;font-size:14px}
nav a.sub{padding-left:26px;font-size:13px}
nav a:hover{color:var(--ink);background:#fff}
nav a[aria-current]{background:var(--weak);color:var(--ink);font-weight:600}
main{width:100%;max-width:1080px;margin:0 auto;padding:48px 40px 96px}
main>p,main>ul,main>blockquote{max-width:74ch}
h1{font-size:44px;line-height:1.1;letter-spacing:-.02em;margin:0 0 12px}
h2{font-size:28px;line-height:1.2;letter-spacing:-.01em;margin:72px 0 12px}
h3{font-size:20px;margin:40px 0 8px}
h4{font-size:15px;margin:0}
a{color:var(--accent)}
code{font:.9em Consolas,"Cascadia Mono",monospace;background:var(--soft);padding:1px 5px;border-radius:4px}
pre{overflow-x:auto;background:var(--soft);border:1px solid var(--line);border-radius:10px;padding:16px}
pre code{padding:0;background:none}
blockquote{margin:24px 0;padding:14px 18px;background:#fff6e5;border:1px solid #f0d9a8;border-radius:10px}
figure{margin:20px 0 28px}
figcaption{margin-top:8px;font-size:14px;color:var(--muted)}
img{display:block;max-width:100%;height:auto}
.zoom{display:block;width:100%;padding:0;border:1px solid var(--line);border-radius:12px;overflow:hidden;background:#fff;cursor:zoom-in}
.tall{overflow-y:auto;border:1px solid var(--line);border-radius:12px}
.table{overflow-x:auto;border:1px solid var(--line);border-radius:12px;margin:16px 0 24px}
table{border-collapse:collapse;width:100%;min-width:600px;font-size:15px}
th,td{padding:10px 14px;text-align:left;vertical-align:top;border-bottom:1px solid var(--line)}
tbody tr:last-child td{border-bottom:0}
th{background:var(--soft);font-size:13px}
.gallery{margin:28px 0;padding:16px;background:var(--soft);border:1px solid var(--line);border-radius:14px}
.gallery-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}
.gallery-head button{width:40px;height:36px;margin-left:6px;font-size:16px;border:1px solid #858ca3;border-radius:8px;background:#fff;color:var(--ink);cursor:pointer}
.strip{display:flex;gap:16px;overflow-x:auto;scroll-snap-type:x proximity;padding-bottom:10px}
.strip figure{flex:0 0 min(680px,86%);margin:0;scroll-snap-align:start}
.strip .zoom,.strip .tall{height:425px}
.strip .zoom img{width:100%;height:100%;object-fit:contain}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
dialog{width:96vw;max-width:none;height:94vh;max-height:none;padding:0;border:0;border-radius:12px;overflow:auto;background:#fff}
dialog::backdrop{background:rgba(10,12,24,.75)}
dialog img{margin:0 auto}
dialog button{position:sticky;float:right;top:12px;margin:12px;padding:8px 16px;border:1px solid #858ca3;border-radius:8px;background:#fff;color:var(--ink);font:inherit;cursor:pointer}
@media(max-width:900px){.page{display:block}nav{position:static;height:auto;max-height:240px;border-right:0;border-bottom:1px solid var(--line)}main{padding:28px 18px 64px}h1{font-size:34px}.strip .zoom,.strip .tall{height:auto;max-height:60vh}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
@media print{.page{display:block}nav,.gallery-head span,figcaption em{display:none}main{max-width:none;padding:0}h2{margin-top:32px}h2,h3,h4{break-after:avoid}figure{break-inside:avoid}.is-tall{break-inside:auto}.table,.tall,.strip{overflow:visible;height:auto!important}.strip{display:block}.strip figure{margin-bottom:20px}.strip .zoom{height:auto}}
`

const script = `
const box=document.querySelector('dialog'),big=box.querySelector('img');
document.querySelectorAll('.zoom').forEach(b=>b.addEventListener('click',()=>{const i=b.querySelector('img');big.src=i.src;big.alt=i.alt;box.showModal()}));
box.addEventListener('click',e=>{if(e.target===box)box.close()});
document.querySelectorAll('[data-step]').forEach(b=>b.addEventListener('click',()=>{const s=b.closest('.gallery').querySelector('.strip');s.scrollBy({left:b.dataset.step*(s.firstElementChild.offsetWidth+16),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}));
const links=[...document.querySelectorAll('nav a')],heads=links.map(a=>document.getElementById(a.hash.slice(1)));
function mark(){let n=0;heads.forEach((h,i)=>{if(h.getBoundingClientRect().top<140)n=i});if(innerHeight+scrollY>=document.documentElement.scrollHeight-4)n=heads.length-1;links.forEach((a,i)=>i===n?a.setAttribute('aria-current','true'):a.removeAttribute('aria-current'))}
addEventListener('scroll',mark,{passive:true});mark();
`

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="author" content="Ankur Bhatnagar">
<title>BytePrism: proof of concept</title>
<!-- Built from README.md by scripts/build-overview.mjs. Edit the README, not this file. -->
<style>${css}</style>
</head>
<body>
<div class="page">
<nav aria-label="Sections"><p>BytePrism</p>${menu.map(({ level, text }) => `<a href="#${slug(text)}"${level === 3 ? ' class="sub"' : ''}>${escape(text)}</a>`).join('')}</nav>
<main>
${out.join('\n')}
</main>
</div>
<dialog aria-label="Enlarged picture"><form method="dialog"><button>Close</button></form><img alt=""></dialog>
<script>${script}</script>
</body>
</html>
`
writeFileSync(`${ROOT}docs/overview.html`, html)
console.log(`docs/overview.html: ${pictures} pictures, ${(html.length / 1e6).toFixed(1)} MB`)
