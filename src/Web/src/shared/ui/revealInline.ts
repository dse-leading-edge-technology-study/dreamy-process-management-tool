// Browser tab navigation may leave part of a control behind a sticky column.
// Move only the containing pane and keep oversized controls readable from the start.
export function revealInline(
  pane: HTMLElement,
  target: HTMLElement,
  left = 0,
  right = 0,
) {
  if (pane.scrollWidth <= pane.clientWidth || !pane.contains(target)) return
  const bounds = pane.getBoundingClientRect()
  const start = bounds.left + pane.clientLeft + left
  const end = bounds.left + pane.clientLeft + pane.clientWidth - right
  const rect = target.getBoundingClientRect()
  if (rect.width > end - start) {
    if (rect.left > start || rect.right < end)
      pane.scrollLeft += rect.left - start
  } else if (rect.left < start) pane.scrollLeft += Math.floor(rect.left - start)
  else if (rect.right > end) pane.scrollLeft += Math.ceil(rect.right - end)
}
