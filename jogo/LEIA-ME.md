# Trilha Sem Fim (jogo de Roblox)

Baseado no reel do Instagram: você pedala uma mountain bike em POV por uma trilha
sem fim dentro de um salão branco com colunas, morros verdes e casinhas rosa.
O Mascarado (o seu modelo) só se mexe quando ninguém está olhando para ele.

## Como abrir
1. Abra `TrilhaSemFim.rbxlx` no Roblox Studio.
2. **File > Import 3D** → `modelos/Mascarado.glb`, que já vem com a textura limpa
   (corpo preto e máscara marfim). Renomeie o Model para `Monstro` e arraste
   para o **ReplicatedStorage**. Sem ele, o jogo usa um boneco provisório.
3. Aperte Play. Se ele aparecer de costas (sem a máscara), mude
   `Config.GIRO_MONSTRO` para 180 (ou 90 ou 270).
4. Sons: cole IDs da Creator Store em `Config.SONS` (vazio = sons improvisados).
   Não use a música do reel, que tem direitos autorais.
5. Para o recorde ser salvo: publique o jogo e ligue em Game Settings >
   Security > "Enable Studio Access to API Services".

Controles: W/S pedala e freia, A/D vira, Espaço pula. Para olhar para trás,
segure Q, o botão direito do mouse, L2/B no controle ou o 👀 no celular.

## Pastas
- `src/`: o código (Luau). Ajustes do jogo em `src/ReplicatedStorage/Config.lua`.
- `ferramentas/montar.mjs`: gera o `.rbxlx` a partir do `src/`.
  Rode dentro da pasta `jogo`: `node ferramentas/montar.mjs`
- `ferramentas/checar_lua.mjs`: confere a sintaxe e os nomes do código.
  Rode `node ferramentas/checar_lua.mjs src`
- `ferramentas/limpar_textura.mjs`: repinta a textura do TRELLIS (corpo preto e
  máscara marfim) e mostra onde fica o rosto, em proporção da altura:
  `node ferramentas/limpar_textura.mjs ENTRADA.glb SAIDA.glb --vista vista.png`
- `modelos/Mascarado.glb`: o seu modelo de 22/12 com a textura limpa
  (o original está em `biblioteca/2026-12-22_164020_criatura-negra-de-mascara-marfim/`).

Prévia no navegador: rode o Forja3D (`npm install` e depois `node server.mjs`
na pasta de cima) e abra http://127.0.0.1:3333/trilha.html
(teclas: V = vista de cima, R = recomeça).

## Onde parou (22/12/2026)
O visual estava sendo melhorado para ficar mais perto do vídeo.

Já feito:
- Textura do monstro limpa, e o susto final centraliza a máscara (`LADO_ROSTO`).
- Na prévia (`public/trilha.html`): brilho estourado (bloom), textura de gesso e
  de telha, folhas de grama perto da câmera, colunas com base e capitel e o
  guidão novo (mãos arredondadas e mangas laranja). **Falta conferir no print.**

Falta passar para o jogo do Roblox:
- `Bicicleta.lua`: o guidão novo da prévia, a câmera um pouco para baixo
  (`arfagem - 0.1`), FOV 80 → 92 e a trepidação na terra.
- `Construtor.lua`: materiais Plaster nas paredes, colunas e casas e
  RoofShingles nos telhados (pegue com pcall e use SmoothPlastic se não existir),
  além da base e do capitel das colunas (veja `construir()` na prévia).
- `Ambiente.lua`: o nível 0 mais claro (brilho por volta de 3,
  ExposureCompensation 0.3) e o Bloom mudando com o nível.
- Depois rode `checar_lua.mjs` e `montar.mjs` de novo.
