/** The time each picture is drawn for. Browsers report the moment of a picture a few ms early or late; drawn for those times, even a steady 30 looks as if it stumbled. */
export class Beat {
  private seen = 0; private told = 0; private shown = 0; private quick = 0
  /** Some phones turn their screen from 60 to 120 pictures a second only once the race is on. The moment just told is then the one already on the screen, and drawing it again would only cost battery. */
  again = false
  /** now: what the browser says; gap: ms between two pictures of this screen, 0 while unknown. */
  at(now: number, gap: number) {
    const past = now - this.seen
    this.seen = now
    // one early picture proves nothing; a screen known to be slower never shows eight in a row
    this.quick = past > 0 && past < gap * 0.75 ? this.quick + 1 : 0
    const time = this.time(now, gap, past)
    this.again = this.quick >= 8 && time - this.shown < gap / 2
    if (!this.again) this.shown = time
    return time
  }
  private time(now: number, gap: number, past: number) {
    if (!gap || past > 250 || past <= 0) return (this.told = now)
    // whole steps of the screen, pulled gently towards the real time so that it never drifts away
    const next = this.told + Math.max(1, Math.round(past / gap)) * gap
    this.told = Math.abs(now - next) > gap * 0.75 ? now : next + (now - next) * 0.08
    return this.told
  }
}
