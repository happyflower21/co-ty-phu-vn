import { Mesh, MeshBasicMaterial } from 'three'
import { expect, it } from 'vitest'
import { Kit } from '../kit'
import type { Paints } from '../paints'

const clay = new MeshBasicMaterial() as unknown as Paints['clay']
/** Corners of one side of a box. */
const SIDE = 6

/** How much of a box is seen, and how much of it throws a shadow. */
function box(isShade: boolean, yaw?: number): { seen: number; casting: number } {
  const kit = new Kit()
  kit.box(clay, [1, 1, 1], [0, 0, 0], { soft: 0, isShade })
  const { geometry } = kit.build(yaw).children[0] as Mesh
  return { seen: geometry.index!.count - geometry.drawRange.start, casting: geometry.userData.casting }
}

it('leaves the underside out of the picture, and the top out of the shadow', () => {
  expect(box(false)).toEqual({ seen: 5 * SIDE, casting: 5 * SIDE })
})

it('leaves every side that the sun always shines on out of the shadow of what never turns', () => {
  // The sun stands at the front on the left, so only the right, the back and the underside are left.
  expect(box(false, 0)).toEqual({ seen: 5 * SIDE, casting: 3 * SIDE })
})

it('does not show what is only there for its shadow', () => {
  expect(box(true)).toEqual({ seen: 0, casting: 5 * SIDE })
})
