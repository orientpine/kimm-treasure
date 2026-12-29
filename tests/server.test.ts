import { afterAll, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const data = mkdtempSync(join(tmpdir(), 'kimm-')), made: Bun.Subprocess[] = []
afterAll(async () => { for (const p of made) { p.kill(); await p.exited } rmSync(data, { recursive: true }) })

const boot = async (local: string) => {
  const p = Bun.spawn(['bun', join(import.meta.dir, '../server/main.ts')], { env: { ...process.env, SOCKET: undefined, PORT: '0', DATA_DIR: join(data, `local${local}`), ALLOW_LOCAL: local }, stdout: 'pipe', stderr: 'inherit' })
  made.push(p)
  for await (const chunk of p.stdout) return `http://${/127\.0\.0\.1:\d+/.exec(new TextDecoder().decode(chunk))![0]}`
  throw new Error('the server never came up')
}

test.each(['0', '1'])('no address reaches a file outside the page (local server: %s)', async local => {
  const at = await boot(local), status = async (path: string) => (await fetch(at + path)).status
  expect(await status('/kimm-treasure/health')).toBe(200)
  const up = ['../server/main.ts', '..%2fserver%2fmain.ts', '%2e%2e/server/main.ts', '%2e%2e%2fserver%2fmain.ts', '..%5cserver%5cmain.ts', '../package.json', '..%2fpackage.json', '%']
  for (const path of up.flatMap(u => [`/kimm-treasure${u}`, `/kimm-treasure/${u}`, `/kimm-treasure/kimm-treasure${u}`, `/${u}`])) expect([path, await status(path)]).toEqual([path, 404])
})
