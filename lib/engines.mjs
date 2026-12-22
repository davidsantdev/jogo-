// Motores de geração 3D gratuitos.
// Cada motor é um "Space" público do Hugging Face (GPU ZeroGPU, grátis com cota diária)
// ou o seu próprio servidor (Google Colab / PC) rodando o app do Hunyuan3D-2.
import { Client, handle_file } from "@gradio/client";

/** gpu = segundos de GPU que o Space reserva por geração (precisa caber na sua cota diária). */
export const ENGINES = [
  {
    id: "trellis", nome: "TRELLIS · com textura", space: "trellis-community/TRELLIS", gpu: 120, textura: true,
    giro: 270, // o TRELLIS entrega o modelo olhando para o lado; 270° deixa a frente em +Z (conferido em 2026-12-22)
    desc: "Boa forma e boa textura, para personagens, objetos e cenários. O melhor para começar.",
  },
  {
    id: "hunyuan2", nome: "Hunyuan3D-2 · com textura", space: "tencent/Hunyuan3D-2", gpu: 90, textura: true,
    desc: "Rápido. Se a textura do Space falhar, entrega só a forma.",
  },
  {
    id: "trellis2", nome: "TRELLIS.2 · melhor qualidade", space: "microsoft/TRELLIS.2", gpu: 240, textura: true,
    desc: "O mais detalhado, mas reserva 4 min de GPU: com conta grátis, cerca de 1 por dia.",
  },
  {
    id: "hunyuan21", nome: "Hunyuan3D-2.1 · textura PBR", space: "tencent/Hunyuan3D-2.1", gpu: 180, textura: true,
    desc: "Materiais PBR (metal e rugosidade). Mais pesado.",
  },
  {
    id: "hunyuan2-forma", nome: "Hunyuan3D-2 · só a forma", space: "tencent/Hunyuan3D-2", gpu: 40, textura: false,
    desc: "Gasta menos cota. Sem textura: você colore no Roblox.",
  },
  {
    id: "triposg", nome: "TripoSG · só a forma", space: "VAST-AI/TripoSG", gpu: 90, textura: false,
    desc: "Forma bem detalhada, sem textura.",
  },
  {
    id: "servidor", nome: "Meu servidor (Colab ou PC)", custom: true, gpu: 0, textura: true,
    desc: "Hunyuan3D-2 rodando no seu Google Colab (GPU grátis) ou num PC com GPU. Não usa a cota do Hugging Face.",
  },
];

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Motor "Meu servidor": fala com o forja_server.py do notebook do Colab.
 * Usa /send + /status (em vez de uma requisição longa) porque o túnel da Cloudflare corta conexões após ~100 s.
 */
async function gerarNoServidor(base, { image, mime, seed, onStatus }) {
  const url = base.replace(/\/+$/, "");
  const pedir = async (caminho, opcoes = {}) => {
    let r;
    try {
      r = await fetch(url + caminho, { ...opcoes, signal: AbortSignal.timeout(60000) });
    } catch {
      throw new Error("Não consegui conectar ao seu servidor. O notebook do Colab ainda está rodando? (O link muda toda vez que você roda o notebook: copie o novo em ⚙ Configurações.)");
    }
    const j = await r.json().catch(() => null);
    if (!r.ok || !j) throw new Error(`O servidor respondeu com erro (HTTP ${r.status}). Confira se o endereço em ⚙ Configurações é o do notebook do Forja3D.`);
    return j;
  };

  onStatus?.({ stage: "conectando" });
  const info = await pedir("/");
  if (!info.forja3d) throw new Error("Esse endereço não é um servidor do Forja3D. Use o link que o notebook do Colab mostra no final.");

  const { uid } = await pedir("/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image: Buffer.from(image).toString("base64"), mime, seed, texture: true, steps: 5, guidance_scale: 5, octree_resolution: 256, face_count: 40000 }),
  });

  const limite = Date.now() + 20 * 60 * 1000;
  while (Date.now() < limite) {
    await espera(3000);
    const s = await pedir(`/status/${uid}`);
    if (s.status === "pronto") {
      return { url: `${url}/arquivo/${uid}`, auth: false, seed, warning: s.textura ? undefined : "Seu servidor gerou só a forma (a textura não carregou nele; veja o log do Colab)." };
    }
    if (s.status === "erro") throw new Error(`O seu servidor deu erro: ${s.erro || "sem detalhes"} (veja o log no Colab).`);
    if (s.status === "na fila") onStatus?.({ stage: "pending", position: s.posicao ?? 0 });
    else onStatus?.({ stage: "generating", progress: { desc: s.status === "texturizando" ? "Pintando a textura" : "Gerando a forma", index: null, length: null } });
  }
  throw new Error("O seu servidor demorou mais de 20 minutos. Veja o log no Colab.");
}

export function getEngine(id) {
  return ENGINES.find((e) => e.id === id);
}

const randomSeed = () => Math.floor(Math.random() * 2 ** 31);

/** Traduz erros comuns dos Spaces para português e diz o que fazer. */
export function friendlyError(err) {
  const raw = String(err?.message ?? err?.title ?? err ?? "");
  const retry = raw.match(/(?:retry|try again) in ([0-9:]+)/i)?.[1];
  if (/quota|runs limit/i.test(raw)) {
    const quando = retry ? ` Ela volta em ${retry}.` : "";
    if (/authenticate|token|unlogged|logged/i.test(raw)) {
      return "Sem token, o Hugging Face só libera 2 minutos de GPU por dia, e eles já acabaram. Coloque seu token gratuito em ⚙ Configurações (passa para 5 min/dia) ou use o motor \"Meu servidor\" com o Colab.";
    }
    return `A sua cota grátis de GPU do Hugging Face acabou por hoje.${quando} Enquanto isso, use um motor que reserva menos GPU (ex.: "só a forma") ou o motor "Meu servidor" com o Colab.`;
  }
  if (/no gpu|gpu.*(busy|unavailable)|queue is full/i.test(raw)) return "Nenhuma GPU livre neste Space agora. Tente de novo em alguns minutos ou troque de motor.";
  if (/sleeping|paused|building|runtime_error|could not resolve app config|not found/i.test(raw)) return "Este Space está desligado ou iniciando. Tente outro motor ou aguarde alguns minutos.";
  if (/fetch failed|ECONN|ENOTFOUND|network/i.test(raw)) return "Não consegui conectar. Confira sua internet (ou o endereço do seu servidor, no motor \"Meu servidor\").";
  return raw ? `O modelo devolveu um erro: ${raw.slice(0, 300)}` : "O modelo devolveu um erro sem mensagem. Tente de novo ou troque de motor.";
}

/** Chama um endpoint acompanhando a fila e o progresso. */
async function call(app, endpoint, payload, onStatus) {
  const job = app.submit(endpoint, payload);
  for await (const msg of job) {
    if (msg.type === "status") {
      if (msg.stage === "error") throw new Error(typeof msg.message === "string" ? msg.message : (msg.title || "erro no Space"));
      onStatus?.({
        stage: msg.stage,
        position: msg.queue ? msg.position : undefined,
        queueSize: msg.queue ? msg.size : undefined,
        eta: msg.eta,
        progress: msg.progress_data?.[0] ?? null,
      });
    } else if (msg.type === "data") {
      return msg.data;
    }
  }
  throw new Error("O Space terminou sem devolver resultado.");
}

const fileUrl = (f) => f?.url ?? f?.value?.url ?? null;

/**
 * Gera um modelo 3D a partir de uma imagem.
 * @returns {Promise<{url:string, auth:boolean, seed:number}>} link do .glb gerado
 */
export async function generate3D(engineId, { image, mime = "image/png", token, customUrl, onStatus }) {
  const eng = getEngine(engineId);
  if (!eng) throw new Error(`Motor desconhecido: ${engineId}`);
  const seed = randomSeed();
  const img = () => handle_file(new Blob([image], { type: mime }));

  if (eng.custom) {
    if (!customUrl) throw new Error("Configure o endereço do seu servidor em ⚙ Configurações (o link que o notebook do Colab mostra).");
    return gerarNoServidor(customUrl, { image, mime, seed, onStatus });
  }

  const opts = { events: ["data", "status"] };
  if (token) opts.token = token;

  onStatus?.({ stage: "conectando" });
  let app;
  try {
    app = await Client.connect(eng.space, opts);
  } catch (e) {
    throw new Error(friendlyError(e));
  }

  const hy = { steps: 30, guidance_scale: 5, seed, octree_resolution: 256, check_box_rembg: true, num_chunks: 8000, randomize_seed: false };
  try {
    switch (engineId) {
      case "hunyuan2": {
        try {
          const d = await call(app, "/generation_all", { caption: null, image: img(), ...hy }, onStatus);
          return { url: fileUrl(d[1]) ?? fileUrl(d[0]), auth: true, seed };
        } catch (e) {
          // O Space às vezes sobe sem o modelo de textura ("name 'texgen_worker' is not defined").
          if (!/texgen|texture|HAS_TEXTUREGEN/i.test(String(e?.message))) throw e;
          const d = await call(app, "/shape_generation", { caption: null, image: img(), ...hy }, onStatus);
          return {
            url: fileUrl(d[0]), auth: true, seed,
            warning: "O Space do Hunyuan3D-2 está com a textura quebrada no momento, então saiu só a forma. Para ter textura, use o TRELLIS.",
          };
        }
      }
      case "hunyuan2-forma": {
        const d = await call(app, "/shape_generation", { caption: null, image: img(), ...hy }, onStatus);
        return { url: fileUrl(d[0]), auth: true, seed };
      }
      case "hunyuan21": {
        const d = await call(app, "/generation_all", { image: img(), ...hy }, onStatus);
        return { url: fileUrl(d[1]) ?? fileUrl(d[0]), auth: true, seed };
      }
      case "trellis": {
        await call(app, "/start_session", {}).catch(() => {});
        const pre = await call(app, "/preprocess_image", { image: img() }, onStatus);
        const d = await call(app, "/generate_and_extract_glb", {
          image: pre[0], multiimages: [], seed,
          ss_guidance_strength: 7.5, ss_sampling_steps: 12, slat_guidance_strength: 3, slat_sampling_steps: 12,
          multiimage_algo: "stochastic", mesh_simplify: 0.95, texture_size: 1024,
        }, onStatus);
        return { url: fileUrl(d[2]) ?? fileUrl(d[1]), auth: true, seed };
      }
      case "trellis2": {
        await call(app, "/start_session", {}).catch(() => {});
        const pre = await call(app, "/preprocess_image", { input: img() }, onStatus);
        const d = await call(app, "/generate_glb", {
          image: pre[0], seed, resolution: "1024", decimation_target: 100000, texture_size: 1024,
        }, onStatus);
        return { url: fileUrl(d[0]), auth: true, seed };
      }
      case "triposg": {
        await call(app, "/start_session", {}).catch(() => {});
        const seg = await call(app, "/run_segmentation", { image: img() }, onStatus);
        const d = await call(app, "/image_to_3d", {
          image: seg[0], seed, num_inference_steps: 50, guidance_scale: 7, simplify: true, target_face_num: 20000,
        }, onStatus);
        return { url: fileUrl(d[0]), auth: true, seed };
      }
    }
  } catch (e) {
    throw new Error(friendlyError(e));
  } finally {
    try { app.close?.(); } catch {}
  }
  throw new Error("Motor sem implementação.");
}

/** Texto -> imagem com o FLUX.1-schnell (Space gratuito). */
export async function fluxImage(prompt, { token, onStatus } = {}) {
  const opts = { events: ["data", "status"] };
  if (token) opts.token = token;
  const app = await Client.connect("black-forest-labs/FLUX.1-schnell", opts);
  try {
    const d = await call(app, "/infer", {
      prompt, seed: randomSeed(), randomize_seed: false, width: 1024, height: 1024, num_inference_steps: 4,
    }, onStatus);
    return fileUrl(d[0]);
  } finally {
    try { app.close?.(); } catch {}
  }
}
