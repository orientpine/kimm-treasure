import { expect, test } from 'bun:test'
import { join } from 'node:path'

/** What a page at this path calls its drawer in the phone, asked in a process of its own because the module settles it once. */
const drawer = async (path: string, home = '') => {
  const code = `const box = new Map(); Object.assign(globalThis, { __HOME__: ${JSON.stringify(home)}, location: { hostname: 'x', origin: 'https://x', pathname: ${JSON.stringify(path)} }, localStorage: { getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) } }); const net = await import(${JSON.stringify(join(import.meta.dir, '../src/net.ts'))}); net.token.set('t'); console.log([...box.keys()][0], net.base, net.corner || 'plain')`
  return (await new Response(Bun.spawn(['bun', '-e', code], { stdout: 'pipe', stderr: 'inherit' }).stdout).text()).trim()
}

test('trial pages side by side keep their players and waiting runs apart; the contest goes on with what the race always used', async () => {
  expect(await Promise.all([drawer('/kimm-kart-test/'), drawer('/kimm-duel-test/'), drawer('/kimm-treasure/', 'https://y/kimm-kart')])).toEqual(['kimm-kart-token https://x/kimm-kart-test plain', 'kimm-duel-test-token https://x/kimm-duel-test -kimm-duel-test', 'kimm-kart-token https://y/kimm-kart plain'])
})
