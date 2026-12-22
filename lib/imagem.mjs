// Texto -> imagem de referência (o passo antes do 3D).
// 1º tenta o FLUX.1-schnell no Hugging Face; se a cota acabar, usa o Pollinations (grátis, sem conta, qualidade menor).
import sharp from "sharp";
import { fluxImage, friendlyError } from "./engines.mjs";

export const ESTILOS = {
  cartoon: "stylized cartoon 3D game asset, chunky simple shapes, smooth surfaces, bright saturated colors",
  lowpoly: "low poly 3D model, flat shading, faceted geometry, simple colors",
  realista: "realistic 3D render, detailed PBR materials",
  voxel: "voxel art 3D model made of small cubes",
  nenhum: "",
};

const SUFIXO = "single object, centered, full object in view, three-quarter front view, isolated on a plain white background, no ground, no floor, no shadow, no text";

/** Tradução PT -> EN gratuita (MyMemory). Os geradores de imagem entendem melhor inglês. */
export async function traduzir(texto) {
  const q = texto.trim().slice(0, 450);
  if (!q) return q;
  try {
    const r = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(q)}&langpair=pt-BR|en`, { signal: AbortSignal.timeout(12000) });
    const j = await r.json();
    const t = j?.responseData?.translatedText;
    if (r.ok && t && !/MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(t)) return t;
  } catch {}
  return q; // sem tradução, segue com o texto original
}

export function montarPrompt(descricaoEn, estilo) {
  return [descricaoEn, ESTILOS[estilo] ?? ESTILOS.cartoon, SUFIXO].filter(Boolean).join(", ");
}

async function baixar(url, headers = {}) {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(90000) });
  if (!r.ok) throw new Error(`download falhou (${r.status})`);
  return { buf: Buffer.from(await r.arrayBuffer()), mime: r.headers.get("content-type")?.split(";")[0] || "image/png" };
}

/** O Pollinations põe a marca "pollinations.ai" no canto inferior direito; ela viraria geometria no 3D. */
export async function tirarMarcaDagua(buf) {
  const { width, height } = await sharp(buf).metadata();
  const w = Math.round(width * 0.27), h = Math.round(height * 0.065);
  const x = width - w, y = height - h;
  const faixa = Math.max(1, Math.round(h * 0.5));
  // cor média logo acima da marca (normalmente o fundo liso)
  const { data } = await sharp(buf).extract({ left: x, top: Math.max(0, y - faixa - 2), width: w, height: faixa })
    .resize(1, 1).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const remendo = await sharp({ create: { width: w, height: h, channels: 3, background: { r: data[0], g: data[1], b: data[2] } } }).png().toBuffer();
  return sharp(buf).composite([{ input: remendo, left: x, top: y }]).png().toBuffer();
}

async function pollinations(prompt) {
  const seed = Math.floor(Math.random() * 1e9);
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1024&height=1024&seed=${seed}&nologo=true&model=flux`;
  const img = await baixar(url);
  try {
    return { buf: await tirarMarcaDagua(img.buf), mime: "image/png" };
  } catch {
    return img;
  }
}

/**
 * @returns {Promise<{buf:Buffer, mime:string, fonte:string, prompt:string, aviso?:string}>}
 */
export async function gerarImagem({ descricao, estilo = "cartoon", traduzirPt = true, fonte = "auto", token, onStatus }) {
  const en = traduzirPt ? await traduzir(descricao) : descricao.trim();
  const prompt = montarPrompt(en, estilo);

  if (fonte !== "pollinations") {
    try {
      const url = await fluxImage(prompt, { token, onStatus });
      const img = await baixar(url, token ? { Authorization: `Bearer ${token}` } : {});
      return { ...img, fonte: "FLUX.1-schnell (Hugging Face)", prompt };
    } catch (e) {
      if (fonte === "flux") throw new Error(friendlyError(e));
      const img = await pollinations(prompt);
      return { ...img, fonte: "Pollinations", prompt, aviso: `O FLUX não respondeu (${friendlyError(e)}). Usei o Pollinations, que é grátis mas tem qualidade menor.` };
    }
  }
  const img = await pollinations(prompt);
  return { ...img, fonte: "Pollinations", prompt };
}
