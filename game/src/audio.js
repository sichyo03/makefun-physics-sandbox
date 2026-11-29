// Procedural WebAudio sounds: impact thuds scaled by collision strength, a soft click
// for the toolbar, a pop, an explosion, and a short win jingle. No audio files —
// everything is oscillators and filtered noise, created lazily on the first gesture.

export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  let lastThud = 0;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      return true;
    } catch {
      return false;
    }
  }

  function noiseBuffer(seconds) {
    const buffer = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * seconds)), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function thud(strength) {
    if (muted || !ensure()) return;
    const now = ctx.currentTime;
    if (now - lastThud < 0.045) return;
    lastThud = now;
    const gain = Math.min(0.6, 0.08 + strength * 0.05);
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer(0.12);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 220 + Math.min(500, strength * 40);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(gain, now);
    amp.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    source.connect(filter).connect(amp).connect(master);
    source.start(now);
  }

  function click() {
    if (muted || !ensure()) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = 880;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.08, now);
    amp.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(amp).connect(master);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  function pop() {
    if (muted || !ensure()) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(90, now + 0.09);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.35, now);
    amp.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(amp).connect(master);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  function explosion() {
    if (muted || !ensure()) return;
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer(0.6);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(60, now + 0.55);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.8, now);
    amp.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    source.connect(filter).connect(amp).connect(master);
    source.start(now);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(90, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.5);
    const amp2 = ctx.createGain();
    amp2.gain.setValueAtTime(0.6, now);
    amp2.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    osc.connect(amp2).connect(master);
    osc.start(now);
    osc.stop(now + 0.6);
  }

  function jingle(win) {
    if (muted || !ensure()) return;
    const notes = win ? [523, 659, 784, 1047] : [392, 330, 262];
    notes.forEach((freq, i) => {
      const at = ctx.currentTime + i * 0.11;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const amp = ctx.createGain();
      amp.gain.setValueAtTime(0.22, at);
      amp.gain.exponentialRampToValueAtTime(0.001, at + 0.22);
      osc.connect(amp).connect(master);
      osc.start(at);
      osc.stop(at + 0.24);
    });
  }

  return {
    thud,
    click,
    pop,
    explosion,
    jingle,
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume();
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    isMuted() {
      return muted;
    },
  };
}
