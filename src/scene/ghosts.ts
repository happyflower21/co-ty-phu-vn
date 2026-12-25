import { Color, Mesh, type Material, type MeshStandardMaterial, type Object3D } from 'three'

export interface Ghost {
  root: Object3D
  /** Between 0 and 1. */
  fade: (opacity: number) => void
  /** Takes it off the board. The shapes stay, for they are those of the model. */
  dispose: () => void
}

/**
 * A see-through copy of a model with a touch of `tint`, which throws no shadow. It has paints of its own, so that it
 * can fade while everything else made of the same clay stays as it is.
 */
export function ghostOf(model: Object3D, tint: string): Ghost {
  const paints = new Map<Material, MeshStandardMaterial>()
  const root = model.clone()
  root.traverse((part) => {
    if (!(part instanceof Mesh)) return
    let paint = paints.get(part.material)
    if (!paint) {
      paint = (part.material as MeshStandardMaterial).clone()
      Object.assign(paint, { transparent: true, depthWrite: false })
      paint.color.lerp(new Color(tint), 0.5)
      paints.set(part.material, paint)
    }
    Object.assign(part, { material: paint, castShadow: false, receiveShadow: false })
  })
  return {
    root,
    fade: (opacity) => {
      for (const paint of paints.values()) paint.opacity = opacity
      root.visible = opacity > 0
    },
    dispose: () => {
      root.removeFromParent()
      for (const paint of paints.values()) paint.dispose()
    },
  }
}
