/** Turns the built trial page into the public one: bun tools/real_page.ts <folder>. Stops when something it must change is not there. */
const dir = process.argv[2], from = `${dir}/kart.html`
let html = await Bun.file(from).text()
const swap = (a: string | RegExp, b: string | ((all: string, head: string) => string)) => { const next = typeof b === 'string' ? html.replace(a, b) : html.replace(a, b); if (next === html) throw new Error(`바꿀 곳이 없어요: ${a}`); html = next }
swap(/<meta name="robots"[^>]*>\s*/, '')
swap('기계연 레이스 (시험판)">', '기계연 레이스">')
swap(/(<meta property="og:description" content=")[^"]*/, (_, head) => `${head}2분이면 한 판! 1등부터 3등까지 특별히 작성한 프롬프트 두 개씩. 1월 3일 23:59까지.`)
swap(/https:[^"]*\/og-kart\.jpg/, 'https://orientpine.github.io/kimm-treasure/og-kart.jpg')
swap(' (시험판)</title>', '</title>')
swap(/<div id="trial">[^<]*<\/div>\s*/, '')
swap(' 지금은 시험판이라 이 기록은 상에 안 들어가고, 정식으로 열 때 지워져요.', '')
if (/시험판|noindex/.test(html)) throw new Error('시험판 표시가 남아 있어요')
await Bun.write(`${dir}/index.html`, html)
await Bun.file(from).delete()
export {}
