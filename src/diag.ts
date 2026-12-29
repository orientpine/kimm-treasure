/** Add ?diag to the address: shows on the phone itself which touches arrive, who receives them and what the browser takes away. */
export const startDiag = (state: () => string) => {
  const box = document.createElement('pre')
  box.id = 'diag'
  document.body.append(box)
  const count = new Map<string, number>(), who = new Map<string, number>()
  let most = 0, last = ''
  const name = (t: EventTarget | null) => { const e = t as Element | null; return e?.id ? `#${e.id}` : (e?.tagName?.toLowerCase() ?? '?') }
  const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1)
  for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel', 'pointerdown', 'pointercancel', 'gesturestart', 'click'] as const) document.addEventListener(type, e => {
    bump(count, type)
    const touches = (e as TouchEvent).touches
    if (touches) most = Math.max(most, touches.length)
    if (type === 'touchstart' || type === 'touchcancel') {
      const t = (e as TouchEvent).changedTouches[0], where = t.clientX < innerWidth * 0.42 ? '왼쪽' : '오른쪽'
      bump(who, `${type === 'touchcancel' ? '취소 ' : ''}${where} ${name(e.target)}`)
      last = `${type} ${Math.round(t.clientX)},${Math.round(t.clientY)} ${name(e.target)}`
    }
  }, { capture: true, passive: true })
  const list = (m: Map<string, number>) => [...m].map(([k, n]) => `${k} ${n}`).join('  ') || '-'
  setInterval(() => {
    box.textContent = [`이벤트: ${list(count)}`, `받은 곳: ${list(who)}`, `동시에 닿은 손가락 최대 ${most}  마지막: ${last || '-'}`, state(), `화면 ${innerWidth}x${innerHeight} 배율 ${visualViewport?.scale ?? '?'}  touch-action ${CSS.supports('touch-action', 'none') ? '지원' : '미지원'}`, navigator.userAgent].join('\n')
  }, 250)
}
