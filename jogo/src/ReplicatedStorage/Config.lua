--[[
	CONFIG — ajuste o jogo aqui, sem mexer no resto do código.

	Distâncias em studs (1 stud é mais ou menos 0,28 m).
	Velocidades em studs por segundo.
]]

local Config = {}

-- Bicicleta -------------------------------------------------------------------
Config.VELOCIDADE_TRILHA = 46      -- máxima na terra da trilha
Config.VELOCIDADE_GRAMA = 30       -- máxima fora da trilha (a grama segura)
Config.ACELERACAO = 15             -- quanto ganha por segundo pedalando
Config.FREIO = 45                  -- quanto perde por segundo freando
Config.PERDA_SEM_PEDALAR = 4       -- quanto perde por segundo sem pedalar
Config.CURVA_DEVAGAR = 2.4         -- quanto vira (radianos por segundo) devagar
Config.CURVA_RAPIDO = 1.25         -- quanto vira (radianos por segundo) rápido
Config.EFEITO_LADEIRA = 22         -- subida segura, descida empurra
Config.PULO = 8                    -- altura do pulo (studs)

-- Olhar para trás -------------------------------------------------------------
Config.OLHAR_MAXIMO = 2.6          -- segundos seguidos olhando para trás
Config.OLHAR_RECARGA = 0.6         -- segundos de fôlego recuperados por segundo

-- O Mascarado -----------------------------------------------------------------
Config.ALTURA_MONSTRO = 11.5       -- altura em studs (o seu modelo é redimensionado para isso)
Config.GIRO_MONSTRO = 0            -- se o seu modelo ficar de costas ou de lado: 90, 180 ou 270
-- Onde fica o rosto, em proporção da altura (medido no seu modelo pelo limpar_textura.mjs).
-- Usado no susto final, para a máscara parar bem na frente da câmera.
Config.ALTURA_ROSTO = 0.833        -- 0 = pés, 1 = topo do cabelo
Config.LADO_ROSTO = 0.031          -- a máscara do seu modelo fica um pouco para a direita dele

-- Visual do seu modelo. O Mascarado.glb da pasta modelos já vem com a textura limpa
-- (corpo preto e máscara marfim, feita pelo ferramentas/limpar_textura.mjs).
-- false = o jogo ignora a textura e pinta o corpo inteiro de COR_DO_CORPO.
Config.TEXTURA_DO_MODELO = true
Config.COR_DO_CORPO = Color3.fromRGB(16, 16, 18)

Config.PRIMEIRA_APARICAO = 1500    -- distância da largada até ele aparecer na trilha
Config.SORTEIO_APARICAO = 600      -- variação aleatória dessa distância
Config.TEMPO_MAXIMO_CALMO = 75     -- se você enrolar, ele aparece depois desses segundos
Config.DISTANCIA_APARICAO = 230    -- quão longe, na sua frente, ele aparece parado
Config.ESPERA_CACADA = { 6, 10 }   -- segundos entre sumir e começar a perseguir
Config.COMECA_ATRAS = 140          -- distância atrás de você quando a caçada começa
Config.BONUS_VELOCIDADE = { 5, 8, 12 } -- quanto ele é mais rápido que você, em cada nível
Config.VELOCIDADE_MINIMA = 26
Config.DISTANCIA_PEGAR = 4.5
Config.DISTANCIA_TELEPORTE = 280   -- se ficar mais longe que isso, ele "pula" para perto
Config.INTERVALO_EMBOSCADA = { 28, 48 } -- de tempos em tempos ele surge na trilha à frente
Config.ALCANCE_VISAO = { 420, 360, 230 } -- até onde o seu olhar "segura" ele, em cada nível

-- Níveis (pela distância da largada, em studs) --------------------------------
Config.NIVEIS = {
	{ inicio = 0, nome = "NÍVEL 0 — Tarde tranquila" },
	{ inicio = 2600, nome = "NÍVEL 1 — Entardecer" },
	{ inicio = 5600, nome = "NÍVEL 2 — Apagão" },
}

Config.STUD_EM_METROS = 0.28

-- Sons ---------------------------------------------------------------------------
-- Cole aqui IDs de áudio da Creator Store, por exemplo "rbxassetid://1234567890".
-- Vazio = usa um som que já vem com o Roblox (funciona, mas é improvisado).
Config.SONS = {
	ambiente = "",      -- zumbido do salão (em loop)
	vento = "",         -- vento da velocidade (em loop)
	perseguicao = "",   -- música da caçada (em loop)
	coracao = "",       -- uma batida de coração
	aparicao = "",      -- quando ele aparece ou some
	grito = "",         -- o susto final
	queda = "",         -- quando você bate
}

return Config
