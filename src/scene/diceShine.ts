import { Color, Vector2, Vector3, Vector4, type MeshStandardMaterial, type Object3D } from 'three'
import type { DiceSet } from '../engine/types'
import { DIE_SIZE } from './modelsBuilder'

// A light that passes over both dice as soon as they lie still. It is part of their own material, so it follows every
// edge, and each set catches it in the way of what it is made of.

interface Look {
  color: Color
  /** How much of it there is, and how wide it is on the big table. */
  strength: number
  width: number
  /** 0 when all of a die catches it, 1 when nothing but its edges do. */
  edges: number
  /** How much it leans over on its way from the left to the right. */
  lean: number
  ms: number
}

const LOOKS: Record<DiceSet, Look> = {
  /** A glance along the rounded edges of ivory. */
  CREAM: { color: new Color('#ffffff'), strength: 2.4, width: 0.16, edges: 1, lean: 0.25, ms: 420 },
  /** The sheen of a glaze. */
  CERAMIC: { color: new Color('#eaf6ff'), strength: 0.7, width: 0.13, edges: 0, lean: -0.45, ms: 640 },
  /** A ray of warm evening light, aslant. */
  WOOD: { color: new Color('#ffb648'), strength: 0.8, width: 0.08, edges: 0, lean: 0.95, ms: 700 },
  /** Gold that lights up along its edges, and hardly in between, so that its red stays red. */
  DRAGON: { color: new Color('#ffc94a'), strength: 1.25, width: 0.2, edges: 0.93, lean: 0.55, ms: 760 },
}
/** From the middle of the two of them to where it comes from, and to where it goes. */
const REACH = 1.45

export class DiceShine {
  private readonly uniforms = {
    /** The plane that it is in at the moment: which way it faces, and how far it is from the middle of the world. */
    shineAt: { value: new Vector4() },
    shineColor: { value: new Color(0) },
    /** Width, and how much of it is left for the edges only. */
    shineLook: { value: new Vector2(1, 0) },
  }

  constructor(material: MeshStandardMaterial) {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms)
      shader.vertexShader = `varying vec3 vOnDie;\nvarying vec3 vInWorld;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvOnDie = position;\nvInWorld = (modelMatrix * vec4(position, 1.0)).xyz;',
      )
      shader.fragmentShader =
        `varying vec3 vOnDie;\nvarying vec3 vInWorld;\nuniform vec4 shineAt;\nuniform vec3 shineColor;\nuniform vec2 shineLook;\n${shader.fragmentShader}`.replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          {
            // On an edge, two of the three are close to the outside.
            vec3 out3 = abs(vOnDie) * ${(2 / DIE_SIZE).toFixed(4)};
            float most = max(max(out3.x, out3.y), out3.z);
            float second = out3.x + out3.y + out3.z - most - min(min(out3.x, out3.y), out3.z);
            float off = (dot(shineAt.xyz, vInWorld) - shineAt.w) / shineLook.x;
            // Mother-of-pearl is half a metal, as nothing else is, and wanders between rose and pale green.
            float pearl = smoothstep(0.15, 0.3, metalnessFactor) * (1.0 - smoothstep(0.4, 0.55, metalnessFactor));
            float slant = dot(normal, normalize(vViewPosition)) * 1.6 + dot(vOnDie, vec3(2.2, 2.9, 1.7));
            diffuseColor.rgb *= mix(vec3(1.0), 0.92 + vec3(0.1, 0.09, 0.07) * cos(6.2832 * (slant + vec3(0.0, 0.45, 0.6))), pearl);
            totalEmissiveRadiance += shineColor * exp(-off * off) * mix(1.0, smoothstep(0.7, 0.88, second), shineLook.y);
          }`,
        )
    }
  }

  /** `since`: milliseconds since the dice of that `set` came to rest around `middle`, which is a place in `cup`. */
  pass(set: DiceSet, since: number, cup: Object3D, middle: Vector3): void {
    const { color, strength, width, edges, lean, ms } = LOOKS[set]
    const { shineAt, shineColor, shineLook } = this.uniforms
    const t = since / ms
    if (!(t > 0 && t < 1)) return void shineColor.value.set(0)
    shineColor.value.copy(color).multiplyScalar(strength * Math.min(1, t / 0.12, (1 - t) / 0.12))
    shineLook.value.set(width, edges)
    way.set(1, lean, 0).normalize()
    from.copy(middle).addScaledVector(way, REACH * (2 * t - 1))
    cup.localToWorld(from)
    way.transformDirection(cup.matrixWorld)
    shineAt.value.set(way.x, way.y, way.z, way.dot(from))
  }
}

const [way, from] = [new Vector3(), new Vector3()]
