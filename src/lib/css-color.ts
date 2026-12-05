// Cytoscape and three.js cannot parse oklch(), so each theme colour is read from its CSS variable
// and converted to rgb through a canvas pixel.
const probe = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d', { willReadFrequently: true })

export function cssColor(name: string): string {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  if (!probe || !raw) return '#888'
  probe.clearRect(0, 0, 1, 1)
  probe.fillStyle = '#888'
  probe.fillStyle = raw
  probe.fillRect(0, 0, 1, 1)
  const [r, g, b] = probe.getImageData(0, 0, 1, 1).data
  return `rgb(${r},${g},${b})`
}
