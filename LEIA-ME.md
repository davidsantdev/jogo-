# Forja3D

Alternativa gratuita ao Tripo AI: transforma **texto ou imagem em modelo 3D** e já entrega o arquivo **pronto para o Roblox Studio** (até 20 mil triângulos, textura PNG de até 1024 px e tamanho certo em studs).

A geração usa modelos de IA abertos (Hunyuan3D, TRELLIS e TripoSG) que rodam de graça nas GPUs do Hugging Face, ou no seu próprio Google Colab. A interface, a otimização e a biblioteca rodam no seu PC.

## Como abrir

1. Clique duas vezes em **`INICIAR.bat`**. Na primeira vez ele instala as dependências.
2. O navegador abre em **http://localhost:3333**. Deixe a janela preta aberta enquanto usa e feche-a para desligar.

Precisa do [Node.js](https://nodejs.org) 20 ou mais novo.

## Primeiro uso: token grátis do Hugging Face

Sem conta, o Hugging Face libera só **2 min de GPU por dia** (acaba rápido). Com uma conta grátis são **5 min por dia**, o que dá umas 2 ou 3 criações. A cota zera 24 h depois do primeiro uso.

1. Crie a conta em https://huggingface.co/join
2. Em **Settings → Access Tokens → Create new token**, escolha o tipo **Read**.
3. No Forja3D, abra **⚙ Configurações** e cole o token (`hf_...`).

O token fica salvo só neste PC, em `data/config.json`. Não compartilhe esse arquivo.

## Criando um modelo

1. **Texto**: descreva o objeto (ex.: “espada de cristal azul”), escolha o estilo e clique em **Gerar imagem de referência**. Se não gostar, clique em **Gerar outra**.
   **Imagem**: arraste uma imagem sua (um objeto só, inteiro, fundo liso).
   **Já tenho um .glb**: só otimiza para o Roblox um modelo que você já tem.
2. Escolha o **motor** e clique em **Criar modelo 3D** (leva de 1 a 3 minutos).
3. No painel da direita, ajuste os **triângulos** (3k é leve, 10k médio, 20k é o máximo do Roblox), a **altura em studs** e a **textura**, e clique em **Aplicar ajustes**.
4. Clique em **Baixar .glb para Roblox**.

Tudo fica salvo na pasta `biblioteca/`. O que você manda para a lixeira vai para `biblioteca/_lixeira/` e dá para recuperar.

| Motor | GPU reservada | Bom para |
|---|---|---|
| TRELLIS · com textura | 120 s | começar: personagens, objetos e cenários |
| Hunyuan3D-2 · com textura | 90 s | rápido; se a textura do Space falhar, sai só a forma |
| TRELLIS.2 · melhor qualidade | 240 s | o mais detalhado (cerca de 1 por dia com conta grátis) |
| Hunyuan3D-2.1 · textura PBR | 180 s | materiais metal/rugosidade |
| Hunyuan3D-2 · só a forma | 40 s | economizar cota; você colore no Roblox |
| TripoSG · só a forma | 90 s | forma bem detalhada |
| Meu servidor (Colab ou PC) | sem cota | não depender do Hugging Face |

## No Roblox Studio

1. **Arquivo → Importar 3D** (ou aba **Início → Importar 3D**) e escolha o `.glb` baixado.
2. Deixe **Unidade de Escala = Studs** (é o padrão). O Forja3D já salva nessa unidade.
3. Depois de importar, ajuste **Anchored**, **CanCollide** e **CollisionFidelity** no MeshPart.

## Sem limite diário: Google Colab

O Colab é um notebook na nuvem com GPU T4 grátis por algumas horas ao dia.

1. Em **⚙ Configurações**, clique em **Baixe o notebook do Forja3D** (ou use `colab/Forja3D_Colab.ipynb`).
2. Abra https://colab.research.google.com → **Arquivo → Fazer upload de notebook**.
3. **Ambiente de execução → Alterar o tipo → GPU T4**, depois **Executar tudo**. A primeira vez leva de 10 a 20 min.
4. Copie o link `https://….trycloudflare.com` que aparece no fim, cole em **⚙ Configurações → Meu servidor** e escolha o motor **Meu servidor**.

O link muda toda vez que você roda o notebook. Quem tiver o link consegue usar a sua GPU do Colab, então não o compartilhe.

## Problemas comuns

- **“A sua cota grátis de GPU acabou”**: espere ela zerar, use um motor “só a forma” ou use o Colab.
- **“Este Space está desligado”**: o Hugging Face pausou aquele modelo; escolha outro motor.
- **A imagem saiu com cenário ou com vários objetos**: gere outra ou descreva um objeto só. O 3D sai melhor com um objeto isolado.
- **Para usar no Roblox, o modelo precisa ser seu ou livre de direitos**: não recrie personagens ou itens de outros jogos.

## Estrutura

```
server.mjs          servidor local (só aceita conexões deste PC)
lib/engines.mjs     motores de IA (Spaces do Hugging Face e o servidor do Colab)
lib/imagem.mjs      texto → imagem (FLUX; Pollinations como plano B) e tradução PT→EN
lib/roblox.mjs      otimização para o Roblox (meshoptimizer + gltf-transform)
public/             interface (three.js)
colab/              notebook do Google Colab
biblioteca/         seus modelos
data/config.json    seu token e o endereço do servidor (privado)
```
