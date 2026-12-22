// LIMPAR TEXTURA — deixa o Mascarado com o corpo preto e a máscara marfim lisa.
//
// A textura que o TRELLIS gera sai borrada: o pelo fica cinza e a máscara vira manchas.
// Este script mantém o FORMATO do seu modelo e repinta a textura em duas cores:
// tudo preto (com um leve desenho de pelo) e só a máscara do rosto em marfim.
//
// Uso (dentro da pasta jogo):
//   node ferramentas/limpar_textura.mjs ENTRADA.glb SAIDA.glb [--vista vista.png]
//
// O modelo precisa estar em pé (+Y para cima) e olhando para +Z (a frente do glTF),
// como o Forja3D exporta. --vista salva uma imagem de frente do rosto, antes e depois.

import fs from 'node:fs';
import zlib from 'node:zlib';

// ---------------------------------------------------------------- ajustes
// Medidas em proporção da altura do modelo (0 = pés, 1 = topo do cabelo).
const AJUSTE = {
  rostoBaixo: 0.74,      // onde procurar a máscara: entre estas alturas,
  rostoAlto: 0.95,
  rostoLado: 0.10,       // até esta distância do meio, para os lados,
  rostoFrente: 0.04,     // e pelo menos isto à frente do meio do corpo
  meiaLargura: 0.045,    // depois de achar o centro da máscara, fica só o que está
  meiaAltura: 0.065,     // dentro deste tamanho em volta dele (tira manchas no cabelo)
  claroMinimo: 0.42,     // quão clara a textura original precisa ser para virar máscara (0..1)
  corpo: [13, 13, 15],   // preto do corpo
  pelo: 0.10,            // quanto do desenho original fica no preto (0 = preto chapado)
  marfim: [222, 214, 196],
  olho: [10, 9, 9],
};

// ---------------------------------------------------------------- GLB
function lerGlb(caminho) {
  const b = fs.readFileSync(caminho);
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error(caminho + ' não é um .glb');
  let o = 12, json = null, bin = null;
  while (o < b.length) {
    const len = b.readUInt32LE(o), tipo = b.readUInt32LE(o + 4);
    const dados = b.subarray(o + 8, o + 8 + len);
    if (tipo === 0x4e4f534a) json = JSON.parse(dados.toString('utf8'));
    else if (tipo === 0x004e4942) bin = Buffer.from(dados);
    o += 8 + len;
  }
  return { json, bin };
}

function lerAcessor(g, i) {
  const a = g.json.accessors[i], v = g.json.bufferViews[a.bufferView];
  const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const tam = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }[a.componentType];
  const passo = v.byteStride || n * tam;
  const base = (v.byteOffset || 0) + (a.byteOffset || 0);
  const div = a.normalized ? (a.componentType === 5121 ? 255 : 65535) : 1;
  const out = new Float64Array(a.count * n);
  for (let k = 0; k < a.count; k++) {
    for (let c = 0; c < n; c++) {
      const o = base + k * passo + c * tam;
      let x;
      if (a.componentType === 5126) x = g.bin.readFloatLE(o);
      else if (a.componentType === 5125) x = g.bin.readUInt32LE(o);
      else if (a.componentType === 5123) x = g.bin.readUInt16LE(o) / div;
      else x = g.bin.readUInt8(o) / div;
      out[k * n + c] = x;
    }
  }
  return out;
}

function escreverGlb(caminho, json, bin) {
  const alinhar = (buf, enchimento) => {
    const resto = buf.length % 4;
    return resto ? Buffer.concat([buf, Buffer.alloc(4 - resto, enchimento)]) : buf;
  };
  const j = alinhar(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const d = alinhar(bin, 0);
  const cab = Buffer.alloc(12);
  cab.writeUInt32LE(0x46546c67, 0);
  cab.writeUInt32LE(2, 4);
  cab.writeUInt32LE(12 + 8 + j.length + 8 + d.length, 8);
  const cj = Buffer.alloc(8); cj.writeUInt32LE(j.length, 0); cj.writeUInt32LE(0x4e4f534a, 4);
  const cb = Buffer.alloc(8); cb.writeUInt32LE(d.length, 0); cb.writeUInt32LE(0x004e4942, 4);
  fs.writeFileSync(caminho, Buffer.concat([cab, cj, j, cb, d]));
}

// Troca o conteúdo de um bufferView e reorganiza os outros.
function trocarBufferView(g, indice, novo) {
  const vistas = g.json.bufferViews;
  const partes = [];
  let pos = 0;
  vistas.forEach((v, i) => {
    const dados = i === indice ? novo : g.bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength);
    const resto = pos % 4;
    if (resto) { partes.push(Buffer.alloc(4 - resto)); pos += 4 - resto; }
    v.byteOffset = pos;
    v.byteLength = dados.length;
    partes.push(dados);
    pos += dados.length;
  });
  g.bin = Buffer.concat(partes);
  g.json.buffers = [{ byteLength: g.bin.length }];
}

// ---------------------------------------------------------------- PNG
function lerPng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('a textura não é PNG');
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20), prof = buf[24], tipo = buf[25];
  if (prof !== 8 || buf[28] !== 0) throw new Error('PNG não suportado (precisa ser 8 bits, sem entrelaçamento)');
  const canais = { 0: 1, 2: 3, 4: 2, 6: 4 }[tipo];
  if (!canais) throw new Error('PNG com paleta não é suportado');
  const idat = [];
  let o = 8;
  while (o < buf.length) {
    const len = buf.readUInt32BE(o), t = buf.toString('ascii', o + 4, o + 8);
    if (t === 'IDAT') idat.push(buf.subarray(o + 8, o + 8 + len));
    if (t === 'IEND') break;
    o += 12 + len;
  }
  const cru = zlib.inflateSync(Buffer.concat(idat));
  const linha = w * canais;
  const px = Buffer.alloc(h * linha);
  for (let y = 0; y < h; y++) {
    const f = cru[y * (linha + 1)], ent = y * (linha + 1) + 1, sai = y * linha;
    for (let x = 0; x < linha; x++) {
      const a = x >= canais ? px[sai + x - canais] : 0;
      const b = y > 0 ? px[sai - linha + x] : 0;
      const c = x >= canais && y > 0 ? px[sai - linha + x - canais] : 0;
      let v = cru[ent + x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      px[sai + x] = v & 255;
    }
  }
  const rgb = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    if (canais >= 3) {
      rgb[i * 3] = px[i * canais]; rgb[i * 3 + 1] = px[i * canais + 1]; rgb[i * 3 + 2] = px[i * canais + 2];
    } else {
      rgb[i * 3] = rgb[i * 3 + 1] = rgb[i * 3 + 2] = px[i * canais];
    }
  }
  return { w, h, rgb };
}

const TABELA_CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = TABELA_CRC[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function blocoPng(tipo, dados) {
  const t = Buffer.from(tipo, 'ascii');
  const len = Buffer.alloc(4); len.writeUInt32BE(dados.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, dados])));
  return Buffer.concat([len, t, dados, crc]);
}
function escreverPng(w, h, rgb) {
  const linha = w * 3, cru = Buffer.alloc(h * (linha + 1));
  for (let y = 0; y < h; y++) {
    const ent = y * linha, sai = y * (linha + 1);
    cru[sai] = 1; // filtro "Sub": comprime bem as áreas lisas
    for (let x = 0; x < linha; x++) cru[sai + 1 + x] = (rgb[ent + x] - (x >= 3 ? rgb[ent + x - 3] : 0)) & 255;
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    blocoPng('IHDR', ihdr),
    blocoPng('IDAT', zlib.deflateSync(cru, { level: 9 })),
    blocoPng('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- malha
function lerMalha(g) {
  const prim = g.json.meshes[0].primitives[0];
  const P = lerAcessor(g, prim.attributes.POSITION);
  const UV = lerAcessor(g, prim.attributes.TEXCOORD_0);
  const I = prim.indices !== undefined ? lerAcessor(g, prim.indices) : Float64Array.from({ length: P.length / 3 }, (_, i) => i);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) {
    for (let c = 0; c < 3; c++) { min[c] = Math.min(min[c], P[i + c]); max[c] = Math.max(max[c], P[i + c]); }
  }
  return { P, UV, I, min, max, H: max[1] - min[1], cx: (min[0] + max[0]) / 2, cz: (min[2] + max[2]) / 2 };
}

// Para cada pixel da textura coberto por um triângulo: posição 3D e normal.
function mapearTexels(m, w, h) {
  const n = w * h;
  const coberto = new Uint8Array(n);
  const pos = new Float32Array(n * 3);
  const nz = new Float32Array(n);
  const { P, UV, I } = m;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const ax = UV[a * 2] * w - 0.5, ay = UV[a * 2 + 1] * h - 0.5;
    const bx = UV[b * 2] * w - 0.5, by = UV[b * 2 + 1] * h - 0.5;
    const cx = UV[c * 2] * w - 0.5, cy = UV[c * 2 + 1] * h - 0.5;
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-12) continue;
    // normal da face
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const fl = Math.hypot(fx, fy, fz) || 1;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const l1 = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / area;
        const l2 = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / area;
        const l3 = 1 - l1 - l2;
        if (l1 < -0.02 || l2 < -0.02 || l3 < -0.02) continue;
        const k = y * w + x;
        coberto[k] = 1;
        for (let q = 0; q < 3; q++) pos[k * 3 + q] = l1 * P[a * 3 + q] + l2 * P[b * 3 + q] + l3 * P[c * 3 + q];
        nz[k] = fz / fl;
      }
    }
  }
  return { coberto, pos, nz };
}

// ---------------------------------------------------------------- pintura
function luz(rgb, k) {
  return (0.299 * rgb[k * 3] + 0.587 * rgb[k * 3 + 1] + 0.114 * rgb[k * 3 + 2]) / 255;
}

// Média da luminosidade numa janela (para tirar as manchas e ficar só a forma).
function borrar(valores, w, h, raio) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = -raio; x <= raio; x++) s += valores[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = s / (2 * raio + 1);
      s += valores[y * w + Math.min(w - 1, x + raio + 1)] - valores[y * w + Math.max(0, x - raio)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -raio; y <= raio; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s / (2 * raio + 1);
      s += tmp[Math.min(h - 1, y + raio + 1) * w + x] - tmp[Math.max(0, y - raio) * w + x];
    }
  }
  return out;
}

// Borra só com os pixels que pertencem à malha (o vazio entre as ilhas da textura não escurece a borda).
function borrarCoberto(valores, coberto, w, h, raio) {
  const soma = new Float32Array(w * h), peso = new Float32Array(w * h);
  for (let k = 0; k < w * h; k++) {
    soma[k] = coberto[k] ? valores[k] : 0;
    peso[k] = coberto[k] ? 1 : 0;
  }
  const s = borrar(soma, w, h, raio), p = borrar(peso, w, h, raio);
  const out = new Float32Array(w * h);
  for (let k = 0; k < w * h; k++) out[k] = p[k] > 0 ? s[k] / p[k] : valores[k];
  return out;
}

function limpar(m, tex) {
  const { w, h, rgb } = tex;
  const mapa = mapearTexels(m, w, h);
  const L = new Float32Array(w * h);
  for (let k = 0; k < w * h; k++) L[k] = luz(rgb, k);
  const Lsuave = borrarCoberto(L, mapa.coberto, w, h, 1);
  const Lmancha = borrarCoberto(L, mapa.coberto, w, h, 2);
  const media = borrar(L, w, h, 12);

  // 1) a cabeça, vista de frente
  const naCabeca = [];
  for (let k = 0; k < w * h; k++) {
    if (!mapa.coberto[k]) continue;
    const x = (mapa.pos[k * 3] - m.cx) / m.H;
    const f = (mapa.pos[k * 3 + 1] - m.min[1]) / m.H;
    const z = (mapa.pos[k * 3 + 2] - m.cz) / m.H;
    if (f < AJUSTE.rostoBaixo || f > AJUSTE.rostoAlto) continue;
    if (Math.abs(x) > AJUSTE.rostoLado || z < AJUSTE.rostoFrente) continue;
    naCabeca.push(k);
  }
  // a claridade é medida no espaço 3D (média com os vizinhos na superfície do modelo):
  // assim as manchas somem, mas os buracos dos olhos continuam escuros
  const lado = 0.004 * m.H;
  const chave = (k, dx, dy, dz) =>
    (Math.floor(mapa.pos[k * 3] / lado) + dx) + ',' + (Math.floor(mapa.pos[k * 3 + 1] / lado) + dy) + ',' + (Math.floor(mapa.pos[k * 3 + 2] / lado) + dz);
  const celulas = new Map();
  for (const k of naCabeca) {
    const c = chave(k, 0, 0, 0);
    const v = celulas.get(c) || [0, 0];
    v[0] += L[k]; v[1] += 1;
    celulas.set(c, v);
  }
  const candidatos = [];
  for (const k of naCabeca) {
    let s = 0, n = 0;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const v = celulas.get(chave(k, dx, dy, dz));
      if (v) { s += v[0]; n += v[1]; }
    }
    // claro na textura (sem manchas) ou claro em volta, na superfície do modelo
    const claro = Lmancha[k] >= AJUSTE.claroMinimo ||
      (s / n >= AJUSTE.claroMinimo && Lsuave[k] >= AJUSTE.claroMinimo * 0.75);
    if (claro) candidatos.push(k);
  }
  // 2) o centro da máscara é a mediana dos candidatos; fica só o que está perto dele
  const mediana = (valores) => {
    const v = valores.slice().sort((a, b) => a - b);
    return v.length ? v[Math.floor(v.length / 2)] : 0;
  };
  const centro = {
    x: mediana(candidatos.map((k) => (mapa.pos[k * 3] - m.cx) / m.H)),
    f: mediana(candidatos.map((k) => (mapa.pos[k * 3 + 1] - m.min[1]) / m.H)),
  };
  const mascara = new Uint8Array(w * h);
  let total = 0;
  const caixa = { x0: Infinity, x1: -Infinity, f0: Infinity, f1: -Infinity, z1: -Infinity };
  for (const k of candidatos) {
    const x = (mapa.pos[k * 3] - m.cx) / m.H;
    const f = (mapa.pos[k * 3 + 1] - m.min[1]) / m.H;
    const z = (mapa.pos[k * 3 + 2] - m.cz) / m.H;
    const dx = (x - centro.x) / AJUSTE.meiaLargura, df = (f - centro.f) / AJUSTE.meiaAltura;
    if (dx * dx + df * df > 1) continue;
    mascara[k] = 1;
    total++;
    caixa.x0 = Math.min(caixa.x0, x); caixa.x1 = Math.max(caixa.x1, x);
    caixa.f0 = Math.min(caixa.f0, f); caixa.f1 = Math.max(caixa.f1, f);
    caixa.z1 = Math.max(caixa.z1, z);
  }

  // 2) pinta
  const out = Buffer.alloc(w * h * 3);
  for (let k = 0; k < w * h; k++) {
    if (mascara[k]) {
      // marfim liso, com só um pouquinho da sombra original
      const s = Math.min(1.08, Math.max(0.86, 0.78 + 0.35 * Lsuave[k]));
      for (let c = 0; c < 3; c++) out[k * 3 + c] = Math.min(255, Math.round(AJUSTE.marfim[c] * s));
    } else {
      // preto com um leve desenho de pelo (o detalhe fino da textura original)
      const d = (L[k] - media[k]) * 255 * AJUSTE.pelo;
      for (let c = 0; c < 3; c++) out[k * 3 + c] = Math.max(0, Math.min(255, Math.round(AJUSTE.corpo[c] + d)));
    }
  }
  // 3) as bordas das ilhas da textura: estende o marfim 2 pixels para fora (evita fio preto na emenda)
  for (let passo = 0; passo < 2; passo++) {
    const novo = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const k = y * w + x;
        if (mascara[k] || mapa.coberto[k]) continue;
        if (mascara[k - 1] || mascara[k + 1] || mascara[k - w] || mascara[k + w]) novo.push(k);
      }
    }
    for (const k of novo) {
      mascara[k] = 1;
      for (let c = 0; c < 3; c++) out[k * 3 + c] = AJUSTE.marfim[c];
    }
  }
  return { out, mascara, total, mapa, centro, caixa };
}

// ---------------------------------------------------------------- vista de frente (para conferir)
function vistaFrente(m, texturas, largura) {
  // recorte: em volta da cabeça
  const x0 = m.cx - 0.13 * m.H, x1 = m.cx + 0.13 * m.H;
  const y0 = m.min[1] + 0.72 * m.H, y1 = m.min[1] + 1.0 * m.H;
  const esc = largura / (x1 - x0);
  const W = largura, Hh = Math.round((y1 - y0) * esc);
  const total = W * texturas.length;
  const img = Buffer.alloc(total * Hh * 3, 255);
  const { P, UV, I } = m;
  texturas.forEach((tex, painel) => {
    const zbuf = new Float32Array(W * Hh).fill(-Infinity);
    for (let t = 0; t < I.length; t += 3) {
      const v = [I[t], I[t + 1], I[t + 2]];
      const sx = v.map((i) => (P[i * 3] - x0) * esc), sy = v.map((i) => (y1 - P[i * 3 + 1]) * esc), sz = v.map((i) => P[i * 3 + 2]);
      const area = (sx[1] - sx[0]) * (sy[2] - sy[0]) - (sx[2] - sx[0]) * (sy[1] - sy[0]);
      if (Math.abs(area) < 1e-9) continue;
      // sombreamento simples pela normal
      const ux = P[v[1] * 3] - P[v[0] * 3], uy = P[v[1] * 3 + 1] - P[v[0] * 3 + 1], uz = P[v[1] * 3 + 2] - P[v[0] * 3 + 2];
      const wx = P[v[2] * 3] - P[v[0] * 3], wy = P[v[2] * 3 + 1] - P[v[0] * 3 + 1], wz = P[v[2] * 3 + 2] - P[v[0] * 3 + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      const nl = Math.hypot(nx, ny, nz) || 1;
      const sombra = 0.55 + 0.45 * Math.max(0, (0.3 * nx + 0.5 * ny + 0.81 * nz) / nl);
      const bx0 = Math.max(0, Math.floor(Math.min(...sx))), bx1 = Math.min(W - 1, Math.ceil(Math.max(...sx)));
      const by0 = Math.max(0, Math.floor(Math.min(...sy))), by1 = Math.min(Hh - 1, Math.ceil(Math.max(...sy)));
      for (let y = by0; y <= by1; y++) {
        for (let x = bx0; x <= bx1; x++) {
          const l1 = ((sx[1] - x) * (sy[2] - y) - (sx[2] - x) * (sy[1] - y)) / area;
          const l2 = ((sx[2] - x) * (sy[0] - y) - (sx[0] - x) * (sy[2] - y)) / area;
          const l3 = 1 - l1 - l2;
          if (l1 < 0 || l2 < 0 || l3 < 0) continue;
          const z = l1 * sz[0] + l2 * sz[1] + l3 * sz[2];
          if (z <= zbuf[y * W + x]) continue;
          zbuf[y * W + x] = z;
          const u = l1 * UV[v[0] * 2] + l2 * UV[v[1] * 2] + l3 * UV[v[2] * 2];
          const vv = l1 * UV[v[0] * 2 + 1] + l2 * UV[v[1] * 2 + 1] + l3 * UV[v[2] * 2 + 1];
          const tx = Math.min(tex.w - 1, Math.max(0, Math.floor(u * tex.w))), ty = Math.min(tex.h - 1, Math.max(0, Math.floor(vv * tex.h)));
          const k = (ty * tex.w + tx) * 3, o = (y * total + painel * W + x) * 3;
          for (let c = 0; c < 3; c++) img[o + c] = Math.round(tex.rgb[k + c] * sombra);
        }
      }
    }
  });
  return escreverPng(total, Hh, img);
}

// ---------------------------------------------------------------- principal
const args = process.argv.slice(2);
const iv = args.indexOf('--vista');
const vista = iv >= 0 ? args[iv + 1] : null;
const [entrada, saida] = args.filter((_, i) => iv < 0 || (i !== iv && i !== iv + 1));
if (!entrada || !saida) {
  console.log('Uso: node ferramentas/limpar_textura.mjs ENTRADA.glb SAIDA.glb [--vista vista.png]');
  process.exit(1);
}
const g = lerGlb(entrada);
const mat = g.json.materials?.[0];
const texIndice = mat?.pbrMetallicRoughness?.baseColorTexture?.index;
if (texIndice === undefined) throw new Error('o modelo não tem textura de cor');
const imagem = g.json.images[g.json.textures[texIndice].source];
const vistaImg = g.json.bufferViews[imagem.bufferView];
const png = g.bin.subarray(vistaImg.byteOffset || 0, (vistaImg.byteOffset || 0) + vistaImg.byteLength);
const tex = lerPng(png);
const malha = lerMalha(g);
console.log(`modelo: ${malha.I.length / 3} triângulos, altura ${malha.H.toFixed(3)}, textura ${tex.w}x${tex.h}`);

const r = limpar(malha, tex);
console.log(`máscara: ${r.total} pixels da textura (${((100 * r.total) / (tex.w * tex.h)).toFixed(2)}%)`);
if (r.total < 200) {
  console.warn('AVISO: quase nada virou máscara. O modelo está de frente para +Z?');
} else {
  const c = r.caixa;
  // proporções da altura: é o que vai no Config.ALTURA_ROSTO do jogo
  console.log(`rosto: altura ${(((c.f0 + c.f1) / 2)).toFixed(3)} (de ${c.f0.toFixed(3)} a ${c.f1.toFixed(3)}), ` +
    `lado ${(((c.x0 + c.x1) / 2)).toFixed(3)}, largura ${(c.x1 - c.x0).toFixed(3)}, frente ${c.z1.toFixed(3)}`);
}

const novoPng = escreverPng(tex.w, tex.h, r.out);
trocarBufferView(g, imagem.bufferView, novoPng);
imagem.mimeType = 'image/png';
// fosco: sem brilho de plástico
mat.pbrMetallicRoughness.metallicFactor = 0;
mat.pbrMetallicRoughness.roughnessFactor = 1;
escreverGlb(saida, g.json, g.bin);
console.log(`salvo: ${saida} (${(fs.statSync(saida).size / 1024).toFixed(0)} KB, textura ${(novoPng.length / 1024).toFixed(0)} KB)`);

if (vista) {
  fs.writeFileSync(vista, vistaFrente(malha, [tex, { w: tex.w, h: tex.h, rgb: r.out }], 420));
  console.log('vista salva:', vista);
}
