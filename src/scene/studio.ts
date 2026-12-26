import {
  BatchedMesh,
  Mesh,
  NeutralToneMapping,
  PCFShadowMap,
  PMREMGenerator,
  Texture,
  WebGLRenderer,
  type Material,
  type Object3D,
  type WebGLRenderTarget,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import type { QualityLook } from './quality'

// What the big table and the small showcase have in common.

export const isCalm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export function makeRenderer({ power }: QualityLook, { alpha = false } = {}): WebGLRenderer {
  const renderer = new WebGLRenderer({ antialias: true, alpha, powerPreference: power })
  renderer.toneMapping = NeutralToneMapping
  // Three.js r182 folded the former PCFSoftShadowMap into this one.
  Object.assign(renderer.shadowMap, { enabled: true, type: PCFShadowMap })
  return renderer
}

/** Calls `draw` in every frame for as long as the page can be seen. Returns how to put an end to it. */
export function keepDrawing(renderer: WebGLRenderer, draw: (time: number) => void): () => void {
  const follow = () => renderer.setAnimationLoop(document.hidden ? null : draw)
  document.addEventListener('visibilitychange', follow)
  follow()
  return () => {
    document.removeEventListener('visibilitychange', follow)
    renderer.setAnimationLoop(null)
  }
}

/** Soft light from all sides. It only exists on the graphics card, so it has to be made again when that forgets. */
export function makeRoomLight(renderer: WebGLRenderer): WebGLRenderTarget {
  const generator = new PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const light = generator.fromScene(room, 0.04)
  room.dispose()
  generator.dispose()
  return light
}

export function releasePaint(material: Material): void {
  for (const value of Object.values(material)) if (value instanceof Texture) value.dispose()
  material.dispose()
}

/** Hands back what a model took from the graphics card, except for the paints that are still needed. */
export function release(model: Object3D, kept: readonly Material[] = []): void {
  model.traverse((part) => {
    if (!(part instanceof Mesh)) return
    part.geometry.dispose()
    if (part instanceof BatchedMesh) part.dispose()
    if (!kept.includes(part.material)) releasePaint(part.material)
  })
}

export function closeRenderer(renderer: WebGLRenderer): void {
  renderer.setAnimationLoop(null)
  renderer.dispose()
  // A browser allows a few contexts only, and would keep this one until its next clean-up.
  renderer.forceContextLoss()
  renderer.domElement.remove()
}
