import { MeshStandardMaterial, type MeshStandardMaterialParameters } from 'three'
import type { Arena } from './print'
import { ARENA_SURFACES, coinEdges, limewash, oak, roofTiles } from './textures'

export type Paints = ReturnType<typeof mixPaints>

/** Vertex colors, so that one material can carry every shade of the pieces made from it. */
const paint = (look: MeshStandardMaterialParameters) => new MeshStandardMaterial({ vertexColors: true, ...look })

/** The rim of the tray, the top of it, and the frame around the board. */
function tablePaints(arena: Arena, plainOak: MeshStandardMaterial) {
  if (arena === 'OAK') {
    const lacquer = paint({ color: '#6b241a', roughness: 0.46 })
    return { rim: lacquer, tray: lacquer, frame: plainOak }
  }
  const { tray, frame } = ARENA_SURFACES[arena]()
  const { rim, bumpScale } = {
    CEMENT: { rim: { color: '#7a4a2b', roughness: 0.5 }, bumpScale: 0.8 },
    CERAMIC: { rim: { color: '#e9eee9', roughness: 0.24 }, bumpScale: 0.25 },
    BROCADE: { rim: { color: '#4a2d1b', roughness: 0.55 }, bumpScale: 1.4 },
  }[arena]
  const paints = { rim: paint(rim), tray: paint({ ...tray, bumpScale }), frame: paint({ ...frame, bumpScale }) }
  paints.frame.userData.isBand = true
  return paints
}

/** The few materials that everything on the table is made of. */
export function mixPaints(arena: Arena = 'OAK') {
  const plainOak = paint({ ...oak(), bumpScale: 1.1 })
  const paints = {
    ...tablePaints(arena, plainOak),
    /** Hand-painted clay: matte. */
    clay: paint({ roughness: 0.84 }),
    /** Glazed ceramic. */
    glaze: paint({ roughness: 0.3 }),
    /** Lights itself a little: the underside of a cloud is never dark. */
    cotton: paint({ roughness: 1, emissive: '#e4ecec', emissiveIntensity: 0.42 }),
    /** Brass, copper, steel and gold, told apart by color. */
    metal: paint({ roughness: 0.36, metalness: 0.7 }),
    /** The outside of a stack of coins. */
    coins: paint({ map: coinEdges(), roughness: 0.36, metalness: 0.7 }),
    oak: plainOak,
    wall: paint({ ...limewash(), bumpScale: 0.8 }),
    roof: paint({ ...roofTiles(), bumpScale: 2.4 }),
    /** Pale roof tiles, for glazes in the colors of the players. */
    shingles: paint({ ...roofTiles(true), bumpScale: 2.4 }),
    glass: paint({ roughness: 0.08, transparent: true, opacity: 0.34, depthWrite: false }),
  }
  // How often the texture repeats per unit. Boxes scale it to their size; see Kit.box.
  paints.oak.userData.perUnit = 0.4
  paints.wall.userData.perUnit = 0.7
  return paints
}
