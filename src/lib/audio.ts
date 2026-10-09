/** Web Audio radar cues. Requires a user gesture to start. */

export class RadarAudio {
  private ctx: AudioContext | null = null;
  private enabled = false;
  private volume = 0.35;
  private lastSweep = 0;
  private lastPing = 0;

  get active() { return this.enabled; }

  async start() {
    const Ctor = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) throw new Error('Web Audio is not available in this browser.');
    this.ctx = this.ctx || new Ctor();
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.enabled = true;
    this.tick(880, 0.05, 0.08);
  }

  stop() { this.enabled = false; }

  setVolume(value: number) { this.volume = Math.max(0, Math.min(1, value)); }

  sweep() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastSweep < 1.6) return;
    this.lastSweep = now;
    this.tick(420, 0.04, 0.18);
  }

  proximity(distance: number | null) {
    if (!this.enabled || distance === null || !this.ctx) return;
    const now = this.ctx.currentTime;
    const interval = distance < 3 ? 0.35 : distance < 10 ? 0.7 : 1.4;
    if (now - this.lastPing < interval) return;
    this.lastPing = now;
    const freq = distance < 3 ? 920 : distance < 10 ? 640 : 380;
    this.tick(freq, 0.05, distance < 3 ? 0.12 : 0.08);
  }

  contact() { this.tick(1240, 0.07, 0.12); }

  private tick(frequency: number, duration: number, gainValue: number) {
    if (!this.ctx || !this.enabled) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    const now = this.ctx.currentTime;
    const peak = this.volume * gainValue;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, peak), now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
  }
}
