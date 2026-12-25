import {
  Mesh,
  NeutralToneMapping,
  PCFShadowMap,
  PMREMGenerator,
  Sprite,
  Texture,
  WebGLRenderer,
  type Material,
  type Object3D,
  type WebGLRenderTarget,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

// What the big table and the small showcase have in common.

export const isCalm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export function makeRenderer({ alpha = false } = {}): WebGLRenderer {
  const renderer = new WebGLRenderer({ antialias: true, alpha, powerPreference: 'high-performance' })
  renderer.toneMapping = NeutralToneMapping
  // Three.js r182 folded the former PCFSoftShadowMap into this one.
  Object.assign(renderer.shadowMap, { enabled: true, type: PCFShadowMap })
  return renderer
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
    // All sprites share one shape.
    if (part instanceof Sprite) releasePaint(part.material)
    if (!(part instanceof Mesh)) return
    part.geometry.dispose()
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
