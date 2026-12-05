// d3-force-3d ships no types; only what graph-3d.tsx uses.
declare module 'd3-force-3d' {
  interface Force {
    (alpha: number): void
    strength(v: number): Force
  }
  export function forceRadial<N>(radius: (node: N) => number): Force
  export function forceY(y: number): Force
}
