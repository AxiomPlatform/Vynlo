import type { PomodoroPhase } from './studyGroupTypes';

export type AmbientChannelId = 'rain' | 'brown' | 'ocean' | 'wind' | 'library';

export const AMBIENT_CHANNELS: {
  id: AmbientChannelId;
  label: string;
  hint: string;
}[] = [
  { id: 'rain', label: 'Soft Rain', hint: 'Filtered pink noise patter' },
  { id: 'brown', label: 'Brown Noise', hint: 'Warm deep focus rumble' },
  { id: 'ocean', label: 'Ocean Waves', hint: 'Slow tidal surf swell' },
  { id: 'wind', label: 'Gentle Wind', hint: 'Airy shifting breeze' },
  { id: 'library', label: 'Library Static', hint: 'Quiet room tone' },
];

type ChannelGraph = {
  source: AudioBufferSourceNode;
  gain: GainNode;
  lfo?: OscillatorNode;
  lfoGain?: GainNode;
  filter?: BiquadFilterNode;
};

/**
 * 100% procedural Web Audio API ambient soundscape engine.
 * Zero external audio URLs; lazily unlocks AudioContext on first user interaction.
 */
export class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private channels = new Map<AmbientChannelId, ChannelGraph>();
  private volumes: Record<AmbientChannelId, number> = {
    rain: 0,
    brown: 0,
    ocean: 0,
    wind: 0,
    library: 0,
  };
  private muted = false;
  private disposed = false;

  private ensureContext(): AudioContext | null {
    if (this.disposed || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.7;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createNoiseBuffer(
    ctx: AudioContext,
    kind: 'white' | 'pink' | 'brown',
    seconds = 4,
  ): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      if (kind === 'white') {
        for (let i = 0; i < length; i++) {
          data[i] = Math.random() * 2 - 1;
        }
      } else if (kind === 'pink') {
        let b0 = 0,
          b1 = 0,
          b2 = 0,
          b3 = 0,
          b4 = 0,
          b5 = 0,
          b6 = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.969 * b2 + white * 0.153852;
          b3 = 0.8665 * b3 + white * 0.3104856;
          b4 = 0.55 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.016898;
          data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
          b6 = white * 0.115926;
        }
      } else {
        let lastOut = 0;
        for (let i = 0; i < length; i++) {
          const white = Math.random() * 2 - 1;
          data[i] = (lastOut + 0.02 * white) / 1.02;
          lastOut = data[i];
          data[i] *= 2.4;
        }
      }
      // Short crossfade at loop seam to prevent clicks
      const fade = Math.min(2048, Math.floor(length / 10));
      for (let i = 0; i < fade; i++) {
        const t = i / fade;
        data[i] = data[i] * t + data[length - fade + i] * (1 - t);
      }
    }

    return buffer;
  }

  private startChannel(id: AmbientChannelId): ChannelGraph | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return null;
    const existing = this.channels.get(id);
    if (existing) return existing;

    const source = ctx.createBufferSource();
    source.loop = true;

    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(this.masterGain);

    let lfo: OscillatorNode | undefined;
    let lfoGain: GainNode | undefined;
    let filter: BiquadFilterNode | undefined;

    switch (id) {
      case 'rain': {
        source.buffer = this.createNoiseBuffer(ctx, 'pink', 5);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1400;
        bp.Q.value = 0.55;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 280;
        source.connect(hp);
        hp.connect(bp);
        bp.connect(gain);
        filter = bp;
        break;
      }
      case 'brown': {
        source.buffer = this.createNoiseBuffer(ctx, 'brown', 6);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 340;
        lp.Q.value = 0.7;
        source.connect(lp);
        lp.connect(gain);
        filter = lp;
        break;
      }
      case 'ocean': {
        source.buffer = this.createNoiseBuffer(ctx, 'brown', 6);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 480;
        lp.Q.value = 0.6;
        lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = 0.11; // ~9s wave cycle
        lfoGain = ctx.createGain();
        lfoGain.gain.value = 260;
        lfo.connect(lfoGain);
        lfoGain.connect(lp.frequency);
        lfo.start();
        source.connect(lp);
        lp.connect(gain);
        filter = lp;
        break;
      }
      case 'wind': {
        source.buffer = this.createNoiseBuffer(ctx, 'pink', 6);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 520;
        bp.Q.value = 2.2;
        lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = 0.08;
        lfoGain = ctx.createGain();
        lfoGain.gain.value = 220;
        lfo.connect(lfoGain);
        lfoGain.connect(bp.frequency);
        lfo.start();
        source.connect(bp);
        bp.connect(gain);
        filter = bp;
        break;
      }
      case 'library': {
        source.buffer = this.createNoiseBuffer(ctx, 'pink', 5);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 900;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 120;
        source.connect(hp);
        hp.connect(lp);
        lp.connect(gain);
        filter = lp;
        break;
      }
    }

    source.start();
    const graph: ChannelGraph = { source, gain, lfo, lfoGain, filter };
    this.channels.set(id, graph);
    return graph;
  }

  private stopChannel(id: AmbientChannelId) {
    const graph = this.channels.get(id);
    if (!graph) return;
    try {
      graph.source.stop();
      graph.source.disconnect();
    } catch {
      // already stopped
    }
    if (graph.lfo) {
      try {
        graph.lfo.stop();
        graph.lfo.disconnect();
      } catch {
        // already stopped
      }
    }
    graph.gain.disconnect();
    this.channels.delete(id);
  }

  public setChannelVolume(id: AmbientChannelId, volume: number) {
    const clamped = Math.max(0, Math.min(1, volume));
    this.volumes[id] = clamped;

    if (clamped <= 0.005) {
      const existing = this.channels.get(id);
      if (existing && this.ctx) {
        existing.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
        setTimeout(() => {
          if (this.volumes[id] <= 0.005) {
            this.stopChannel(id);
          }
        }, 320);
      }
      return;
    }

    const graph = this.startChannel(id);
    if (!graph || !this.ctx) return;
    // Scale curves softly so comfortable listening sits around 50%
    const gainScale = id === 'library' ? 0.22 : id === 'brown' ? 0.34 : 0.42;
    graph.gain.gain.setTargetAtTime(clamped * clamped * gainScale, this.ctx.currentTime, 0.09);
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.7, this.ctx.currentTime, 0.06);
    }
  }

  public getActiveCount(): number {
    return Object.values(this.volumes).filter((v) => v > 0.01).length;
  }

  public playPomodoroChime(nextPhase: PomodoroPhase) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes =
      nextPhase === 'focus'
        ? [523.25, 659.25, 783.99] // C5-E5-G5 bright start
        : [659.25, 587.33, 440.0]; // E5-D5-A4 gentle rest

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);
      env.gain.setValueAtTime(0.0001, now + idx * 0.16);
      env.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.16 + 0.03);
      env.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.16 + 0.75);
      osc.connect(env);
      env.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.8);
    });
  }

  public dispose() {
    this.disposed = true;
    for (const id of Array.from(this.channels.keys())) {
      this.stopChannel(id);
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
    }
  }
}
