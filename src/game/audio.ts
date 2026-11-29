import { RADIO_STATIONS } from './constants';
import { WeaponId } from './types';

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterCompressor: DynamicsCompressorNode | null = null;
  private earComfortEQ: BiquadFilterNode | null = null;
  private masterLowpass: BiquadFilterNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private vehicleBusGain: GainNode | null = null;

  // Warm multi-layer 5-gear engine synth (zero harsh sawtooth buzz!)
  private engineOsc: OscillatorNode | null = null;
  private engineWarmOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineRumbleGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;

  // Smooth warm low-passed siren
  private sirenOsc: OscillatorNode | null = null;
  private sirenSubOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;

  // Smooth rubber tire drift (pink noise, warm mid-low band)
  private screechGain: GainNode | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private brownNoiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private masterVolume = 0.78;
  private sfxVolume = 0.8;
  private musicVolume = 0.58;
  private engineVolume = 0.72;
  private radioStation = 1; // 0 = off, 1..3 = stations
  private inVehicle = false;
  private radioStep = 0;
  private radioAcc = 0;
  private sirenPhase = 0;
  private lastWeaponSoundTime = 0;
  private lastTrafficHornTime = 0;

  // Multi-Character Russian Voice Acting System (Web Speech API + Formant Fallback + Music Ducking)
  private cachedRuVoices: SpeechSynthesisVoice[] = [];
  private cachedMaleRuVoices: SpeechSynthesisVoice[] = [];
  private cachedFemaleRuVoices: SpeechSynthesisVoice[] = [];
  private voiceSpeaking = false;
  private voiceToken = 0;
  private voiceDuckRestoreTimer: number | null = null;
  private activeUtterance: SpeechSynthesisUtterance | null = null;

  public unlock(): void {
    this.initVoiceCasting();
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      // === STUDIO EAR-COMFORT MASTER CHAIN (prevents ear fatigue & harsh peaks!) ===
      // 1. Gentle -5.5 dB dip at 2650 Hz (ear canal pain resonance zone)
      this.earComfortEQ = this.ctx.createBiquadFilter();
      this.earComfortEQ.type = 'peaking';
      this.earComfortEQ.frequency.value = 2650;
      this.earComfortEQ.Q.value = 1.0;
      this.earComfortEQ.gain.value = -5.5;

      // 2. Smooth analog warmth roll-off above 5400 Hz (removes all harsh digital fizz)
      this.masterLowpass = this.ctx.createBiquadFilter();
      this.masterLowpass.type = 'lowpass';
      this.masterLowpass.frequency.value = 5400;
      this.masterLowpass.Q.value = 0.55;

      // 3. Soft-knee DynamicsCompressorNode limiter (zero clipping or sudden ear blasts!)
      this.masterCompressor = this.ctx.createDynamicsCompressor();
      this.masterCompressor.threshold.value = -16;
      this.masterCompressor.knee.value = 22;
      this.masterCompressor.ratio.value = 6;
      this.masterCompressor.attack.value = 0.008;
      this.masterCompressor.release.value = 0.18;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;

      this.earComfortEQ.connect(this.masterLowpass);
      this.masterLowpass.connect(this.masterCompressor);
      this.masterCompressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.earComfortEQ);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicVolume * 0.44;
      this.musicGain.connect(this.earComfortEQ);

      this.vehicleBusGain = this.ctx.createGain();
      this.vehicleBusGain.gain.value = this.engineVolume;
      this.vehicleBusGain.connect(this.earComfortEQ);

      this.pinkNoiseBuffer = this.createPinkNoiseBuffer();
      this.brownNoiseBuffer = this.createBrownNoiseBuffer();
      this.setupContinuousLoops();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  /** Warm Paul Kellet Pink Noise (-3 dB/octave — natural acoustic air/impact texture) */
  private createPinkNoiseBuffer(): AudioBuffer {
    const ctx = this.ctx!;
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      data[i] = Math.max(-1, Math.min(1, pink * 0.11));
    }
    return buffer;
  }

  /** Deep Velvet Brown Noise (-6 dB/octave — rich engine exhaust, thunder & explosion body) */
  private createBrownNoiseBuffer(): AudioBuffer {
    const ctx = this.ctx!;
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.025 * white) / 1.025;
      data[i] = Math.max(-1, Math.min(1, last * 3.1));
    }
    return buffer;
  }

  private setupContinuousLoops(): void {
    if (!this.ctx || !this.vehicleBusGain || !this.pinkNoiseBuffer || !this.brownNoiseBuffer) return;

    // 1. Warm Multi-Layer Car Engine (detuned smooth triangles + sine sub + velvet brown exhaust)
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 210;
    this.engineFilter.Q.value = 0.7;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'triangle';
    this.engineOsc.frequency.value = 52;

    this.engineWarmOsc = this.ctx.createOscillator();
    this.engineWarmOsc.type = 'triangle';
    this.engineWarmOsc.frequency.value = 78;

    this.engineSubOsc = this.ctx.createOscillator();
    this.engineSubOsc.type = 'sine';
    this.engineSubOsc.frequency.value = 26;

    const oscMixA = this.ctx.createGain();
    oscMixA.gain.value = 0.55;
    const oscMixB = this.ctx.createGain();
    oscMixB.gain.value = 0.24;
    const oscMixSub = this.ctx.createGain();
    oscMixSub.gain.value = 0.65;

    const exhaustSrc = this.ctx.createBufferSource();
    exhaustSrc.buffer = this.brownNoiseBuffer;
    exhaustSrc.loop = true;
    const exhaustLp = this.ctx.createBiquadFilter();
    exhaustLp.type = 'lowpass';
    exhaustLp.frequency.value = 240;
    this.engineRumbleGain = this.ctx.createGain();
    this.engineRumbleGain.gain.value = 0.28;
    exhaustSrc.connect(exhaustLp);
    exhaustLp.connect(this.engineRumbleGain);
    this.engineRumbleGain.connect(this.engineFilter);

    this.engineOsc.connect(oscMixA);
    this.engineWarmOsc.connect(oscMixB);
    this.engineSubOsc.connect(oscMixSub);
    oscMixA.connect(this.engineFilter);
    oscMixB.connect(this.engineFilter);
    oscMixSub.connect(this.engineFilter);

    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.vehicleBusGain);

    this.engineOsc.start();
    this.engineWarmOsc.start();
    this.engineSubOsc.start();
    exhaustSrc.start();

    // 2. Smooth Warm Police Siren (low-passed sine + soft sub-harmonic — never piercing!)
    const sirenFilter = this.ctx.createBiquadFilter();
    sirenFilter.type = 'lowpass';
    sirenFilter.frequency.value = 680;
    sirenFilter.Q.value = 0.5;

    this.sirenOsc = this.ctx.createOscillator();
    this.sirenOsc.type = 'sine';
    this.sirenOsc.frequency.value = 470;

    this.sirenSubOsc = this.ctx.createOscillator();
    this.sirenSubOsc.type = 'triangle';
    this.sirenSubOsc.frequency.value = 235;
    const sirenSubMix = this.ctx.createGain();
    sirenSubMix.gain.value = 0.28;

    this.sirenGain = this.ctx.createGain();
    this.sirenGain.gain.value = 0;

    this.sirenOsc.connect(sirenFilter);
    this.sirenSubOsc.connect(sirenSubMix);
    sirenSubMix.connect(sirenFilter);
    sirenFilter.connect(this.sirenGain);
    this.sirenGain.connect(this.vehicleBusGain);
    this.sirenOsc.start();
    this.sirenSubOsc.start();

    // 3. Soft Natural Tire Drift Screech (pink noise @ 860 Hz, low Q — rubbery, never whistling!)
    const screechSrc = this.ctx.createBufferSource();
    screechSrc.buffer = this.pinkNoiseBuffer;
    screechSrc.loop = true;
    const screechFilter = this.ctx.createBiquadFilter();
    screechFilter.type = 'bandpass';
    screechFilter.frequency.value = 860;
    screechFilter.Q.value = 1.5;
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
        this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVolume, now, 0.04);
      }
      if (this.sfxGain) {
        this.sfxGain.gain.setTargetAtTime(this.sfxVolume, now, 0.04);
      }
      if (this.musicGain) {
        const duck = this.voiceSpeaking ? 0.42 : 1.0;
        this.musicGain.gain.setTargetAtTime(this.musicVolume * 0.44 * duck, now, 0.04);
      }
      if (this.vehicleBusGain) {
        this.vehicleBusGain.gain.setTargetAtTime(this.engineVolume, now, 0.04);
      }
    }
    if (this.muted) {
      this.stopVoice();
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.masterVolume, this.ctx.currentTime, 0.04);
    }
    if (muted) {
      this.stopVoice();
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
      [220, 277.18, 329.63, 440].forEach((freq, i) => {
        const t = now + i * 0.06;
        const osc = this.ctx!.createOscillator();
        const lp = this.ctx!.createBiquadFilter();
        const g = this.ctx!.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        lp.type = 'lowpass';
        lp.frequency.value = 1200;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.16, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.34);
        osc.connect(lp);
        lp.connect(g);
        g.connect(this.musicGain!);
        osc.start(t);
        osc.stop(t + 0.36);
      });
    } else if (channel === 'engine' && this.vehicleBusGain) {
      const osc = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(58, now);
      osc.frequency.exponentialRampToValueAtTime(128, now + 0.18);
      osc.frequency.exponentialRampToValueAtTime(64, now + 0.42);
      lp.type = 'lowpass';
      lp.frequency.value = 340;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.16, now + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.44);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.vehicleBusGain);
      osc.start(now);
      osc.stop(now + 0.46);
    } else {
      this.playToneSequence([392, 493.88, 587.33], 0.07, 'sine', 0.12);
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
    if (
      !this.ctx ||
      !this.engineGain ||
      !this.engineOsc ||
      !this.engineWarmOsc ||
      !this.engineSubOsc ||
      !this.engineRumbleGain ||
      !this.engineFilter ||
      !this.sirenGain ||
      !this.sirenOsc ||
      !this.sirenSubOsc ||
      !this.screechGain
    ) {
      return;
    }
    const now = this.ctx.currentTime;

    if (paused) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.06);
      this.sirenGain.gain.setTargetAtTime(0, now, 0.06);
      this.screechGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    // Smooth 5-gear simulated RPM curve (deep mellow purr — zero droning whine!)
    if (inVehicle) {
      const spd = Math.min(1.25, Math.abs(speedRatio));
      const gearScaled = spd * 4.2;
      const gearIdx = Math.min(4, Math.floor(gearScaled));
      const gearFrac = gearScaled - gearIdx;
      const rpm = spd < 0.04 ? 0.08 : 0.22 + gearFrac * 0.62 + gearIdx * 0.09 + (nitro ? 0.16 : 0);

      const baseFreq = 42 + rpm * 66;
      this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.065);
      this.engineWarmOsc.frequency.setTargetAtTime(baseFreq * 1.495, now, 0.065);
      this.engineSubOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.065);
      this.engineFilter.frequency.setTargetAtTime(160 + rpm * 240 + (nitro ? 90 : 0), now, 0.07);
      this.engineRumbleGain.gain.setTargetAtTime(0.22 + spd * 0.25 + (nitro ? 0.12 : 0), now, 0.08);
      this.engineGain.gain.setTargetAtTime(0.065 + spd * 0.055, now, 0.08);
    } else {
      this.engineGain.gain.setTargetAtTime(0, now, 0.1);
    }

    // Soft tire rubber slip
    const screechVol = inVehicle && drifting && Math.abs(speedRatio) > 0.24 ? 0.05 : 0;
    this.screechGain.gain.setTargetAtTime(screechVol, now, 0.07);

    // Mellow distant-style police siren (420..590 Hz warm sine)
    if (policeProximity > 0.03) {
      this.sirenPhase += dt * 1.85;
      const wail = 495 + Math.sin(this.sirenPhase * Math.PI) * 95;
      this.sirenOsc.frequency.setTargetAtTime(wail, now, 0.06);
      this.sirenSubOsc.frequency.setTargetAtTime(wail * 0.5, now, 0.06);
      this.sirenGain.gain.setTargetAtTime(Math.min(0.052, policeProximity * 0.05), now, 0.1);
    } else {
      this.sirenGain.gain.setTargetAtTime(0, now, 0.15);
    }

    // Warm lo-fi / analog procedural Radio sequencer (inside vehicle!)
    if (inVehicle && this.radioStation > 0 && !this.muted) {
      const station = RADIO_STATIONS[this.radioStation];
      const stepDuration = 60 / station.bpm / 4;
      this.radioAcc += dt;
      if (this.radioAcc >= stepDuration) {
        this.radioAcc -= stepDuration;
        this.playRadioStep(this.radioStation, this.radioStep);
        this.radioStep = (this.radioStep + 1) % 32;
      }
    }
  }

  private playRadioStep(station: number, step: number): void {
    if (!this.ctx || !this.musicGain || !this.pinkNoiseBuffer) return;
    const now = this.ctx.currentTime;

    // Warm rounded analog kick drum
    const kickSteps = station === 3 ? [0, 3, 6, 8, 11, 14] : [0, 4, 8, 12];
    if (kickSteps.includes(step % 16)) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(108, now);
      osc.frequency.exponentialRampToValueAtTime(40, now + 0.11);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.24, now + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.16);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.17);
    }

    // Soft brushed pink-noise snare (never harsh white-noise hiss!)
    if (step % 16 === 4 || step % 16 === 12) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = 920;
      filt.Q.value = 0.9;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.095, now + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.11);
      src.connect(filt);
      filt.connect(g);
      g.connect(this.musicGain);
      src.start(now);
      src.stop(now + 0.12);
    }

    // Smooth analog bass & silky synth leads (all triangle/sine + warm lowpass)
    if (station === 1) {
      // Radio Vera 104.7 — Warm Sunset Synthwave (A minor -> F -> C -> G)
      const bassRoot = step < 8 ? 55 : step < 16 ? 43.65 : step < 24 ? 65.41 : 49.0;
      if (step % 2 === 0) {
        this.synthNote(bassRoot, 'triangle', 0.12, 0.18, 280);
      }
      const arp = [220, 261.63, 329.63, 392, 329.63, 261.63, 440, 329.63];
      if (step % 2 === 1) {
        this.synthNote(arp[step % arp.length], 'sine', 0.065, 0.15, 1100);
      }
    } else if (station === 2) {
      // Morro Baile FM — Smooth Groove Funk (D minor)
      const funkBass = [73.42, 0, 73.42, 87.31, 0, 98.0, 110.0, 87.31];
      const note = funkBass[step % 8];
      if (note > 0) {
        this.synthNote(note, 'triangle', 0.11, 0.14, 340);
      }
      const lead = [293.66, 0, 349.23, 440, 0, 523.25, 440, 392];
      if (lead[step % 8] > 0 && step % 4 !== 0) {
        this.synthNote(lead[step % 8], 'sine', 0.055, 0.13, 1200);
      }
    } else if (station === 3) {
      // Noir Port 89.5 — Deep Velvet Phonk (F minor)
      const phonkBass = [43.65, 43.65, 0, 43.65, 51.91, 0, 58.27, 49.0];
      const bn = phonkBass[step % 8];
      if (bn > 0) {
        this.synthNote(bn, 'triangle', 0.14, 0.17, 240);
      }
      const bell = [392.0, 0, 466.16, 392.0, 0, 349.23, 392.0, 0];
      const cn = bell[step % 8];
      if (cn > 0) {
        this.synthNote(cn, 'triangle', 0.042, 0.11, 950);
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
    filter.Q.value = 0.6;
    const gain = this.ctx.createGain();
    // Smooth 12ms attack prevents all clicks/pops!
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  public playWeaponSound(weapon: WeaponId, distanceScale = 1): void {
    if (!this.ctx || !this.sfxGain || !this.pinkNoiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    // Soft polyphony throttle for distant overlapping gunshots (keeps mix silky & ear-safe!)
    if (distanceScale < 0.85 && now - this.lastWeaponSoundTime < 0.042) return;
    this.lastWeaponSoundTime = now;

    const vol = Math.max(0.04, Math.min(0.85, distanceScale * 0.82));

    if (weapon === 'fists') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(125, now);
      osc.frequency.exponentialRampToValueAtTime(44, now + 0.1);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.22 * vol, now + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.11);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.12);
      return;
    }

    if (weapon === 'grenade') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(410, now + 0.14);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.11 * vol, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.16);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.17);
      return;
    }

    // Cinematic punchy gunfire: warm pink-noise snap with falling lowpass + deep chest thump!
    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    const startCut = weapon === 'pistol' ? 1150 : weapon === 'smg' ? 1300 : 940;
    const endCut = weapon === 'rifle' ? 210 : 290;
    const dur = weapon === 'rifle' ? 0.15 : weapon === 'pistol' ? 0.12 : 0.085;
    lp.frequency.setValueAtTime(startCut, now);
    lp.frequency.exponentialRampToValueAtTime(endCut, now + dur);

    const g = this.ctx.createGain();
    const peak = (weapon === 'rifle' ? 0.3 : weapon === 'pistol' ? 0.25 : 0.2) * vol;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    src.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + dur + 0.02);

    const thump = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(weapon === 'rifle' ? 145 : 170, now);
    thump.frequency.exponentialRampToValueAtTime(42, now + 0.085);
    tg.gain.setValueAtTime(0.0001, now);
    tg.gain.linearRampToValueAtTime(0.22 * vol, now + 0.004);
    tg.gain.exponentialRampToValueAtTime(0.0008, now + 0.095);
    thump.connect(tg);
    tg.connect(this.sfxGain);
    thump.start(now);
    thump.stop(now + 0.1);
  }

  public playExplosion(distanceScale = 1): void {
    if (!this.ctx || !this.sfxGain || !this.brownNoiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.1, Math.min(0.85, distanceScale * 0.85));

    // Smooth cinema sub-bass rumble (soft 10ms entrance — deep feel without ear slap!)
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(88, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.7);
    sg.gain.setValueAtTime(0.0001, now);
    sg.gain.linearRampToValueAtTime(0.45 * vol, now + 0.012);
    sg.gain.exponentialRampToValueAtTime(0.0008, now + 0.78);
    sub.connect(sg);
    sg.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + 0.8);

    // Velvet brown-noise debris swell
    const src = this.ctx.createBufferSource();
    src.buffer = this.brownNoiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(460, now);
    lp.frequency.exponentialRampToValueAtTime(85, now + 0.88);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.0001, now);
    ng.gain.linearRampToValueAtTime(0.42 * vol, now + 0.015);
    ng.gain.exponentialRampToValueAtTime(0.0008, now + 0.92);
    src.connect(lp);
    lp.connect(ng);
    ng.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.95);
  }

  public playCrash(intensity = 0.5): void {
    if (!this.ctx || !this.sfxGain || !this.brownNoiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.08, Math.min(0.36, intensity * 0.34));

    // Solid muffled metal thud
    const thud = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(95, now);
    thud.frequency.exponentialRampToValueAtTime(34, now + 0.14);
    tg.gain.setValueAtTime(0.0001, now);
    tg.gain.linearRampToValueAtTime(vol * 0.85, now + 0.008);
    tg.gain.exponentialRampToValueAtTime(0.0008, now + 0.16);
    thud.connect(tg);
    tg.connect(this.sfxGain);
    thud.start(now);
    thud.stop(now + 0.17);

    const src = this.ctx.createBufferSource();
    src.buffer = this.brownNoiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 340;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.2);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.22);
  }

  public playPickup(): void {
    this.playToneSequence([440, 659.25], 0.075, 'sine', 0.12);
  }

  public playCheckpoint(): void {
    this.playToneSequence([392, 493.88, 659.25], 0.07, 'sine', 0.12);
  }

  public playPhoneRing(): void {
    this.playToneSequence([523.25, 659.25, 523.25, 659.25], 0.095, 'sine', 0.1);
  }

  public playUiClick(): void {
    this.playToneSequence([480], 0.035, 'sine', 0.075);
  }

  public playMissionComplete(): void {
    // Warm cinematic synth pad fanfare (sine + triangle, zero harsh sawtooth!)
    this.playToneSequence([293.66, 369.99, 440, 587.33, 739.99], 0.13, 'triangle', 0.13);
  }

  public playWasted(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 1.25);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 220;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.26, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 1.35);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 1.4);
  }

  public playPayNSpray(): void {
    this.playToneSequence([349.23, 440, 523.25, 698.46], 0.095, 'sine', 0.13);
  }

  public playDoorChime(): void {
    this.playToneSequence([440, 587.33], 0.085, 'sine', 0.11);
  }

  public playCarHorn(): void {
    this.playWarmDualHorn(0.11, 0.28, 293.66, 369.99);
  }

  /** Polite muted horn from smart NPC traffic drivers (rate-limited so it never spams!) */
  public playTrafficHorn(distanceScale: number): void {
    if (!this.ctx || this.muted || distanceScale < 0.08) return;
    const now = this.ctx.currentTime;
    if (now - this.lastTrafficHornTime < 1.8) return;
    this.lastTrafficHornTime = now;
    const vol = Math.min(0.065, distanceScale * 0.065);
    this.playWarmDualHorn(vol, 0.15, 311.13, 392.0);
  }

  private playWarmDualHorn(vol: number, dur: number, f1: number, f2: number): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    for (const freq of [f1, f2]) {
      const osc = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      lp.type = 'lowpass';
      lp.frequency.value = 680;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol, now + 0.018);
      g.gain.setValueAtTime(vol, now + Math.max(0.03, dur - 0.06));
      g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }
  }

  public playClubPulse(step: number): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const bassNotes = [55, 55, 65.41, 73.42, 55, 55, 82.41, 73.42];
    const osc = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(bassNotes[step % bassNotes.length], now);
    lp.type = 'lowpass';
    lp.frequency.value = 240;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.15, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.24);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public playPoliceRadioBeep(): void {
    if (!this.ctx || !this.sfxGain || !this.pinkNoiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    // Soft walkie-talkie breath + mellow low-volume double chime (never shrill!)
    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1050;
    bp.Q.value = 1.4;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.0001, now);
    ng.gain.linearRampToValueAtTime(0.045, now + 0.01);
    ng.gain.exponentialRampToValueAtTime(0.0008, now + 0.08);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.09);

    this.playToneSequence([587.33, 783.99], 0.055, 'sine', 0.045);
  }

  public playBusted(): void {
    this.playToneSequence([293.66, 261.63, 220, 164.81], 0.16, 'triangle', 0.12);
  }

  public playCarDoor(open: boolean): void {
    if (!this.ctx || !this.sfxGain || !this.brownNoiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(open ? 210 : 108, now);
    osc.frequency.exponentialRampToValueAtTime(open ? 92 : 36, now + (open ? 0.08 : 0.14));
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(open ? 0.16 : 0.3, now + 0.007);
    g.gain.exponentialRampToValueAtTime(0.0008, now + (open ? 0.095 : 0.16));
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.17);

    const src = this.ctx.createBufferSource();
    src.buffer = this.brownNoiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = open ? 650 : 320;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.0001, now);
    ng.gain.linearRampToValueAtTime(open ? 0.1 : 0.19, now + 0.006);
    ng.gain.exponentialRampToValueAtTime(0.0008, now + (open ? 0.075 : 0.13));
    src.connect(lp);
    lp.connect(ng);
    ng.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.14);
  }

  public playDodgeRoll(): void {
    if (!this.ctx || !this.sfxGain || !this.brownNoiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.brownNoiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, now);
    lp.frequency.exponentialRampToValueAtTime(160, now + 0.24);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.0001, now);
    ng.gain.linearRampToValueAtTime(0.18, now + 0.02);
    ng.gain.exponentialRampToValueAtTime(0.0008, now + 0.26);
    src.connect(lp);
    lp.connect(ng);
    ng.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.28);
  }

  public playReload(): void {
    if (!this.ctx || !this.sfxGain || !this.pinkNoiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    // Realistic muted mechanical gun clicks (mag out -> mag in -> bolt slide), ZERO 8-bit square beeps!
    const clicks = [
      { t: 0.0, f: 280, cut: 780, vol: 0.085 },
      { t: 0.26, f: 220, cut: 620, vol: 0.1 },
      { t: 0.52, f: 360, cut: 1050, vol: 0.09 },
    ];
    for (const c of clicks) {
      const start = now + c.t;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(c.f, start);
      osc.frequency.exponentialRampToValueAtTime(c.f * 0.55, start + 0.055);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(c.vol, start + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0008, start + 0.065);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.07);

      const src = this.ctx.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = c.cut;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.0001, start);
      ng.gain.linearRampToValueAtTime(c.vol * 0.9, start + 0.004);
      ng.gain.exponentialRampToValueAtTime(0.0008, start + 0.055);
      src.connect(lp);
      lp.connect(ng);
      ng.connect(this.sfxGain);
      src.start(start);
      src.stop(start + 0.065);
    }
  }

  private playToneSequence(freqs: number[], stepDur: number, type: OscillatorType, vol: number): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    // Never allow harsh square/sawtooth waves in UI/event chimes
    const safeType: OscillatorType = type === 'square' || type === 'sawtooth' ? 'triangle' : type;
    freqs.forEach((f, idx) => {
      const start = now + idx * stepDur;
      const end = now + (idx + 1) * stepDur + 0.12;
      const osc = this.ctx!.createOscillator();
      const lp = this.ctx!.createBiquadFilter();
      const g = this.ctx!.createGain();
      osc.type = safeType;
      osc.frequency.setValueAtTime(f, start);
      lp.type = 'lowpass';
      lp.frequency.value = 1450;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(vol, start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0008, end);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.sfxGain!);
      osc.start(start);
      osc.stop(end + 0.02);
    });
  }

  // =========================================================================
  // MULTI-CHARACTER DIALOGUE VOICE ACTING ENGINE (Distinct Voice per Character!)
  // =========================================================================
  private static readonly VOICE_CAST: Record<
    string,
    {
      gender: 'male' | 'female';
      slot: number;
      pitch: number;
      rate: number;
      baseHz: number;
      f1: number;
      f2: number;
    }
  > = {
    // Core Protagonists & Story Cast — each with distinct pitch, cadence & voice slot!
    mateo: { gender: 'male', slot: 0, pitch: 0.92, rate: 1.04, baseHz: 118, f1: 520, f2: 1180 },
    max: { gender: 'male', slot: 0, pitch: 0.92, rate: 1.04, baseHz: 118, f1: 520, f2: 1180 },
    viki: { gender: 'female', slot: 0, pitch: 1.24, rate: 1.11, baseHz: 235, f1: 720, f2: 1850 },
    danny: { gender: 'male', slot: 1, pitch: 0.72, rate: 0.93, baseHz: 94, f1: 440, f2: 960 },
    dima: { gender: 'male', slot: 2, pitch: 1.09, rate: 1.09, baseHz: 142, f1: 590, f2: 1380 },
    elena: { gender: 'female', slot: 1, pitch: 1.08, rate: 0.99, baseHz: 212, f1: 680, f2: 1680 },
    krass: { gender: 'male', slot: 3, pitch: 0.58, rate: 0.86, baseHz: 80, f1: 390, f2: 880 },
    gromov: { gender: 'male', slot: 1, pitch: 0.78, rate: 0.96, baseHz: 102, f1: 470, f2: 1060 },
    police: { gender: 'female', slot: 0, pitch: 1.02, rate: 1.13, baseHz: 196, f1: 660, f2: 1620 },
    bartender: { gender: 'male', slot: 2, pitch: 0.83, rate: 0.93, baseHz: 106, f1: 480, f2: 1120 },
    narrator: { gender: 'male', slot: 1, pitch: 0.85, rate: 0.95, baseHz: 108, f1: 490, f2: 1140 },
    // Living-City Street NPC Cast (varied male & female residents!)
    npc_beach_f: { gender: 'female', slot: 0, pitch: 1.28, rate: 1.1, baseHz: 244, f1: 740, f2: 1900 },
    npc_beach_m: { gender: 'male', slot: 2, pitch: 1.04, rate: 1.06, baseHz: 134, f1: 560, f2: 1320 },
    npc_tourist_f: { gender: 'female', slot: 1, pitch: 1.18, rate: 1.05, baseHz: 222, f1: 700, f2: 1760 },
    npc_tourist_m: { gender: 'male', slot: 0, pitch: 0.98, rate: 1.02, baseHz: 126, f1: 540, f2: 1240 },
    npc_suit: { gender: 'male', slot: 3, pitch: 0.84, rate: 1.01, baseHz: 108, f1: 495, f2: 1140 },
    npc_clubber_f: { gender: 'female', slot: 0, pitch: 1.32, rate: 1.14, baseHz: 252, f1: 760, f2: 1940 },
    npc_clubber_m: { gender: 'male', slot: 2, pitch: 1.12, rate: 1.12, baseHz: 146, f1: 600, f2: 1400 },
    npc_skater: { gender: 'male', slot: 2, pitch: 1.16, rate: 1.14, baseHz: 152, f1: 610, f2: 1460 },
    npc_vendor: { gender: 'male', slot: 1, pitch: 0.9, rate: 0.97, baseHz: 114, f1: 510, f2: 1180 },
    npc_bodyguard: { gender: 'male', slot: 3, pitch: 0.66, rate: 0.9, baseHz: 88, f1: 420, f2: 920 },
    npc_civilian_f: { gender: 'female', slot: 1, pitch: 1.14, rate: 1.03, baseHz: 218, f1: 690, f2: 1720 },
    npc_civilian_m: { gender: 'male', slot: 0, pitch: 0.95, rate: 1.01, baseHz: 122, f1: 530, f2: 1210 },
  };

  private initVoiceCasting(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const populate = () => {
      const voices = window.speechSynthesis.getVoices() || [];
      const ru = voices.filter((v) => /^ru/i.test(v.lang) || /russian|русск/i.test(v.name));
      this.cachedRuVoices = ru;
      const femaleRe = /irina|milena|svetlana|elena|katya|tatyana|dariya|anna|natasha|alina|olga|mariya|female|woman|женск/i;
      const maleRe = /pavel|yuri|dmitry|maxim|aleksandr|artem|boris|sergey|ivan|nicolai|mikhail|male|man|мужск/i;
      this.cachedFemaleRuVoices = ru.filter((v) => femaleRe.test(v.name) || (!maleRe.test(v.name) && /google/i.test(v.name)));
      this.cachedMaleRuVoices = ru.filter((v) => maleRe.test(v.name));
    };
    populate();
    if (typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', populate);
    } else {
      window.speechSynthesis.onvoiceschanged = populate;
    }
  }

  private cleanTextForSpeech(raw: string): string {
    return raw
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
      .replace(/\$([0-9,]+)/g, (_, num: string) => `${num.replace(/,/g, '')} долларов`)
      .replace(/\[([A-Za-zА-Яа-я0-9/+\s-]+)\]/g, ' клавишу $1 ')
      .replace(/[«»"„“•★☆▶◀✓🔒→←↑↓]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private setMusicDucking(ducked: boolean): void {
    this.voiceSpeaking = ducked;
    if (this.voiceDuckRestoreTimer !== null) {
      window.clearTimeout(this.voiceDuckRestoreTimer);
      this.voiceDuckRestoreTimer = null;
    }
    if (this.ctx && this.musicGain) {
      const target = this.musicVolume * 0.44 * (ducked ? 0.42 : 1.0);
      this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    }
  }

  public isVoiceSpeaking(): boolean {
    return this.voiceSpeaking;
  }

  public stopVoice(): void {
    this.voiceToken++;
    this.activeUtterance = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser speech cancel edge cases
      }
    }
    this.setMusicDucking(false);
  }

  public speakDialogue(
    text: string,
    speakerKey = 'mateo',
    opts?: { isPhone?: boolean; onEnd?: () => void }
  ): void {
    if (this.muted || this.masterVolume <= 0.02) return;
    const clean = this.cleanTextForSpeech(text);
    if (!clean) return;

    this.initVoiceCasting();
    const profile =
      AudioSystem.VOICE_CAST[speakerKey] ??
      AudioSystem.VOICE_CAST[speakerKey.split('_')[0]] ??
      AudioSystem.VOICE_CAST.mateo;

    // Cancel any previous line cleanly before starting the new character's voice
    this.stopVoice();
    const token = ++this.voiceToken;
    this.setMusicDucking(true);

    // Subtle ear-safe radio/phone click before phone calls
    if (opts?.isPhone && this.ctx && this.sfxGain) {
      this.playToneSequence([520, 680], 0.045, 'sine', 0.045);
    }

    const canUseSpeech =
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof SpeechSynthesisUtterance !== 'undefined';

    if (canUseSpeech) {
      try {
        const utter = new SpeechSynthesisUtterance(clean);
        utter.lang = 'ru-RU';

        // Pick a genuine gender-matched & character-slotted Russian system voice when available
        const pool =
          profile.gender === 'female'
            ? this.cachedFemaleRuVoices.length > 0
              ? this.cachedFemaleRuVoices
              : this.cachedRuVoices
            : this.cachedMaleRuVoices.length > 0
            ? this.cachedMaleRuVoices
            : this.cachedRuVoices;

        let chosenVoice: SpeechSynthesisVoice | null = null;
        if (pool.length > 0) {
          chosenVoice = pool[profile.slot % pool.length];
          utter.voice = chosenVoice;
        }

        // If the browser only provides a single female-sounding voice (e.g. Google Russian),
        // widen male/female pitch separation subtly so every character still has a distinct voice!
        const singleFallbackPool =
          profile.gender === 'male' &&
          this.cachedMaleRuVoices.length === 0 &&
          this.cachedRuVoices.length > 0;
        const pitchOffset = singleFallbackPool ? -0.14 : 0;
        utter.pitch = Math.max(0.48, Math.min(1.65, profile.pitch + pitchOffset));
        utter.rate = Math.max(0.75, Math.min(1.3, profile.rate));
        utter.volume = Math.max(0.15, Math.min(1.0, this.masterVolume * Math.max(0.72, this.sfxVolume)));

        let started = false;
        let finished = false;
        const finishLine = () => {
          if (finished || token !== this.voiceToken) return;
          finished = true;
          this.activeUtterance = null;
          this.setMusicDucking(false);
          opts?.onEnd?.();
        };

        utter.onstart = () => {
          started = true;
        };
        utter.onend = finishLine;
        utter.onerror = () => {
          if (!started && token === this.voiceToken) {
            this.playFormantVoiceFallback(clean, profile, token, finishLine);
          } else {
            finishLine();
          }
        };

        this.activeUtterance = utter;
        window.speechSynthesis.speak(utter);

        // Safety watchdog: if headless/restricted browser silently stalls speechSynthesis,
        // automatically trigger warm character formant speech & restore music cleanly!
        const estMs = Math.max(2200, Math.min(18000, clean.length * 78 + 1400));
        window.setTimeout(() => {
          if (token !== this.voiceToken || finished) return;
          if (!started && !window.speechSynthesis.speaking) {
            this.playFormantVoiceFallback(clean, profile, token, finishLine);
          }
        }, 420);
        this.voiceDuckRestoreTimer = window.setTimeout(finishLine, estMs);
        return;
      } catch {
        // Fall through to warm WebAudio formant synthesis
      }
    }

    this.playFormantVoiceFallback(clean, profile, token, () => {
      if (token === this.voiceToken) {
        this.setMusicDucking(false);
        opts?.onEnd?.();
      }
    });
  }

  /**
   * Warm, character-distinct WebAudio vowel-formant voice fallback
   * (Used only if browser TTS voices are unavailable — routed through ear-comfort EQ!)
   */
  private playFormantVoiceFallback(
    text: string,
    profile: { baseHz: number; f1: number; f2: number; rate: number },
    token: number,
    onDone: () => void
  ): void {
    if (!this.ctx || !this.sfxGain || this.muted) {
      onDone();
      return;
    }
    const words = text.split(/\s+/).filter(Boolean).slice(0, 14);
    const step = 0.145 / Math.max(0.8, profile.rate);
    const now = this.ctx.currentTime + 0.02;

    words.forEach((word, idx) => {
      const start = now + idx * step;
      const dur = Math.min(0.16, 0.075 + Math.min(6, word.length) * 0.012);
      const hash = (word.charCodeAt(0) + idx * 17) % 7;
      const pitchShift = 0.92 + (hash / 6) * 0.18 - (idx === words.length - 1 ? 0.08 : 0);

      const osc = this.ctx!.createOscillator();
      const sub = this.ctx!.createOscillator();
      const f1 = this.ctx!.createBiquadFilter();
      const f2 = this.ctx!.createBiquadFilter();
      const gain = this.ctx!.createGain();

      osc.type = 'sawtooth';
      sub.type = 'triangle';
      const f0 = profile.baseHz * pitchShift;
      osc.frequency.setValueAtTime(f0, start);
      osc.frequency.exponentialRampToValueAtTime(Math.max(55, f0 * 0.94), start + dur);
      sub.frequency.setValueAtTime(f0 * 0.5, start);

      f1.type = 'bandpass';
      f1.frequency.value = profile.f1 * (0.88 + (hash % 3) * 0.12);
      f1.Q.value = 3.2;

      f2.type = 'lowpass';
      f2.frequency.value = profile.f2;
      f2.Q.value = 0.9;

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.095, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0008, start + dur);

      osc.connect(f1);
      sub.connect(f1);
      f1.connect(f2);
      f2.connect(gain);
      gain.connect(this.sfxGain!);

      osc.start(start);
      sub.start(start);
      osc.stop(start + dur + 0.02);
      sub.stop(start + dur + 0.02);
    });

    const totalMs = Math.max(450, Math.round((words.length * step + 0.25) * 1000));
    this.voiceDuckRestoreTimer = window.setTimeout(() => {
      if (token === this.voiceToken) onDone();
    }, totalMs);
  }
}
