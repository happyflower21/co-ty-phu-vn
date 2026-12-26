import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { Kit } from '../kit'
import type { Paints } from '../paints'
import { StillLife, UNSEEN } from '../stillLife'

const [clay, metal] = [new MeshBasicMaterial(), new MeshBasicMaterial()] as unknown as Paints['clay'][]

/** A house whose door throws no shadow, `at` on the board. */
function house(at: number): Group {
  const kit = new Kit()
  kit.withoutShadow(() => kit.box(clay, [0.1, 0.2, 0.02], [0, 0, 0.5], { soft: 0 }))
  kit.box(clay, [1, 1, 1], [0, 0, 0], { soft: 0 })
  kit.box(metal, [0.2, 0.2, 0.2], [0, 1, 0], { soft: 0 })
  const model = kit.build()
  model.position.x = at
  return model
}

const seen = (root: Group) => {
  const parts: Mesh[] = []
  root.traverseVisible((part) => part instanceof Mesh && part.layers.isEnabled(0) && parts.push(part))
  return parts
}

it('draws all models at once with one mesh per paint, and gives them back', () => {
  const [board, still] = [new Group(), new StillLife()]
  const models = [house(0), house(3)]
  board.add(still.root, ...models)
  still.show(models)
  expect(seen(board).map(({ material }) => material)).toEqual([clay, metal])
  expect(new Set(seen(board).map(({ parent }) => parent))).toEqual(new Set([still.root]))

  // Where they were, and still to be clicked on.
  const ray = new Raycaster(new Vector3(3, 9, 0), new Vector3(0, -1, 0))
  expect(ray.intersectObjects(seen(board))[0].point.y).toBeCloseTo(1.2)
  ray.layers.set(UNSEEN)
  expect(ray.intersectObjects(models)[0].object.parent).toBe(models[1])

  still.hide()
  expect(seen(board)).toHaveLength(4)

  const taller = house(3)
  taller.scale.y = 2
  models[1].removeFromParent()
  board.add(taller)
  still.forget()
  still.show([models[0], taller])
  ray.layers.set(0)
  expect(ray.intersectObjects(seen(board))[0].point.y).toBeCloseTo(2.4)
})

it('only draws into the shadow map what the sun does not shine on, and into the picture what can be seen', () => {
  const still = new StillLife()
  const models = [house(0), house(3)]
  new Group().add(still.root, ...models)
  still.show(models)
  const [{ geometry }] = seen(still.root)
  // The walls and the undersides of both houses, but none of their roofs and doors.
  expect(geometry.userData).toEqual({ hidden: 12, casting: 60 })
  const { index, attributes } = geometry
  const corners = Array.from({ length: index!.count }, (_, i) => index!.getX(i))
  const wide = corners.slice(0, 60).map((corner) => Math.abs(attributes.position.getX(corner)))
  expect(new Set(wide)).toEqual(new Set([0.5, 2.5, 3.5]))
  // Nobody can look at them from below.
  expect(corners.slice(0, 12).every((corner) => attributes.position.getY(corner) === 0)).toBe(true)
  expect(geometry.drawRange.start).toBe(12)
})

it('leaves alone what it cannot move', () => {
  const [still, bare] = [new StillLife(), new Mesh(new BoxGeometry().toNonIndexed(), metal)]
  new Group().add(still.root, bare)
  still.show([bare])
  expect([seen(still.root), bare.layers.isEnabled(0)]).toEqual([[], true])
})
