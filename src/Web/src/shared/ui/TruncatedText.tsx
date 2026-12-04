import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import styles from './ui.module.css'

export interface TruncatedTextProps {
  text: string
  className?: string
}
/**
 * Single-line text that is shortened with an ellipsis. When clipped, it becomes
 * focusable and shows the full text on hover, keyboard focus and tap.
 */
export function TruncatedText({ text, className = '' }: TruncatedTextProps) {
  const ref = useRef<HTMLElement>(null)
  const [clipped, setClipped] = useState(false)
  const [position, setPosition] = useState<{
    left: number
    top: number
  } | null>(null)
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const measure = () =>
      setClipped(element.scrollWidth > element.clientWidth + 1)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [text])
  useEffect(() => {
    if (!position) return
    const hide = () => setPosition(null)
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    return () => {
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
    }
  }, [position])
  const show = () => {
    const element = ref.current
    if (!element || !clipped) return
    const rect = element.getBoundingClientRect()
    setPosition({
      left: Math.max(8, Math.min(rect.left, window.innerWidth - 328)),
      top: rect.bottom + 4,
    })
  }
  const hide = () => setPosition(null)
  return (
    <>
      <strong
        ref={ref}
        className={`${styles.truncatedText} ${className}`}
        tabIndex={clipped ? 0 : undefined}
        onMouseEnter={show}
        onMouseLeave={() => {
          if (document.activeElement !== ref.current) hide()
        }}
        onFocus={show}
        onBlur={hide}
        onClick={() => (position ? hide() : show())}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && position) {
            event.stopPropagation()
            hide()
          }
        }}
      >
        {text}
      </strong>
      {position &&
        createPortal(
          // Screen readers already read the full text from the element itself.
          <div
            aria-hidden="true"
            className={styles.textTooltip}
            style={{ left: position.left, top: position.top }}
          >
            {text}
          </div>,
          document.body,
        )}
    </>
  )
}
