// Otimização: junta objetos parados que usam o mesmo material em uma única malha.
// Milhares de árvores, casas e cercas viram poucas chamadas de desenho.
import * as THREE from 'three';

const tmp = new THREE.Matrix4();

function mergeable(o) {
  if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) return false;
  const m = o.material;
  if (!m || Array.isArray(m) || m.transparent || m.alphaTest > 0 || m.vertexColors) return false;
  // com textura dá para juntar também, desde que a peça tenha coordenadas de textura
  if (m.map && !o.geometry.attributes.uv) return false;
  if (!m.flatShading && !(m.isMeshBasicMaterial)) return false; // sem normais próprias, só flat shading
  for (let p = o; p; p = p.parent) if (p.userData.noMerge) return false;
  return true;
}

// Junta os filhos estáticos de `root` e devolve quantas malhas foram removidas
export function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const buckets = new Map();
  const victims = [];
  root.traverse((o) => {
    if (o === root || !mergeable(o)) return;
    const key = `${o.material.uuid}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}`;
    let b = buckets.get(key);
    if (!b) { b = { material: o.material, cast: o.castShadow, receive: o.receiveShadow, list: [] }; buckets.set(key, b); }
    b.list.push(o);
    victims.push(o);
  });
  if (victims.length < 2) return 0;
  for (const b of buckets.values()) {
    if (b.list.length < 2) { const i = victims.indexOf(b.list[0]); if (i >= 0) victims.splice(i, 1); continue; }
    let count = 0;
    const withUV = !!b.material.map;
    const uvs = [];
    const parts = b.list.map((o) => {
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
      const pos = g.attributes.position;
      tmp.multiplyMatrices(inv, o.matrixWorld);
      const arr = new Float32Array(pos.count * 3);
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(tmp);
        arr[i * 3] = v.x; arr[i * 3 + 1] = v.y; arr[i * 3 + 2] = v.z;
      }
      count += pos.count;
      if (withUV) uvs.push(Float32Array.from(g.attributes.uv.array));
      if (g !== o.geometry) g.dispose();
      return arr;
    });
    const all = new Float32Array(count * 3);
    let off = 0;
    for (const a of parts) { all.set(a, off); off += a.length; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(all, 3));
    if (withUV) {
      const uv = new Float32Array(count * 2);
      let o2 = 0;
      for (const a of uvs) { uv.set(a, o2); o2 += a.length; }
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, b.material);
    mesh.castShadow = b.cast; mesh.receiveShadow = b.receive;
    mesh.userData.merged = true;
    root.add(mesh);
  }
  for (const o of victims) o.removeFromParent();
  return victims.length;
}
