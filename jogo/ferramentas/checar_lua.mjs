// Verificador dos scripts do jogo: sintaxe Lua 5.1 (subconjunto do Luau),
// globais desconhecidas e nomes de campos/métodos entre módulos.
// Uso: node checar.mjs <pasta src>
import fs from 'node:fs';
import path from 'node:path';

const KEYWORDS = new Set(['and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function', 'if', 'in',
  'local', 'nil', 'not', 'or', 'repeat', 'return', 'then', 'true', 'until', 'while']);

const GLOBAIS = new Set(('game workspace script plugin shared _G Instance Vector3 Vector2 Vector3int16 Vector2int16 CFrame ' +
  'Color3 ColorSequence ColorSequenceKeypoint NumberSequence NumberSequenceKeypoint NumberRange UDim UDim2 Rect Ray ' +
  'RaycastParams OverlapParams TweenInfo BrickColor Enum Region3 Region3int16 PhysicalProperties Font Faces Axes DateTime ' +
  'Random PathWaypoint SharedTable math string table os task coroutine debug utf8 bit32 buffer print warn error assert ' +
  'pcall xpcall select type typeof tostring tonumber pairs ipairs next rawget rawset rawequal rawlen setmetatable ' +
  'getmetatable require unpack tick time elapsedTime wait delay spawn settings UserSettings version gcinfo ' +
  'collectgarbage newproxy').split(/\s+/));

function lex(src, file) {
  const toks = [];
  let i = 0, line = 1;
  const n = src.length;
  const err = (m) => { throw new Error(`${file}:${line}: ${m}`); };
  const longBracket = (start) => {
    let j = start + 1, level = 0;
    while (src[j] === '=') { level++; j++; }
    if (src[j] !== '[') return null;
    const fecha = ']' + '='.repeat(level) + ']';
    const fim = src.indexOf(fecha, j + 1);
    if (fim < 0) err('string/comentário longo sem fim');
    return { fim: fim + fecha.length, conteudo: src.slice(j + 1, fim) };
  };
  const linhas = (s) => (s.match(/\n/g) || []).length;
  while (i < n) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '-' && src[i + 1] === '-') {
      if (src[i + 2] === '[') {
        const lb = longBracket(i + 2);
        if (lb) { line += linhas(lb.conteudo); i = lb.fim; continue; }
      }
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < n && /[A-Za-z0-9_]/.test(src[j])) j++;
      const w = src.slice(i, j);
      toks.push({ t: KEYWORDS.has(w) ? 'kw' : 'name', v: w, line });
      i = j; continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      let j = i;
      if (c === '0' && /[xX]/.test(src[i + 1] || '')) {
        j += 2; while (/[0-9a-fA-F]/.test(src[j] || '')) j++;
      } else {
        while (/[0-9]/.test(src[j] || '')) j++;
        if (src[j] === '.') { j++; while (/[0-9]/.test(src[j] || '')) j++; }
        if (/[eE]/.test(src[j] || '')) {
          j++; if (src[j] === '+' || src[j] === '-') j++;
          if (!/[0-9]/.test(src[j] || '')) err('número malformado');
          while (/[0-9]/.test(src[j] || '')) j++;
        }
      }
      if (/[A-Za-z_]/.test(src[j] || '')) err('número malformado');
      toks.push({ t: 'num', v: src.slice(i, j), line }); i = j; continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      for (;;) {
        if (j >= n) err('string sem fim');
        const d = src[j];
        if (d === '\\') { if (src[j + 1] === '\n') line++; j += 2; continue; }
        if (d === '\n') err('string quebrada no meio da linha');
        if (d === c) break;
        j++;
      }
      toks.push({ t: 'str', v: src.slice(i + 1, j), line }); i = j + 1; continue;
    }
    if (c === '[') {
      const lb = longBracket(i);
      if (lb) { toks.push({ t: 'str', v: lb.conteudo, line }); line += linhas(lb.conteudo); i = lb.fim; continue; }
    }
    const tres = src.slice(i, i + 3), dois = src.slice(i, i + 2);
    if (tres === '...') { toks.push({ t: 'op', v: tres, line }); i += 3; continue; }
    if (['==', '~=', '<=', '>=', '..'].includes(dois)) { toks.push({ t: 'op', v: dois, line }); i += 2; continue; }
    if ('+-*/%^#<>=(){}[];:,.'.includes(c)) { toks.push({ t: 'op', v: c, line }); i++; continue; }
    err(`caractere inesperado '${c}' fora de string/comentário`);
  }
  toks.push({ t: 'eof', v: '<fim do arquivo>', line });
  return toks;
}

const BIN = { or: [1, 1], and: [2, 2], '<': [3, 3], '>': [3, 3], '<=': [3, 3], '>=': [3, 3], '~=': [3, 3], '==': [3, 3],
  '..': [5, 4], '+': [6, 6], '-': [6, 6], '*': [7, 7], '/': [7, 7], '%': [7, 7], '^': [10, 9] };
const UNARIO = 8;

function parse(toks, file, avisar) {
  let p = 0;
  const peek = () => toks[p];
  const next = () => toks[p++];
  const is = (t, v) => toks[p].t === t && (v === undefined || toks[p].v === v);
  const isOp = (v) => is('op', v);
  const isKw = (v) => is('kw', v);
  const fail = (m) => { const k = toks[p]; throw new Error(`${file}:${k.line}: ${m} (perto de '${k.v}')`); };
  const expectOp = (v) => { if (!isOp(v)) fail(`esperava '${v}'`); return next(); };
  const expectKw = (v, abriu) => {
    if (!isKw(v)) fail(`esperava '${v}'` + (abriu ? ` para fechar o bloco da linha ${abriu}` : ''));
    return next();
  };
  const expectName = () => { if (!is('name')) fail('esperava um nome'); return next().v; };

  const escopos = [];
  const abrir = (vararg = false) => escopos.push({ nomes: new Set(), vararg });
  const fechar = () => escopos.pop();
  const declarar = (nome) => escopos[escopos.length - 1].nomes.add(nome);
  const existe = (nome) => escopos.some((s) => s.nomes.has(nome));
  const usar = (nome, linha, escrevendo) => {
    if (existe(nome)) return;
    if (GLOBAIS.has(nome) && !escrevendo) return;
    avisar(`${file}:${linha}: ${escrevendo ? 'escreve na global' : 'usa variável não declarada'} '${nome}'`);
  };
  const fimDeBloco = () => is('eof') || isKw('end') || isKw('else') || isKw('elseif') || isKw('until');

  function bloco() {
    while (!fimDeBloco()) {
      if (isKw('return')) {
        next();
        if (!fimDeBloco() && !isOp(';')) listaExp();
        if (isOp(';')) next();
        if (!fimDeBloco()) fail("'return' precisa ser a última coisa do bloco");
        return;
      }
      if (isKw('break')) {
        next();
        if (isOp(';')) next();
        if (!fimDeBloco()) fail("'break' precisa ser a última coisa do bloco");
        return;
      }
      comando();
      if (isOp(';')) next();
    }
  }

  function comando() {
    const k = peek();
    if (k.t === 'kw') {
      if (k.v === 'do') { const l = next().line; abrir(); bloco(); fechar(); expectKw('end', l); return; }
      if (k.v === 'while') { const l = next().line; exp(); expectKw('do'); abrir(); bloco(); fechar(); expectKw('end', l); return; }
      if (k.v === 'repeat') { const l = next().line; abrir(); bloco(); expectKw('until', l); exp(); fechar(); return; }
      if (k.v === 'if') {
        const l = next().line; exp(); expectKw('then'); abrir(); bloco(); fechar();
        while (isKw('elseif')) { next(); exp(); expectKw('then'); abrir(); bloco(); fechar(); }
        if (isKw('else')) { next(); abrir(); bloco(); fechar(); }
        expectKw('end', l); return;
      }
      if (k.v === 'for') {
        const l = next().line;
        const n1 = expectName();
        if (isOp('=')) {
          next(); exp(); expectOp(','); exp();
          if (isOp(',')) { next(); exp(); }
          expectKw('do'); abrir(); declarar(n1); bloco(); fechar(); expectKw('end', l); return;
        }
        const nomes = [n1];
        while (isOp(',')) { next(); nomes.push(expectName()); }
        expectKw('in'); listaExp(); expectKw('do');
        abrir(); nomes.forEach(declarar); bloco(); fechar(); expectKw('end', l); return;
      }
      if (k.v === 'function') {
        const l = next().line;
        const linhaNome = peek().line;
        const n1 = expectName();
        let campo = false, metodo = false;
        while (isOp('.')) { next(); expectName(); campo = true; }
        if (isOp(':')) { next(); expectName(); metodo = true; }
        usar(n1, linhaNome, !campo && !metodo);
        corpoFuncao(metodo, l); return;
      }
      if (k.v === 'local') {
        next();
        if (isKw('function')) {
          const l = next().line; const nome = expectName(); declarar(nome); corpoFuncao(false, l); return;
        }
        const nomes = [expectName()];
        while (isOp(',')) { next(); nomes.push(expectName()); }
        if (isOp('=')) { next(); listaExp(); }
        nomes.forEach(declarar); return;
      }
      fail('comando inesperado');
    }
    const primeiro = sufixada();
    if (isOp('=') || isOp(',')) {
      const alvos = [primeiro];
      while (isOp(',')) { next(); alvos.push(sufixada()); }
      expectOp('=');
      listaExp();
      for (const a of alvos) {
        if (a.tipo !== 'nome' && a.tipo !== 'indice') fail('não dá para atribuir a isso');
        if (a.tipo === 'nome') usar(a.nome, a.linha, true);
      }
      return;
    }
    if (primeiro.tipo !== 'chamada') fail('isso não é um comando (faltou um = ou um ( )?)');
  }

  function primaria() {
    const k = peek();
    if (k.t === 'name') { next(); return { tipo: 'nome', nome: k.v, linha: k.line }; }
    if (isOp('(')) { next(); exp(); expectOp(')'); return { tipo: 'parenteses' }; }
    fail('esperava uma expressão');
  }

  function sufixada() {
    let e = primaria();
    const ler = () => { if (e.tipo === 'nome') usar(e.nome, e.linha, false); };
    for (;;) {
      if (isOp('.')) { ler(); next(); expectName(); e = { tipo: 'indice' }; }
      else if (isOp('[')) { ler(); next(); exp(); expectOp(']'); e = { tipo: 'indice' }; }
      else if (isOp(':')) { ler(); next(); expectName(); argumentos(); e = { tipo: 'chamada' }; }
      else if (isOp('(') || isOp('{') || is('str')) { ler(); argumentos(); e = { tipo: 'chamada' }; }
      else return e;
    }
  }

  function argumentos() {
    if (is('str')) { next(); return; }
    if (isOp('{')) { tabela(); return; }
    expectOp('(');
    if (!isOp(')')) listaExp();
    expectOp(')');
  }

  function simples() {
    const k = peek();
    if (k.t === 'num' || k.t === 'str') { next(); return; }
    if (k.t === 'kw' && (k.v === 'nil' || k.v === 'true' || k.v === 'false')) { next(); return; }
    if (isOp('...')) {
      const dentro = escopos.slice().reverse().find((s) => s.funcao);
      if (!dentro || !dentro.vararg) fail("'...' fora de uma função com '...'");
      next(); return;
    }
    if (isOp('{')) { tabela(); return; }
    if (isKw('function')) { const l = next().line; corpoFuncao(false, l); return; }
    const e = sufixada();
    if (e.tipo === 'nome') usar(e.nome, e.linha, false);
  }

  const binop = () => {
    const k = peek();
    if (k.t === 'kw' && (k.v === 'and' || k.v === 'or')) return BIN[k.v];
    if (k.t === 'op' && BIN[k.v]) return BIN[k.v];
    return null;
  };

  function subexp(limite) {
    if (isKw('not') || isOp('-') || isOp('#')) { next(); subexp(UNARIO); }
    else simples();
    let op = binop();
    while (op && op[0] > limite) { next(); subexp(op[1]); op = binop(); }
  }
  function exp() { subexp(0); }
  function listaExp() { exp(); while (isOp(',')) { next(); exp(); } }

  function tabela() {
    expectOp('{');
    while (!isOp('}')) {
      if (isOp('[')) { next(); exp(); expectOp(']'); expectOp('='); exp(); }
      else if (is('name') && toks[p + 1].t === 'op' && toks[p + 1].v === '=') { next(); next(); exp(); }
      else exp();
      if (isOp(',') || isOp(';')) next(); else break;
    }
    expectOp('}');
  }

  function corpoFuncao(metodo, linha) {
    expectOp('(');
    abrir();
    const escopo = escopos[escopos.length - 1];
    escopo.funcao = true;
    if (metodo) declarar('self');
    if (!isOp(')')) {
      for (;;) {
        if (isOp('...')) { next(); escopo.vararg = true; break; }
        declarar(expectName());
        if (isOp(',')) next(); else break;
      }
    }
    expectOp(')');
    bloco();
    fechar();
    expectKw('end', linha);
  }

  abrir(true);
  escopos[0].funcao = true; // o arquivo é uma função com '...'
  bloco();
  if (!is('eof')) fail("sobrou código (um 'end' a mais?)");
}

// ---------------------------------------------------------------------------------------
const raiz = process.argv[2];
const arquivos = [];
(function andar(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const f = path.join(d, e.name);
    if (e.isDirectory()) andar(f);
    else if (e.name.endsWith('.lua')) arquivos.push(f);
  }
})(raiz);

let erros = 0, avisos = 0;
const fontes = {};
for (const f of arquivos) {
  const rel = path.relative(raiz, f).replace(/\\/g, '/');
  const src = fs.readFileSync(f, 'utf8');
  fontes[rel] = src;
  try {
    parse(lex(src, rel), rel, (m) => { avisos++; console.log('AVISO  ' + m); });
    console.log('ok     ' + rel);
  } catch (e) {
    erros++;
    console.log('ERRO   ' + e.message);
  }
}

// Nomes entre módulos ---------------------------------------------------------------------
const nomeModulo = (rel) => path.basename(rel).replace(/\.(server|client)?\.?lua$/, '').replace(/\.$/, '');
const modulos = {};
for (const [rel, src] of Object.entries(fontes)) {
  const nome = nomeModulo(rel);
  if (!new RegExp(`^local ${nome} = \\{\\}`, 'm').test(src)) continue;
  const estaticos = new Set(), metodos = new Set(), campos = new Set();
  for (const m of src.matchAll(new RegExp(`^${nome}\\.(\\w+)\\s*=`, 'gm'))) estaticos.add(m[1]);
  for (const m of src.matchAll(new RegExp(`function ${nome}\\.(\\w+)`, 'g'))) estaticos.add(m[1]);
  for (const m of src.matchAll(new RegExp(`function ${nome}:(\\w+)`, 'g'))) metodos.add(m[1]);
  // self.a = ... e também self.a, self.b = ...
  for (const m of src.matchAll(/^\s*((?:self\.\w+\s*,\s*)*self\.\w+)\s*=[^=]/gm)) {
    for (const n of m[1].matchAll(/self\.(\w+)/g)) campos.add(n[1]);
  }
  modulos[nome] = { rel, estaticos, metodos, campos };
}

function conferir(rel, src, regex, conjunto, oque) {
  for (const m of src.matchAll(regex)) {
    if (!conjunto.has(m[1])) {
      const linha = src.slice(0, m.index).split('\n').length;
      erros++;
      console.log(`ERRO   ${rel}:${linha}: ${oque} '${m[1]}' não existe`);
    }
  }
}

// variáveis que guardam objetos de cada módulo, por arquivo
const instancias = {
  'StarterPlayer/StarterPlayerScripts/Cliente.client.lua': { bike: 'Bicicleta', nova: 'Bicicleta', ui: 'Interface', ambiente: 'Ambiente' },
  'StarterPlayer/StarterPlayerScripts/Susto.lua': { ui: 'Interface', ambiente: 'Ambiente' },
  'ServerScriptService/Servidor.server.lua': { monstro: 'Monstro', m: 'Monstro' },
};

for (const [rel, src] of Object.entries(fontes)) {
  // Modulo.algo
  for (const [nome, info] of Object.entries(modulos)) {
    if (!new RegExp(`\\b${nome}\\b`).test(src)) continue;
    const todos = new Set([...info.estaticos, ...info.metodos]);
    conferir(rel, src, new RegExp(`(?<![\\w.:])${nome}\\.(\\w+)`, 'g'), todos, `${nome}.`);
  }
  // self:metodo e self.campo dentro do próprio módulo
  const proprio = modulos[nomeModulo(rel)];
  if (proprio && proprio.rel === rel) {
    conferir(rel, src, /\bself:(\w+)\(/g, proprio.metodos, 'método self:');
    const tudo = new Set([...proprio.metodos, ...proprio.campos, ...proprio.estaticos]);
    conferir(rel, src, /\bself\.(\w+)/g, tudo, 'campo self.');
  }
  // objetos de outros módulos
  for (const [variavel, nome] of Object.entries(instancias[rel] || {})) {
    const info = modulos[nome];
    if (!info) { console.log(`AVISO  módulo ${nome} não encontrado`); continue; }
    const tudo = new Set([...info.metodos, ...info.campos, ...info.estaticos]);
    conferir(rel, src, new RegExp(`(?<![\\w.])${variavel}:(\\w+)\\(`, 'g'), info.metodos, `método ${variavel}:`);
    conferir(rel, src, new RegExp(`(?<![\\w.])${variavel}\\.(\\w+)`, 'g'), tudo, `campo ${variavel}.`);
  }
}

console.log(`\n${arquivos.length} arquivos, ${erros} erro(s), ${avisos} aviso(s)`);
process.exit(erros ? 1 : 0);
