// Monta o arquivo TrilhaSemFim.rbxlx (o Roblox Studio abre direto) a partir dos
// scripts da pasta src/. Rode de novo depois de mudar algum script:
//
//     node ferramentas/montar.mjs
//
// Não precisa instalar nada além do Node.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const jogo = path.resolve(aqui, '..');
const src = path.join(jogo, 'src');
const saida = path.join(jogo, 'TrilhaSemFim.rbxlx');

const referencia = () => 'RBX' + crypto.randomBytes(16).toString('hex').toUpperCase();
const escapar = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cdata = (s) => '<![CDATA[' + s.replace(/]]>/g, ']]]]><![CDATA[>') + ']]>';
const num = (v) => String(Math.round(v * 1e6) / 1e6);

const P = {
  texto: (nome, v) => `<string name="${nome}">${escapar(v)}</string>`,
  bool: (nome, v) => `<bool name="${nome}">${v ? 'true' : 'false'}</bool>`,
  real: (nome, v) => `<float name="${nome}">${num(v)}</float>`,
  inteiro: (nome, v) => `<int name="${nome}">${v}</int>`,
  token: (nome, v) => `<token name="${nome}">${v}</token>`,
  cor: (nome, r, g, b) => `<Color3 name="${nome}"><R>${num(r / 255)}</R><G>${num(g / 255)}</G><B>${num(b / 255)}</B></Color3>`,
  vetor: (nome, x, y, z) => `<Vector3 name="${nome}"><X>${num(x)}</X><Y>${num(y)}</Y><Z>${num(z)}</Z></Vector3>`,
  cframe: (nome, pos, linhas) => {
    const [a, b, c] = linhas;
    return `<CoordinateFrame name="${nome}"><X>${num(pos[0])}</X><Y>${num(pos[1])}</Y><Z>${num(pos[2])}</Z>` +
      `<R00>${num(a[0])}</R00><R01>${num(a[1])}</R01><R02>${num(a[2])}</R02>` +
      `<R10>${num(b[0])}</R10><R11>${num(b[1])}</R11><R12>${num(b[2])}</R12>` +
      `<R20>${num(c[0])}</R20><R21>${num(c[1])}</R21><R22>${num(c[2])}</R22></CoordinateFrame>`;
  },
  fonte: (s) => `<ProtectedString name="Source">${cdata(s)}</ProtectedString>`,
};

const item = (classe, propriedades, filhos = []) => ({ classe, propriedades, filhos });

function escrever(it, nivel) {
  const t = '\t'.repeat(nivel);
  const props = it.propriedades.map((p) => `${t}\t\t${p}`).join('\n');
  const filhos = it.filhos.map((f) => escrever(f, nivel + 1)).join('\n');
  return `${t}<Item class="${it.classe}" referent="${referencia()}">\n${t}\t<Properties>\n${props}\n${t}\t</Properties>\n` +
    (filhos ? filhos + '\n' : '') + `${t}</Item>`;
}

// .server.lua = Script, .client.lua = LocalScript, .lua = ModuleScript
function scriptsDe(...partes) {
  const pasta = path.join(src, ...partes);
  if (!fs.existsSync(pasta)) return [];
  return fs.readdirSync(pasta).filter((f) => f.endsWith('.lua')).sort().map((f) => {
    const codigo = fs.readFileSync(path.join(pasta, f), 'utf8').replace(/\r\n/g, '\n');
    let classe = 'ModuleScript';
    let nome = f.slice(0, -'.lua'.length);
    if (f.endsWith('.server.lua')) { classe = 'Script'; nome = f.slice(0, -'.server.lua'.length); }
    else if (f.endsWith('.client.lua')) { classe = 'LocalScript'; nome = f.slice(0, -'.client.lua'.length); }
    return item(classe, [P.texto('Name', nome), P.fonte(codigo)]);
  });
}

// Largada: as mesmas contas do Mundo.lua (o servidor ajusta de novo quando o jogo começa)
const trilhaX = (z) => 34 * Math.sin(z * 0.0093 + 0.6) + 17 * Math.sin(z * 0.023 + 2.1) + 3 * Math.sin(z * 0.055 + 4.0);
const trilhaDX = (z) => 34 * 0.0093 * Math.cos(z * 0.0093 + 0.6) + 17 * 0.023 * Math.cos(z * 0.023 + 2.1) + 3 * 0.055 * Math.cos(z * 0.055 + 4.0);
const alturaTrilha = (z) => 9 + 4 * Math.sin(z * 0.012 + 1.0) + 2.5 * Math.sin(z * 0.031 + 0.5);
const zLargada = 8;
const dx = trilhaDX(zLargada), n = Math.hypot(dx, 1);
const lx = dx / n, lz = 1 / n; // frente da largada (olhando a trilha)
const largada = item('SpawnLocation', [
  P.texto('Name', 'Largada'),
  P.bool('Anchored', true),
  P.cframe('CFrame', [trilhaX(zLargada), alturaTrilha(zLargada) - 0.9, zLargada], [[-lz, 0, -lx], [0, 1, 0], [lx, 0, -lz]]),
  P.vetor('size', 8, 1, 8),
  P.real('Transparency', 1),
  P.bool('Neutral', true),
  P.inteiro('Duration', 0),
  P.bool('CanCollide', true),
  P.bool('AllowTeamChangeOnTouch', false),
]);

const leiaMe = `--[[
	TRILHA SEM FIM — leia antes de jogar

	1. Seu monstro: File > Import 3D > escolha jogo/modelos/Mascarado.glb.
	   Depois de importar, renomeie o Model para  Monstro  e arraste para
	   dentro do ReplicatedStorage. Sem ele, o jogo usa um boneco provisório.
	2. Aperte Play (F5). W pedala, A/D vira, segure Q para olhar para trás.
	3. Ajustes (velocidade, distâncias, sons): ReplicatedStorage > Config.

	Este script fica desligado de propósito; ele só guarda este recado.
	O passo a passo completo está no arquivo LEIA-ME.md, na pasta jogo.
]]
`;

const lugar = [
  item('Workspace', [P.texto('Name', 'Workspace'), P.bool('StreamingEnabled', false)], [
    item('Terrain', [P.texto('Name', 'Terrain'), P.bool('Decoration', true)]),
    largada,
  ]),
  item('Lighting', [
    P.texto('Name', 'Lighting'),
    P.token('Technology', 4), // Future: sombras e luzes de verdade
    P.texto('TimeOfDay', '14:30:00'),
    P.real('Brightness', 2.6),
    P.bool('GlobalShadows', true),
    P.cor('Ambient', 120, 120, 118),
    P.cor('OutdoorAmbient', 150, 150, 148),
    P.real('EnvironmentDiffuseScale', 1),
    P.real('EnvironmentSpecularScale', 0.6),
  ], [
    item('Atmosphere', [P.texto('Name', 'Atmosphere'), P.real('Density', 0.32), P.real('Offset', 0.1),
      P.real('Glare', 0.15), P.real('Haze', 1.6), P.cor('Color', 240, 240, 235), P.cor('Decay', 220, 225, 230)]),
    item('BloomEffect', [P.texto('Name', 'Bloom'), P.real('Intensity', 0.5), P.real('Size', 28), P.real('Threshold', 1.3)]),
    item('SunRaysEffect', [P.texto('Name', 'SunRays'), P.real('Intensity', 0.05), P.real('Spread', 0.7)]),
    item('ColorCorrectionEffect', [P.texto('Name', 'ColorCorrection'), P.real('Saturation', 0.05), P.real('Contrast', 0.04)]),
  ]),
  item('ReplicatedStorage', [P.texto('Name', 'ReplicatedStorage')], scriptsDe('ReplicatedStorage')),
  item('ServerScriptService', [P.texto('Name', 'ServerScriptService')], [
    item('Script', [P.texto('Name', 'LEIA-ME'), P.bool('Disabled', true), P.fonte(leiaMe)]),
    ...scriptsDe('ServerScriptService'),
  ]),
  item('StarterPlayer', [
    P.texto('Name', 'StarterPlayer'),
    P.bool('AutoJumpEnabled', false),
    P.bool('EnableMouseLockOption', false),
    P.token('GameSettingsAvatar', 1), // R15
  ], [
    item('StarterPlayerScripts', [P.texto('Name', 'StarterPlayerScripts')], scriptsDe('StarterPlayer', 'StarterPlayerScripts')),
    item('StarterCharacterScripts', [P.texto('Name', 'StarterCharacterScripts')], scriptsDe('StarterPlayer', 'StarterCharacterScripts')),
  ]),
  item('Players', [P.texto('Name', 'Players'), P.bool('CharacterAutoLoads', false)]),
  item('SoundService', [P.texto('Name', 'SoundService')]),
];

const xml = '<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" ' +
  'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ' +
  'xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">\n' +
  '\t<External>null</External>\n\t<External>nil</External>\n' +
  lugar.map((it) => escrever(it, 1)).join('\n') + '\n</roblox>\n';

fs.writeFileSync(saida, xml, 'utf8');
const contar = (it) => 1 + it.filhos.reduce((s, f) => s + contar(f), 0);
console.log(`ok: ${path.relative(jogo, saida)} (${(xml.length / 1024).toFixed(0)} KB, ${lugar.reduce((s, it) => s + contar(it), 0)} objetos)`);
