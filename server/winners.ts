import { join } from 'node:path'
import { Store } from './store'

const store = new Store(join(process.env.DATA_DIR ?? join(process.env.HOME!, '.local/share/kimm-treasure/data'), 'game.sqlite'))
console.table(store.winners())
const code = process.argv[2]
if (code) console.log(store.owner(code) ? `확인 코드 주인: ${store.owner(code)}` : '없는 확인 코드예요.')
