// Hybrid Web Audio API sound engine with preloaded custom jumpscare & chase heartbeat audio

const JUMPSCARE_SFX_URL = '/assets/aistudio/Jumpscare_animatronic_034247c5.mp3';
const HEARTBEAT_SFX_URL = '/assets/aistudio/Cora__o_batendo_d853a999.mp3';

class HorrorAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private ambienceOsc1: OscillatorNode | null = null;
  private ambienceOsc2: OscillatorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private distortionCurve: Float32Array<ArrayBuffer> | null = null;
  private muted = false;
  private started = false;
  private musicBoxTimer: number | null = null;

  // Preloaded custom audio buffers & fallbacks for zero-latency playback
  private jumpscareBuffer: AudioBuffer | null = null;
  private heartbeatBuffer: AudioBuffer | null = null;
  private assetsLoading = false;
  private heartbeatActive = false;
  private heartbeatSource: AudioBufferSourceNode | null = null;
  private heartbeatGain: GainNode | null = null;
  private heartbeatFallbackEl: HTMLAudioElement | null = null;
  private jumpscareFallbackEl: HTMLAudioElement | null = null;

  public init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (!this.assetsLoading && (!this.jumpscareBuffer || !this.heartbeatBuffer)) {
        this.preloadCustomAudio();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.65;
    this.masterGain.connect(this.ctx.destination);

    // Pre-generate 2 seconds of white noise for static, doors, footsteps, and alerts
    const sampleRate = this.ctx.sampleRate;
    const buffer = this.ctx.createBuffer(1, sampleRate * 2, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    this.distortionCurve = this.makeDistortionCurve(220);

    this.preloadCustomAudio();
  }

  private preloadCustomAudio(): void {
    if (this.assetsLoading || !this.ctx) return;
    this.assetsLoading = true;

    const loadBuffer = async (url: string): Promise<AudioBuffer | null> => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        if (!this.ctx) return null;
        return await this.ctx.decodeAudioData(arr);
      } catch {
        return null;
      }
    };

    loadBuffer(JUMPSCARE_SFX_URL).then((buf) => {
      if (buf) this.jumpscareBuffer = buf;
    });

    loadBuffer(HEARTBEAT_SFX_URL).then((buf) => {
      if (buf) {
        this.heartbeatBuffer = buf;
        // If a chase started before decode finished, seamlessly upgrade from fallback element to Web Audio!
        if (this.heartbeatActive && !this.heartbeatSource) {
          this.stopHeartbeatFallback();
          this.startHeartbeatWebAudio();
        }
      }
    });
  }

  private startHeartbeatWebAudio(): void {
    if (!this.ctx || !this.masterGain || !this.heartbeatBuffer || this.heartbeatSource) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.heartbeatBuffer;
    src.loop = true;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(1.05, now + 0.18);

    src.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);

    this.heartbeatSource = src;
    this.heartbeatGain = gain;
  }

  private stopHeartbeatFallback(): void {
    if (this.heartbeatFallbackEl) {
      try {
        this.heartbeatFallbackEl.pause();
        this.heartbeatFallbackEl.currentTime = 0;
      } catch {
        // ignore
      }
    }
  }

  public setChaseHeartbeat(active: boolean): void {
    if (active === this.heartbeatActive) return;
    this.heartbeatActive = active;

    if (active) {
      this.init();
      if (this.ctx && this.masterGain && this.heartbeatBuffer) {
        this.startHeartbeatWebAudio();
      } else {
        // Immediate fallback while AudioBuffer finishes decoding
        if (!this.heartbeatFallbackEl) {
          this.heartbeatFallbackEl = new Audio(HEARTBEAT_SFX_URL);
          this.heartbeatFallbackEl.loop = true;
        }
        this.heartbeatFallbackEl.volume = this.muted ? 0 : 0.85;
        this.heartbeatFallbackEl.currentTime = 0;
        this.heartbeatFallbackEl.play().catch(() => {});
      }
    } else {
      this.stopHeartbeatFallback();
      if (this.heartbeatSource && this.heartbeatGain && this.ctx) {
        const src = this.heartbeatSource;
        const gain = this.heartbeatGain;
        this.heartbeatSource = null;
        this.heartbeatGain = null;
        const now = this.ctx.currentTime;
        try {
          gain.gain.cancelScheduledValues(now);
          gain.gain.setValueAtTime(Math.max(0.001, gain.gain.value), now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
          src.stop(now + 0.32);
        } catch {
          try {
            src.stop();
          } catch {
            // ignore
          }
        }
      }
    }
  }

  public startAmbience(): void {
    this.init();
    if (!this.ctx || !this.masterGain || this.started) return;
    this.started = true;

    this.ambienceGain = this.ctx.createGain();
    this.ambienceGain.gain.value = 0.14;
    this.ambienceGain.connect(this.masterGain);

    // Low eerie electrical drone (55Hz + 58.5Hz subtle beat)
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 180;
    filter.connect(this.ambienceGain);

    this.ambienceOsc1 = this.ctx.createOscillator();
    this.ambienceOsc1.type = 'sawtooth';
    this.ambienceOsc1.frequency.value = 54;
    this.ambienceOsc1.connect(filter);
    this.ambienceOsc1.start();

    this.ambienceOsc2 = this.ctx.createOscillator();
    this.ambienceOsc2.type = 'triangle';
    this.ambienceOsc2.frequency.value = 57.2;
    this.ambienceOsc2.connect(filter);
    this.ambienceOsc2.start();
  }

  public setAmbienceIntensity(level: number): void {
    if (!this.ctx || !this.ambienceGain) return;
    const target = Math.max(0.02, Math.min(0.28, level));
    this.ambienceGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.25);
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.65, this.ctx.currentTime, 0.05);
    }
    if (this.heartbeatFallbackEl) {
      this.heartbeatFallbackEl.volume = mute ? 0 : 0.85;
    }
    if (this.jumpscareFallbackEl) {
      this.jumpscareFallbackEl.volume = mute ? 0 : 1.0;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public playFlashlightClick(on: boolean): void {
    this.init();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(on ? 1200 : 860, now);
    osc.frequency.exponentialRampToValueAtTime(on ? 420 : 280, now + 0.035);

    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  public playDoorSlam(): void {
    this.init();
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Metallic thud
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.26);
    oscGain.gain.setValueAtTime(0.55, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.32);

    // Hydraulic clang noise
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(650, now);
    bp.Q.value = 1.5;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.32, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.24);
  }

  public playLightBuzz(on: boolean): void {
    this.init();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(on ? 120 : 90, now);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 420;
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playCameraSwitch(): void {
    this.init();
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1400;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    noise.connect(hp);
    hp.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.14);

    // Subtle CRT blip
    const osc = this.ctx.createOscillator();
    const bGain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(980, now);
    bGain.gain.setValueAtTime(0.08, now);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(bGain);
    bGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public playBatteryPickup(): void {
    this.init();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.06;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  public playAnimatronicStep(distance: number): void {
    this.init();
    if (!this.ctx || !this.masterGain || distance > 24) return;
    const atten = Math.max(0.02, 1 - distance / 24);
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(88 + Math.random() * 16, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.16);
    gain.gain.setValueAtTime(0.38 * atten * atten, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playFoxyKnock(): void {
    this.init();
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    [0, 0.22, 0.44].forEach((offset) => {
      if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
      const t = now + offset;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(115, t);
      osc.frequency.exponentialRampToValueAtTime(26, t + 0.18);
      gain.gain.setValueAtTime(0.75, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.21);
    });
  }

  public playFreddyLaugh(): void {
    this.init();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // Deep slowed-down eerie chuckles
    [0, 0.28, 0.54, 0.82].forEach((offset, i) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + offset;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      const baseFreq = 110 - i * 10;
      osc.frequency.setValueAtTime(baseFreq, t);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.72, t + 0.22);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 340;

      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.23);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  }

  public playHonk(): void {
    this.init();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.linearRampToValueAtTime(360, now + 0.16);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 900;
    filter.Q.value = 3;
    gain.gain.setValueAtTime(0.25, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playPowerDown(): void {
    this.init();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 1.4);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(600, now);
    filter.frequency.exponentialRampToValueAtTime(90, now + 1.4);
    gain.gain.setValueAtTime(0.38, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 1.55);
  }

  public playFacilityLightsOut(): void {
    this.init();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // Heavy electrical breaker clunk + fluorescent ballast dying hum
    const clunk = this.ctx.createOscillator();
    const clunkGain = this.ctx.createGain();
    clunk.type = 'triangle';
    clunk.frequency.setValueAtTime(140, now);
    clunk.frequency.exponentialRampToValueAtTime(36, now + 0.14);
    clunkGain.gain.setValueAtTime(0.55, now);
    clunkGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    clunk.connect(clunkGain);
    clunkGain.connect(this.masterGain);
    clunk.start(now);
    clunk.stop(now + 0.18);

    const hum = this.ctx.createOscillator();
    const humGain = this.ctx.createGain();
    hum.type = 'sawtooth';
    hum.frequency.setValueAtTime(120, now + 0.04);
    hum.frequency.exponentialRampToValueAtTime(48, now + 0.65);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    humGain.gain.setValueAtTime(0.18, now + 0.04);
    humGain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    hum.connect(filter);
    filter.connect(humGain);
    humGain.connect(this.masterGain);
    hum.start(now + 0.04);
    hum.stop(now + 0.72);
  }

  public playFacilityLightsOn(): void {
    this.init();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // Breaker switch snap + warm fluorescent kick-in hum
    const snap = this.ctx.createOscillator();
    const snapGain = this.ctx.createGain();
    snap.type = 'square';
    snap.frequency.setValueAtTime(220, now);
    snap.frequency.exponentialRampToValueAtTime(90, now + 0.06);
    snapGain.gain.setValueAtTime(0.32, now);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    snap.connect(snapGain);
    snapGain.connect(this.masterGain);
    snap.start(now);
    snap.stop(now + 0.09);

    const hum = this.ctx.createOscillator();
    const humGain = this.ctx.createGain();
    hum.type = 'sine';
    hum.frequency.setValueAtTime(60, now + 0.05);
    hum.frequency.linearRampToValueAtTime(120, now + 0.45);
    humGain.gain.setValueAtTime(0.001, now + 0.05);
    humGain.gain.linearRampToValueAtTime(0.22, now + 0.18);
    humGain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    hum.connect(humGain);
    humGain.connect(this.masterGain);
    hum.start(now + 0.05);
    hum.stop(now + 0.68);
  }

  public startToreadorMusicBox(): void {
    this.init();
    this.stopToreadorMusicBox();
    // Classic Toreador March melody fragment in music-box register
    const notes = [
      392.0, 329.63, 293.66, 261.63, 293.66, 329.63, 261.63, 0,
      293.66, 329.63, 349.23, 293.66, 392.0, 329.63, 293.66, 0,
    ];
    let idx = 0;
    const playNext = () => {
      if (!this.ctx || !this.masterGain) return;
      const freq = notes[idx % notes.length];
      idx++;
      if (freq > 0) {
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * 2, now);
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.38);
      }
    };
    playNext();
    this.musicBoxTimer = window.setInterval(playNext, 340);
  }

  public stopToreadorMusicBox(): void {
    if (this.musicBoxTimer !== null) {
      window.clearInterval(this.musicBoxTimer);
      this.musicBoxTimer = null;
    }
  }

  private makeDistortionCurve(amount = 140): Float32Array<ArrayBuffer> {
    const samples = 256;
    const buffer = new ArrayBuffer(samples * 4);
    const curve = new Float32Array(buffer);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = ((Math.PI + amount) * x) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  public playChaseAlert(): void {
    this.init();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // Sudden dissonant horror violin/metallic sting when an animatronic spots you and sprints!
    [185, 196, 554.37, 587.33].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx < 2 ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * (idx % 2 === 0 ? 1.12 : 0.92), now + 0.45);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(idx < 2 ? 0.24 : 0.14, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.58);
    });
  }

  public playAmbushSting(): void {
    this.init();
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    // Piercing surprise horror screech + sub slam when an animatronic lunges out of a dark alley!
    const sub = this.ctx.createOscillator();
    const subG = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(110, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + 0.42);
    subG.gain.setValueAtTime(0.95, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    sub.connect(subG);
    subG.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.5);

    [415.3, 440.0, 880.0, 1244.5].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.18, now + 0.12);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.85, now + 0.7);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.22, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.75);
    });
  }

  public playDoorBang(): void {
    this.init();
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    // Heavy metallic thud against the closed steel office blast door
    [0, 0.19].forEach((off, idx) => {
      if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
      const t = now + off;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(idx === 0 ? 125 : 98, t);
      osc.frequency.exponentialRampToValueAtTime(24, t + 0.22);
      g.gain.setValueAtTime(0.85, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.25);

      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 520;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.45, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      n.start(t);
      n.stop(t + 0.18);
    });
  }

  public playJumpscare(): void {
    this.init();
    this.stopToreadorMusicBox();
    this.setChaseHeartbeat(false);

    // Play the custom jumpscare MP3 for ALL animatronics with zero-latency Web Audio buffer!
    if (this.ctx && this.masterGain && this.jumpscareBuffer) {
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.jumpscareBuffer;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(1.35, now);
      src.connect(gain);
      gain.connect(this.masterGain);
      src.start(now);
      return;
    }

    // Immediate HTMLAudio fallback if buffer is still decoding
    try {
      if (!this.jumpscareFallbackEl) {
        this.jumpscareFallbackEl = new Audio(JUMPSCARE_SFX_URL);
      }
      this.jumpscareFallbackEl.volume = this.muted ? 0 : 1.0;
      this.jumpscareFallbackEl.currentTime = 0;
      this.jumpscareFallbackEl.play().catch(() => {});
      return;
    } catch {
      // Fallback to synthesized shriek only if HTMLAudio also fails
    }

    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const dur = 1.55;
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this.distortionCurve ?? this.makeDistortionCurve(220);
    const shriekGain = this.ctx.createGain();
    shriekGain.gain.setValueAtTime(1.1, now);
    shriekGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    shaper.connect(shriekGain);
    shriekGain.connect(this.masterGain);

    [245, 498, 765, 1180].forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.linearRampToValueAtTime(f * 0.88, now + dur);
      gain.gain.setValueAtTime(0.4, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + dur);
      osc.connect(gain);
      gain.connect(shaper);
      osc.start(now);
      osc.stop(now + dur + 0.05);
    });
  }

  public playGoldenFreddyGiggle(): void {
    this.init();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // Uncanny high-pitched haunted child giggle echoing when Golden Freddy appears in the office
    const notes = [680, 820, 740, 890, 620];
    notes.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.14;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.86, t + 0.11);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.18, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.13);
    });
  }

  public playGoldenFreddyJumpscare(): void {
    // Use the exact same custom jumpscare audio for Golden Freddy too!
    this.playJumpscare();
  }

  public playVictoryChime(): void {
    this.init();
    this.stopToreadorMusicBox();
    this.setChaseHeartbeat(false);
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // Westminster 6 AM bell chimes
    const chimes = [
      { f: 659.25, t: 0 },
      { f: 523.25, t: 0.45 },
      { f: 587.33, t: 0.9 },
      { f: 392.0, t: 1.35 },
      { f: 392.0, t: 2.1 },
      { f: 587.33, t: 2.55 },
      { f: 659.25, t: 3.0 },
      { f: 523.25, t: 3.45 },
    ];
    chimes.forEach(({ f, t }) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + t);
      gain.gain.setValueAtTime(0.28, now + t);
      gain.gain.exponentialRampToValueAtTime(0.001, now + t + 0.85);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + t);
      osc.stop(now + t + 0.9);
    });
  }

  public dispose(): void {
    this.stopToreadorMusicBox();
    this.setChaseHeartbeat(false);
    try {
      this.jumpscareFallbackEl?.pause();
      this.ambienceOsc1?.stop();
      this.ambienceOsc2?.stop();
      this.ctx?.close();
    } catch {
      // Ignore audio teardown errors
    }
    this.ctx = null;
    this.started = false;
    this.assetsLoading = false;
  }
}

export const audioEngine = new HorrorAudioEngine();
