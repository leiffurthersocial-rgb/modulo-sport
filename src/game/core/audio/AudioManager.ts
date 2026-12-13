import { AUDIO_SAMPLES } from "@/data/assets/manifest";
import { getSettings, useSettings } from "@/stores/settingsStore";
import * as synth from "./synth";

/**
 * AudioManager — Web Audio graph with separate buses and an indoor reverb.
 *
 *   sfx ─┬───────────────► master ─► compressor ─► destination
 *        └─► reverb send ─► convolver (generated sports-hall IR) ─┘
 *   ui, music, ambience ─► master
 *
 * Spatial sounds use PannerNodes positioned in world space; the listener is
 * updated from the camera every frame. Audio only starts after the first user
 * gesture (`unlock()`), respecting browser autoplay rules.
 *
 * Howler.js was considered but the native API is used directly because the
 * game needs convolution reverb, procedural synthesis and per-bus routing,
 * which Howler does not expose — one fewer dependency.
 */

export type Vec3Like = { x: number; y: number; z: number };

type ProceduralSound = "bounce" | "catch" | "throw" | "post" | "net" | "chime" | "impact" | "squeak";

class AudioManagerImpl {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private ui!: GainNode;
  private music!: GainNode;
  private ambience!: GainNode;
  private reverbSend!: GainNode;
  private buffers = new Map<string, AudioBuffer>();
  private loading: Promise<void> | null = null;
  private stopMusic: (() => void) | null = null;
  private stopRoom: (() => void) | null = null;
  private wantMusic = false;
  private wantAmbience = false;
  private lastStep = -1;
  private unsub: (() => void) | null = null;

  get ready() {
    return !!this.ctx && this.ctx.state === "running";
  }

  /** Must be called from a user gesture handler. Safe to call repeatedly. */
  unlock() {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx({ latencyHint: "interactive" });
      this.build();
      this.loadSamples();
    }
    if (this.ctx.state !== "running") this.ctx.resume().catch(() => {});
    this.applyWants();
  }

  private build() {
    const ctx = this.ctx!;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 10;
    comp.ratio.value = 4;
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.connect(comp);
    this.sfx = ctx.createGain();
    this.ui = ctx.createGain();
    this.music = ctx.createGain();
    this.ambience = ctx.createGain();
    this.sfx.connect(this.master);
    this.ui.connect(this.master);
    this.music.connect(this.master);
    this.ambience.connect(this.master);
    const conv = ctx.createConvolver();
    conv.buffer = synth.hallImpulse(ctx);
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.32;
    this.sfx.connect(this.reverbSend).connect(conv).connect(this.master);
    this.applyVolumes();
    this.unsub = useSettings.subscribe(() => this.applyVolumes());
  }

  private applyVolumes() {
    if (!this.ctx) return;
    const s = getSettings();
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.masterVolume, t, 0.05);
    this.sfx.gain.setTargetAtTime(s.sfxVolume, t, 0.05);
    this.ui.gain.setTargetAtTime(s.sfxVolume * 0.8, t, 0.05);
    this.music.gain.setTargetAtTime(s.musicVolume, t, 0.05);
    this.ambience.gain.setTargetAtTime(s.ambienceVolume, t, 0.05);
  }

  private loadSamples() {
    if (this.loading || !this.ctx) return;
    const ctx = this.ctx;
    this.loading = Promise.all(
      Object.entries(AUDIO_SAMPLES).map(async ([key, url]) => {
        try {
          const res = await fetch(url);
          const arr = await res.arrayBuffer();
          const buf = await ctx.decodeAudioData(arr);
          this.buffers.set(key, buf);
        } catch {
          /* missing sample: the game stays silent for that cue */
        }
      }),
    ).then(() => undefined);
  }

  // ------------------------------------------------------------------ listener
  setListener(pos: Vec3Like, forward: Vec3Like) {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    const t = this.ctx.currentTime;
    if (l.positionX) {
      l.positionX.setTargetAtTime(pos.x, t, 0.02);
      l.positionY.setTargetAtTime(pos.y, t, 0.02);
      l.positionZ.setTargetAtTime(pos.z, t, 0.02);
      l.forwardX.setTargetAtTime(forward.x, t, 0.02);
      l.forwardY.setTargetAtTime(forward.y, t, 0.02);
      l.forwardZ.setTargetAtTime(forward.z, t, 0.02);
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    } else {
      // Older Safari
      (l as unknown as { setPosition: (x: number, y: number, z: number) => void }).setPosition(pos.x, pos.y, pos.z);
      (l as unknown as { setOrientation: (...a: number[]) => void }).setOrientation(forward.x, forward.y, forward.z, 0, 1, 0);
    }
  }

  private spatial(pos?: Vec3Like): AudioNode {
    if (!this.ctx) throw new Error("no ctx");
    if (!pos) return this.sfx;
    const p = this.ctx.createPanner();
    p.panningModel = getSettings().quality === "high" ? "HRTF" : "equalpower";
    p.distanceModel = "inverse";
    p.refDistance = 2.5;
    p.rolloffFactor = 0.9;
    p.maxDistance = 60;
    if (p.positionX) {
      p.positionX.value = pos.x;
      p.positionY.value = pos.y;
      p.positionZ.value = pos.z;
    } else {
      (p as unknown as { setPosition: (x: number, y: number, z: number) => void }).setPosition(pos.x, pos.y, pos.z);
    }
    p.connect(this.sfx);
    setTimeout(() => p.disconnect(), 4000);
    return p;
  }

  // ------------------------------------------------------------------ playback
  /** Play a loaded sample. */
  sample(key: string, opts: { pos?: Vec3Like; volume?: number; rate?: number; bus?: "sfx" | "ui" } = {}) {
    if (!this.ready) return;
    const buf = this.buffers.get(key);
    if (!buf) return;
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = opts.rate ?? 1;
    const g = ctx.createGain();
    g.gain.value = opts.volume ?? 1;
    const dest = opts.bus === "ui" ? this.ui : this.spatial(opts.pos);
    src.connect(g).connect(dest);
    src.start();
  }

  ui_(key: "click" | "tick" | "confirm" | "back" | "toggle" | "switch" | "start" | "select") {
    this.sample(`ui.${key}`, { bus: "ui", volume: key === "tick" ? 0.5 : 0.8 });
  }

  play(kind: ProceduralSound, intensity = 1, pos?: Vec3Like, step = 0) {
    if (!this.ready) return;
    const ctx = this.ctx!;
    const out = this.spatial(pos);
    // Recorded layers on top of the synthesis for the physical sounds.
    const layer = (k: string, n: number, vol: number, rate = 1) =>
      this.sample(`impact.${k}.${Math.floor(Math.random() * n)}`, { pos, volume: vol, rate: rate * (0.92 + Math.random() * 0.16) });
    switch (kind) {
      case "bounce":
        layer("bounce", 5, Math.min(1, 0.35 + intensity * 0.6), 0.85);
        return synth.ballBounce(ctx, out, intensity * 0.7);
      case "catch":
        return synth.ballCatch(ctx, out, intensity);
      case "throw":
        return synth.throwWhoosh(ctx, out, intensity);
      case "post":
        layer("post", 5, Math.min(1, 0.5 + intensity * 0.5));
        return synth.postHit(ctx, out, intensity * 0.8);
      case "net":
        return synth.netRustle(ctx, out, intensity);
      case "chime":
        return synth.chime(ctx, this.ui, step);
      case "impact":
        return synth.impactLow(ctx, this.ui, intensity);
      case "squeak":
        if (Math.random() < 0.5) return layer("squeak", 2, 0.25 + intensity * 0.35, 1.3);
        return synth.squeak(ctx, out, intensity);
    }
  }

  whistle(pattern: "short" | "long" | "double" | "final") {
    if (!this.ready) return;
    synth.whistle(this.ctx!, this.sfx, pattern);
  }

  footstep(pos?: Vec3Like, volume = 0.5) {
    let i = Math.floor(Math.random() * 9);
    if (i === this.lastStep) i = (i + 1) % 9;
    this.lastStep = i;
    this.sample(`step.wood.${i}`, { pos, volume, rate: 0.92 + Math.random() * 0.16 });
  }

  applause(volume = 0.8) {
    this.sample("crowd.applause", { volume });
  }

  // ------------------------------------------------------------------ loops
  setMusic(on: boolean) {
    this.wantMusic = on;
    this.applyWants();
  }

  setAmbience(on: boolean) {
    this.wantAmbience = on;
    this.applyWants();
  }

  private applyWants() {
    if (!this.ctx) return;
    if (this.wantMusic && !this.stopMusic) this.stopMusic = synth.startMenuMusic(this.ctx, this.music);
    if (!this.wantMusic && this.stopMusic) {
      this.stopMusic();
      this.stopMusic = null;
    }
    if (this.wantAmbience && !this.stopRoom) {
      const stopTone = synth.startRoomTone(this.ctx, this.ambience);
      const stopBed = this.loopSample("crowd.bed", this.ambience, 0.22);
      this.stopRoom = () => {
        stopTone();
        stopBed();
      };
    }
    if (!this.wantAmbience && this.stopRoom) {
      this.stopRoom();
      this.stopRoom = null;
    }
  }

  /** Loops a sample on a bus (waits for it to load). Returns a stop function. */
  private loopSample(key: string, bus: AudioNode, volume: number) {
    let src: AudioBufferSourceNode | null = null;
    let stopped = false;
    const start = () => {
      if (stopped || !this.ctx) return;
      const buf = this.buffers.get(key);
      if (!buf) return;
      const g = this.ctx.createGain();
      g.gain.value = 0;
      g.gain.setTargetAtTime(volume, this.ctx.currentTime, 1.5);
      src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(g).connect(bus);
      src.start();
    };
    if (this.buffers.has(key)) start();
    else void this.loading?.then(start);
    return () => {
      stopped = true;
      try {
        src?.stop();
      } catch {
        /* already stopped */
      }
    };
  }

  /** Muffle everything briefly (pause menu). */
  setDucked(ducked: boolean) {
    if (!this.ctx) return;
    const s = getSettings();
    this.sfx.gain.setTargetAtTime(ducked ? s.sfxVolume * 0.15 : s.sfxVolume, this.ctx.currentTime, 0.1);
    this.ambience.gain.setTargetAtTime(ducked ? s.ambienceVolume * 0.3 : s.ambienceVolume, this.ctx.currentTime, 0.1);
  }

  dispose() {
    this.unsub?.();
  }
}

export const AudioManager = new AudioManagerImpl();
