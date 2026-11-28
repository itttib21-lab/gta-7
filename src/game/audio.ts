import { RADIO_STATIONS } from './constants';
import { WeaponId } from './types';

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private vehicleBusGain: GainNode | null = null;

  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;

  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;

  private screechGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private masterVolume = 0.8;
  private sfxVolume = 0.85;
  private musicVolume = 0.6;
  private engineVolume = 0.75;
  private radioStation = 1; // 0 = off, 1..3 = stations
  private inVehicle = false;
  private radioStep = 0;
  private radioAcc = 0;
  private sirenPhase = 0;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
      this.masterGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.masterGain);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicVolume * 0.48;
      this.musicGain.connect(this.masterGain);

      this.vehicleBusGain = this.ctx.createGain();
      this.vehicleBusGain.gain.value = this.engineVolume;
      this.vehicleBusGain.connect(this.masterGain);

      this.noiseBuffer = this.createNoiseBuffer();
      this.setupContinuousLoops();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private createNoiseBuffer(): AudioBuffer {
    const ctx = this.ctx!;
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private setupContinuousLoops(): void {
    if (!this.ctx || !this.vehicleBusGain || !this.noiseBuffer) return;

    // Engine synth
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 260;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;

    this.engineSubOsc = this.ctx.createOscillator();
    this.engineSubOsc.type = 'triangle';
    this.engineSubOsc.frequency.value = 28;

    this.engineOsc.connect(this.engineFilter);
    this.engineSubOsc.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.vehicleBusGain);

    this.engineOsc.start();
    this.engineSubOsc.start();

    // Police siren
    this.sirenOsc = this.ctx.createOscillator();
    this.sirenOsc.type = 'triangle';
    this.sirenOsc.frequency.value = 650;
    this.sirenGain = this.ctx.createGain();
    this.sirenGain.gain.value = 0;
    this.sirenOsc.connect(this.sirenGain);
    this.sirenGain.connect(this.vehicleBusGain);
    this.sirenOsc.start();

    // Tire screech noise loop
    const screechSrc = this.ctx.createBufferSource();
    screechSrc.buffer = this.noiseBuffer;
    screechSrc.loop = true;
    const screechFilter = this.ctx.createBiquadFilter();
    screechFilter.type = 'bandpass';
    screechFilter.frequency.value = 1700;
    screechFilter.Q.value = 5.5;
    this.screechGain = this.ctx.createGain();
    this.screechGain.gain.value = 0;
    screechSrc.connect(screechFilter);
    screechFilter.connect(this.screechGain);
    this.screechGain.connect(this.vehicleBusGain);
    screechSrc.start();
  }

  public applyAudioSettings(opts: {
    masterVolume: number;
    sfxVolume: number;
    musicVolume: number;
    engineVolume: number;
    muted: boolean;
  }): void {
    this.masterVolume = Math.max(0, Math.min(1, opts.masterVolume / 100));
    this.sfxVolume = Math.max(0, Math.min(1, opts.sfxVolume / 100));
    this.musicVolume = Math.max(0, Math.min(1, opts.musicVolume / 100));
    this.engineVolume = Math.max(0, Math.min(1, opts.engineVolume / 100));
    this.muted = opts.muted;

    if (this.ctx) {
      const now = this.ctx.currentTime;
      if (this.masterGain) {
        this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVolume, now, 0.03);
      }
      if (this.sfxGain) {
        this.sfxGain.gain.setTargetAtTime(this.sfxVolume, now, 0.03);
      }
      if (this.musicGain) {
        this.musicGain.gain.setTargetAtTime(this.musicVolume * 0.48, now, 0.03);
      }
      if (this.vehicleBusGain) {
        this.vehicleBusGain.gain.setTargetAtTime(this.engineVolume, now, 0.03);
      }
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.masterVolume, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setVolume(v: number): void {
    this.masterVolume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.04);
    }
  }

  public getVolume(): number {
    return this.masterVolume;
  }

  public cycleRadio(): (typeof RADIO_STATIONS)[number] {
    this.radioStation = (this.radioStation + 1) % RADIO_STATIONS.length;
    this.radioStep = 0;
    this.playUiClick();
    return RADIO_STATIONS[this.radioStation];
  }

  public setRadioStation(index: number): (typeof RADIO_STATIONS)[number] {
    this.radioStation = Math.max(0, Math.min(RADIO_STATIONS.length - 1, Math.floor(index)));
    this.radioStep = 0;
    this.playUiClick();
    return RADIO_STATIONS[this.radioStation];
  }

  public getRadioStationIndex(): number {
    return this.radioStation;
  }

  public getRadioStation(): (typeof RADIO_STATIONS)[number] {
    return RADIO_STATIONS[this.radioStation];
  }

  public playTestSound(channel: 'sfx' | 'music' | 'engine' = 'sfx'): void {
    this.unlock();
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (channel === 'music' && this.musicGain) {
      // Short synthwave preview chord through musicGain!
      [220, 277.18, 329.63, 440].forEach((freq, i) => {
        const osc = this.ctx!.createOscillator();
        const g = this.ctx!.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.055);
        g.gain.setValueAtTime(0.24, now + i * 0.055);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.055 + 0.28);
        osc.connect(g);
        g.connect(this.musicGain!);
        osc.start(now + i * 0.055);
        osc.stop(now + i * 0.055 + 0.3);
      });
    } else if (channel === 'engine' && this.vehicleBusGain) {
      // Short engine rev preview through vehicleBusGain!
      const osc = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(75, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.16);
      osc.frequency.exponentialRampToValueAtTime(85, now + 0.36);
      lp.type = 'lowpass';
      lp.frequency.value = 520;
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.vehicleBusGain);
      osc.start(now);
      osc.stop(now + 0.4);
    } else {
      // Crisp metallic chime + latch through sfxGain!
      this.playToneSequence([523.25, 659.25, 783.99], 0.065, 'triangle', 0.16);
    }
  }

  public update(
    dt: number,
    inVehicle: boolean,
    speedRatio: number,
    drifting: boolean,
    nitro: boolean,
    policeProximity: number, // 0..1
    paused: boolean
  ): void {
    this.inVehicle = inVehicle;
    if (!this.ctx || !this.engineGain || !this.engineOsc || !this.engineSubOsc || !this.engineFilter || !this.sirenGain || !this.sirenOsc || !this.screechGain) {
      return;
    }
    const now = this.ctx.currentTime;

    if (paused) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.05);
      this.sirenGain.gain.setTargetAtTime(0, now, 0.05);
      this.screechGain.gain.setTargetAtTime(0, now, 0.05);
      return;
    }

    // Engine update
    if (inVehicle) {
      const clamped = Math.min(1.3, Math.abs(speedRatio));
      const baseFreq = 46 + clamped * 115 + (nitro ? 32 : 0);
      this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.05);
      this.engineSubOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.05);
      this.engineFilter.frequency.setTargetAtTime(220 + clamped * 680 + (nitro ? 400 : 0), now, 0.05);
      this.engineGain.gain.setTargetAtTime(0.08 + clamped * 0.075, now, 0.06);
    } else {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
    }

    // Tire screech
    const screechVol = inVehicle && drifting && Math.abs(speedRatio) > 0.22 ? 0.09 : 0;
    this.screechGain.gain.setTargetAtTime(screechVol, now, 0.05);

    // Police siren
    if (policeProximity > 0.02) {
      this.sirenPhase += dt * 2.7;
      const wail = 620 + Math.sin(this.sirenPhase * Math.PI) * 260;
      this.sirenOsc.frequency.setTargetAtTime(wail, now, 0.04);
      this.sirenGain.gain.setTargetAtTime(Math.min(0.09, policeProximity * 0.085), now, 0.08);
    } else {
      this.sirenGain.gain.setTargetAtTime(0, now, 0.12);
    }

    // Procedural Radio sequencer (plays inside car!)
    if (inVehicle && this.radioStation > 0 && !this.muted) {
      const station = RADIO_STATIONS[this.radioStation];
      const stepDuration = 60 / station.bpm / 4; // 16th notes
      this.radioAcc += dt;
      if (this.radioAcc >= stepDuration) {
        this.radioAcc -= stepDuration;
        this.playRadioStep(this.radioStation, this.radioStep);
        this.radioStep = (this.radioStep + 1) % 32;
      }
    }
  }

  private playRadioStep(station: number, step: number): void {
    if (!this.ctx || !this.musicGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Kick drum on beat
    const kickSteps = station === 3 ? [0, 3, 6, 8, 11, 14] : [0, 4, 8, 12];
    if (kickSteps.includes(step % 16)) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.frequency.setValueAtTime(130, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.11);
      g.gain.setValueAtTime(0.32, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.15);
    }

    // Snare / clap on 4 and 12
    if (step % 16 === 4 || step % 16 === 12) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'highpass';
      filt.frequency.value = 1100;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      src.connect(filt);
      filt.connect(g);
      g.connect(this.musicGain);
      src.start(now);
      src.stop(now + 0.11);
    }

    // Bassline + lead synth unique per station
    if (station === 1) {
      // Synthwave Outrun (A minor -> F -> C -> G)
      const bassRoot = step < 8 ? 55 : step < 16 ? 43.65 : step < 24 ? 65.41 : 49.0;
      if (step % 2 === 0) {
        this.synthNote(bassRoot, 'sawtooth', 0.12, 0.15, 380);
      }
      const arp = [220, 261.63, 329.63, 392, 329.63, 261.63, 440, 329.63];
      if (step % 2 === 1) {
        this.synthNote(arp[step % arp.length], 'triangle', 0.08, 0.12, 1800);
      }
    } else if (station === 2) {
      // Cyber Funk (D minor groove)
      const funkBass = [73.42, 0, 73.42, 87.31, 0, 98.0, 110.0, 87.31];
      const note = funkBass[step % 8];
      if (note > 0) {
        this.synthNote(note, 'square', 0.1, 0.11, 650);
      }
      const lead = [293.66, 0, 349.23, 440, 0, 523.25, 440, 392];
      if (lead[step % 8] > 0 && step % 4 !== 0) {
        this.synthNote(lead[step % 8], 'sawtooth', 0.055, 0.1, 2200);
      }
    } else if (station === 3) {
      // Dark Bass / Phonk (F minor)
      const phonkBass = [43.65, 43.65, 0, 43.65, 51.91, 0, 58.27, 49.0];
      const bn = phonkBass[step % 8];
      if (bn > 0) {
        this.synthNote(bn, 'sawtooth', 0.15, 0.14, 290);
      }
      // Cowbell-like dark melody
      const cow = [523.25, 0, 622.25, 523.25, 0, 466.16, 523.25, 0];
      const cn = cow[step % 8];
      if (cn > 0) {
        this.synthNote(cn, 'square', 0.05, 0.08, 1500);
      }
    }
  }

  private synthNote(freq: number, type: OscillatorType, vol: number, dur: number, cutoff: number): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  public playWeaponSound(weapon: WeaponId, distanceScale = 1): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.05, Math.min(1, distanceScale));

    if (weapon === 'fists') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.09);
      g.gain.setValueAtTime(0.28 * vol, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.11);
      return;
    }

    if (weapon === 'grenade') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.14);
      g.gain.setValueAtTime(0.14 * vol, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.16);
      return;
    }

    // Gunfire noise burst + punchy body tone
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = weapon === 'pistol' ? 1200 : weapon === 'smg' ? 1600 : 900;
    filter.Q.value = 0.9;

    const g = this.ctx.createGain();
    const dur = weapon === 'rifle' ? 0.14 : weapon === 'pistol' ? 0.11 : 0.075;
    g.gain.setValueAtTime((weapon === 'rifle' ? 0.42 : 0.32) * vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + dur + 0.01);

    const thump = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thump.frequency.setValueAtTime(weapon === 'rifle' ? 180 : 220, now);
    thump.frequency.exponentialRampToValueAtTime(45, now + 0.07);
    tg.gain.setValueAtTime(0.26 * vol, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    thump.connect(tg);
    tg.connect(this.sfxGain);
    thump.start(now);
    thump.stop(now + 0.085);
  }

  public playExplosion(distanceScale = 1): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.12, Math.min(1, distanceScale));

    // Sub-bass shockwave
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(110, now);
    sub.frequency.exponentialRampToValueAtTime(22, now + 0.65);
    sg.gain.setValueAtTime(0.65 * vol, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    sub.connect(sg);
    sg.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + 0.75);

    // Filtered debris roar
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, now);
    lp.frequency.exponentialRampToValueAtTime(140, now + 0.8);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.55 * vol, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
    src.connect(lp);
    lp.connect(ng);
    ng.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.9);
  }

  public playCrash(intensity = 0.5): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.1, Math.min(0.6, intensity * 0.5));
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'lowpass';
    bp.frequency.value = 500;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.2);
  }

  public playPickup(): void {
    this.playToneSequence([587.33, 880], 0.08, 'triangle', 0.2);
  }

  public playCheckpoint(): void {
    this.playToneSequence([523.25, 659.25, 1046.5], 0.07, 'triangle', 0.2);
  }

  public playPhoneRing(): void {
    this.playToneSequence([784, 987.77, 784, 987.77], 0.09, 'sine', 0.16);
  }

  public playUiClick(): void {
    this.playToneSequence([660], 0.04, 'sine', 0.1);
  }

  public playMissionComplete(): void {
    this.playToneSequence([392, 493.88, 587.33, 783.99, 987.77], 0.13, 'sawtooth', 0.18);
  }

  public playWasted(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 1.2);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 340;
    g.gain.setValueAtTime(0.35, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.3);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 1.35);
  }

  public playPayNSpray(): void {
    this.playToneSequence([440, 554.37, 659.25, 880], 0.1, 'triangle', 0.22);
  }

  public playDoorChime(): void {
    this.playToneSequence([523.25, 783.99], 0.08, 'sine', 0.16);
  }

  public playCarHorn(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    for (const freq of [392, 493.88]) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1100;
      g.gain.setValueAtTime(0.14, now);
      g.gain.setValueAtTime(0.14, now + 0.24);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.35);
    }
  }

  public playClubPulse(step: number): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const bassNotes = [55, 55, 65.41, 73.42, 55, 55, 82.41, 73.42];
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(bassNotes[step % bassNotes.length], now);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playPoliceRadioBeep(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    // Authentic short police walkie-talkie squelch + crisp double chirp
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2400;
    bp.Q.value = 2.2;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.08, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.1);

    this.playToneSequence([1320, 1760], 0.045, 'square', 0.08);
  }

  public playBusted(): void {
    this.playToneSequence([330, 277.18, 220, 164.81], 0.16, 'sawtooth', 0.16);
  }

  public playCarDoor(open: boolean): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    // Mechanical latch click + metallic thump
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = open ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(open ? 320 : 125, now);
    osc.frequency.exponentialRampToValueAtTime(open ? 120 : 38, now + (open ? 0.08 : 0.14));
    g.gain.setValueAtTime(open ? 0.22 : 0.42, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (open ? 0.09 : 0.16));
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.17);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = open ? 'bandpass' : 'lowpass';
    lp.frequency.value = open ? 1400 : 420;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(open ? 0.14 : 0.26, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + (open ? 0.07 : 0.13));
    src.connect(lp);
    lp.connect(ng);
    ng.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.14);
  }

  public playDodgeRoll(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(750, now);
    bp.frequency.exponentialRampToValueAtTime(260, now + 0.26);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.24, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.3);
  }

  public playReload(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    // Mag-out click -> mag-in snap -> slide rack!
    this.playToneSequence([980, 620, 1450], 0.24, 'square', 0.09);
  }

  private playToneSequence(freqs: number[], stepDur: number, type: OscillatorType, vol: number): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    freqs.forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f, now + idx * stepDur);
      g.gain.setValueAtTime(vol, now + idx * stepDur);
      g.gain.exponentialRampToValueAtTime(0.001, now + (idx + 1) * stepDur + 0.08);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(now + idx * stepDur);
      osc.stop(now + (idx + 1) * stepDur + 0.09);
    });
  }
}
