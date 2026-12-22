// Otimiza um .glb para importar no Roblox Studio.
//
// Regras do Roblox (create.roblox.com/docs/art/modeling/specifications e /studio/importer):
//   - cada malha pode ter no máximo 20.000 triângulos;
//   - texturas acima de 1024x1024 são reduzidas pelo Roblox; mandamos já em PNG <= 1024;
//   - a "Unidade de Escala" padrão do importador é Studs, então o arquivo sai em studs.
import { NodeIO, Primitive, ImageUtils, Logger } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import {
  dedup, prune, flatten, join, weld, simplify, textureCompress,
  clearNodeTransform, transformMesh, getBounds, normals,
} from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

export const ROBLOX_MAX_TRIS = 20000;

function makeIO() {
  return new NodeIO().registerExtensions(ALL_EXTENSIONS);
}

const quiet = new Logger(Logger.Verbosity.WARN);

function primTris(prim) {
  const mode = prim.getMode();
  const idx = prim.getIndices();
  const count = idx ? idx.getCount() : prim.getAttribute("POSITION")?.getCount() ?? 0;
  if (mode === Primitive.Mode.TRIANGLES) return Math.floor(count / 3);
  if (mode === Primitive.Mode.TRIANGLE_STRIP || mode === Primitive.Mode.TRIANGLE_FAN) return Math.max(0, count - 2);
  return 0;
}

function meshTris(mesh) {
  return mesh.listPrimitives().reduce((s, p) => s + primTris(p), 0);
}

export function countTriangles(doc) {
  return doc.getRoot().listMeshes().reduce((s, m) => s + meshTris(m), 0);
}

function textureInfo(doc) {
  return doc.getRoot().listTextures().map((t) => {
    const img = t.getImage();
    const size = img ? ImageUtils.getSize(img, t.getMimeType()) : null;
    return { mime: t.getMimeType(), width: size?.[0] ?? 0, height: size?.[1] ?? 0, bytes: img?.byteLength ?? 0 };
  });
}

/** Lê só as estatísticas de um .glb (para mostrar na tela antes de otimizar). */
export async function inspectGlb(path) {
  const doc = await makeIO().read(path);
  const scene = doc.getRoot().getDefaultScene() || doc.getRoot().listScenes()[0];
  const b = scene ? getBounds(scene) : { min: [0, 0, 0], max: [0, 0, 0] };
  return {
    triangles: countTriangles(doc),
    meshes: doc.getRoot().listMeshes().length,
    materials: doc.getRoot().listMaterials().length,
    textures: textureInfo(doc),
    size: [0, 1, 2].map((i) => +(b.max[i] - b.min[i]).toFixed(3)),
  };
}

/**
 * @param {string} inPath  .glb de entrada
 * @param {string} outPath .glb de saída
 * @param {{maxTris?:number, textureSize?:number, heightStuds?:number}} opts
 */
export async function optimizeForRoblox(inPath, outPath, opts = {}) {
  const maxTris = Math.min(Math.max(500, Math.round(opts.maxTris ?? ROBLOX_MAX_TRIS)), ROBLOX_MAX_TRIS);
  const textureSize = [256, 512, 1024].includes(+opts.textureSize) ? +opts.textureSize : 1024;
  const heightStuds = Math.min(Math.max(0.2, +opts.heightStuds || 5), 2048);
  const rotateY = [0, 90, 180, 270].includes(+opts.rotateY) ? +opts.rotateY : 0;
  const warnings = [];

  await MeshoptSimplifier.ready;
  const io = makeIO();
  const doc = await io.read(inPath);
  doc.setLogger(quiet);
  const root = doc.getRoot();
  const trianglesBefore = countTriangles(doc);

  // 1) Junta tudo numa hierarquia simples, com a transformação aplicada na geometria.
  await doc.transform(dedup(), flatten());
  for (const node of root.listNodes()) if (node.getMesh()) clearNodeTransform(node);
  await doc.transform(join({ keepNamed: false }), weld());

  // Malhas sem normais ficam escuras no Roblox.
  const missingNormals = root.listMeshes().some((m) => m.listPrimitives().some((p) => !p.getAttribute("NORMAL")));
  if (missingNormals) await doc.transform(normals({ overwrite: false }));

  // 2) Reduz triângulos, subindo a tolerância de erro aos poucos até caber no limite.
  for (const mesh of root.listMeshes()) {
    let tris = meshTris(mesh);
    if (tris <= maxTris) continue;
    for (const error of [0.0005, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.25, 1]) {
      const ratio = Math.min(1, (maxTris / tris) * 0.97);
      await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error, lockBorder: false }));
      tris = meshTris(mesh);
      if (tris <= maxTris) break;
    }
    // simplify() roda no documento inteiro; as outras malhas também ficam menores, o que é ok.
  }
  for (const mesh of root.listMeshes()) {
    const t = meshTris(mesh);
    if (t > ROBLOX_MAX_TRIS) warnings.push(`A malha "${mesh.getName() || "sem nome"}" ficou com ${t} triângulos (o Roblox aceita até 20.000).`);
  }

  const meshes = new Set(root.listNodes().map((n) => n.getMesh()).filter(Boolean));

  // 3) Gira em volta do eixo vertical, para a "frente" do modelo apontar para +Z (a frente no glTF).
  if (rotateY) {
    const a = (rotateY * Math.PI) / 180, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a));
    const r = [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
    for (const mesh of meshes) transformMesh(mesh, r);
  }

  // 4) Centraliza no chão (Y=0) e escala para a altura pedida, em studs.
  const scene = root.getDefaultScene() || root.listScenes()[0];
  const b = getBounds(scene);
  const height = b.max[1] - b.min[1];
  const s = height > 1e-6 ? heightStuds / height : 1;
  const cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2;
  const m = [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, -cx * s, -b.min[1] * s, -cz * s, 1];
  for (const mesh of meshes) transformMesh(mesh, m);

  // 5) Texturas: PNG, no máximo textureSize x textureSize.
  if (root.listTextures().length) {
    await doc.transform(textureCompress({ encoder: sharp, targetFormat: "png", resize: [textureSize, textureSize] }));
    for (const ext of root.listExtensionsUsed()) {
      if (["EXT_texture_webp", "EXT_texture_avif", "KHR_texture_basisu"].includes(ext.extensionName)) ext.dispose();
    }
  }

  await doc.transform(prune());
  await io.write(outPath, doc);

  const fb = getBounds(scene);
  return {
    trianglesBefore,
    trianglesAfter: countTriangles(doc),
    meshes: root.listMeshes().length,
    materials: root.listMaterials().length,
    textures: textureInfo(doc),
    sizeStuds: [0, 1, 2].map((i) => +(fb.max[i] - fb.min[i]).toFixed(2)),
    settings: { maxTris, textureSize, heightStuds, rotateY },
    warnings,
  };
}
