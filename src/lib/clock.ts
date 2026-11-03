/** Playback clock: drives the canvas every frame without re-rendering React. */
export class Clock {
  t = 0;
  playing = false;
  duration = 1;
  loop = true;
  private raf = 0;
  private last = 0;
  private subs = new Set<() => void>();
  private snapshot = { t: 0, playing: false };

  subscribe = (fn: () => void) => {
    this.subs.add(fn);
    return () => {
      this.subs.delete(fn);
    };
  };

  getSnapshot = () => this.snapshot;

  private emit() {
    this.snapshot = { t: this.t, playing: this.playing };
    for (const f of this.subs) f();
  }

  setDuration(d: number, loop: boolean) {
    this.duration = Math.max(0.1, d);
    this.loop = loop;
    if (this.t > this.duration) this.t = this.duration;
    this.emit();
  }

  play = () => {
    if (this.playing) return;
    if (this.t >= this.duration - 1e-3) this.t = 0;
    this.playing = true;
    this.last = performance.now();
    const tick = (now: number) => {
      if (!this.playing) return;
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      this.t += dt;
      if (this.t >= this.duration) {
        if (this.loop) this.t %= this.duration;
        else {
          this.t = this.duration;
          this.playing = false;
        }
      }
      this.emit();
      if (this.playing) this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
    this.emit();
  };

  pause = () => {
    this.playing = false;
    cancelAnimationFrame(this.raf);
    this.emit();
  };

  toggle = () => (this.playing ? this.pause() : this.play());

  seek = (t: number) => {
    this.t = Math.max(0, Math.min(this.duration, t));
    this.emit();
  };
}
