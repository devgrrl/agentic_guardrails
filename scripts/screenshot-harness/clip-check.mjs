import puppeteer from 'puppeteer-core'
const BASE = 'http://localhost:5199/scripts/screenshot-harness/demo.html'
// Both machines: the five-reel one is three times as tall and is exactly
// where a layout that assumes three reels of one row would break.
const MODES = ['challenge', 'extended']
const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new', args: ['--no-sandbox']
})
const VIEWPORTS = [
  ['wide 1600x1000', 1600, 1000], ['wide 1920x1080', 1920, 1080],
  ['short 1600x760', 1600, 760],  ['laptop 1366x768', 1366, 768],
  ['compact 900x950', 900, 950],  ['narrow 420x820', 420, 820],
  ['tiny 360x680', 360, 680]
]
const findClipping = () =>
  [...document.querySelectorAll('*')]
    .filter((el) => {
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden') return false
      // A panel that scrolls sideways is a defect too, not just one that
      // clips: the extended paytable overflowed its column and the earlier
      // hidden-only check reported it clean.
      const hidesY = ['hidden', 'clip'].includes(cs.overflowY)
      const hidesX = ['hidden', 'clip', 'auto', 'scroll'].includes(cs.overflowX)
      const overY = el.scrollHeight - el.clientHeight > 1
      const overX = el.scrollWidth - el.clientWidth > 1
      // Reels legitimately clip their strip; that is the machine window.
      if (el.closest('.reel') || el.classList.contains('reel')) return false
      return (hidesY && overY) || (hidesX && overX)
    })
    .map((el) => ({
      sel: el.className || el.tagName,
      text: (el.innerText || '').slice(0, 24).replace(/\n/g, '|'),
      overY: el.scrollHeight - el.clientHeight,
      overX: el.scrollWidth - el.clientWidth
    }))

let total = 0
for (const mode of MODES)
  for (const [name, w, h] of VIEWPORTS) {
    const label = `${mode} ${name}`
  const page = await browser.newPage()
  await page.setViewport({ width: w, height: h })
  await page.goto(`${BASE}?mode=${mode}`, { waitUntil: 'networkidle0' })
  await page.type('.name-entry__input', 'ryan')
  await page.click('.spin-button')
  await new Promise((r) => setTimeout(r, 500))
  // Fail loudly if the app did not render: a scan of a blank page finds no
  // clipping and reports clean, which is a false pass.
  if ((await page.$('.reels')) === null) {
    console.error(`${label}: FAILED TO RENDER — no .reels on the page`)
    process.exitCode = 1
    await page.close()
    continue
  }
  const hits = await page.evaluate(findClipping)
  console.log(`${label.padEnd(18)} ${hits.length === 0 ? 'clean' : `${hits.length} CLIPPED`}`)
  for (const hit of hits) {
    total++
    console.log(`    ${hit.sel} | "${hit.text}" | overY=${hit.overY} overX=${hit.overX}`)
  }
  await page.close()
}
console.log(`\ntotal clipped elements: ${total}`)
await browser.close()
