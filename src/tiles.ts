import * as THREE from 'three'

/** Metres along one side of a tile. */
const SIZE = 170
export type Tile = { mesh: THREE.Mesh; x: number; z: number; r: number; far: number }

const key = (x: number, z: number) => `${Math.floor(x / SIZE)},${Math.floor(z / SIZE)}`
const spread = (o: THREE.Mesh) => { if (o instanceof THREE.InstancedMesh) { if (!o.boundingSphere) o.computeBoundingSphere(); return o.boundingSphere!.radius } if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); return o.geometry.boundingSphere!.radius }
const like = (o: THREE.Mesh, m: THREE.Mesh) => { m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow; m.renderOrder = o.renderOrder; m.customDepthMaterial = o.customDepthMaterial; m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale); return m }

const splitCopies = (o: THREE.InstancedMesh): THREE.Mesh[] => {
  const cells = new Map<string, number[]>(), m = new THREE.Matrix4(), c = new THREE.Color()
  for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); const k = key(m.elements[12], m.elements[14]); cells.set(k, [...(cells.get(k) ?? []), i]) }
  return [...cells.values()].map(ids => {
    const im = new THREE.InstancedMesh(o.geometry, o.material, ids.length)
    ids.forEach((id, i) => { o.getMatrixAt(id, m); im.setMatrixAt(i, m); if (o.instanceColor) { o.getColorAt(id, c); im.setColorAt(i, c) } })
    im.computeBoundingSphere()
    im.userData = { ...o.userData, ids }
    return like(o, im)
  })
}
/** The tiles share the corners of the whole and differ only in which triangles they name. */
const splitWhole = (o: THREE.Mesh): THREE.Mesh[] => {
  const g = o.geometry, p = g.attributes.position, n = g.index ? g.index.count : p.count, at = (i: number) => (g.index ? g.index.getX(i) : i), cells = new Map<string, number[]>()
  for (let i = 0; i < n; i += 3) { const a = at(i), b = at(i + 1), c = at(i + 2), k = key((p.getX(a) + p.getX(b) + p.getX(c)) / 3, (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3); let l = cells.get(k); if (!l) cells.set(k, (l = [])); l.push(a, b, c) }
  return [...cells.values()].map(ids => {
    const t = new THREE.BufferGeometry(), box = new THREE.Box3(), v = new THREE.Vector3()
    for (const [name, a] of Object.entries(g.attributes)) t.setAttribute(name, a)
    t.setIndex(p.count > 65535 ? new THREE.Uint32BufferAttribute(ids, 1) : new THREE.Uint16BufferAttribute(ids, 1))
    for (const i of ids) box.expandByPoint(v.fromBufferAttribute(p, i))
    t.boundingBox = box; t.boundingSphere = box.getBoundingSphere(new THREE.Sphere())
    return like(o, new THREE.Mesh(t, o.material))
  })
}

/** Cuts whatever reaches across the campus into tiles, so that only what the camera looks at is drawn, and small things only from nearby. */
export const cut = (root: THREE.Object3D): Tile[] => {
  const big: THREE.Mesh[] = [], tiles: Tile[] = []
  root.updateMatrixWorld(true)
  const corners = (o: THREE.Mesh) => (o.geometry.index?.count ?? o.geometry.attributes.position.count) * (o instanceof THREE.InstancedMesh ? o.count : 1)
  // every tile is one more call to the graphics card, so only what has many triangles is worth cutting
  root.traverse(o => { if (o instanceof THREE.Mesh && o.frustumCulled && !Array.isArray(o.material) && spread(o) > 110 && corners(o) > 24_000) big.push(o) })
  for (const o of big) {
    const copies = o instanceof THREE.InstancedMesh, home = o.parent!, one = copies ? (o.geometry.boundingSphere ?? (o.geometry.computeBoundingSphere(), o.geometry.boundingSphere!)).radius : 0
    for (const mesh of copies ? splitCopies(o) : splitWhole(o)) {
      home.add(mesh)
      mesh.updateMatrixWorld(true)
      const s = ((mesh instanceof THREE.InstancedMesh ? mesh.boundingSphere : mesh.geometry.boundingSphere) as THREE.Sphere).clone().applyMatrix4(mesh.matrixWorld)
      if (copies) tiles.push({ mesh, x: s.center.x, z: s.center.z, r: s.radius, far: one * 120 })
    }
    home.remove(o)
  }
  return tiles
}
