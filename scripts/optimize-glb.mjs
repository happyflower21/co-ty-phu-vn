// Makes models from tmp_assets/raw_glb/ light enough for the game and puts them into public/models/.
//
//   node scripts/optimize-glb.mjs [name ...]
//
// Whatever is newer in public/models/ than its original is left alone, unless it is asked for by name.

import { existsSync, mkdirSync, readdirSync, renameSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { clearNodeTransform, dedup, draco, flatten, getBounds, join as joinParts, prune, simplify, textureCompress, transformMesh, weld } from '@gltf-transform/functions'
import draco3d from 'draco3dgltf'
import { MeshoptSimplifier } from 'meshoptimizer'
import sharp from 'sharp'

const FROM = join(import.meta.dirname, '../tmp_assets/raw_glb')
const TO = join(import.meta.dirname, '../public/models')
const FACES = 4500
const TEXTURE = 512
const MOST_BYTES = 600 * 1024

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(),
  'draco3d.encoder': await draco3d.createEncoderModule(),
})

const primitivesOf = (document) => document.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives())
const facesOf = (document) =>
  primitivesOf(document).reduce((sum, part) => sum + (part.getIndices() ?? part.getAttribute('POSITION')).getCount() / 3, 0)

/** One unit at its largest, in the middle, with its base on the ground. */
function stand(document) {
  for (const node of document.getRoot().listNodes()) clearNodeTransform(node)
  const { min, max } = getBounds(document.getRoot().listScenes()[0])
  const scale = 1 / Math.max(...max.map((edge, i) => edge - min[i]))
  const shift = [-(min[0] + max[0]) / 2, -min[1], -(min[2] + max[2]) / 2].map((way) => way * scale)
  // By columns.
  const matrix = [scale, 0, 0, 0, 0, scale, 0, 0, 0, 0, scale, 0, ...shift, 1]
  for (const mesh of document.getRoot().listMeshes()) transformMesh(mesh, matrix)
}

export async function optimize(from, to) {
  const document = await io.read(from)
  await document.transform(dedup(), flatten(), joinParts(), weld())
  await MeshoptSimplifier.ready
  // Seams of the picture on it keep a mesh from getting much smaller in one go, so it gets a few, each less exact.
  for (const error of [0.005, 0.02, 0.06, 0.15]) {
    const faces = facesOf(document)
    if (faces > FACES * 1.05) await document.transform(simplify({ simplifier: MeshoptSimplifier, ratio: FACES / faces, error }))
  }
  stand(document)
  await document.transform(
    prune(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [TEXTURE, TEXTURE], quality: 82 }),
    draco({ method: 'edgebreaker' }),
  )
  // Never half a file where the game would find it.
  await io.write(`${to}.part.glb`, document)
  renameSync(`${to}.part.glb`, to)
  return { faces: Math.round(facesOf(document)), bytes: statSync(to).size }
}

if (process.argv[1] === import.meta.filename) {
  const asked = process.argv.slice(2)
  mkdirSync(TO, { recursive: true })
  for (const file of existsSync(FROM) ? readdirSync(FROM).filter((name) => name.endsWith('.glb')) : []) {
    const name = basename(file, '.glb')
    const [from, to] = [join(FROM, file), join(TO, file)]
    if (asked.length ? !asked.includes(name) : existsSync(to) && statSync(to).mtimeMs >= statSync(from).mtimeMs) continue
    try {
      const { faces, bytes } = await optimize(from, to)
      console.log(`${name}: ${faces} faces, ${Math.round(bytes / 1024)} KB${bytes > MOST_BYTES ? ' (more than wanted)' : ''}`)
    } catch (error) {
      console.error(`${name}: ${error.message}`)
      process.exitCode = 1
    }
  }
}
