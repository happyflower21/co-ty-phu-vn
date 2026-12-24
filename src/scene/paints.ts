import { MeshStandardMaterial, type MeshStandardMaterialParameters } from 'three'
import { limewash, oak, roofTiles } from './textures'

export type Paints = ReturnType<typeof mixPaints>

/** Vertex colors, so that one material can carry every shade of the pieces made from it. */
const paint = (look: MeshStandardMaterialParameters) => new MeshStandardMaterial({ vertexColors: true, ...look })

/** The few materials that everything on the table is made of. */
export function mixPaints() {
  const paints = {
    /** Hand-painted clay: matte. */
    clay: paint({ roughness: 0.84 }),
    /** Glazed ceramic. */
    glaze: paint({ roughness: 0.3 }),
    lacquer: paint({ roughness: 0.46 }),
    /** Lights itself a little: the underside of a cloud is never dark. */
    cotton: paint({ roughness: 1, emissive: '#e4ecec', emissiveIntensity: 0.42 }),
    /** Brass, copper, steel and gold, told apart by color. */
    metal: paint({ roughness: 0.36, metalness: 0.7 }),
    oak: paint({ ...oak(), bumpScale: 1.1 }),
    wall: paint({ ...limewash(), bumpScale: 0.8 }),
    roof: paint({ ...roofTiles(), bumpScale: 2.4 }),
    glass: paint({ roughness: 0.08, transparent: true, opacity: 0.34, depthWrite: false }),
  }
  // How often the texture repeats per unit. Boxes scale it to their size; see Kit.box.
  paints.oak.userData.perUnit = 0.4
  paints.wall.userData.perUnit = 0.7
  return paints
}
