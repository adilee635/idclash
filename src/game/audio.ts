import * as THREE from 'three';
import { WeaponClass } from './types';

class TacticalAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambientSource: AudioBufferSourceNode | null = null;
  private ambientGain: GainNode | null = null;
  private musicInterval: number | null = null;
  private masterVol = 0.75;
  private sfxVol = 0.85;
  private musicVol = 0.35;
  private listenerPos = new THREE.Vector3();
  private listenerYaw = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.masterGain.gain.value = this.masterVol;
      this.sfxGain.gain.value = this.sfxVol;
      this.musicGain.gain.value = this.musicVol;
      this.sfxGain.connect(this.masterGain);
      this.musicGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx, 1.5);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  public setVolumes(master: number, sfx: number, music: number) {
    this.masterVol = master;
    this.sfxVol = sfx;
    this.musicVol = music;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(master, this.ctx.currentTime, 0.03);
    }
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.03);
    }
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(music, this.ctx.currentTime, 0.03);
    }
  }

  public updateListener(pos: THREE.Vector3, yaw: number) {
    this.listenerPos.copy(pos);
    this.listenerYaw = yaw;
  }

  private createPositionalNode(ctx: AudioContext, worldPos?: THREE.Vector3): AudioNode {
    if (!worldPos || !this.sfxGain) return this.sfxGain!;
    const dx = worldPos.x - this.listenerPos.x;
    const dy = worldPos.y - this.listenerPos.y;
    const dz = worldPos.z - this.listenerPos.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const attenuation = Math.max(0.04, 1 - dist / 95);

    const distGain = ctx.createGain();
    distGain.gain.value = attenuation * attenuation;

    // Project onto listener's right vector for stereo panning
    const rightX = Math.cos(this.listenerYaw);
    const rightZ = -Math.sin(this.listenerYaw);
    const panVal = dist > 0.5 ? THREE.MathUtils.clamp((dx * rightX + dz * rightZ) / Math.max(4, dist), -1, 1) : 0;

    if (ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = panVal;
      distGain.connect(panner);
      panner.connect(this.sfxGain);
    } else {
      distGain.connect(this.sfxGain);
    }
    return distGain;
  }

  public playUiClick() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.045);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playGunshot(weaponClass: WeaponClass, suppressed = false, worldPos?: THREE.Vector3) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer || !this.sfxGain) return;
    const now = ctx.currentTime;
    const target = this.createPositionalNode(ctx, worldPos);

    // 1. Noise burst (gunpowder crack)
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const dur =
      weaponClass === 'sniper' ? 0.34 : weaponClass === 'shotgun' ? 0.28 : weaponClass === 'smg' ? 0.11 : 0.16;
    filter.frequency.setValueAtTime(
      suppressed ? 900 : weaponClass === 'sniper' ? 1400 : weaponClass === 'shotgun' ? 950 : 1850,
      now,
    );
    filter.frequency.exponentialRampToValueAtTime(220, now + dur);
    filter.Q.value = suppressed ? 1.8 : 0.9;

    const noiseGain = ctx.createGain();
    const peak = suppressed ? 0.24 : weaponClass === 'sniper' ? 0.72 : weaponClass === 'shotgun' ? 0.68 : 0.45;
    noiseGain.gain.setValueAtTime(peak, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(target);
    noise.start(now);
    noise.stop(now + dur + 0.02);

    // 2. Low-end body thump
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = weaponClass === 'sniper' ? 'sawtooth' : 'sine';
    const startFreq = weaponClass === 'sniper' ? 170 : weaponClass === 'shotgun' ? 135 : 195;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.09);
    oscGain.gain.setValueAtTime(suppressed ? 0.18 : 0.45, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(oscGain);
    oscGain.connect(target);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playReload() {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    const clickAt = (offset: number, freq: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now + offset);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.4, now + offset + 0.04);
      gain.gain.setValueAtTime(0.14, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.045);
      osc.connect(gain);
      gain.connect(this.sfxGain!);
      osc.start(now + offset);
      osc.stop(now + offset + 0.05);
    };

    clickAt(0.05, 520); // Mag release
    clickAt(0.55, 420); // Mag insert
    clickAt(0.95, 760); // Bolt rack
  }

  public playFootstep(sprinting: boolean) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer || !this.sfxGain) return;
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(sprinting ? 480 : 320, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(sprinting ? 0.14 : 0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 0.08);
  }

  public playHitmarker(isHeadshot: boolean) {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isHeadshot ? 1750 : 1050, now);
    osc.frequency.exponentialRampToValueAtTime(isHeadshot ? 1200 : 620, now + 0.055);
    gain.gain.setValueAtTime(isHeadshot ? 0.28 : 0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playExplosion(worldPos?: THREE.Vector3) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer || !this.sfxGain) return;
    const now = ctx.currentTime;
    const target = this.createPositionalNode(ctx, worldPos);

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(85, now + 0.9);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.95, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.1);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(target);
    noise.start(now);
    noise.stop(now + 1.15);

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(95, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.45);
    subGain.gain.setValueAtTime(0.85, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    sub.connect(subGain);
    subGain.connect(target);
    sub.start(now);
    sub.stop(now + 0.52);
  }

  public startAmbience(weather: 'clear' | 'rain' | 'fog' | 'snow') {
    this.stopAmbience();
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer || !this.sfxGain) return;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = weather === 'rain' ? 'bandpass' : 'lowpass';
    filter.frequency.value = weather === 'rain' ? 1400 : 280;

    const gain = ctx.createGain();
    gain.gain.value = weather === 'rain' ? 0.08 : 0.025;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start();

    this.ambientSource = src;
    this.ambientGain = gain;
  }

  public stopAmbience() {
    if (this.ambientSource) {
      try {
        this.ambientSource.stop();
        this.ambientSource.disconnect();
      } catch {
        // ignore already stopped
      }
      this.ambientSource = null;
    }
    if (this.ambientGain) {
      this.ambientGain.disconnect();
      this.ambientGain = null;
    }
  }

  public startMusic() {
    if (this.musicInterval !== null) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain) return;

    const scale = [110, 130.81, 146.83, 164.81, 196, 220];
    let step = 0;

    const playNote = () => {
      if (!this.ctx || !this.musicGain || this.musicVol <= 0.01) return;
      const now = this.ctx.currentTime;
      const freq = scale[(step * 3 + (step % 2)) % scale.length] * (step % 4 === 0 ? 0.5 : 1);
      step++;

      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.09, now + 0.15);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.3);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 1.35);
    };

    playNote();
    this.musicInterval = window.setInterval(playNote, 1400);
  }

  public stopMusic() {
    if (this.musicInterval !== null) {
      clearInterval(this.musicInterval);
      this.musicInterval = null;
    }
  }
}

export const audioEngine = new TacticalAudioEngine();
