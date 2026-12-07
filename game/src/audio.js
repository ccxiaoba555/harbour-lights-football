// All sound is synthesized with WebAudio: no audio files, no network.
// Kick thump, pass blip, referee whistle, crowd swell, UI click.
export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  let noiseBuffer = null;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      const len = ctx.sampleRate * 2;
      noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    } catch {
      return false;
    }
    return true;
  }

  /** Call from any user gesture: browsers only let audio start after one. */
  function unlock() {
    if (ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function tone(freq, dur, type, vol, when = 0, slideTo = 0) {
    if (!ensure() || muted) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noise(dur, vol, filterFreq, when = 0, type = 'bandpass') {
    if (!ensure() || muted) return;
    const t0 = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  return {
    get muted() {
      return muted;
    },
    unlock,
    toggleMute() {
      muted = !muted;
      return muted;
    },
    /** A boot hitting the ball: low thump plus a touch of noise. */
    kick(power = 0.5) {
      tone(150, 0.09, 'sine', 0.25 + power * 0.4, 0, 60);
      noise(0.06, 0.1 + power * 0.15, 900, 0, 'lowpass');
    },
    /** A short pass: a soft blip. */
    pass() {
      tone(520, 0.07, 'triangle', 0.14, 0, 700);
    },
    /** A tackle connecting: a dull knock. */
    tackle() {
      noise(0.09, 0.22, 500, 0, 'lowpass');
      tone(110, 0.08, 'sine', 0.2, 0, 55);
    },
    /** The referee's whistle: one blast, or two short ones for full time. */
    whistle(long = false) {
      tone(2350, 0.28, 'square', 0.09);
      tone(2480, 0.28, 'square', 0.07);
      if (long) {
        tone(2350, 0.22, 'square', 0.09, 0.34);
        tone(2480, 0.22, 'square', 0.07, 0.34);
        tone(2350, 0.55, 'square', 0.1, 0.62);
        tone(2480, 0.55, 'square', 0.08, 0.62);
      }
    },
    /** The crowd rising for a goal: noise swelling, then settling. */
    cheer() {
      noise(1.6, 0.5, 1100, 0, 'bandpass');
      noise(1.1, 0.3, 2400, 0.12, 'highpass');
      tone(392, 0.5, 'triangle', 0.08, 0.05, 523);
    },
    /** The crowd's groan when a big chance goes begging. */
    groan() {
      noise(0.9, 0.28, 700, 0, 'bandpass');
      tone(220, 0.7, 'sawtooth', 0.04, 0, 160);
    },
    /** A UI click on menus. */
    click() {
      tone(880, 0.05, 'triangle', 0.1);
    },
  };
}
