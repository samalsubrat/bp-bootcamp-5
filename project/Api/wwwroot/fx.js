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
  const colors = ['#f5c451', '#34d399', '#60a5fa', '#c084fc', '#fb7185', '#fff6d5'];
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
