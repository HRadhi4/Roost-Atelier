// Small, soft sounds for a press. Made on the spot (nothing is downloaded) and off unless the home's settings ask for them.
let ctx = null;
const NOTE = { tap: [[660, 0, 0.05]], on: [[520, 0, 0.06], [780, 0.05, 0.09]], off: [[600, 0, 0.06], [400, 0.05, 0.09]], scene: [[440, 0, 0.12], [554, 0.06, 0.14], [659, 0.12, 0.22]], open: [[480, 0, 0.07]] };
export function play(name, volume) {
  if (!(volume > 0) || document.hidden) return; try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === "suspended") ctx.resume(); const now = ctx.currentTime + 0.005;
    for (const [f, at, len] of NOTE[name] || NOTE.tap) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = "sine"; o.frequency.setValueAtTime(f, now + at); g.gain.setValueAtTime(0, now + at); g.gain.linearRampToValueAtTime(0.09 * volume, now + at + 0.008); g.gain.exponentialRampToValueAtTime(0.0004, now + at + len + 0.06); o.connect(g).connect(ctx.destination); o.start(now + at); o.stop(now + at + len + 0.1); }
  } catch { /* no sound on this device */ }
}
