import puppeteer from 'puppeteer-core'
import { readFileSync } from 'node:fs'

const AXE = readFileSync('node_modules/axe-core/axe.min.js', 'utf8')
const URL = 'http://localhost:5199/scripts/screenshot-harness/demo.html'

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new', args: ['--no-sandbox']
})

const STATES = [
  ['name entry', async () => {}],
  ['in play', async (p) => { await p.type('.name-entry__input','ryan'); await p.click('.spin-button'); await p.waitForSelector('.reels') }],
  ['paytable modal', async (p) => { await p.type('.name-entry__input','ryan'); await p.click('.spin-button'); await p.waitForSelector('.reels'); await p.keyboard.press('p') }],
  ['keyboard legend', async (p) => { await p.type('.name-entry__input','ryan'); await p.click('.spin-button'); await p.waitForSelector('.reels'); await p.keyboard.press('?') }],
  ['game over', async (p) => { await p.type('.name-entry__input','ryan'); await p.click('.spin-button'); await p.waitForSelector('.reels'); await p.evaluate(()=>window.__demo.setCoins(5)); await p.evaluate(()=>window.__demo.force(['T1','T2','T6'])); await p.click('.spin-button'); await new Promise(r=>setTimeout(r,2900)) }]
]

let total = 0
for (const [label, setup] of STATES) {
  const page = await browser.newPage()
  await page.setViewport({ width: 1500, height: 950 })
  await page.goto(URL, { waitUntil: 'networkidle0' })
  await setup(page)
  await new Promise((r) => setTimeout(r, 400))
  await page.evaluate(AXE)
  const res = await page.evaluate(async () =>
    await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }
    })
  )
  console.log(`\n=== ${label} === ${res.violations.length === 0 ? 'no violations' : res.violations.length + ' VIOLATIONS'}`)
  for (const v of res.violations) {
    total++
    console.log(`  [${v.impact}] ${v.id}: ${v.help}`)
    for (const n of v.nodes.slice(0, 3)) console.log(`      ${n.target.join(' ')}`)
  }
  await page.close()
}
console.log(`\ntotal violations: ${total}`)
await browser.close()
