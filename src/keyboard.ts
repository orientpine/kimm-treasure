const $ = (id: string) => document.getElementById(id)!

/** The on-screen keyboard covers the page instead of shrinking it, so the menu sits on top of the keyboard. */
export const aboveKeyboard = () => {
  const vv = window.visualViewport
  vv?.addEventListener('resize', () => {
    // two fingers that enlarge the page make its window smaller as well; only what is gone at full size is the keyboard
    const enlarged = vv.scale > 1.01, covered = Math.max(0, innerHeight - vv.height * vv.scale - (enlarged ? 0 : vv.offsetTop)), up = covered > 80
    $('menu').classList.toggle('typing', up)
    $('menu').style.setProperty('--kb', `${up ? covered : 0}px`)
    $('menu').style.setProperty('--room', `${vv.height}px`)
    if (up) (document.activeElement instanceof HTMLInputElement ? document.activeElement : $('nick')).scrollIntoView({ block: 'center' })
  })
}
