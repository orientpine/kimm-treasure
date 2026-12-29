/** Turns the built trial page into the public one: bun tools/real_page.ts <folder>. Stops when something it must change is not there. */
const dir = process.argv[2], from = `${dir}/kart.html`
let html = await Bun.file(from).text()
const swap = (a: string | RegExp, b: string) => { const next = html.replace(a, b); if (next === html) throw new Error(`바꿀 곳이 없어요: ${a}`); html = next }
swap(/<meta name="robots"[^>]*>\s*/, '<meta name="description" content="기계연 캠퍼스에서 굴착기, 트랙터, 지게차로 겨루는 3D 레이스">\n<meta property="og:title" content="기계연 중장비 레이스">\n<meta property="og:description" content="여덟 대가 붙는 중장비 레이스! 기록전 총 순위 1등에게 스타벅스 상품권. 1월 3일 23:59까지.">\n<meta property="og:image" content="https://orientpine.github.io/kimm-treasure/og-kart.jpg">\n')
swap(' (시험판)</title>', '</title>')
swap(/<div id="trial">[^<]*<\/div>\s*/, '')
swap(' 시험판 기록은 정식으로 열 때 지워져요.', '')
if (/시험판|noindex/.test(html)) throw new Error('시험판 표시가 남아 있어요')
await Bun.write(`${dir}/index.html`, html)
await Bun.file(from).delete()
export {}
