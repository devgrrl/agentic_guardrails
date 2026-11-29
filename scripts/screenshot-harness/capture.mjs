import puppeteer from 'puppeteer-core'
import { mkdir } from 'node:fs/promises'

import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const HERE = dirname(fileURLToPath(import.meta.url))
// Override with CHROME_PATH=... when Chrome lives somewhere else
const CHROME =
  process.env.CHROME_PATH ??
  (process.platform === 'darwin'
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : process.platform === 'win32'
      ? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
      : '/usr/bin/google-chrome')
const URL = 'http://localhost:5199/scripts/screenshot-harness/demo.html'
// SHOTS_OUT lets the script run from anywhere puppeteer-core is installed
const OUT = process.env.SHOTS_OUT ?? resolve(HERE, '../../docs/screenshots')
const WIDE = { width: 1600, height: 1000, deviceScaleFactor: 2 }
const COMPACT = { width: 900, height: 950, deviceScaleFactor: 2 }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

await mkdir(OUT, { recursive: true })
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--force-color-profile=srgb', '--hide-scrollbars', '--font-render-hinting=none']
})

const page = await browser.newPage()
const shots = []
const shoot = async (name) => {
  await page.screenshot({ path: `${OUT}/${name}.png` })
  shots.push(name)
  console.log('  shot:', name)
}

/** Click an element by its visible text */
const clickText = async (text, tag = 'button') => {
  const ok = await page.evaluate(
    (t, g) => {
      const el = [...document.querySelectorAll(g)].find((e) =>
        e.textContent.trim().toLowerCase().includes(t.toLowerCase())
      )
      if (!el) return false
      el.click()
      return true
    },
    text,
    tag
  )
  if (!ok) throw new Error(`no ${tag} matching "${text}"`)
  await sleep(350)
}

const setTheme = async (want) => {
  for (let i = 0; i < 4; i++) {
    const current = await page.evaluate(() => document.documentElement.dataset.theme)
    if (current === want) return
    await clickText('theme:')
  }
  throw new Error(`could not reach theme ${want}`)
}

/** `mode` selects which configured machine the harness renders */
const startGame = async (name = 'ryan', mode = '') => {
  await page.goto(mode ? `${URL}?mode=${mode}` : URL, { waitUntil: 'networkidle0' })
  await page.waitForSelector('.name-entry__input')
  await page.type('.name-entry__input', name)
}

const enterGame = async () => {
  await clickText('start')
  await page.waitForSelector('.cabinet')
  await sleep(500)
}

/** Spin with a forced outcome and wait for the reveal */
const spin = async (symbols) => {
  if (symbols) await page.evaluate((s) => window.__demo.force(s), symbols)
  await clickText('spin')
  await sleep(2700)
}

// ---------- WIDE ----------
await page.setViewport(WIDE)
await startGame()
await shoot('01-name-entry')

await enterGame()
await shoot('02-wide-idle')

await spin(['T2', 'T2', 'T5'])
await shoot('03-wide-win')

await spin(['T6', 'T6', 'T6'])
await shoot('04-wide-jackpot')

// stake raised to 5x: every payout on the table scales with it
await page.$$eval('.bet-key', (els) => els.find((e) => e.textContent === '5x').click())
await sleep(300)
await shoot('04b-wide-bet-5x')

// mid-spin: capture while the reels are turning
await page.evaluate(() => window.__demo.force(['T4', 'T4', 'T4']))
await clickText('spin')
await sleep(700)
await shoot('05-wide-spinning')
await sleep(2200)

// auto armed (switch loads 5 spins, badge on SPIN)
await page.evaluate(() => window.__demo.setCoins(240))
await clickText('auto', 'button[role="switch"]')
await sleep(300)
await shoot('06-wide-auto-armed')
await clickText('auto', 'button[role="switch"]')

await clickText('log')
await sleep(400)
await shoot('07-wide-log-modal')
await page.keyboard.press('Escape')
await sleep(300)

await setTheme('pirate')
await spin(['T5', 'T5', 'T2'])
await shoot('08-wide-pirate')

await setTheme('space')
await spin(['T3', 'T3', 'T3'])
await shoot('09-wide-space')

await setTheme('hacker')
await page.evaluate(() => window.__demo.setCoins(13))
await spin(['T1', 'T2', 'T3'])
await shoot('10-wide-game-over')

// ---------- EXTENDED CONFIGURATION ----------
// Same renderer, same engine, a different machine: five reels, three rows,
// five paylines. Selected by configuration, not by a branch in the code.
await page.setViewport(WIDE)
await startGame('ryan', 'extended')
await enterGame()
await shoot('18-extended-idle')

// A left-to-right run of three on the top line
await page.evaluate(() => window.__demo.force(['T9', 'T9', 'T9', 'T1', 'T2']))
await clickText('spin')
await sleep(3600)
await shoot('19-extended-line-win')

// Two lines bought instead of five: the window goes dark above line 2 and
// the bet falls to 20, because a line costs a base stake whether or not the
// player takes it.
await page.evaluate(() => {
  const lines = document.querySelector('[aria-label="Paylines played"]')
  const two = [...lines.querySelectorAll('button')].find((b) => b.textContent.trim() === '2')
  two.click()
})
await sleep(400)
await shoot('20-extended-two-lines')

// ---------- COMPACT ----------
await page.setViewport(COMPACT)
await startGame('ryan')
await enterGame()
await spin(['T4', 'T4', 'T1'])
await shoot('11-compact-win')

await clickText('pays')
await sleep(400)
await shoot('12-compact-paytable-modal')
await page.keyboard.press('Escape')
await sleep(300)

await clickText('log')
await sleep(400)
await shoot('13-compact-log-modal')
await page.keyboard.press('Escape')
await sleep(300)

await clickText('top10')
await sleep(400)
await shoot('14-compact-leaderboard-modal')
await page.keyboard.press('Escape')
await sleep(300)

await setTheme('pirate')
await shoot('15-compact-pirate')
await setTheme('space')
await shoot('16-compact-space')

await setTheme('hacker')
await page.evaluate(() => window.__demo.setCoins(13))
await spin(['T1', 'T2', 'T3'])
await shoot('17-compact-game-over')

await browser.close()
console.log(`\n${shots.length} screenshots written`)
