import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, MeshBasicMaterial, Vector3, type Texture } from 'three'

// Strokes of a dry brush in the air: what the corners of a die leave behind them while it rolls.

/** Pieces that a stroke is made of. */
const PIECES = 26

export class DiceSwirl {
  readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>
  private readonly most: number
  private count = 0

  constructor(bristles: Texture, most: number) {
    this.most = most
    const shape = new BufferGeometry()
    const points = most * (PIECES + 1) * 2
    for (const [name, size] of [['position', 3], ['color', 4], ['uv', 2], ['along', 3], ['wide', 1]] as const) shape.setAttribute(name, new BufferAttribute(new Float32Array(points * size), size))
    const corners: number[] = []
    for (let i = 0; i < points; i += 2) {
      shape.attributes.uv.setXY(i, ((i / 2) % (PIECES + 1)) / PIECES, 0)
      shape.attributes.uv.setXY(i + 1, ((i / 2) % (PIECES + 1)) / PIECES, 1)
      if ((i / 2) % (PIECES + 1) < PIECES) corners.push(i, i + 1, i + 2, i + 2, i + 1, i + 3)
    }
    shape.setIndex(corners)
    const material = new MeshBasicMaterial({ map: bristles, vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false })
    // What is not flat on the ground turns its full width to the viewer all along, as a stroke on paper would.
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = `attribute vec3 along;\nattribute float wide;\n${shader.vertexShader}`.replace(
        '#include <project_vertex>',
        `vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
        vec2 way = (modelViewMatrix * vec4(along, 0.0)).xy;
        // Where it comes straight at the viewer it gets thin, or it would fold over itself.
        mvPosition.xy += vec2(-way.y, way.x) / max(length(way), 1e-5) * wide * smoothstep(0.1, 0.6, length(way) / max(length(along), 1e-5));
        gl_Position = projectionMatrix * mvPosition;`,
      )
    }
    this.mesh = new Mesh(shape, material)
    this.mesh.frustumCulled = false
  }

  /** Takes all strokes away. */
  clear(): void {
    this.count = 0
    this.show()
  }

  /** `at` puts `point` as far from the head of the stroke as `s` says, from 0 to 1. One that lies flat sets `side` as well: the way it is wide there. */
  add([head, tail]: readonly [Color, Color], width: number, opacity: number, at: (s: number, point: Vector3, side: Vector3) => void): void {
    if (opacity <= 0 || this.count >= this.most) return
    const { position, color, along, wide } = this.mesh.geometry.attributes
    const start = this.count++ * (PIECES + 1) * 2
    for (let i = 0; i <= PIECES; i++) {
      const s = i / PIECES
      at(s, point, side.set(0, 0, 0))
      // Pressed down at once, and lifted slowly.
      const half = (width / 2) * Math.min(1, 0.25 + s * 7) * (1 - 0.75 * s)
      const isFlat = side.lengthSq() > 0
      side.setLength(half)
      // From the one before to this one; the first piece gets the way of the second.
      way.subVectors(point, before)
      before.copy(point)
      ink.lerpColors(head, tail, s)
      for (const [k, sign] of [[0, -1], [1, 1]] as const) {
        position.setXYZ(start + 2 * i + k, point.x + sign * side.x, point.y + sign * side.y, point.z + sign * side.z)
        color.setXYZW(start + 2 * i + k, ink.r, ink.g, ink.b, opacity * (1 - s) ** 1.2)
        wide.setX(start + 2 * i + k, isFlat ? 0 : sign * half)
        for (const j of i === 1 ? [0, 1] : [i]) along.setXYZ(start + 2 * j + k, way.x, way.y, way.z)
      }
    }
    for (const attribute of [position, color, along, wide]) attribute.needsUpdate = true
    this.show()
  }

  private show(): void {
    this.mesh.visible = this.count > 0
    this.mesh.geometry.setDrawRange(0, this.count * PIECES * 6)
  }
}

const [point, side, way, before] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()]
const ink = new Color()
