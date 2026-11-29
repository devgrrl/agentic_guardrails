import { reportError } from '../lib/errors'
import { REEL_TICK } from '../themes/types'
import type { ThemeSound } from '../themes/types'

// The domain owns this classification; the synth just plays it.
import type { WinKind } from '../../../shared/types'

export type { WinKind }

/** Middle C. Melodic phrases are built from this root, shifted by the theme. */
const ROOT = 523.25
/** Overall output level — the one dial to turn if this is too loud/quiet */
const MASTER_VOLUME = 0.9
const MUTE_KEY = 'slot.muted'
/** How far ahead of the audio clock clicks are scheduled */
const LOOKAHEAD = 0.12

const DEFAULT_VOICE: ThemeSound = {
  wave: 'square',
  transpose: 0,
  scale: [0, 4, 7, 12, 16, 19, 24],
  tick: REEL_TICK,
  stop: { wave: 'square', freq: 420, decay: 0.06 },
  echo: 0
}

/**
 * Sound is synthesized from oscillators and short noise bursts; there are no
 * audio files. All three machines share the parts that come from shared
 * hardware — the reel click (REEL_TICK) and the hollow thump on a loss —
 * while the theme supplies the musical voice on top: waveform, scale,
 * landing thunk and reverb tail.
 *
 * The AudioContext is created on the first user gesture, per autoplay policy.
 */
class Synth {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private echoSend: GainNode | null = null
  private noiseBuffer: AudioBuffer | null = null
  private voice: ThemeSound = DEFAULT_VOICE
  private mutedFlag = localStorage.getItem(MUTE_KEY) === '1'

  /** Set once AudioContext creation has failed, so it isn't retried silently */
  private audioUnavailable = false

  private tickTimer: number | null = null
  private nextTickAt = 0
  private tickSpeed = 1

  get muted(): boolean {
    return this.mutedFlag
  }

  setVoice(voice: ThemeSound): void {
    this.voice = voice
    if (this.echoSend && this.ctx) {
      this.echoSend.gain.setTargetAtTime(voice.echo, this.ctx.currentTime, 0.05)
    }
  }

  toggleMute(): boolean {
    this.mutedFlag = !this.mutedFlag
    localStorage.setItem(MUTE_KEY, this.mutedFlag ? '1' : '0')
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(
        this.mutedFlag ? 0 : MASTER_VOLUME,
        this.ctx.currentTime,
        0.01
      )
    }
    return this.mutedFlag
  }

  /**
   * Reels turning: a mechanical click train rather than a noise wash. Clicks
   * are scheduled ahead of the audio clock so the rhythm stays even, and the
   * rate drops as each reel lands.
   */
  spinStart(): void {
    const ctx = this.ensure()
    if (!ctx) return
    this.stopTicks()
    this.tickSpeed = 1
    this.nextTickAt = ctx.currentTime + 0.02
    this.pumpTicks()
    this.tickTimer = window.setInterval(() => this.pumpTicks(), 25)
  }

  /** A reel lands: a heavier thunk, and the remaining clicks slow */
  reelStop(index: number): void {
    if (!this.ensure()) return
    const { stop } = this.voice
    this.thump(stop.freq * (1 + index * 0.18), stop.decay, stop.wave, 0.3)
    this.tickSpeed *= 0.55
  }

  spinEnd(): void {
    this.stopTicks()
  }

  /**
   * The rule picks the pattern, the amount transposes it, the theme supplies
   * scale and timbre. Amount ranges follow the payout table (pairs 12-21,
   * triples 30-100); out-of-range values clamp.
   */
  win(kind: WinKind, amount: number): void {
    if (!this.ensure()) return
    const { wave } = this.voice
    const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))
    const semitones =
      kind === 'pair' ? clamp01((amount - 12) / 9) * 7 : clamp01((amount - 30) / 70) * 12
    const lift = kind === 'jackpot' ? 1 : Math.pow(2, semitones / 12)
    const shimmer = kind === 'jackpot' || amount >= 100

    // Each step of the run throws further to alternating sides, so the
    // phrase opens outward as it climbs. Width is the cheapest way to make
    // something feel like a bigger event than the one before it, and it is
    // the axis the losing thump deliberately does not use.
    const fan = (i: number): number => (i % 2 === 0 ? -1 : 1) * Math.min(0.75, 0.22 + i * 0.15)

    if (kind === 'pair') {
      for (let i = 0; i < 3; i++) {
        this.blip(this.note(i) * lift, i * 0.085, 0.16, wave, 0.26, fan(i))
      }
      this.boom(this.note(0) / 4, this.note(0) / 4, 0.34, 0.7)
      return
    }

    const steps = kind === 'jackpot' ? 7 : 4
    const step = kind === 'jackpot' ? 0.105 : 0.1
    for (let i = 0; i < steps; i++) {
      const freq = this.note(i) * lift
      this.blip(freq, i * step, 0.18, wave, 0.3, fan(i))
      // a second voice a few cents off, thrown opposite its partner: the
      // detune thickens the run and the placement spreads it
      if (shimmer) this.blip(freq * 1.004, i * step + 0.015, 0.18, wave, 0.16, -fan(i))
    }

    const at = steps * step + 0.03
    const base = kind === 'jackpot' ? 3 : 0
    const chordDur = kind === 'jackpot' ? 0.7 : 0.45
    // The landing chord holds the field open rather than collapsing to centre
    const spread = [-0.62, -0.21, 0.21, 0.62]
    for (const degree of [0, 1, 2, 3]) {
      this.blip(this.note(base + degree) * lift, at, chordDur, wave, 0.2, spread[degree])
    }
    // Bass root lands with the chord so the payout has weight, not just pitch
    const root = this.note(0) * lift
    this.boomAt(at, root / 4, root / 4, chordDur + 0.3, kind === 'jackpot' ? 1.4 : 0.95)
    if (kind === 'jackpot') {
      // and a second, deeper hit that arrives under the fanfare
      this.boom(90, 32, 1.05, 1.5)
    }
  }

  /**
   * Losing spin: a struck empty box.
   *
   * Three things do the work, and none of them is level:
   *
   * 1. A comb resonator (see comb()) instead of bandpass filters. Filters
   *    only colour a sound; a comb reproduces what a cavity physically does
   *    to one, and that is what the ear hears as hollow.
   * 2. The resonance sags in pitch as it decays. Falling pitch reads as
   *    something losing energy — the whole point of the cue.
   * 3. Dead centre in the image, while wins fan out wide. Narrow and close
   *    against wide and open is felt before it is consciously noticed.
   */
  lose(): void {
    const ctx = this.ensure()
    if (!ctx || !this.master) return
    const t0 = ctx.currentTime

    // The cavity, sagging a minor third as it rings out
    const cavity = this.comb(188, 158, 0.36)

    // The strike that excites it: a click, not a tone. The cavity supplies
    // the pitch, exactly as a real box does.
    const strike = ctx.createBufferSource()
    strike.buffer = this.getNoiseBuffer(ctx)
    const shape = ctx.createBiquadFilter()
    shape.type = 'bandpass'
    shape.frequency.value = 340
    shape.Q.value = 1.1
    const hit = ctx.createGain()
    hit.gain.setValueAtTime(0.9, t0)
    hit.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.035)
    strike.connect(shape).connect(hit).connect(cavity)
    strike.start(t0)
    strike.stop(t0 + 0.06)

    // Body: a quick drop that stops well above sub territory
    this.boomAt(0, 150, 68, 0.22, 1.2)
  }

  /** A fall down the theme's scale, an octave below the win phrases */
  gameOver(): void {
    if (!this.ensure()) return
    for (const [i, step] of [4, 2, 1, 0].entries()) {
      this.blip(this.note(step) / 2, i * 0.26, 0.42, this.voice.wave, 0.22)
    }
  }

  /** Nth degree of the theme's scale in Hz, wrapping into higher octaves */
  private note(step: number): number {
    const { scale, transpose } = this.voice
    const degree = scale[step % scale.length]
    const octave = Math.floor(step / scale.length) * 12
    return ROOT * Math.pow(2, (degree + octave + transpose) / 12)
  }

  /** Schedules clicks falling inside the lookahead window */
  private pumpTicks(): void {
    const ctx = this.ctx
    if (!ctx) return
    const { rate } = this.voice.tick
    const horizon = ctx.currentTime + LOOKAHEAD
    let guard = 0
    while (this.nextTickAt < horizon && guard++ < 64) {
      this.click(this.nextTickAt)
      this.nextTickAt += 1 / Math.max(rate * this.tickSpeed, 1)
    }
    if (this.nextTickAt < ctx.currentTime) this.nextTickAt = ctx.currentTime
  }

  private stopTicks(): void {
    if (this.tickTimer !== null) {
      window.clearInterval(this.tickTimer)
      this.tickTimer = null
    }
  }

  /** One detent click: a pitched transient, optionally roughened with noise */
  private click(at: number): void {
    const ctx = this.ctx
    if (!ctx) return
    const { wave, freq, decay, noise } = this.voice.tick

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.14, at)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + decay)
    this.route(gain)

    const osc = ctx.createOscillator()
    osc.type = wave
    osc.frequency.setValueAtTime(freq, at)
    osc.frequency.exponentialRampToValueAtTime(freq * 0.6, at + decay)
    osc.connect(gain)
    osc.start(at)
    osc.stop(at + decay + 0.01)

    if (noise > 0) {
      const burst = ctx.createBufferSource()
      burst.buffer = this.getNoiseBuffer(ctx)
      const band = ctx.createBiquadFilter()
      band.type = 'bandpass'
      band.frequency.value = freq * 0.8
      band.Q.value = 0.9
      const noiseGain = ctx.createGain()
      noiseGain.gain.setValueAtTime(0.055 * noise, at)
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, at + decay * 1.2)
      burst.connect(band).connect(noiseGain)
      this.route(noiseGain)
      burst.start(at)
      burst.stop(at + decay * 1.4)
    }
  }

  /**
   * Comb resonator — the actual mechanism behind "hollow".
   *
   * A delay short enough that its repeats fuse with the direct sound instead
   * of being heard as echoes. Those repeats reinforce at multiples of
   * 1/delay and cancel between them, giving the evenly spaced peaks and
   * notches that every physical cavity imposes on whatever excites it. A
   * bandpass filter can imitate the colour; only this reproduces the effect.
   *
   * The delay is ramped longer over the decay so the resonance sags in
   * pitch, and the feedback path is damped so each repeat is duller than the
   * last — both are what a real box does as it gives up its energy.
   *
   * Returns the node to feed the strike into.
   */
  private comb(fromFreq: number, toFreq: number, decay: number): GainNode {
    const ctx = this.ctx
    if (!ctx || !this.master) throw new Error('comb() called before the audio graph exists')
    const t0 = ctx.currentTime
    const period = 1 / fromFreq

    const input = ctx.createGain()
    const delay = ctx.createDelay(0.1)
    delay.delayTime.setValueAtTime(period, t0)
    delay.delayTime.linearRampToValueAtTime(1 / toFreq, t0 + decay)

    // Feedback set so the ring decays by 60 dB over `decay` seconds, and
    // capped: anything at or above 1 is an oscillator, not a resonator.
    const feedback = ctx.createGain()
    feedback.gain.setValueAtTime(Math.min(0.92, Math.pow(10, (-3 * period) / decay)), t0)

    // Hard kill, and not a redundant one. The gain above and the damping
    // below should both be enough on their own, but a feedback loop that is
    // wrong by even a few percent grows without limit and pins the output at
    // full scale — a painful noise coming out of somebody's headphones.
    // Cutting the loop outright a little after the ring should have ended
    // bounds the failure to a fraction of a second no matter what the maths
    // does, so this stays whether or not it is currently reachable.
    feedback.gain.setValueAtTime(0, t0 + decay * 1.5)

    // Damping: the highs die first, as they do in anything real.
    //
    // A one-zero averaging filter, not a biquad. Its response is
    // |cos(pi f / fs)| — exactly 1 at DC, falling monotonically to 0 at
    // Nyquist — so it can never push the loop gain above the feedback value
    // set above. A biquad lowpass cannot promise that: even at Q = 0.707 the
    // measured loop diverged, which is how a damping filter quietly becomes
    // an oscillator.
    const damp = ctx.createIIRFilter([0.5, 0.5], [1])

    input.connect(delay)
    delay.connect(damp).connect(feedback).connect(delay)

    input.connect(this.master)
    delay.connect(this.master)
    return input
  }

  /** Sub-bass hit with a pitch drop — felt more than heard */
  private boom(from: number, to: number, duration: number, volume: number): void {
    const ctx = this.ensure()
    if (!ctx) return
    this.boomAt(0, from, to, duration, volume)
  }

  /** As boom(), scheduled at an offset from now */
  private boomAt(delay: number, from: number, to: number, duration: number, volume: number): void {
    const ctx = this.ensure()
    if (!ctx || !this.master) return
    const t0 = ctx.currentTime + delay

    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(from, t0)
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t0 + duration * 0.7)

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, t0)
    gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration)

    // Sub goes to the dry bus only; sending 35 Hz to a delay just muddies it
    osc.connect(gain)
    gain.connect(this.master)
    osc.start(t0)
    osc.stop(t0 + duration + 0.05)
  }

  /** Short body hit used when a reel lands */
  private thump(freq: number, decay: number, wave: OscillatorType, volume: number): void {
    const ctx = this.ctx
    if (!ctx) return
    const at = ctx.currentTime
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(volume, at)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + decay)
    this.route(gain)
    const osc = ctx.createOscillator()
    osc.type = wave
    osc.frequency.setValueAtTime(freq, at)
    osc.frequency.exponentialRampToValueAtTime(freq * 0.5, at + decay)
    osc.connect(gain)
    osc.start(at)
    osc.stop(at + decay + 0.02)
  }

  private blip(
    freq: number,
    delay: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    /** -1 hard left … 1 hard right. Bass is never panned, only these voices. */
    pan = 0
  ): void {
    const ctx = this.ensure()
    if (!ctx) return
    const t0 = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    osc.type = type
    osc.frequency.value = freq
    const gain = ctx.createGain()
    // A step in gain is an audible click, so notes get a short attack.
    const attack = Math.min(0.008, duration * 0.2)
    gain.gain.setValueAtTime(0.0001, t0)
    gain.gain.exponentialRampToValueAtTime(volume, t0 + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration)
    osc.connect(gain)
    if (pan === 0) {
      this.route(gain)
    } else {
      const panner = ctx.createStereoPanner()
      panner.pan.value = pan
      gain.connect(panner)
      this.route(panner)
    }
    osc.start(t0)
    osc.stop(t0 + duration + 0.05)
  }

  /** Dry bus, plus the delay for themes that use it */
  private route(node: AudioNode): void {
    if (this.master) node.connect(this.master)
    if (this.echoSend) node.connect(this.echoSend)
  }

  private ensure(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume()
      return this.ctx
    }
    if (this.audioUnavailable) return null
    try {
      this.ctx = new AudioContext()
    } catch (err) {
      // No output device, or the context was blocked. Every cue is a no-op
      // from here on, so say it once rather than failing quietly forever.
      this.audioUnavailable = true
      reportError('Audio is unavailable, so the machine will play silently', err)
      return null
    }
    const ctx = this.ctx

    this.master = ctx.createGain()
    this.master.gain.value = this.mutedFlag ? 0 : MASTER_VOLUME

    // Limiter: a chord over the click train clips without it.
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -14
    limiter.knee.value = 12
    limiter.ratio.value = 12
    limiter.attack.value = 0.003
    limiter.release.value = 0.18
    // Tone stack. Square and triangle waves carry a lot of high harmonics,
    // which is what makes naive synth audio sound shrill, so the top is
    // shelved down and the bottom lifted. The sub sits below both corners,
    // so this shifts the balance toward the low end without touching it.
    const highCut = ctx.createBiquadFilter()
    highCut.type = 'highshelf'
    highCut.frequency.value = 2400
    highCut.gain.value = -11

    // Deliberately modest: the tone stack shapes every cue, so weight that
    // only one hit wants belongs in that hit, not here. Pushing this shelf is
    // what turned the tight loss thud into a boom.
    const lowLift = ctx.createBiquadFilter()
    lowLift.type = 'lowshelf'
    lowLift.frequency.value = 150
    lowLift.gain.value = 6

    // Limiting adds perceived loudness but costs level; make it back after.
    const makeup = ctx.createGain()
    makeup.gain.value = 2.1

    // Soft clipper. The compressor's detector cannot track a 40 Hz waveform,
    // so sub transients used to punch straight through it and hard-clip at
    // the DAC — which shreds the fundamental and reads as thin, not loud.
    // A tanh curve is bounded by construction, so nothing can exceed full
    // scale, and the harmonics it adds are what make bass audible on a
    // speaker too small to reproduce the fundamental.
    const softClip = ctx.createWaveShaper()
    softClip.curve = Synth.saturationCurve(1.9)
    softClip.oversample = '4x'

    this.master.connect(highCut).connect(lowLift).connect(limiter)
    limiter.connect(makeup).connect(softClip).connect(ctx.destination)

    const delay = ctx.createDelay(1)
    delay.delayTime.value = 0.23
    const feedback = ctx.createGain()
    feedback.gain.value = 0.32
    const wet = ctx.createGain()
    wet.gain.value = 0.5
    this.echoSend = ctx.createGain()
    this.echoSend.gain.value = this.voice.echo
    this.echoSend.connect(delay)
    delay.connect(feedback).connect(delay)
    // The wet return goes back through master, not straight to the tone
    // stack. Sent downstream of master it bypassed the mute gain entirely,
    // so muting silenced the dry signal and left the echo playing — audible
    // on any theme with echo > 0. Voices feed echoSend, never master feeds
    // it, so routing the return here creates no cycle.
    delay.connect(wet).connect(this.master)

    return ctx
  }

  /**
   * tanh transfer curve, normalised so ±1 in maps to ±1 out. Higher drive
   * bends more of the range, so quiet cues stay near-linear while loud ones
   * round off instead of clipping.
   */
  private static saturationCurve(drive: number): Float32Array {
    const n = 2048
    const curve = new Float32Array(n)
    // 0.5 dB under full scale: 4x oversampling can ring slightly past the
    // curve's own ceiling, and that overshoot would clip.
    const norm = Math.tanh(drive) / 0.994
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1
      curve[i] = Math.tanh(x * drive) / norm
    }
    return curve
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.noiseBuffer) {
      const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.2), ctx.sampleRate)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      this.noiseBuffer = buffer
    }
    return this.noiseBuffer
  }
}

export const synth = new Synth()
