// Forja3D — servidor local. Rode com:  node server.mjs   (ou clique duas vezes em INICIAR.bat)
import http from "node:http";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { ENGINES, getEngine, generate3D } from "./lib/engines.mjs";
import { gerarImagem, ESTILOS } from "./lib/imagem.mjs";
import { optimizeForRoblox, inspectGlb } from "./lib/roblox.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, "public");
const LIB = path.join(ROOT, "biblioteca");
const DATA = path.join(ROOT, "data");
const TMP = path.join(DATA, "tmp");
const CONFIG = path.join(DATA, "config.json");
const PORT = Number(process.env.PORT) || 3333;
const HOST = "127.0.0.1"; // só este computador acessa (o token fica protegido)

const ROBLOX_PADRAO = { maxTris: 10000, textureSize: 1024, heightStuds: 5, rotateY: 0 };

// O cliente do Gradio imprime um AbortError toda vez que fechamos a conexão com um Space. É esperado; não polui o log.
const consoleErrorOriginal = console.error;
console.error = (...args) => {
  if (args[0]?.name === "AbortError") return;
  consoleErrorOriginal(...args);
};

await Promise.all([LIB, TMP].map((d) => fs.mkdir(d, { recursive: true })));

// ---------- configuração ----------
async function lerConfig() {
  try { return JSON.parse(await fs.readFile(CONFIG, "utf8")); } catch { return {}; }
}
async function salvarConfig(cfg) {
  await fs.writeFile(CONFIG, JSON.stringify(cfg, null, 2));
}
async function quemSou(token) {
  const r = await fetch("https://huggingface.co/api/whoami-v2", { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) return null;
  const j = await r.json();
  return j?.name || null;
}

// ---------- utilidades ----------
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg", ".webp": "image/webp", ".glb": "model/gltf-binary", ".svg": "image/svg+xml", ".ico": "image/x-icon",
  ".ipynb": "application/x-ipynb+json",
};
const EXT_DE_MIME = { "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp" };

function enviarJson(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(obj));
}

async function lerCorpo(req, limiteMB = 30) {
  const partes = [];
  let total = 0;
  for await (const c of req) {
    total += c.length;
    if (total > limiteMB * 1024 * 1024) throw Object.assign(new Error(`Arquivo grande demais (máx. ${limiteMB} MB).`), { status: 413 });
    partes.push(c);
  }
  const txt = Buffer.concat(partes).toString("utf8");
  return txt ? JSON.parse(txt) : {};
}

function dataUrlParaBuffer(dataUrl) {
  const m = /^data:([\w/+.-]+);base64,(.+)$/s.exec(dataUrl || "");
  if (!m) throw Object.assign(new Error("Imagem inválida."), { status: 400 });
  return { mime: m[1], buf: Buffer.from(m[2], "base64") };
}

function slug(txt) {
  return (txt || "modelo").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "modelo";
}

function novoId(nome) {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}_${slug(nome)}`;
}

function dentroDe(base, alvo) {
  const r = path.resolve(base, alvo);
  return r.startsWith(path.resolve(base) + path.sep) ? r : null;
}

function pastaItem(id) {
  if (!/^[\w.-]+$/.test(id || "") || id.startsWith("_")) throw Object.assign(new Error("Item inválido."), { status: 400 });
  return path.join(LIB, id);
}

async function lerMeta(id) {
  return JSON.parse(await fs.readFile(path.join(pastaItem(id), "meta.json"), "utf8"));
}
async function salvarMeta(meta) {
  await fs.writeFile(path.join(pastaItem(meta.id), "meta.json"), JSON.stringify(meta, null, 2));
}

async function baixarArquivo(url, destino, token) {
  const headers = {};
  if (token && /^https:\/\/[^/]+\.hf\.space\//.test(url)) headers.Authorization = `Bearer ${token}`;
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(180000) });
  if (!r.ok) throw new Error(`Não consegui baixar o modelo gerado (HTTP ${r.status}).`);
  await fs.writeFile(destino, Buffer.from(await r.arrayBuffer()));
}

// ---------- tarefas de geração ----------
const jobs = new Map();

async function otimizar(id, opcoes) {
  const dir = pastaItem(id);
  const stats = await optimizeForRoblox(path.join(dir, "original.glb"), path.join(dir, "roblox.glb"), opcoes);
  const meta = await lerMeta(id);
  meta.roblox = { ...stats, geradoEm: new Date().toISOString() };
  await salvarMeta(meta);
  return meta;
}

async function rodarJob(job, meta, imagem) {
  const cfg = await lerConfig();
  const dir = pastaItem(meta.id);
  try {
    const r = await generate3D(meta.motor, {
      image: imagem.buf, mime: imagem.mime, token: cfg.hfToken, customUrl: cfg.servidorUrl,
      onStatus: (s) => Object.assign(job, { estado: "gerando" }, s),
    });
    if (!r.url) throw new Error("O motor terminou, mas não devolveu o arquivo 3D.");
    job.estado = "baixando";
    await baixarArquivo(r.url, path.join(dir, "original.glb"), r.auth ? cfg.hfToken : null);
    meta.seed = r.seed;
    meta.original = await inspectGlb(path.join(dir, "original.glb"));
    if (r.warning) meta.aviso = r.warning;
    meta.estado = "pronto";
    await salvarMeta(meta);
    job.estado = "otimizando";
    try {
      await otimizar(meta.id, { ...ROBLOX_PADRAO, rotateY: getEngine(meta.motor)?.giro || 0 });
    } catch (e) {
      console.error("otimização falhou:", e);
      meta.aviso = `O modelo foi gerado, mas a otimização para Roblox falhou: ${e.message}`;
      await salvarMeta(meta);
    }
    job.estado = "pronto";
    console.log(`✔ ${meta.id} pronto em ${((Date.now() - job.inicio) / 1000).toFixed(0)}s`);
  } catch (e) {
    console.error(`✖ ${meta.id}:`, e.message);
    job.estado = "erro";
    job.erro = e.message;
    meta.estado = "erro";
    meta.erro = e.message;
    await salvarMeta(meta).catch(() => {});
  }
}

// ---------- rotas da API ----------
async function api(req, res, url) {
  const p = url.pathname;
  const m = req.method;

  if (m === "GET" && p === "/api/estado") {
    const cfg = await lerConfig();
    return enviarJson(res, 200, {
      temToken: !!cfg.hfToken, usuarioHF: cfg.usuarioHF || null, servidorUrl: cfg.servidorUrl || "",
      motores: ENGINES, estilos: Object.keys(ESTILOS), robloxPadrao: ROBLOX_PADRAO,
    });
  }

  if (m === "POST" && p === "/api/config") {
    const body = await lerCorpo(req, 1);
    const cfg = await lerConfig();
    if ("hfToken" in body) {
      const t = String(body.hfToken || "").trim();
      if (!t) { delete cfg.hfToken; delete cfg.usuarioHF; }
      else {
        if (!/^hf_[A-Za-z0-9]{20,}$/.test(t)) return enviarJson(res, 400, { erro: "O token do Hugging Face começa com hf_ e tem dezenas de letras e números." });
        const usuario = await quemSou(t).catch(() => null);
        if (!usuario) return enviarJson(res, 400, { erro: "O Hugging Face recusou esse token. Confira se copiou ele inteiro." });
        cfg.hfToken = t;
        cfg.usuarioHF = usuario;
      }
    }
    if ("servidorUrl" in body) {
      const u = String(body.servidorUrl || "").trim();
      if (u && !/^https?:\/\/[^\s]+$/.test(u)) return enviarJson(res, 400, { erro: "O endereço do servidor precisa começar com https:// (ou http://)." });
      cfg.servidorUrl = u;
    }
    await salvarConfig(cfg);
    return enviarJson(res, 200, { ok: true, temToken: !!cfg.hfToken, usuarioHF: cfg.usuarioHF || null, servidorUrl: cfg.servidorUrl || "" });
  }

  if (m === "POST" && p === "/api/imagem") {
    const body = await lerCorpo(req, 1);
    if (!String(body.descricao || "").trim()) return enviarJson(res, 400, { erro: "Descreva o que você quer criar." });
    const cfg = await lerConfig();
    const r = await gerarImagem({
      descricao: body.descricao, estilo: body.estilo, traduzirPt: body.traduzir !== false,
      fonte: body.fonte || "auto", token: cfg.hfToken,
    });
    const id = crypto.randomUUID() + (EXT_DE_MIME[r.mime] || ".png");
    await fs.writeFile(path.join(TMP, id), r.buf);
    return enviarJson(res, 200, { imagemTmp: id, url: `/tmp/${id}`, prompt: r.prompt, fonte: r.fonte, aviso: r.aviso });
  }

  if (m === "POST" && p === "/api/gerar") {
    const body = await lerCorpo(req, 30);
    const eng = getEngine(body.motor);
    if (!eng) return enviarJson(res, 400, { erro: "Escolha um motor." });
    let imagem;
    if (body.imagemTmp) {
      const arq = dentroDe(TMP, String(body.imagemTmp));
      if (!arq || !existsSync(arq)) return enviarJson(res, 400, { erro: "A imagem expirou. Gere ou envie de novo." });
      imagem = { buf: await fs.readFile(arq), mime: MIME[path.extname(arq)] || "image/png" };
    } else {
      imagem = dataUrlParaBuffer(body.imagemDataUrl);
    }
    if (!/^image\/(png|jpeg|webp)$/.test(imagem.mime)) return enviarJson(res, 400, { erro: "Use uma imagem PNG, JPG ou WEBP." });

    const nome = String(body.nome || "").trim().slice(0, 60) || "Modelo sem nome";
    const meta = {
      id: novoId(nome), nome, criadoEm: new Date().toISOString(), motor: eng.id, motorNome: eng.nome,
      descricao: body.descricao || null, prompt: body.prompt || null, estado: "gerando",
      imagem: "entrada" + (EXT_DE_MIME[imagem.mime] || ".png"),
    };
    await fs.mkdir(pastaItem(meta.id), { recursive: true });
    await fs.writeFile(path.join(pastaItem(meta.id), meta.imagem), imagem.buf);
    await salvarMeta(meta);

    const job = { id: crypto.randomUUID(), itemId: meta.id, estado: "na fila", inicio: Date.now(), motor: eng.nome, gpu: eng.gpu };
    jobs.set(job.id, job);
    console.log(`▶ ${meta.id} com ${eng.nome}`);
    rodarJob(job, meta, imagem);
    return enviarJson(res, 200, { jobId: job.id, itemId: meta.id });
  }

  let r;
  if (m === "GET" && (r = p.match(/^\/api\/jobs\/([\w-]+)$/))) {
    const job = jobs.get(r[1]);
    if (!job) return enviarJson(res, 404, { erro: "Tarefa não encontrada (o servidor foi reiniciado?)." });
    return enviarJson(res, 200, { ...job, segundos: Math.round((Date.now() - job.inicio) / 1000) });
  }

  if (m === "GET" && p === "/api/biblioteca") {
    const itens = [];
    for (const nome of await fs.readdir(LIB)) {
      if (nome.startsWith("_")) continue;
      try { itens.push(await lerMeta(nome)); } catch {}
    }
    itens.sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)));
    return enviarJson(res, 200, { itens });
  }

  if (m === "POST" && p === "/api/importar") {
    const body = await lerCorpo(req, 80);
    const m2 = /^data:[^;]*;base64,(.+)$/s.exec(body.glbDataUrl || "");
    if (!m2) return enviarJson(res, 400, { erro: "Envie um arquivo .glb." });
    const buf = Buffer.from(m2[1], "base64");
    if (buf.toString("ascii", 0, 4) !== "glTF") return enviarJson(res, 400, { erro: "Esse arquivo não é um .glb válido." });
    const nome = String(body.nome || "Modelo importado").trim().slice(0, 60);
    const meta = { id: novoId(nome), nome, criadoEm: new Date().toISOString(), motor: "importado", motorNome: "Importado", estado: "pronto", imagem: null };
    await fs.mkdir(pastaItem(meta.id), { recursive: true });
    await fs.writeFile(path.join(pastaItem(meta.id), "original.glb"), buf);
    try { meta.original = await inspectGlb(path.join(pastaItem(meta.id), "original.glb")); }
    catch (e) { await fs.rm(pastaItem(meta.id), { recursive: true, force: true }); return enviarJson(res, 400, { erro: `Não consegui ler esse .glb: ${e.message}` }); }
    await salvarMeta(meta);
    const final = await otimizar(meta.id, ROBLOX_PADRAO);
    return enviarJson(res, 200, { item: final });
  }

  if (m === "POST" && (r = p.match(/^\/api\/biblioteca\/([\w.-]+)\/(roblox|thumb|renomear|lixeira)$/))) {
    const [, id, acao] = r;
    const dir = pastaItem(id);
    if (!existsSync(path.join(dir, "meta.json"))) return enviarJson(res, 404, { erro: "Modelo não encontrado." });
    if (acao === "roblox") {
      const body = await lerCorpo(req, 1);
      if (!existsSync(path.join(dir, "original.glb"))) return enviarJson(res, 400, { erro: "Esse modelo ainda não tem arquivo 3D." });
      return enviarJson(res, 200, { item: await otimizar(id, body) });
    }
    if (acao === "thumb") {
      const body = await lerCorpo(req, 5);
      const { buf, mime } = dataUrlParaBuffer(body.dataUrl);
      if (mime !== "image/png") return enviarJson(res, 400, { erro: "Miniatura deve ser PNG." });
      await fs.writeFile(path.join(dir, "thumb.png"), buf);
      const meta = await lerMeta(id); meta.thumb = true; await salvarMeta(meta);
      return enviarJson(res, 200, { ok: true });
    }
    if (acao === "renomear") {
      const body = await lerCorpo(req, 1);
      const meta = await lerMeta(id); meta.nome = String(body.nome || meta.nome).trim().slice(0, 60); await salvarMeta(meta);
      return enviarJson(res, 200, { item: meta });
    }
    if (acao === "lixeira") {
      const lix = path.join(LIB, "_lixeira");
      await fs.mkdir(lix, { recursive: true });
      await fs.rename(dir, path.join(lix, id));
      return enviarJson(res, 200, { ok: true, movidoPara: `biblioteca/_lixeira/${id}` });
    }
  }

  return enviarJson(res, 404, { erro: "Rota não encontrada." });
}

// ---------- arquivos estáticos ----------
async function servirArquivo(res, arquivo, extraHeaders = {}) {
  try {
    const st = await fs.stat(arquivo);
    if (!st.isFile()) throw new Error();
    res.writeHead(200, { "Content-Type": MIME[path.extname(arquivo).toLowerCase()] || "application/octet-stream", "Content-Length": st.size, "Cache-Control": "no-cache", ...extraHeaders });
    res.end(await fs.readFile(arquivo));
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Não encontrado");
  }
}

const THREE_BUILD = path.join(ROOT, "node_modules", "three", "build");
const THREE_ADDONS = path.join(ROOT, "node_modules", "three", "examples", "jsm");

// Só aceita pedidos feitos para este computador pelo próprio Forja3D. Assim um site
// aberto no navegador não consegue usar a API (nem gastar a sua cota com o seu token).
const HOSTS_OK = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const ORIGENS_OK = new Set([...HOSTS_OK].map((h) => `http://${h}`));

const server = http.createServer(async (req, res) => {
  if (!HOSTS_OK.has(String(req.headers.host || "").toLowerCase())) return enviarJson(res, 403, { erro: "Host não permitido." });
  if (req.method !== "GET" && req.method !== "HEAD") {
    if (req.headers.origin && !ORIGENS_OK.has(req.headers.origin)) return enviarJson(res, 403, { erro: "Origem não permitida." });
    if (!/^application\/json\b/i.test(req.headers["content-type"] || "")) return enviarJson(res, 415, { erro: "Use application/json." });
  }
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const p = decodeURIComponent(url.pathname);
  try {
    if (p.startsWith("/api/")) return await api(req, res, url);
    if (req.method !== "GET" && req.method !== "HEAD") return enviarJson(res, 405, { erro: "Método não permitido." });

    if (p === "/vendor/three.module.js") return servirArquivo(res, path.join(THREE_BUILD, "three.module.js"));
    if (p === "/vendor/three.core.js") return servirArquivo(res, path.join(THREE_BUILD, "three.core.js"));
    if (p.startsWith("/vendor/addons/")) {
      const f = dentroDe(THREE_ADDONS, p.slice("/vendor/addons/".length));
      return f ? servirArquivo(res, f) : enviarJson(res, 400, { erro: "caminho inválido" });
    }
    if (p.startsWith("/tmp/")) {
      const f = dentroDe(TMP, p.slice(5));
      return f ? servirArquivo(res, f) : enviarJson(res, 400, { erro: "caminho inválido" });
    }
    if (p.startsWith("/biblioteca/")) {
      const rel = p.slice("/biblioteca/".length);
      if (rel.startsWith("_")) return enviarJson(res, 404, { erro: "Não encontrado" });
      const f = dentroDe(LIB, rel);
      if (!f) return enviarJson(res, 400, { erro: "caminho inválido" });
      const baixar = url.searchParams.get("baixar");
      const extra = baixar ? { "Content-Disposition": `attachment; filename="${slug(baixar)}${path.extname(f)}"` } : {};
      return servirArquivo(res, f, extra);
    }
    if (p === "/colab.ipynb") {
      return servirArquivo(res, path.join(ROOT, "colab", "Forja3D_Colab.ipynb"), { "Content-Disposition": 'attachment; filename="Forja3D_Colab.ipynb"' });
    }
    const f = p === "/" ? path.join(PUBLIC, "index.html") : dentroDe(PUBLIC, p.slice(1));
    return f ? servirArquivo(res, f) : enviarJson(res, 400, { erro: "caminho inválido" });
  } catch (e) {
    console.error(e);
    if (!res.headersSent) enviarJson(res, e.status || 500, { erro: e.message || "Erro interno." });
  }
});

// limpa imagens temporárias com mais de 1 dia
setInterval(async () => {
  for (const f of await fs.readdir(TMP).catch(() => [])) {
    const st = await fs.stat(path.join(TMP, f)).catch(() => null);
    if (st && Date.now() - st.mtimeMs > 86400000) await fs.rm(path.join(TMP, f), { force: true });
  }
}, 3600000).unref();

server.on("error", (e) => {
  if (e.code === "EADDRINUSE") {
    console.error(`\n  A porta ${PORT} já está em uso: o Forja3D provavelmente já está aberto em http://localhost:${PORT}\n`);
    process.exit(1);
  }
  throw e;
});

server.listen(PORT, HOST, () => {
  const endereco = `http://localhost:${PORT}`;
  console.log(`\n  Forja3D rodando em  ${endereco}\n  (deixe esta janela aberta; feche para desligar)\n`);
  if (process.env.FORJA_ABRIR === "1" && process.platform === "win32") {
    import("node:child_process").then(({ spawn }) => spawn("cmd", ["/c", "start", "", endereco], { detached: true, stdio: "ignore" }).unref());
  }
});
