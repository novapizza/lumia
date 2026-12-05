import { useEffect, useRef } from 'react'

/** STYLEGUIDE › Dialogs › Focus on open (2026-12-05, from the Nova guide):
 *  the first text field, so you can type at once; a dialog without one
 *  focuses its own box, so a dialog opened with the mouse shows no focus
 *  ring on its first button. Tab then walks the controls as usual. Give the
 *  box the returned ref, `tabIndex={-1}` and `focus-visible:outline-none`.
 *  `open`: for a dialog that stays mounted and shows itself, focus on each
 *  opening. */
export function useDialogFocus<T extends HTMLElement>(open = true) {
  const ref = useRef<T>(null)
  useEffect(() => {
    const box = ref.current
    if (!open || !box) return
    const field = box.querySelector<HTMLElement>('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([disabled]), textarea:not([disabled])')
    ;(field ?? box).focus()
  }, [open])
  return ref
}
