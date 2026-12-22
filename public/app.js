import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const fmt = (n) => Math.round(n).toLocaleString("pt-BR");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const estado = {
  config: null,
  motores: [],
  motor: localStorage.getItem("forja.motor") || "trellis",
  estilo: localStorage.getItem("forja.estilo") || "cartoon",
  aba: "texto",
  imagem: null,   // { tmp?, dataUrl?, url, descricao?, prompt? }
  item: null,     // meta do modelo aberto
  versao: "roblox",
  jobId: null,
  ocupado: false,
};

async function api(url, body) {
  const opts = body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  const r = await fetch(url, opts);
  let j = {};
  try { j = await r.json(); } catch {}
  if (!r.ok) throw new Error(j.erro || `Erro ${r.status}`);
  return j;
}

let toastTimer;
function toast(msg, ms = 3500) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), ms);
}

function mostrarErro(msg) {
  const e = $("#erro");
  e.textContent = msg || "";
  e.hidden = !msg;
  if (msg) e.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

// =====================================================================
// Visualizador 3D
// =====================================================================
const visor = (() => {
  const el = $("#cena");
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  el.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const sol = new THREE.DirectionalLight(0xffffff, 1.4);
  sol.position.set(4, 8, 5);
  scene.add(sol, new THREE.HemisphereLight(0xffffff, 0x2a3140, 0.6));

  const cam = new THREE.PerspectiveCamera(40, 1, 0.01, 5000);
  cam.position.set(4, 3, 6);
  const controls = new OrbitControls(cam, renderer.domElement);
  controls.enableDamping = true;
  controls.autoRotateSpeed = 1.5;

  const loader = new GLTFLoader();
  let modelo = null, grade = null, seta = null, arame = false;

  function redimensionar() {
    const w = el.clientWidth || 1, h = el.clientHeight || 1;
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  }
  new ResizeObserver(redimensionar).observe(el);
  redimensionar();
  renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, cam); });

  function liberar(obj) {
    obj.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry?.dispose();
      for (const m of [].concat(o.material || [])) {
        for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
        m.dispose();
      }
    });
  }

  function enquadrar() {
    if (!modelo) return;
    const box = new THREE.Box3().setFromObject(modelo);
    const tam = box.getSize(new THREE.Vector3());
    const centro = box.getCenter(new THREE.Vector3());
    const raio = Math.max(tam.x, tam.y, tam.z) || 1;
    const dist = (raio / (2 * Math.tan((cam.fov * Math.PI) / 360))) * 1.7;
    cam.position.copy(centro).add(new THREE.Vector3(0.85, 0.5, 1.15).normalize().multiplyScalar(dist));
    cam.near = dist / 200;
    cam.far = dist * 200;
    cam.updateProjectionMatrix();
    controls.target.copy(centro);
    controls.update();
  }

  function aplicarArame() {
    modelo?.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) m.wireframe = arame; });
  }

  async function carregar(url, { emStuds }) {
    const gltf = await loader.loadAsync(url);
    if (modelo) { scene.remove(modelo); liberar(modelo); }
    modelo = gltf.scene;
    let tris = 0;
    modelo.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry;
      tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
    });
    scene.add(modelo);

    if (grade) { scene.remove(grade); grade.geometry.dispose(); }
    const box = new THREE.Box3().setFromObject(modelo);
    const tam = box.getSize(new THREE.Vector3());
    if (emStuds) {
      // 1 quadrado = 1 stud
      const n = Math.max(8, Math.ceil(Math.max(tam.x, tam.z) * 1.6 / 2) * 2);
      grade = new THREE.GridHelper(n, n, 0x6b5240, 0x2c313c);
    } else {
      const s = (Math.max(tam.x, tam.z) || 1) * 2;
      grade = new THREE.GridHelper(s, 12, 0x4a5263, 0x2c313c);
    }
    grade.position.set((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2);
    scene.add(grade);

    // Seta laranja no chão = frente do modelo (+Z no glTF)
    if (seta) { scene.remove(seta); seta.dispose(); seta = null; }
    if (emStuds) {
      const comp = Math.max(1.5, tam.z / 2 + Math.max(tam.x, tam.z) * 0.45);
      const cabeca = Math.min(1.2, comp * 0.3);
      seta = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(grade.position.x, box.min.y + 0.02, grade.position.z), comp, 0xff8a3d, cabeca, cabeca * 0.7);
      scene.add(seta);
    }

    aplicarArame();
    enquadrar();
    $("#visor-vazio").hidden = true;
    return { tris: Math.round(tris), tam };
  }

  /** Miniatura 256x256 do que está na tela. */
  function capturar() {
    const tinhaGrade = grade?.visible;
    if (grade) grade.visible = false;
    if (seta) seta.visible = false;
    renderer.render(scene, cam);
    const src = renderer.domElement;
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(128, 110, 10, 128, 128, 190);
    g.addColorStop(0, "#272c37"); g.addColorStop(1, "#12141a");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    const s = Math.min(src.width, src.height);
    ctx.drawImage(src, (src.width - s) / 2, (src.height - s) / 2, s, s, 0, 0, 256, 256);
    if (grade) grade.visible = tinhaGrade;
    if (seta) seta.visible = true;
    return c.toDataURL("image/png");
  }

  return {
    carregar, enquadrar, capturar,
    alternarArame() { arame = !arame; aplicarArame(); return arame; },
    alternarGiro() { controls.autoRotate = !controls.autoRotate; return controls.autoRotate; },
  };
})();

// =====================================================================
// Estado do servidor, cota e motores
// =====================================================================
async function carregarEstado() {
  estado.config = await api("/api/estado");
  estado.motores = estado.config.motores;
  if (!estado.motores.some((m) => m.id === estado.motor)) estado.motor = estado.motores[0].id;
  renderCota();
  renderMotores();
}

function renderCota() {
  const b = $("#btn-cota");
  const c = estado.config;
  if (c.temToken) {
    b.textContent = `● HF: ${c.usuarioHF} · 5 min de GPU/dia`;
    b.className = "selo ok";
  } else {
    b.textContent = "● Sem conta HF · 2 min/dia";
    b.className = "selo alerta";
  }
}

function renderMotores() {
  const box = $("#motores");
  box.innerHTML = "";
  for (const m of estado.motores) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "motor" + (m.id === estado.motor ? " ativo" : "");
    btn.setAttribute("role", "radio");
    btn.setAttribute("aria-checked", m.id === estado.motor);
    const gpu = m.custom ? "sem cota" : `reserva ${m.gpu}s`;
    btn.innerHTML = `<span class="motor-nome">${esc(m.nome)}</span><span class="motor-gpu">${gpu}</span><span class="motor-desc">${esc(m.desc)}</span>`;
    btn.onclick = () => {
      estado.motor = m.id;
      localStorage.setItem("forja.motor", m.id);
      renderMotores();
      if (m.custom && !estado.config.servidorUrl) toast("Configure o endereço do seu servidor em ⚙ Configurações.", 5000);
    };
    box.appendChild(btn);
  }
}

// =====================================================================
// Abas e entradas
// =====================================================================
function trocarAba(aba) {
  estado.aba = aba;
  for (const b of $$(".aba")) { const on = b.dataset.aba === aba; b.classList.toggle("ativa", on); b.setAttribute("aria-selected", on); }
  for (const c of $$(".aba-conteudo")) c.hidden = c.dataset.conteudo !== aba;
  $("#bloco-3d").hidden = aba === "glb";
  $("#previa").hidden = aba === "glb" || !estado.imagem;
  atualizarBotao3d();
}

function atualizarBotao3d() {
  $("#btn-3d").disabled = estado.ocupado || !estado.imagem;
}

function definirImagem(img, fonte) {
  estado.imagem = img;
  $("#previa-img").src = img.url;
  $("#previa-fonte").textContent = fonte;
  $("#btn-outra").hidden = !img.tmp;
  $("#previa").hidden = false;
  atualizarBotao3d();
}

function nomeAPartirDe(texto) {
  const t = String(texto || "").trim().replace(/\s+/g, " ");
  if (!t) return "";
  const curto = t.length > 40 ? t.slice(0, 40).replace(/\s\S*$/, "") : t;
  return curto.charAt(0).toUpperCase() + curto.slice(1);
}

async function gerarImagem() {
  const descricao = $("#descricao").value.trim();
  if (!descricao) { $("#descricao").focus(); return toast("Descreva o que você quer criar."); }
  mostrarErro("");
  $("#aviso-imagem").hidden = true;
  const btns = [$("#btn-imagem"), $("#btn-outra")];
  btns.forEach((b) => (b.disabled = true));
  const textoOriginal = $("#btn-imagem").textContent;
  $("#btn-imagem").textContent = "Gerando imagem… (10–30 s)";
  try {
    const r = await api("/api/imagem", { descricao, estilo: estado.estilo, traduzir: $("#traduzir").checked });
    definirImagem({ tmp: r.imagemTmp, url: r.url, descricao, prompt: r.prompt }, `Imagem: ${r.fonte}`);
    if (r.aviso) { $("#aviso-imagem").textContent = r.aviso; $("#aviso-imagem").hidden = false; }
    if (!$("#nome").value.trim()) $("#nome").value = nomeAPartirDe(descricao);
  } catch (e) {
    mostrarErro(e.message);
  } finally {
    btns.forEach((b) => (b.disabled = false));
    $("#btn-imagem").textContent = textoOriginal;
  }
}

function lerArquivo(file) {
  return new Promise((ok, falha) => {
    const fr = new FileReader();
    fr.onload = () => ok(fr.result);
    fr.onerror = () => falha(fr.error);
    fr.readAsDataURL(file);
  });
}

/** Reduz imagens grandes para no máx. 1024 px (envio mais rápido; os modelos usam ~512–1024). */
async function reduzirImagem(dataUrl) {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const lado = Math.max(img.naturalWidth, img.naturalHeight);
  if (lado <= 1024) return dataUrl;
  const k = 1024 / lado;
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * k);
  c.height = Math.round(img.naturalHeight * k);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}

async function usarArquivoImagem(file) {
  if (!file) return;
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return toast("Use uma imagem PNG, JPG ou WEBP.");
  mostrarErro("");
  const dataUrl = await reduzirImagem(await lerArquivo(file));
  definirImagem({ dataUrl, url: dataUrl }, `Sua imagem: ${file.name}`);
  if (!$("#nome").value.trim()) $("#nome").value = nomeAPartirDe(file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
}

async function importarGlb(file) {
  if (!file) return;
  if (!/\.glb$/i.test(file.name)) return toast("Escolha um arquivo .glb.");
  mostrarErro("");
  mostrarProgresso(true, "Lendo e otimizando o .glb…", "", true);
  try {
    const glbDataUrl = await lerArquivo(file);
    const r = await api("/api/importar", { nome: file.name.replace(/\.glb$/i, ""), glbDataUrl });
    await abrirItem(r.item);
    await atualizarContagem();
    toast("Pronto! Confira o modelo e baixe a versão Roblox.");
  } catch (e) {
    mostrarErro(e.message);
  } finally {
    mostrarProgresso(false);
  }
}

function ligarSoltar(zona, input, aoReceber) {
  input.addEventListener("change", () => { aoReceber(input.files[0]); input.value = ""; });
  zona.addEventListener("dragover", (e) => { e.preventDefault(); zona.classList.add("sobre"); });
  zona.addEventListener("dragleave", () => zona.classList.remove("sobre"));
  zona.addEventListener("drop", (e) => { e.preventDefault(); zona.classList.remove("sobre"); aoReceber(e.dataTransfer.files[0]); });
}

// =====================================================================
// Geração 3D e progresso
// =====================================================================
function mostrarProgresso(visivel, titulo = "", detalhe = "", indefinido = true, fracao = 0) {
  const caixa = $("#progresso");
  const apareceu = visivel && caixa.hidden;
  caixa.hidden = !visivel;
  if (!visivel) return;
  $("#prog-estado").textContent = titulo;
  $("#prog-detalhe").textContent = detalhe;
  $(".barra").classList.toggle("indefinida", indefinido);
  $("#prog-barra").style.width = `${Math.round(fracao * 100)}%`;
  if (apareceu) caixa.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function ocupado(sim) {
  estado.ocupado = sim;
  atualizarBotao3d();
  $("#btn-imagem").disabled = sim;
}

async function criar3D() {
  if (!estado.imagem) return;
  const motor = estado.motores.find((m) => m.id === estado.motor);
  if (motor?.custom && !estado.config.servidorUrl) {
    $("#dlg-config").showModal();
    return toast("Cole primeiro o endereço do seu servidor (Colab).", 5000);
  }
  mostrarErro("");
  ocupado(true);
  mostrarProgresso(true, "Enviando a imagem…", motor?.nome || "");
  try {
    const nome = $("#nome").value.trim() || nomeAPartirDe(estado.imagem.descricao) || "Modelo sem nome";
    const r = await api("/api/gerar", {
      motor: estado.motor, nome,
      imagemTmp: estado.imagem.tmp, imagemDataUrl: estado.imagem.tmp ? undefined : estado.imagem.dataUrl,
      descricao: estado.imagem.descricao, prompt: estado.imagem.prompt,
    });
    estado.jobId = r.jobId;
    sessionStorage.setItem("forja.job", r.jobId);
    acompanhar(r.jobId);
  } catch (e) {
    mostrarErro(e.message);
    mostrarProgresso(false);
    ocupado(false);
  }
}

function descreverJob(j) {
  const tempo = `${Math.floor(j.segundos / 60)}:${String(j.segundos % 60).padStart(2, "0")}`;
  $("#prog-tempo").textContent = tempo;
  if (j.estado === "baixando") return ["Baixando o modelo…", "", true, 0];
  if (j.estado === "otimizando") return ["Otimizando para o Roblox…", "Reduzindo triângulos e convertendo as texturas.", true, 0];
  if (j.stage === "pending" && j.position != null) {
    const eta = j.eta ? ` · cerca de ${Math.ceil(j.eta)}s` : "";
    return ["Na fila do Hugging Face…", `Posição ${j.position + 1}${j.queueSize ? ` de ${j.queueSize}` : ""}${eta}. Pode deixar rodando.`, true, 0];
  }
  if (j.stage === "generating" || j.stage === "streaming") {
    const p = j.progress;
    if (p && p.length) {
      const f = Math.min(1, (p.index || 0) / p.length);
      return ["Gerando o modelo 3D…", `${p.desc ? p.desc + " · " : ""}${p.index}/${p.length}`, false, f];
    }
    if (p?.desc) return ["Gerando o modelo 3D…", `${p.desc}…`, true, 0];
    return ["Gerando o modelo 3D…", `${j.motor}. Costuma levar de 1 a 3 minutos.`, true, 0];
  }
  return ["Conectando ao motor…", j.motor || "", true, 0];
}

async function acompanhar(jobId) {
  ocupado(true);
  for (;;) {
    let j;
    try {
      j = await api(`/api/jobs/${jobId}`);
    } catch (e) {
      mostrarErro(e.message);
      break;
    }
    if (j.estado === "pronto") {
      mostrarProgresso(false);
      const meta = (await api("/api/biblioteca")).itens.find((i) => i.id === j.itemId);
      if (meta) await abrirItem(meta);
      await atualizarContagem();
      toast(`Pronto em ${j.segundos}s!`);
      break;
    }
    if (j.estado === "erro") {
      mostrarProgresso(false);
      mostrarErro(j.erro);
      await atualizarContagem();
      break;
    }
    mostrarProgresso(true, ...descreverJob(j));
    await new Promise((r) => setTimeout(r, 1500));
  }
  sessionStorage.removeItem("forja.job");
  estado.jobId = null;
  ocupado(false);
}

// =====================================================================
// Modelo aberto + exportação
// =====================================================================
const arq = (item, nome) => `/biblioteca/${encodeURIComponent(item.id)}/${nome}`;

async function abrirItem(item) {
  estado.item = item;
  $("#exportar-vazio").hidden = true;
  $("#exportar-conteudo").hidden = false;
  $("#exp-nome").textContent = item.nome;
  $("#exp-motor").textContent = `${item.motorNome || item.motor}${item.seed != null ? ` · semente ${item.seed}` : ""}`;
  const s = item.roblox?.settings || estado.config.robloxPadrao;
  definirTris(s.maxTris);
  $("#altura").value = s.heightStuds;
  $("#textura").value = String(s.textureSize);
  $("#girar").value = String(s.rotateY || 0);
  $("#ver-roblox").disabled = !item.roblox;
  estado.versao = item.roblox ? "roblox" : "original";
  renderStats();
  await mostrarVersao();
  if (!item.thumb) salvarMiniatura(item);
}

function renderStats() {
  const it = estado.item;
  const r = it.roblox;
  const dl = $("#exp-stats");
  const linhas = [];
  if (it.original) linhas.push(["Original", `${fmt(it.original.triangles)} triângulos`]);
  if (r) {
    const ok = r.trianglesAfter <= 20000;
    linhas.push(["Versão Roblox", `<span class="${ok ? "bom" : "ruim"}">${fmt(r.trianglesAfter)} triângulos</span>`]);
    linhas.push(["Tamanho", `${r.sizeStuds.map((v) => v.toLocaleString("pt-BR")).join(" × ")} studs`]);
    linhas.push(["Texturas", r.textures.length ? r.textures.map((t) => `${t.width}×${t.height}`).join(", ") : "nenhuma (só a forma)"]);
  }
  dl.innerHTML = linhas.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");
  const avisos = [it.aviso, ...(r?.warnings || [])].filter(Boolean);
  $("#exp-aviso").textContent = avisos.join(" ");
  $("#exp-aviso").hidden = !avisos.length;
  const base = it.nome || "modelo";
  $("#btn-baixar").href = r ? `${arq(it, "roblox.glb")}?baixar=${encodeURIComponent(base + "-roblox")}` : "#";
  $("#btn-baixar").classList.toggle("desligado", !r);
  $("#btn-baixar-original").href = `${arq(it, "original.glb")}?baixar=${encodeURIComponent(base + "-original")}`;
}

async function mostrarVersao() {
  const it = estado.item;
  if (!it) return;
  $("#ver-roblox").classList.toggle("ativo", estado.versao === "roblox");
  $("#ver-original").classList.toggle("ativo", estado.versao === "original");
  const roblox = estado.versao === "roblox";
  const versaoCache = encodeURIComponent(it.roblox?.geradoEm || it.criadoEm);
  const url = roblox ? `${arq(it, "roblox.glb")}?v=${versaoCache}` : arq(it, "original.glb");
  try {
    const info = await visor.carregar(url, { emStuds: roblox });
    const t = info.tam;
    $("#visor-info").innerHTML = roblox
      ? `<b>${fmt(info.tris)}</b> triângulos · <b>${t.x.toFixed(1)} × ${t.y.toFixed(1)} × ${t.z.toFixed(1)}</b> studs · 1 quadrado = 1 stud · <span style="color:var(--brasa)">seta = frente</span>`
      : `<b>${fmt(info.tris)}</b> triângulos · arquivo original do motor`;
    $("#visor-info").hidden = false;
  } catch (e) {
    toast(`Não consegui abrir o modelo: ${e.message}`);
  }
}

async function salvarMiniatura(item) {
  await new Promise((r) => setTimeout(r, 250));
  if (estado.item?.id !== item.id) return;
  try {
    await api(`/api/biblioteca/${encodeURIComponent(item.id)}/thumb`, { dataUrl: visor.capturar() });
    item.thumb = true;
  } catch {}
}

function definirTris(v) {
  v = Math.max(1000, Math.min(20000, Number(v) || 10000));
  $("#tris").value = v;
  $("#tris-valor").textContent = fmt(v);
  for (const c of $$("#presets .chip")) c.classList.toggle("ativo", Number(c.dataset.tris) === v);
}

async function aplicarAjustes() {
  const it = estado.item;
  if (!it) return;
  const b = $("#btn-otimizar");
  b.disabled = true;
  b.textContent = "Otimizando…";
  try {
    const r = await api(`/api/biblioteca/${encodeURIComponent(it.id)}/roblox`, {
      maxTris: Number($("#tris").value), textureSize: Number($("#textura").value), heightStuds: Number($("#altura").value),
      rotateY: Number($("#girar").value),
    });
    r.item.thumb = it.thumb;
    estado.item = r.item;
    estado.versao = "roblox";
    $("#ver-roblox").disabled = false;
    renderStats();
    await mostrarVersao();
    toast("Ajustes aplicados.");
  } catch (e) {
    toast(e.message, 6000);
  } finally {
    b.disabled = false;
    b.textContent = "Aplicar ajustes";
  }
}

// =====================================================================
// Biblioteca
// =====================================================================
async function atualizarContagem() {
  try {
    const { itens } = await api("/api/biblioteca");
    $("#qtd-biblioteca").textContent = itens.filter((i) => i.estado === "pronto").length;
    return itens;
  } catch { return []; }
}

async function abrirBiblioteca() {
  const itens = await atualizarContagem();
  const grade = $("#lista-biblioteca");
  grade.innerHTML = itens.length ? "" : `<p class="vazio-lista">Nada por aqui ainda. Crie seu primeiro modelo!</p>`;
  for (const it of itens) {
    const card = document.createElement("article");
    card.className = "cartao";
    const img = it.thumb ? arq(it, "thumb.png") : it.imagem ? arq(it, it.imagem) : null;
    const etiqueta = it.estado === "erro" ? `<span class="etiqueta erro-e">falhou</span>`
      : it.estado === "gerando" ? `<span class="etiqueta gerando-e">gerando…</span>` : "";
    const data = new Date(it.criadoEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
    card.innerHTML = `
      <button class="cartao-img ${img ? "" : "sem"}" ${img ? `style="background-image:url('${img}')"` : ""} aria-label="Abrir ${esc(it.nome)}">${img ? "" : "sem imagem"}${etiqueta}</button>
      <div class="cartao-corpo">
        <div class="cartao-nome" title="${esc(it.nome)}">${esc(it.nome)}</div>
        <div class="cartao-sub">${esc(it.motorNome || it.motor)} · ${data}</div>
        <div class="cartao-acoes"><button class="link" data-lixeira>Mover para a lixeira</button></div>
      </div>`;
    card.querySelector(".cartao-img").onclick = async () => {
      if (it.estado === "erro") return toast(it.erro || "Essa criação falhou.", 7000);
      if (it.estado !== "pronto") return toast("Esse modelo ainda está sendo gerado.");
      $("#dlg-biblioteca").close();
      await abrirItem(it);
    };
    const lix = card.querySelector("[data-lixeira]");
    let confirmar = false;
    lix.onclick = async () => {
      if (!confirmar) {
        confirmar = true;
        lix.textContent = "Clique de novo para confirmar";
        setTimeout(() => { confirmar = false; lix.textContent = "Mover para a lixeira"; }, 3000);
        return;
      }
      try {
        await api(`/api/biblioteca/${encodeURIComponent(it.id)}/lixeira`, {});
        card.remove();
        toast("Movido para biblioteca/_lixeira (dá para recuperar pela pasta).");
        atualizarContagem();
      } catch (e) { toast(e.message); }
    };
    grade.appendChild(card);
  }
  if (!$("#dlg-biblioteca").open) $("#dlg-biblioteca").showModal();
}

// =====================================================================
// Configurações
// =====================================================================
function abrirConfig() {
  const c = estado.config;
  $("#cfg-token").value = "";
  $("#cfg-token-status").textContent = c.temToken ? `Conectado como ${c.usuarioHF}. Para trocar, cole outro token.` : "Nenhum token salvo.";
  $("#cfg-servidor").value = c.servidorUrl || "";
  $("#cfg-servidor-status").textContent = "";
  $("#dlg-config").showModal();
}

async function salvarToken() {
  const st = $("#cfg-token-status");
  const token = $("#cfg-token").value.trim();
  st.textContent = "Verificando com o Hugging Face…";
  try {
    const r = await api("/api/config", { hfToken: token });
    Object.assign(estado.config, r);
    $("#cfg-token").value = "";
    st.textContent = r.temToken ? `✔ Conectado como ${r.usuarioHF}. Agora você tem 5 min de GPU por dia.` : "Token removido.";
    renderCota();
  } catch (e) { st.textContent = `✖ ${e.message}`; }
}

async function salvarServidor() {
  const st = $("#cfg-servidor-status");
  try {
    const r = await api("/api/config", { servidorUrl: $("#cfg-servidor").value.trim() });
    Object.assign(estado.config, r);
    st.textContent = r.servidorUrl ? "✔ Salvo. Escolha o motor “Meu servidor” para usar." : "Endereço removido.";
  } catch (e) { st.textContent = `✖ ${e.message}`; }
}

// =====================================================================
// Ligações
// =====================================================================
function ligar() {
  for (const b of $$(".aba")) b.onclick = () => trocarAba(b.dataset.aba);
  for (const c of $$("#estilos .chip")) {
    c.classList.toggle("ativo", c.dataset.estilo === estado.estilo);
    c.onclick = () => {
      estado.estilo = c.dataset.estilo;
      localStorage.setItem("forja.estilo", estado.estilo);
      for (const x of $$("#estilos .chip")) x.classList.toggle("ativo", x === c);
    };
  }
  $("#btn-imagem").onclick = gerarImagem;
  $("#btn-outra").onclick = gerarImagem;
  $("#descricao").addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) gerarImagem(); });
  $("#btn-3d").onclick = criar3D;
  ligarSoltar($("#soltar-imagem"), $("#arquivo-imagem"), usarArquivoImagem);
  ligarSoltar($("#soltar-glb"), $("#arquivo-glb"), importarGlb);

  $("#ver-roblox").onclick = () => { estado.versao = "roblox"; mostrarVersao(); };
  $("#ver-original").onclick = () => { estado.versao = "original"; mostrarVersao(); };
  $("#btn-arame").onclick = (e) => e.currentTarget.classList.toggle("ativo", visor.alternarArame());
  $("#btn-girar").onclick = (e) => e.currentTarget.classList.toggle("ativo", visor.alternarGiro());
  $("#btn-centralizar").onclick = () => visor.enquadrar();

  $("#tris").oninput = (e) => definirTris(e.target.value);
  for (const c of $$("#presets .chip")) c.onclick = () => definirTris(c.dataset.tris);
  $("#btn-otimizar").onclick = aplicarAjustes;
  $("#btn-baixar").addEventListener("click", (e) => { if (!estado.item?.roblox) { e.preventDefault(); toast("Aplique os ajustes primeiro."); } });

  $("#btn-biblioteca").onclick = abrirBiblioteca;
  $("#btn-config").onclick = abrirConfig;
  $("#btn-cota").onclick = abrirConfig;
  $("#btn-ajuda").onclick = () => $("#dlg-ajuda").showModal();
  $("#btn-sobre-motor").onclick = () => $("#dlg-motores").showModal();
  $("#btn-salvar-token").onclick = salvarToken;
  $("#cfg-token").addEventListener("keydown", (e) => { if (e.key === "Enter") salvarToken(); });
  $("#btn-salvar-servidor").onclick = salvarServidor;
  for (const b of $$("[data-fechar]")) b.onclick = () => b.closest("dialog").close();
  for (const d of $$("dialog")) d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
}

async function iniciar() {
  ligar();
  try {
    await carregarEstado();
  } catch (e) {
    mostrarErro("Não consegui falar com o servidor do Forja3D. Ele está aberto? (rode INICIAR.bat)");
    return;
  }
  await atualizarContagem();
  const pendente = sessionStorage.getItem("forja.job");
  if (pendente) acompanhar(pendente);
  if (!estado.config.temToken) {
    setTimeout(() => toast("Dica: coloque seu token grátis do Hugging Face em ⚙ Configurações para ter mais cota.", 6000), 800);
  }
}

iniciar();
