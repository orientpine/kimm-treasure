const $ = (id: string) => document.getElementById(id)!

/** The on-screen keyboard covers the page instead of shrinking it, so the menu sits on top of the keyboard. */
export const aboveKeyboard = () => {
  const vv = window.visualViewport
  vv?.addEventListener('resize', () => {
    const covered = Math.max(0, innerHeight - vv.height - vv.offsetTop), up = covered > 80
    $('menu').classList.toggle('typing', up)
    $('menu').style.setProperty('--kb', `${up ? covered : 0}px`)
    $('menu').style.setProperty('--room', `${vv.height}px`)
    if (up) (document.activeElement instanceof HTMLInputElement ? document.activeElement : $('nick')).scrollIntoView({ block: 'center' })
  })
}
