/** Names as the server tells them apart: neither case nor spaces make another person. */
export const flat = (name: string) => name.normalize('NFC').toLowerCase().replace(/\s+/g, '')

/** What the player holds, in words. */
export const device = () => (globalThis.matchMedia?.('(pointer: coarse)').matches === false ? '이 컴퓨터' : '이 폰')

/** Who stands behind the name just typed: the one who raced here last, someone this phone still has the code of, or somebody it has to ask about. */
export const meet = (typed: string, last: string, agreed: string, codeOf: (name: string) => string): { same: true } | { back: string } | { ask: true } => {
  if (!typed || flat(typed) === flat(last)) return { same: true }
  const back = codeOf(typed)
  if (back) return { back }
  return last && flat(typed) !== flat(agreed) ? { ask: true } : { same: true }
}

/** What a finish is measured against. here and known: the best on this phone and the best the server told of, 0 for none; sure: whether there can be no other. first is said only of what is certain. */
export const measure = (t: number, here: number, known: number, sure: boolean) => {
  const old = here && known ? Math.min(here, known) : here || known
  return { old, first: !old && sure, record: old ? t < old : sure }
}

/** Where things are kept on this phone; null for what was never written. */
export type Drawer = { get: (key: string) => string | null; set: (key: string, value: string) => void }
/** Everyone who races on this phone has a best time and its tape of their own, put away under their code while someone else races. Whoever has no code yet goes by ''. */
export class Bests {
  constructor(private drawer: Drawer, private own: (what: string) => string) {}
  private whose(now: string) { return this.drawer.get(this.own('whose')) ?? now }
  /** Takes out what belongs to code. now: who races here as far as anybody knows, for a phone that has not written it down yet. */
  to(code: string, now: string) {
    const { drawer, own } = this, before = this.whose(now)
    drawer.set(own('whose'), code)
    if (before === code) return
    // what was driven without a name belongs to whoever then says who they are
    const keep = !before && drawer.get(`${own('best')}-${code}`) === null
    for (const what of [own('best'), own('tape')]) {
      drawer.set(`${what}-${before || 'nameless'}`, drawer.get(what) ?? '')
      if (!keep) drawer.set(what, (code && drawer.get(`${what}-${code}`)) || '')
    }
  }
  /** The one without a code has just been given this one. */
  named(code: string) { if (!this.whose('')) this.drawer.set(this.own('whose'), code) }
}
