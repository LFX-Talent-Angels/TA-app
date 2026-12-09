// three.js cannot parse oklch(), so each theme colour is read from its CSS variable
// and converted to rgb through a canvas pixel. Exported images need the same.
const probe = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d', { willReadFrequently: true })

/** Any CSS colour as rgb() (rgba() when see-through), which every viewer can read. */
export function toRgb(color: string): string {
  if (!probe || !color) return '#888'
  probe.clearRect(0, 0, 1, 1)
  probe.fillStyle = '#888'
  probe.fillStyle = color
  probe.fillRect(0, 0, 1, 1)
  const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data
  return a === 255 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${+(a / 255).toFixed(3)})`
}

export const cssColor = (name: string): string => toRgb(getComputedStyle(document.documentElement).getPropertyValue(name).trim())
