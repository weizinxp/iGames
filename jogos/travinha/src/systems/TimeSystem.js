import { MIN_PER_SEC, WEEKDAYS } from '../config.js';
import { pad2 } from '../utils.js';

// Relógio interno do jogo. state.time = minutos desde o início (Dia 1 00:00).
export class TimeSystem {
  constructor(game) {
    this.game = game;
    this.speed = 1;
    this.skipTarget = null;
    this.resumeSpeed = 1;
  }
  get now() { return this.game.state.time; }
  get day() { return Math.floor(this.now / 1440) + 1; }
  get minuteOfDay() { return this.now % 1440; }
  get hour() { return Math.floor(this.minuteOfDay / 60); }
  get weekday() { return (this.day - 1) % 7; }
  get skipping() { return this.skipTarget !== null; }

  setSpeed(s) {
    this.skipTarget = null;
    this.speed = s;
    this.game.emit('speed', s);
  }
  skipToHour(h) {
    const now = this.now;
    let t = Math.floor(now / 1440) * 1440 + h * 60;
    if (t <= now + 1) t += 1440;
    this.skipTo(t);
  }
  skipTo(t) {
    if (t <= this.now) return;
    if (!this.skipping) this.resumeSpeed = this.speed || 1;
    this.skipTarget = t;
    this.speed = 90;
    this.game.emit('speed', this.speed);
  }
  // Avança o relógio e dispara 'hour' e 'day' para cada fronteira cruzada
  update(dt) {
    if (!this.speed) return 0;
    const st = this.game.state;
    const before = st.time;
    let after = before + dt * MIN_PER_SEC * this.speed;
    let done = false;
    if (this.skipping && after >= this.skipTarget) { after = this.skipTarget; done = true; }
    let next = Math.floor(before / 60) * 60 + 60;
    while (next <= after) {
      st.time = next;
      if (next % 1440 === 0) this.game.emit('day', this.day);
      this.game.emit('hour', this.hour);
      next += 60;
    }
    st.time = after;
    if (done) {
      this.skipTarget = null;
      this.speed = this.resumeSpeed;
      this.game.emit('speed', this.speed);
    }
    return after - before;
  }
  clockLabel() {
    const m = Math.floor(this.minuteOfDay);
    return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
  }
  weekdayLabel() { return WEEKDAYS[this.weekday]; }
}
