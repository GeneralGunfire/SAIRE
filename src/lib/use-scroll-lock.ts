import { useEffect } from 'react'

let locks = 0
let before = ''

/** Stops the page behind a popup from scrolling while it is open. Several popups can be open at once. */
export function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return
    if (locks++ === 0) { before = document.documentElement.style.overflow; document.documentElement.style.overflow = 'hidden' }
    return () => { if (--locks === 0) document.documentElement.style.overflow = before }
  }, [active])
}
