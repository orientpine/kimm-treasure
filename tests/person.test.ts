import { expect, test } from 'bun:test'
import { Bests, meet } from '../src/kart/person'

const drawer = (from: Record<string, string> = {}) => { const all = new Map(Object.entries(from)); return { all, get: (k: string) => all.get(k) ?? null, set: (k: string, v: string) => void all.set(k, v) } }
const best = (d: ReturnType<typeof drawer>) => [d.get('best'), d.get('tape')]

test('the best time goes with the person: owner, friend, owner', () => {
  const d = drawer({ best: '5000', tape: 'mine' }), b = new Bests(d, w => w)
  b.to('', 'OWNER')
  expect(best(d)).toEqual(['', ''])
  d.set('best', '6000'); d.set('tape', 'friend')
  b.named('FRIEND'); b.to('OWNER', 'FRIEND')
  expect(best(d)).toEqual(['5000', 'mine'])
  b.to('FRIEND', 'OWNER')
  expect(best(d)).toEqual(['6000', 'friend'])
  // the same one again changes nothing
  b.to('FRIEND', 'FRIEND')
  expect(best(d)).toEqual(['6000', 'friend'])
})

test('a best time driven without a name is kept by whoever first says who they are, and by nobody who already has one', () => {
  const d = drawer({ best: '7000', tape: 'nameless' })
  new Bests(d, w => w).to('NEWCODE', '')
  expect(best(d)).toEqual(['7000', 'nameless'])
  const e = drawer({ best: '7000', tape: 'nameless', 'best-HASONE': '4000', 'tape-HASONE': 'own' })
  new Bests(e, w => w).to('HASONE', '')
  expect([...best(e), e.get('best-nameless')]).toEqual(['4000', 'own', '7000'])
})

test('a friend who raced without a signal loses nothing when the owner is back before the server has given them a code', () => {
  const d = drawer({ best: '5000', tape: 'mine' }), b = new Bests(d, w => w)
  b.to('', 'OWNER'); d.set('best', '6000'); d.set('tape', 'friend')
  // the owner cannot be linked either: whose best it is does not depend on that
  b.to('OWNER', '')
  expect([...best(d), d.get('best-nameless')]).toEqual(['5000', 'mine', '6000'])
})

test('who stands behind a typed name', () => {
  const code = (n: string) => (n.replace(/ /g, '').toLowerCase() === 'kim' ? 'KIMSCODE' : '')
  expect(meet('나', '나', '', code)).toEqual({ same: true })
  expect(meet('A  b', 'a b', '', code)).toEqual({ same: true })
  expect(meet('', '나', '', code)).toEqual({ same: true })
  expect(meet('Kim', '나', '', code)).toEqual({ back: 'KIMSCODE' })
  expect(meet('너', '나', '', code)).toEqual({ ask: true })
  expect(meet('너', '나', '너', code)).toEqual({ same: true })
  expect(meet('너', '', '', code)).toEqual({ same: true })
})
