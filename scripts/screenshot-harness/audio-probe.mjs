import puppeteer from 'puppeteer-core'

const CHROME =
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const URL = 'http://localhost:5199/scripts/screenshot-harness/demo.html'

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required']
})
const page = await browser.newPage()

// Force the shipped Synth to build its graph inside an OfflineAudioContext so
// the real scheduling code can be rendered and measured.
await page.evaluateOnNewDocument(() => {
  const SR = 48000
  const Offline = window.OfflineAudioContext
  window.__rendered = null
  window.AudioContext = class extends Offline {
    constructor() {
      super(2, SR * 3, SR)
    }
    resume() {
      return Promise.resolve()
    }
  }
})

await page.goto(URL, { waitUntil: 'networkidle0' })

const report = await page.evaluate(async () => {
  const mod = await import('/src/renderer/src/audio/synth.ts')
  const { synth } = mod

  const measure = async (label, fn) => {
    // Each call needs a fresh context; drop the cached one between renders.
    synth.ctx = null
    synth.master = null
    synth.echoSend = null
    fn()
    const buf = await synth.ctx.startRendering()
    const d = buf.getChannelData(0)
    const r = buf.getChannelData(1)

    let peak = 0
    let sumSq = 0
    for (let i = 0; i < d.length; i++) {
      const v = Math.abs(d[i])
      if (v > peak) peak = v
      sumSq += d[i] * d[i]
    }

    // Crude 3-band split via cascaded one-pole lowpasses
    const pole = (hz) => 1 - Math.exp((-2 * Math.PI * hz) / buf.sampleRate)
    const a120 = pole(120)
    const a400 = pole(400)
    let lp120 = 0
    let lp400 = 0
    let subSq = 0
    let midSq = 0
    for (let i = 0; i < d.length; i++) {
      lp120 += a120 * (d[i] - lp120)
      lp400 += a400 * (d[i] - lp400)
      subSq += lp120 * lp120
      midSq += (lp400 - lp120) * (lp400 - lp120)
    }

    // Correlation above 400 Hz only: the bass is mono by design, and left in
    // it would swamp the panned voices and make everything look centred.
    let lr = 0
    let ll = 0
    let rr = 0
    let lpL = 0
    let lpR = 0
    for (let i = 0; i < d.length; i++) {
      lpL += a400 * (d[i] - lpL)
      lpR += a400 * (r[i] - lpR)
      const hl = d[i] - lpL
      const hr = r[i] - lpR
      lr += hl * hr
      ll += hl * hl
      rr += hr * hr
    }
    const corr = ll > 0 && rr > 0 ? lr / Math.sqrt(ll * rr) : 1

    // Where the tail ends (last sample above -60 dBFS)
    let last = 0
    for (let i = d.length - 1; i >= 0; i--) {
      if (Math.abs(d[i]) > 0.001) {
        last = i
        break
      }
    }

    return {
      label,
      peak: +peak.toFixed(3),
      rms: +Math.sqrt(sumSq / d.length).toFixed(4),
      sub: +(subSq / sumSq).toFixed(2),
      mid: +(midSq / sumSq).toFixed(2),
      // L/R correlation: 1.00 is dead mono, lower is wider
      width: +corr.toFixed(2),
      tailSec: +(last / buf.sampleRate).toFixed(2)
    }
  }

  return [
    await measure('lose (hollow thump)', () => synth.lose()),
    await measure('win pair', () => synth.win('pair', 17)),
    await measure('win triple', () => synth.win('triple', 50)),
    await measure('win jackpot', () => synth.win('jackpot', 500)),
    await measure('game over', () => synth.gameOver()),
    await measure('reel click train', () => {
      synth.spinStart()
      for (let i = 0; i < 3; i++) synth.reelStop(i)
    })
  ]
})

console.table(report)
await browser.close()
