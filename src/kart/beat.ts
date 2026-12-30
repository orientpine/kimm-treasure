/** The time each picture is drawn for. Browsers report the moment of a picture a few ms early or late; drawn for those times, even a steady 30 looks as if it stumbled. */
export class Beat {
  private seen = 0; private told = 0
  /** now: what the browser says; gap: ms between two pictures of this screen, 0 while unknown. */
  at(now: number, gap: number) {
    const past = now - this.seen
    this.seen = now
    if (!gap || past > 250 || past <= 0) return (this.told = now)
    // whole steps of the screen, pulled gently towards the real time so that it never drifts away
    const next = this.told + Math.max(1, Math.round(past / gap)) * gap
    this.told = Math.abs(now - next) > gap * 0.75 ? now : next + (now - next) * 0.08
    return this.told
  }
}
