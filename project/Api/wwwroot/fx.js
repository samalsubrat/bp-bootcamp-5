// Presentation effects only: synthesised sound, particles and confetti. Nothing here reads or changes
// game state; app.js calls these after the server has confirmed an outcome.

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// --- Sound (Web Audio, no asset files) --------------------------------------------------------------
let audio = null;
let soundOn = localStorage.getItem('delve:sound') !== 'off';

function ctx() {
  if (!audio) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    audio = new Ctor();
  }
  if (audio.state === 'suspended') audio.resume();
  return audio;
}

function tone(freq, duration, { type = 'sine', gain = 0.07, delay = 0, slideTo = null } = {}) {
  if (!soundOn) return;
  const ac = ctx();
  if (!ac) return;
  const start = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(gain, start + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(amp).connect(ac.destination);
  osc.start(start);
  osc.stop(start + duration + 0.05);
}

export const sound = {
  get on() { return soundOn; },
  set on(value) {
    soundOn = value;
    localStorage.setItem('delve:sound', value ? 'on' : 'off');
    if (!value) radio.stop(); // muting the game mutes the radio too
    if (value) this.click();
  },
  click() { tone(660, 0.05, { type: 'triangle', gain: 0.04 }); },
  step() { tone(200 + Math.random() * 40, 0.07, { type: 'triangle', gain: 0.05, slideTo: 150 }); },
  bump() { tone(110, 0.16, { type: 'square', gain: 0.045, slideTo: 55 }); },
  gem() { [988, 1319, 1760].forEach((f, i) => tone(f, 0.18, { delay: i * 0.055, gain: 0.06 })); },
  unlock() { [392, 523, 659, 784].forEach((f, i) => tone(f, 0.3, { type: 'triangle', delay: i * 0.07, gain: 0.05 })); },
  start() { tone(180, 0.35, { type: 'sine', gain: 0.06, slideTo: 520 }); },
  tick() { tone(1200, 0.04, { type: 'square', gain: 0.02 }); },
  hint() { [660, 880].forEach((f, i) => tone(f, 0.2, { delay: i * 0.09, gain: 0.04 })); },
  win() {
    [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) =>
      tone(f, i === 6 ? 0.6 : 0.16, { type: 'triangle', delay: i * 0.09, gain: 0.06 }));
  },
  lose() { [392, 349, 311, 262].forEach((f, i) => tone(f, 0.32, { type: 'sawtooth', delay: i * 0.16, gain: 0.03 })); },
};

// --- Radio: a procedural synthwave station (opt-in, off by default; no audio files) ------------------
const STATION = { name: 'NEON 88.8 FM', track: 'Sunset Drive', host: 'synthwave all night' };
const BPM = 96;
const STEP = 60 / BPM / 4; // sixteenth notes
const CHORDS = [[45, 52, 57, 60], [41, 48, 53, 57], [43, 50, 55, 59], [40, 47, 52, 55]]; // Am F G Em
const hz = (note) => 440 * 2 ** ((note - 69) / 12);
let radioBus = null;
let radioTimer = null;
let radioStep = 0;
let radioNext = 0;
let noiseBuffer = null;

function voice(ac, freq, start, duration, { type = 'sawtooth', gain = 0.05, cutoff = 1200, attack = 0.01, release = 0.1, detune = 0 } = {}) {
  const osc = ac.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  osc.detune.value = detune;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = cutoff;
  const amp = ac.createGain();
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(gain, start + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + duration + release);
  osc.connect(filter).connect(amp).connect(radioBus);
  osc.start(start);
  osc.stop(start + duration + release + 0.05);
}

function hiss(ac, start, duration, gain, highpass) {
  if (!noiseBuffer) {
    noiseBuffer = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  }
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.value = highpass;
  const amp = ac.createGain();
  amp.gain.setValueAtTime(gain, start);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  src.connect(filter).connect(amp).connect(radioBus);
  src.start(start);
  src.stop(start + duration + 0.02);
}

function kickDrum(ac, start) {
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.frequency.setValueAtTime(140, start);
  osc.frequency.exponentialRampToValueAtTime(42, start + 0.12);
  amp.gain.setValueAtTime(0.5, start);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + 0.32);
  osc.connect(amp).connect(radioBus);
  osc.start(start);
  osc.stop(start + 0.35);
}

/** Schedules a little ahead of the audio clock (lookahead), one sixteenth note at a time. */
function scheduleRadio() {
  const ac = ctx();
  if (!ac || !radioBus) return;
  while (radioNext < ac.currentTime + 0.2) {
    const s16 = radioStep % 16;
    const chord = CHORDS[Math.floor(radioStep / 16) % CHORDS.length];
    const t = radioNext;
    if (s16 % 4 === 0) kickDrum(ac, t);
    if (s16 === 4 || s16 === 12) hiss(ac, t, 0.16, 0.16, 1400);
    if (s16 % 2 === 1) hiss(ac, t, 0.04, 0.035, 7000);
    if (s16 % 2 === 0) voice(ac, hz(chord[0] - 12 + (s16 % 4 === 2 ? 12 : 0)), t, STEP * 1.5, { gain: 0.07, cutoff: 520 });
    voice(ac, hz(chord[[0, 1, 2, 3, 2, 1][s16 % 6]] + 12), t, STEP * 0.8, { type: 'square', gain: 0.014, cutoff: 2600 });
    if (s16 === 0) {
      for (const note of chord) for (const detune of [-9, 9]) voice(ac, hz(note + 12), t, STEP * 15, { gain: 0.011, cutoff: 1700, attack: 0.5, release: 0.7, detune });
    }
    radioNext += STEP;
    radioStep += 1;
  }
}

export const radio = {
  station: STATION,
  get on() { return Boolean(radioTimer); },
  /** Starts the station; returns false when sound is off (the radio never plays while the game is muted). */
  start() {
    if (radioTimer || !soundOn) return Boolean(radioTimer);
    const ac = ctx();
    if (!ac) return false;
    radioBus = ac.createGain();
    radioBus.gain.value = 0.75;
    radioBus.connect(ac.destination);
    radioStep = 0;
    radioNext = ac.currentTime + 0.06;
    scheduleRadio();
    radioTimer = setInterval(scheduleRadio, 60);
    return true;
  },
  stop() {
    if (!radioTimer) return;
    clearInterval(radioTimer);
    radioTimer = null;
    const bus = radioBus;
    radioBus = null;
    const ac = ctx();
    if (bus && ac) {
      bus.gain.setTargetAtTime(0.0001, ac.currentTime, 0.08);
      setTimeout(() => bus.disconnect(), 600);
    }
  },
};

// --- Particles and confetti on one full-screen canvas ------------------------------------------------
const canvas = document.getElementById('fx');
const g = canvas.getContext('2d');
let particles = [];
let running = false;

function resize() {
  const ratio = window.devicePixelRatio || 1;
  canvas.width = window.innerWidth * ratio;
  canvas.height = window.innerHeight * ratio;
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function loop() {
  g.clearRect(0, 0, window.innerWidth, window.innerHeight);
  particles = particles.filter((p) => p.life > 0);
  for (const p of particles) {
    p.vy += p.gravity;
    p.vx *= p.drag;
    p.vy *= p.drag;
    p.x += p.vx;
    p.y += p.vy;
    p.rot += p.spin;
    p.life -= 1;
    g.save();
    g.globalAlpha = Math.min(1, p.life / 30);
    g.translate(p.x, p.y);
    g.rotate(p.rot);
    g.fillStyle = p.color;
    if (p.shape === 'rect') g.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
    else { g.beginPath(); g.arc(0, 0, p.size / 2, 0, Math.PI * 2); g.fill(); }
    g.restore();
  }
  if (particles.length) requestAnimationFrame(loop);
  else running = false;
}

function kick() {
  if (!running) { running = true; requestAnimationFrame(loop); }
}

/** A short sparkle burst at a screen point. */
export function burst(x, y, color, count = 26) {
  if (reducedMotion) return;
  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 1.5 + Math.random() * 4.5;
    particles.push({
      x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 1.5,
      gravity: 0.12, drag: 0.96, size: 3 + Math.random() * 4, life: 40 + Math.random() * 30,
      color: Math.random() < 0.3 ? '#fff6d5' : color, shape: 'dot', rot: 0, spin: 0,
    });
  }
  kick();
}

/** Full-screen confetti for a win. */
export function confetti() {
  if (reducedMotion) return;
  const colors = ['#ff3e9a', '#22e4ff', '#ffc94d', '#9b5cff', '#ff9a3c', '#fff6d5', '#3ddc84'];
  for (let i = 0; i < 180; i += 1) {
    particles.push({
      x: window.innerWidth * (0.1 + Math.random() * 0.8), y: -20 - Math.random() * window.innerHeight * 0.3,
      vx: (Math.random() - 0.5) * 3, vy: 2 + Math.random() * 3, gravity: 0.06, drag: 0.99,
      size: 7 + Math.random() * 7, life: 160 + Math.random() * 80,
      color: colors[i % colors.length], shape: 'rect', rot: Math.random() * Math.PI, spin: (Math.random() - 0.5) * 0.3,
    });
  }
  kick();
}

export { reducedMotion };
