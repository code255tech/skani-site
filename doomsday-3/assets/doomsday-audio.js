/* Shared, deliberately quiet mix for all three Skani options. */
(() => {
  'use strict';
  const assetURL = new URL('doom-ambience.webm', document.currentScript.src).href;
  const track = document.createElement('audio');
  track.id = 'doomAmbienceAudio';
  track.src = assetURL;
  track.preload = 'metadata';
  track.loop = true;
  track.dataset.mix = 'distant';
  track.setAttribute('aria-hidden', 'true');
  document.body.append(track);

  let ctx, master, music, enabled = false, pausedTimer, clockTimer;
  let tickBuffer, nextBeat = -1, generation = 0, blocked = false;
  const listeners = new Set();
  const button = () => document.querySelector('#snd, #audio');
  const notify = () => {
    const b = button();
    if (b) {
      b.setAttribute('aria-pressed', String(enabled));
      b.setAttribute('aria-label', enabled ? 'Mute background audio' : 'Enable quiet background audio');
      b.title = enabled ? 'Sound on · quiet, distant mix' : 'Sound off';
      const muteMark = document.querySelector('#sndX');
      if (muteMark) muteMark.style.display = enabled ? 'none' : '';
      const label = document.querySelector('#audioState');
      if (label) label.textContent = enabled ? 'ON' : 'OFF';
    }
    track.dataset.enabled = String(enabled);
    track.dataset.blocked = String(blocked);
    listeners.forEach(fn => fn(enabled));
  };

  function setup() {
    if (ctx) return;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.18;
    master.connect(limiter).connect(ctx.destination);

    const source = ctx.createMediaElementSource(track);
    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass'; highpass.frequency.value = 70; highpass.Q.value = 0.5;
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass'; lowpass.frequency.value = 3000; lowpass.Q.value = 0.5;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -20; compressor.knee.value = 20;
    compressor.ratio.value = 3; compressor.attack.value = 0.025; compressor.release.value = 0.4;
    music = ctx.createGain(); music.gain.value = 0.16;
    source.connect(highpass).connect(lowpass).connect(compressor).connect(music).connect(master);
    const echo = ctx.createDelay(0.5), echoLevel = ctx.createGain();
    echo.delayTime.value = 0.14; echoLevel.gain.value = 0.022;
    compressor.connect(echo).connect(echoLevel).connect(master);

    // A dry, brushed-metal double tick: "cha ... cha", behind the music.
    tickBuffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.095), ctx.sampleRate);
    const samples = tickBuffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.018));
    clockTimer = setInterval(scheduleClock, 100);
  }

  function tick(at, strength) {
    const noise = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), envelope = ctx.createGain();
    noise.buffer = tickBuffer;
    filter.type = 'bandpass'; filter.frequency.value = 1250; filter.Q.value = 0.65;
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(0.052 * strength, at + 0.004);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + 0.09);
    noise.connect(filter).connect(envelope).connect(master);
    noise.start(at); noise.stop(at + 0.1);
    const metal = ctx.createOscillator(), metalGain = ctx.createGain();
    metal.type = 'triangle';
    metal.frequency.setValueAtTime(730, at); metal.frequency.exponentialRampToValueAtTime(410, at + 0.045);
    metalGain.gain.setValueAtTime(0.007 * strength, at);
    metalGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.06);
    metal.connect(metalGain).connect(master); metal.start(at); metal.stop(at + 0.07);
  }

  function scheduleClock() {
    if (!ctx || !enabled || document.hidden || ctx.state !== 'running' || track.paused) return;
    if (Date.now() >= new Date('2026-12-18T00:00:00+03:00').getTime()) return;
    const beat = Math.floor((Date.now() + 120) / 1000);
    if (beat === nextBeat) return;
    const delay = beat * 1000 - Date.now();
    if (delay < 0 || delay > 120) return;
    nextBeat = beat;
    const at = ctx.currentTime + delay / 1000;
    tick(at, 1); tick(at + 0.16, 0.62);
  }

  async function play() {
    const attempt = ++generation;
    clearTimeout(pausedTimer);
    try {
      setup();
      await ctx.resume();
      await track.play();
      if (attempt !== generation) return;
      if (!enabled || document.hidden) { track.pause(); return; }
      blocked = false;
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(0.65, ctx.currentTime, 0.8);
      notify();
    } catch (error) {
      if (attempt !== generation) return;
      blocked = true; enabled = false; track.pause();
      if (master) master.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
      notify();
    }
  }

  function quietPause() {
    generation++;
    clearTimeout(pausedTimer);
    if (!ctx) return track.pause();
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(0, ctx.currentTime, 0.09);
    pausedTimer = setTimeout(() => { track.pause(); }, 450);
  }

  function setEnabled(value) {
    enabled = Boolean(value); blocked = false; nextBeat = -1;
    notify();
    if (enabled && !document.hidden) play(); else quietPause();
  }

  // Soften the boundary of the supplied recording when it loops.
  track.addEventListener('timeupdate', () => {
    if (!music || !Number.isFinite(track.duration)) return;
    const edge = Math.min(1, track.currentTime / 1.5, (track.duration - track.currentTime) / 1.5);
    music.gain.setTargetAtTime(0.16 * Math.max(0, edge), ctx.currentTime, 0.12);
  });
  document.addEventListener('visibilitychange', () => {
    if (!enabled) return;
    if (document.hidden) quietPause(); else play();
  });
  window.addEventListener('pagehide', () => { generation++; track.pause(); if (clockTimer) clearInterval(clockTimer); });
  window.addEventListener('pageshow', e => { if (e.persisted && ctx) { clockTimer = setInterval(scheduleClock, 100); if (enabled) play(); } });

  // No autoplay wall: the first intentional interaction starts the distant bed.
  let interacted = false;
  function firstInteraction(event) {
    if (!event.isTrusted || interacted) return;
    interacted = true;
    if (event.target.closest('#snd, #audio, #gateBtn')) return;
    setEnabled(true);
  }
  document.addEventListener('pointerup', firstInteraction, { passive: true });
  document.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') firstInteraction(e); });
  window.DoomAmbience = { setEnabled, toggle: () => setEnabled(!enabled), subscribe(fn) { listeners.add(fn); fn(enabled); }, get enabled() { return enabled; } };
  notify();
})();
