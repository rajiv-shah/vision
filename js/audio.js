/**
 * Web Audio API Synthesis Engine for Spatial Audio metronome cues.
 * Provides latency-free organic synthesizer sounds and smooth stereo panning adjustments.
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.panner = null;
    this.gainNode = null;
    this.soundProfile = 'click'; // click, woodblock, chime, ping
    this.volume = 0.5;
  }

  /**
   * Safe initialization of AudioContext on user interaction
   */
  init() {
    if (this.ctx) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioContextClass();
      
      // Initialize Stereo Panner Node
      if (this.ctx.createStereoPanner) {
        this.panner = this.ctx.createStereoPanner();
        this.panner.pan.value = 0; // Center panned (-1 is left, 1 is right)
      }
      
      // Create master gain control
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = this.volume;
      
      // Routing: Source -> Panner -> Gain -> Output
      if (this.panner) {
        this.panner.connect(this.gainNode);
      }
      this.gainNode.connect(this.ctx.destination);
    } catch (e) {
      console.error("Failed to initialize Web Audio Context", e);
    }
  }

  /**
   * Resumes the audio context (required due to modern browser autoplay security models)
   */
  resume() {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') {
      return this.ctx.resume();
    }
    return Promise.resolve();
  }

  /**
   * Sets master output volume (0.0 to 1.0)
   */
  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, parseFloat(vol)));
    if (this.gainNode && this.ctx) {
      // Smooth linear transition over 15ms to avoid speaker pops
      this.gainNode.gain.linearRampToValueAtTime(this.volume, this.ctx.currentTime + 0.015);
    }
  }

  /**
   * Updates metronome sound profile profile
   * @param {string} profile - click, woodblock, chime, ping
   */
  setSoundProfile(profile) {
    this.soundProfile = profile;
  }

  /**
   * Adjusts the audio pan balance based on visual canvas coordinate position
   * @param {number} xNormalized - 0.0 (left side) to 1.0 (right side)
   */
  updatePanning(xNormalized) {
    this.init();
    if (!this.panner || !this.ctx) return;
    
    // Map normal (0 to 1) to pan space (-1.0 to 1.0)
    const targetPan = (xNormalized * 2) - 1;
    
    // Transition panning slightly to prevent spatial clicking
    this.panner.pan.setValueAtTime(Math.max(-1, Math.min(1, targetPan)), this.ctx.currentTime);
  }

  /**
   * Plays a synthesized audio transient corresponding to the selected profile
   */
  play() {
    this.resume();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();

    // Connect source to envelope
    osc.connect(env);

    // Route envelope through panner chain
    if (this.panner) {
      env.connect(this.panner);
    } else if (this.gainNode) {
      env.connect(this.gainNode);
    }

    switch (this.soundProfile) {
      case 'click':
        // Clean acoustic click
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1000, now);
        osc.frequency.exponentialRampToValueAtTime(200, now + 0.04);
        
        env.gain.setValueAtTime(0, now);
        env.gain.linearRampToValueAtTime(1.0, now + 0.002);
        env.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
        
        osc.start(now);
        osc.stop(now + 0.05);
        break;

      case 'woodblock':
        // Rich organic wood block chime
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1300, now);
        osc.frequency.exponentialRampToValueAtTime(450, now + 0.06);

        env.gain.setValueAtTime(0, now);
        env.gain.linearRampToValueAtTime(1.0, now + 0.003);
        env.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

        osc.start(now);
        osc.stop(now + 0.07);
        break;

      case 'chime':
        // Pure electronic bright chime
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1600, now);
        osc.frequency.setValueAtTime(1280, now + 0.025);

        env.gain.setValueAtTime(0, now);
        env.gain.linearRampToValueAtTime(0.8, now + 0.008);
        env.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

        osc.start(now);
        osc.stop(now + 0.23);
        break;

      case 'ping':
        // Dual-harmonic crystal ping bell
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, now); // A5 note

        // Set secondary overtone oscillator
        const harmonic = this.ctx.createOscillator();
        harmonic.type = 'triangle';
        harmonic.frequency.setValueAtTime(1320, now); // E6 note (Perfect 5th above)

        const harmonicGain = this.ctx.createGain();
        harmonic.connect(harmonicGain);
        if (this.panner) {
          harmonicGain.connect(this.panner);
        } else if (this.gainNode) {
          harmonicGain.connect(this.gainNode);
        }

        env.gain.setValueAtTime(0, now);
        env.gain.linearRampToValueAtTime(0.8, now + 0.012);
        env.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

        harmonicGain.gain.setValueAtTime(0, now);
        harmonicGain.gain.linearRampToValueAtTime(0.25, now + 0.008);
        harmonicGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

        osc.start(now);
        harmonic.start(now);

        osc.stop(now + 0.4);
        harmonic.stop(now + 0.4);
        break;
    }
  }
}
