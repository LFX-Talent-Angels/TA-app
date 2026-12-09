// The only module that imports three.js: loaded with React.lazy, so chat and the flows never
// pay for it. The vanilla 3d-force-graph lives behind a ref, outside React re-renders.
import { useEffect, useEffectEvent, useImperativeHandle, useRef, type Ref } from 'react'
import ForceGraph3D, { type ForceGraph3DInstance } from '3d-force-graph'
import { forceRadial, forceY } from 'd3-force-3d'
import {
  BufferGeometry, CanvasTexture, Group, LineBasicMaterial, LineLoop, SRGBColorSpace, Sprite, SpriteMaterial, Vector3,
  type PerspectiveCamera,
} from 'three'
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js'
import { cssColor } from '@/lib/css-color'
import { kindCategory, type GEdge, type GNode } from '@/lib/graph'
import { anchorFor, degrees, mergeExpansion, neighbourhood, nodeRadius, pickLabels, ringRadius, type LabelBox, type SimNode, type StageMode } from '@/lib/graph-layout'

export interface Graph3DHandle {
  zoom: (factor: number) => void
  reset: () => void
  /** Removes every pin and lays the graph out again. Only the user asks for this. */
  tidy: () => void
  /** The current view at 2×, names included, for a PNG. */
  snapshot: () => HTMLCanvasElement | null
}

export interface Graph3DProps {
  ref?: Ref<Graph3DHandle>
  nodes: GNode[]
  edges: GEdge[]
  rings: Map<string, number>
  mode: StageMode
  memo: string
  selectedId: string | null
  /** With a selection: show only its neighbourhood. */
  focus: boolean
  hidden: ReadonlySet<string>
  /** False while the user has paused turning. */
  turning: boolean
  /** Pixels covered by overlays, so the graph centres in what is left. */
  insetLeft: number
  insetRight: number
  onSelect: (id: string | null) => void
  onFail: () => void
}

type Link = { id: string; source: string | SimNode; target: string | SimNode; strength?: string | null; onRoute?: boolean }
interface Parts {
  sprite: Sprite
  label: CSS2DObject
  el: HTMLDivElement
}

const ASSEMBLE_MS = 900
const TURN_SPEED = 0.6 // OrbitControls: 2π/60 × speed per second, so one turn in 100 s
const RESUME_MS = 6000
const ELEVATION = (28 * Math.PI) / 180
const FOV = 28 // narrower than the default 50°: a chart, not a fly-through
const HALF_FOV = Math.tan((FOV * Math.PI) / 360)

/** Where each drawing's nodes were when it was last closed (a tab switch), for this page view. */
const kept = new Map<string, Map<string, [number, number, number]>>()

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const ease = (t: number) => 1 - (1 - t) ** 3
const rgba = (rgb: string, a: number) => rgb.replace('rgb(', 'rgba(').replace(')', `,${a})`)
const endId = (x: string | SimNode) => (typeof x === 'string' ? x : x.id)
const isGroup = (kind: string) => /group|category/i.test(kind)
const kindVar = (kind: string) => {
  const c = kindCategory(kind)
  return c === 'other' || isGroup(kind) ? '--kind-group' : `--kind-${c}`
}

/** Flat discs, as on a chart: one texture per colour and mark. Groups are hollow rings. */
function discTexture(cache: Map<string, CanvasTexture>, fill: string, hollow: boolean, marked: boolean): CanvasTexture {
  const paper = cssColor('--card')
  const ink = cssColor('--foreground')
  const key = `${fill}|${hollow}|${marked}|${paper}`
  const hit = cache.get(key)
  if (hit) return hit
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const circle = (r: number) => {
    g.beginPath()
    g.arc(64, 64, r, 0, Math.PI * 2)
  }
  circle(40)
  g.fillStyle = hollow ? paper : fill
  g.fill()
  g.lineWidth = hollow ? 10 : 5
  g.strokeStyle = hollow ? fill : paper
  if (hollow) circle(35)
  g.stroke()
  if (marked) {
    circle(52)
    g.lineWidth = 5
    g.strokeStyle = ink
    g.stroke()
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  cache.set(key, t)
  return t
}

/** Everything that touches the scene, in one object built once per mount. */
function createScene(host: HTMLDivElement, props: () => Graph3DProps, select: (id: string | null) => void) {
  const labelRenderer = new CSS2DRenderer()
  const fg = new ForceGraph3D(host, {
    controlType: 'orbit',
    // preserveDrawingBuffer: so the view can be read back for PNG export.
    rendererConfig: { antialias: true, alpha: true, preserveDrawingBuffer: true },
    extraRenderers: [labelRenderer] as never, // typed as a full WebGL renderer; only render and setSize are used
  }) as unknown as ForceGraph3DInstance<SimNode, Link>
  const controls = fg.controls() as OrbitControls
  const camera = fg.camera() as PerspectiveCamera
  camera.fov = FOV
  camera.updateProjectionMatrix()

  const sims = new Map<string, SimNode>()
  const links = new Map<string, Link>()
  const parts = new Map<string, Parts>()
  const textures = new Map<string, CanvasTexture>()
  const rings = new Group()
  let degree = new Map<string, number>()
  let maxRing = 1
  let hover: string | null = null
  let over = false
  let dragging = false
  let idleUntil = 0
  /** Set while nodes travel out from the centre. */
  let assembly: { start: number; targets: Map<SimNode, [number, number, number]> } | null = null
  let assemblePending = false

  const visible = (n: SimNode) => !props().hidden.has(n.kind)
  const position = (n: SimNode): [number, number, number] => assembly?.targets.get(n) ?? [n.x ?? 0, n.y ?? 0, n.z ?? 0]

  // --- camera ---------------------------------------------------------------------------------
  const size = () => ({ w: Math.max(1, host.clientWidth), h: Math.max(1, host.clientHeight) })
  const azimuth = () => Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z)
  const fly = (target: Vector3, distance: number, az: number, ms: number) => {
    const flat = distance * Math.cos(ELEVATION)
    fg.cameraPosition({ x: target.x + flat * Math.sin(az), y: target.y + distance * Math.sin(ELEVATION), z: target.z + flat * Math.cos(az) }, target, reduced() ? 0 : ms)
  }
  /** Width over height of what the overlays leave free. */
  const aspect = () => {
    const { w, h } = size()
    return Math.max(0.5, (w - props().insetLeft - props().insetRight) / h)
  }
  const homeDistance = () => {
    const radius = ringRadius(maxRing) + 12
    return Math.max(radius / (HALF_FOV * aspect()), (radius * 0.72) / HALF_FOV) * 1.1
  }
  const offsetView = () => {
    const { w, h } = size()
    // Centre in what the overlays leave free, and below the title.
    camera.setViewOffset(w, h, (props().insetRight - props().insetLeft) / 2, 20, w, h)
  }
  /** To the selected node's neighbourhood, or back to the whole graph. */
  const frame = (ms: number, az = azimuth()) => {
    offsetView()
    const { selectedId, focus, edges } = props()
    const node = selectedId ? sims.get(selectedId) : undefined
    if (!node || !focus) return fly(new Vector3(0, 0, 0), homeDistance(), az, ms)
    const at = new Vector3(...position(node))
    let spread = 0
    for (const id of neighbourhood(edges, node.id)) {
      const other = sims.get(id)
      if (other) spread = Math.max(spread, at.distanceTo(new Vector3(...position(other))))
    }
    // Turn the node to face the viewer: look from its side of the centre.
    const facing = Math.hypot(at.x, at.z) > 1 ? Math.atan2(at.x, at.z) : az
    // Far enough for the neighbourhood to fit what the panel leaves free.
    fly(at, Math.max(320, Math.min(homeDistance() * 1.2, (spread * 0.85) / (HALF_FOV * Math.min(1, aspect())))), facing, ms)
  }

  // --- painting -------------------------------------------------------------------------------
  const linkColor = () => {
    const ink = cssColor('--foreground')
    const soft = cssColor('--muted-foreground')
    return (l: Link) => {
      if (l.onRoute) return ink
      const { selectedId, focus } = props()
      const touching = !!selectedId && (endId(l.source) === selectedId || endId(l.target) === selectedId)
      if (selectedId && focus) return rgba(soft, touching ? 0.85 : 0.04)
      if (touching) return rgba(ink, 0.8)
      return rgba(soft, l.strength === 'essential' ? 0.6 : l.strength === 'optional' ? 0.24 : 0.38)
    }
  }
  const paintLinks = () => {
    const shown = (x: string | SimNode) => {
      const n = sims.get(endId(x))
      return !!n && visible(n)
    }
    fg.linkColor(linkColor()).linkVisibility((l) => shown(l.source) && shown(l.target))
  }
  const paintRings = () => {
    for (const line of rings.children as LineLoop[]) line.geometry.dispose()
    rings.clear()
    const material = new LineBasicMaterial({ color: cssColor('--border'), depthWrite: false })
    const centres = [...sims.values()].filter((n) => n.ring === 0).length
    for (const ring of new Set([...sims.values()].map((n) => n.ring))) {
      const r = ringRadius(ring, centres)
      if (!r) continue
      const points = Array.from({ length: 128 }, (_, i) => new Vector3(r * Math.sin((i / 128) * Math.PI * 2), 0, r * Math.cos((i / 128) * Math.PI * 2)))
      rings.add(new LineLoop(new BufferGeometry().setFromPoints(points), material))
    }
  }

  /** Node discs, fading and labels. Cheap enough to run on a timer while the camera moves. */
  const paintNodes = () => {
    const { selectedId, focus, mode } = props()
    const near = selectedId ? neighbourhood(props().edges, selectedId) : null
    const { w, h } = size()
    const right = w - props().insetRight
    const centre = camera.position.distanceTo(controls.target)
    const boxes: LabelBox[] = []
    const placed = new Map<string, { pad: number; left: boolean }>()
    for (const [id, p] of parts) {
      const n = sims.get(id)
      if (!n) continue
      const radius = nodeRadius(degree.get(id) ?? 0)
      const dim = !!near && focus && !near.has(id)
      const distance = camera.position.distanceTo(p.sprite.position)
      p.sprite.visible = visible(n)
      p.sprite.scale.setScalar(radius * 3.2)
      const marked = id === selectedId || id === hover || !!n.onRoute || (!!n.isStart && mode === 'map')
      const material = p.sprite.material
      const map = discTexture(textures, cssColor(kindVar(n.kind)), isGroup(n.kind), marked)
      if (material.map !== map) {
        material.map = map
        material.needsUpdate = true
      }
      // Far nodes recede, as if seen through more air.
      material.opacity = dim ? 0.1 : Math.max(0.45, Math.min(1, 1 - (distance - centre) / (ringRadius(maxRing) * 3)))

      p.label.visible = false
      const wanted = id === selectedId || id === hover || n.onRoute || n.isStart || (mode === 'map' ? n.ring <= 1 : n.ring === 1) || (focus && !!near?.has(id))
      if (!wanted || dim || !visible(n) || !p.sprite.parent) continue
      const screen = fg.graph2ScreenCoords(p.sprite.position.x, p.sprite.position.y, p.sprite.position.z)
      const pad = (radius * (h / 2)) / (distance * HALF_FOV) + 4
      const priority = id === selectedId ? 90 : n.isStart ? 70 : n.onRoute ? 65 : near?.has(id) ? 40 + (degree.get(id) ?? 0) / 100 : 30 - n.ring + (degree.get(id) ?? 0) / 100
      const width = p.el.textContent!.length * 6.4 + 4
      const left = screen.x + pad + width > right // no room: write it on the other side
      placed.set(id, { pad, left })
      boxes.push({ id, x: left ? screen.x - pad - width : screen.x + pad, y: screen.y, w: width, priority, force: id === selectedId || id === hover })
    }
    for (const id of pickLabels(boxes)) {
      const p = parts.get(id)!
      const { pad, left } = placed.get(id)!
      p.label.visible = true
      p.label.center.x = left ? 1 : 0
      p.el.style.padding = left ? `0 ${pad}px 0 0` : `0 0 0 ${pad}px`
      p.el.classList.toggle('graph-label-strong', id === selectedId || (!!sims.get(id)?.isStart && mode === 'map'))
    }
  }

  const rotation = () => {
    const { turning, selectedId } = props()
    controls.autoRotate = turning && !selectedId && !over && !dragging && !assembly && !reduced() && Date.now() >= idleUntil
    host.dataset.rotating = String(controls.autoRotate)
  }

  // --- the engine -----------------------------------------------------------------------------
  const pinAll = () => {
    for (const n of sims.values()) {
      n.fx = n.x
      n.fy = n.y
      n.fz = n.z
    }
  }
  const finishAssembly = () => {
    if (!assembly) return
    for (const [n, [x, y, z]] of assembly.targets) Object.assign(n, { x, y, z, fx: x, fy: y, fz: z })
    assembly = null
    fg.cooldownTicks(0) // the next frame stops the engine
  }
  fg.onEngineTick(() => {
    if (assemblePending) {
      // The first frame after the warm-up: remember where everything belongs, then start at the centre.
      assemblePending = false
      assembly = { start: performance.now(), targets: new Map([...sims.values()].map((n) => [n, [n.x ?? 0, n.y ?? 0, n.z ?? 0]])) }
    }
    if (!assembly) return
    const t = (performance.now() - assembly.start) / ASSEMBLE_MS
    for (const [n, [x, y, z]] of assembly.targets) {
      const k = ease(Math.max(0, Math.min(1, (t - Math.max(0, n.ring - 1) * 0.14) / 0.72)))
      Object.assign(n, { x: x * k, y: y * k, z: z * k, fx: x * k, fy: y * k, fz: z * k })
    }
    if (t >= 1) finishAssembly()
  })
  fg.onEngineStop(() => {
    if (!assembly && !assemblePending) pinAll()
  })

  fg.width(host.clientWidth)
    .height(host.clientHeight)
    .backgroundColor('rgba(0,0,0,0)')
    .showNavInfo(false)
    .nodeLabel(() => '')
    .linkLabel(() => '')
    .linkOpacity(1)
    .linkWidth((l) => (l.onRoute ? 1.2 : 0))
    .nodeThreeObject((n) => {
      const sprite = new Sprite(new SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false }))
      sprite.renderOrder = 20 // discs over lines, as drawn on paper
      const el = document.createElement('div')
      el.className = 'graph-label'
      el.textContent = n.stop ? `${n.stop}. ${n.label}` : n.label
      const label = new CSS2DObject(el)
      label.center.set(0, 0.5)
      label.visible = false
      sprite.add(label)
      parts.set(n.id, { sprite, label, el })
      return sprite
    })
    .onNodeClick((n) => {
      if (visible(n)) select(n.id)
    })
    .onNodeHover((n) => {
      hover = n && visible(n) ? n.id : null
      paintNodes()
    })
    .onBackgroundClick(() => select(null))
    .onNodeDragEnd((n) => {
      n.fx = n.x
      n.fy = n.y
      n.fz = n.z
    })

  // Each ring is one step from the start; a mild pull to the plane keeps the rings legible.
  fg.d3Force('center', null as never)
  fg.d3Force('ring', forceRadial<SimNode>((n) => ringRadius(n.ring, [...sims.values()].filter((x) => x.ring === 0).length)).strength(0.9))
  fg.d3Force('flat', forceY(0).strength(0.12))
  fg.d3Force('charge')?.strength(-90)
  fg.d3Force('link')?.strength(0.04)

  fg.scene().add(rings)
  controls.autoRotateSpeed = TURN_SPEED
  controls.minDistance = 120
  controls.maxDistance = 4000

  const feed = () => fg.graphData({ nodes: [...sims.values()], links: [...links.values()] })

  /** New data: the first lot assembles; later lots grow out of the node they hang from. */
  const update = () => {
    const { nodes, edges, rings: ringOf, mode } = props()
    degree = degrees(edges)
    const fresh: SimNode[] = []
    for (const n of nodes) {
      const old = sims.get(n.id)
      if (old) Object.assign(old, n, { ring: ringOf.get(n.id) ?? 0 })
      else fresh.push({ ...n, ring: ringOf.get(n.id) ?? 0 })
    }
    for (const e of edges) if (!links.has(e.id)) links.set(e.id, { id: e.id, source: e.source, target: e.target, strength: e.strength, onRoute: e.onRoute })
    maxRing = Math.max(1, ...ringOf.values())
    const first = sims.size === 0
    if (first) {
      for (const n of fresh) sims.set(n.id, n)
      // Seen before: put every node back where it was, pinned, with no assembly.
      const saved = kept.get(props().memo)
      for (const n of fresh) {
        const at = saved?.get(n.id)
        if (at) Object.assign(n, { x: at[0], y: at[1], z: at[2], fx: at[0], fy: at[1], fz: at[2] })
      }
      const centre = fresh.filter((n) => n.ring === 0)
      if (mode === 'map' && centre.length === 1) Object.assign(centre[0], { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 0 })
      assemblePending = !saved && !reduced()
      fg.warmupTicks(saved ? 0 : 250).cooldownTicks(saved || reduced() ? 0 : Infinity)
    } else if (fresh.length) {
      finishAssembly()
      const anchor = anchorFor(new Set(sims.keys()), edges)
      for (const n of mergeExpansion([...sims.values()], fresh, anchor)) sims.set(n.id, n)
      fg.warmupTicks(reduced() ? 80 : 0).cooldownTicks(reduced() ? 0 : 80)
    } else {
      fg.warmupTicks(0)
    }
    feed()
    paintRings()
    paintLinks()
    if (first) frame(0, 0.6)
  }

  // --- wiring ---------------------------------------------------------------------------------
  const resize = new ResizeObserver(() => {
    fg.width(host.clientWidth).height(host.clientHeight)
    frame(0)
  })
  resize.observe(host)
  // Dark mode flips the CSS variables: repaint.
  const theme = new MutationObserver(() => {
    paintRings()
    paintLinks()
    paintNodes()
  })
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  const timer = setInterval(() => {
    rotation()
    paintNodes()
  }, 150)
  const enter = () => {
    over = true
    rotation()
  }
  const leave = () => {
    over = false
    hover = null
    idleUntil = Date.now() + RESUME_MS
  }
  const start = () => {
    dragging = true
    rotation()
  }
  const end = () => {
    dragging = false
    idleUntil = Date.now() + RESUME_MS
  }
  host.addEventListener('pointerenter', enter)
  host.addEventListener('pointerleave', leave)
  controls.addEventListener('start', start)
  controls.addEventListener('end', end)
  host.dataset.rotating = 'false'

  /** The WebGL frame and the DOM names are two layers: draw both into one canvas. */
  const snapshot = () => {
    const renderer = fg.renderer()
    const composer = fg.postProcessingComposer()
    const ratio = renderer.getPixelRatio()
    const draw = (r: number) => {
      renderer.setPixelRatio(r)
      composer.setPixelRatio(r)
      composer.render()
    }
    const { w, h } = size()
    const out = document.createElement('canvas')
    out.width = w * 2
    out.height = h * 2
    const g = out.getContext('2d')!
    g.fillStyle = cssColor('--background')
    g.fillRect(0, 0, out.width, out.height)
    draw(2)
    g.drawImage(renderer.domElement, 0, 0, out.width, out.height)
    draw(ratio)
    g.scale(2, 2)
    g.lineJoin = 'round'
    g.lineWidth = 4
    g.textBaseline = 'middle'
    g.strokeStyle = cssColor('--background')
    g.fillStyle = cssColor('--foreground')
    for (const { sprite, label, el } of parts.values()) {
      if (!label.visible || !sprite.visible) continue
      const at = fg.graph2ScreenCoords(sprite.position.x, sprite.position.y, sprite.position.z)
      const style = getComputedStyle(el)
      const left = label.center.x === 1 // written on the left of its node
      const pad = parseFloat(left ? el.style.paddingRight : el.style.paddingLeft) || 0
      g.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
      g.textAlign = left ? 'right' : 'left'
      const x = at.x + (left ? -pad : pad)
      g.strokeText(el.textContent ?? '', x, at.y)
      g.fillText(el.textContent ?? '', x, at.y)
    }
    return out
  }

  const handle: Graph3DHandle = {
    snapshot,
    zoom: (factor) => {
      const to = camera.position.clone().sub(controls.target).multiplyScalar(1 / factor).add(controls.target)
      fg.cameraPosition(to, controls.target.clone(), reduced() ? 0 : 200)
      idleUntil = Date.now() + RESUME_MS
    },
    reset: () => frame(700, 0.6),
    tidy: () => {
      finishAssembly()
      const map = props().mode === 'map'
      const centre = [...sims.values()].filter((n) => n.ring === 0)
      for (const n of sims.values()) {
        if (map && centre.length === 1 && n.ring === 0) continue
        delete n.fx
        delete n.fy
        delete n.fz
      }
      fg.warmupTicks(reduced() ? 250 : 0).cooldownTicks(reduced() ? 0 : 150)
      feed()
      frame(700)
    },
  }

  return {
    handle,
    update,
    frame,
    repaint: () => {
      paintLinks()
      paintNodes()
      rotation()
    },
    destroy: () => {
      finishAssembly()
      // Only a settled layout (every node pinned) is worth keeping.
      const settled = [...sims.values()].flatMap((n): [string, [number, number, number]][] => (n.fx === undefined ? [] : [[n.id, [n.fx, n.fy!, n.fz!]]]))
      if (settled.length === sims.size && sims.size > 0) kept.set(props().memo, new Map(settled))
      clearInterval(timer)
      resize.disconnect()
      theme.disconnect()
      host.removeEventListener('pointerenter', enter)
      host.removeEventListener('pointerleave', leave)
      const renderer = fg.renderer()
      fg._destructor()
      renderer.forceContextLoss() // browsers cap live WebGL contexts
      for (const t of textures.values()) t.dispose()
      host.replaceChildren()
    },
  }
}

export default function Graph3D(props: Graph3DProps) {
  const host = useRef<HTMLDivElement>(null)
  const scene = useRef<ReturnType<typeof createScene> | null>(null)
  const latest = useRef(props)
  // First, so the effects below read this render's props.
  useEffect(() => {
    latest.current = props
  })
  const select = useEffectEvent(props.onSelect)
  const fail = useEffectEvent(props.onFail)
  const { nodes, edges, rings, selectedId, focus, hidden, turning, insetLeft, insetRight, ref } = props

  useEffect(() => {
    try {
      scene.current = createScene(host.current!, () => latest.current, (id) => select(id))
    } catch (e) {
      console.error(e)
      fail()
      return
    }
    return () => {
      scene.current?.destroy()
      scene.current = null
    }
  }, [])

  useEffect(() => scene.current?.update(), [nodes, edges, rings])
  useEffect(() => scene.current?.repaint(), [selectedId, focus, hidden, turning])
  // A pick flies there; an overlay opening or closing only re-centres. One effect, because a pick
  // does both and the second move would cut the first one short.
  const pick = `${selectedId}|${focus}`
  const framed = useRef(pick)
  useEffect(() => {
    scene.current?.frame(framed.current === pick ? 200 : 700)
    framed.current = pick
  }, [pick, insetLeft, insetRight])
  useImperativeHandle(ref, () => ({
    zoom: (f) => scene.current?.handle.zoom(f),
    reset: () => scene.current?.handle.reset(),
    tidy: () => scene.current?.handle.tidy(),
    snapshot: () => scene.current?.handle.snapshot() ?? null,
  }), [])

  return <div ref={host} aria-hidden className="isolate h-full w-full cursor-grab active:cursor-grabbing" />
}
