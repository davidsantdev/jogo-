--[[
	CONSTRUTOR — monta e desmonta os pedaços (chunks) do salão sem fim:
	morros e trilha (terreno), colunas, arcos, teto com claraboias,
	paredes com janelas de luz e casinhas cor-de-rosa.

	Só existem os pedaços perto dos jogadores. Os que ficam para trás somem.
]]

local Workspace = game:GetService("Workspace")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Mundo = require(ReplicatedStorage:WaitForChild("Mundo"))

local Construtor = {}

local terreno = Workspace.Terrain
local pastaMundo = Instance.new("Folder")
pastaMundo.Name = "Mundo"
pastaMundo.Parent = Workspace

local BRANCO = Color3.fromRGB(236, 236, 230)
local BRANCO_SOMBRA = Color3.fromRGB(224, 224, 218)
local ROSA = Color3.fromRGB(238, 168, 180)
local ROSA_ESCURO = Color3.fromRGB(205, 120, 135)
local CINZA = Color3.fromRGB(178, 178, 184)
local VIDRO = Color3.fromRGB(52, 66, 82)
local MOLDURA = Color3.fromRGB(246, 246, 244)
local LUZ = Color3.fromRGB(255, 253, 245)

local RES = 4
local MEIO_VAO = Mundo.GRADE / 2 - Mundo.RAIO_COLUNA
local MOLA = Mundo.TETO - 3 - MEIO_VAO -- altura onde os arcos começam

local pedacos = {} -- [i] = { pasta = Folder, pronto = bool }

local function peca(pai, tamanho, cf, cor, material, forma)
	local p = Instance.new("Part")
	if forma then
		p.Shape = forma
	end
	p.Anchored = true
	p.Size = tamanho
	p.CFrame = cf
	p.Color = cor
	p.Material = material or Enum.Material.SmoothPlastic
	p.TopSurface = Enum.SurfaceType.Smooth
	p.BottomSurface = Enum.SurfaceType.Smooth
	p.Parent = pai
	return p
end

-- Terreno -----------------------------------------------------------------------

local function escreverTerreno(i)
	local z0 = i * Mundo.CHUNK
	local xMin, xMax = -Mundo.BORDA, Mundo.BORDA
	local regiao = Region3.new(Vector3.new(xMin, Mundo.Y_MIN, z0), Vector3.new(xMax, Mundo.Y_MAX, z0 + Mundo.CHUNK))
	local nx = math.floor((xMax - xMin) / RES)
	local ny = math.floor((Mundo.Y_MAX - Mundo.Y_MIN) / RES)
	local nz = math.floor(Mundo.CHUNK / RES)
	local grama, terra, ar = Enum.Material.Grass, Enum.Material.Ground, Enum.Material.Air
	local materiais, ocupacao = {}, {}
	for ix = 1, nx do
		local colunaM, colunaO = {}, {}
		materiais[ix] = colunaM
		ocupacao[ix] = colunaO
		for iy = 1, ny do
			colunaM[iy] = {}
			colunaO[iy] = {}
		end
		local x = xMin + (ix - 0.5) * RES
		for iz = 1, nz do
			local z = z0 + (iz - 0.5) * RES
			local h, naTrilha = Mundo.altura(x, z)
			local mat = naTrilha and terra or grama
			for iy = 1, ny do
				local base = Mundo.Y_MIN + (iy - 1) * RES
				local o = (h - base) / RES
				if o >= 1 then
					colunaM[iy][iz] = mat
					colunaO[iy][iz] = 1
				elseif o > 0 then
					colunaM[iy][iz] = mat
					colunaO[iy][iz] = o
				else
					colunaM[iy][iz] = ar
					colunaO[iy][iz] = 0
				end
			end
		end
	end
	terreno:WriteVoxels(regiao, RES, materiais, ocupacao)
end

local function limparTerreno(i)
	local z0 = i * Mundo.CHUNK
	local centro = CFrame.new(0, (Mundo.Y_MIN + Mundo.Y_MAX) / 2, z0 + Mundo.CHUNK / 2)
	local tamanho = Vector3.new(Mundo.BORDA * 2, Mundo.Y_MAX - Mundo.Y_MIN, Mundo.CHUNK)
	terreno:FillBlock(centro, tamanho, Enum.Material.Air)
end

-- Salão ---------------------------------------------------------------------------

local function coluna(pai, x, z)
	local altura = Mundo.TETO - Mundo.Y_MIN
	local d = Mundo.RAIO_COLUNA * 2
	local deitada = CFrame.Angles(0, 0, math.pi / 2) -- cilindros do Roblox deitam no eixo X
	peca(pai, Vector3.new(altura, d, d), CFrame.new(x, (Mundo.TETO + Mundo.Y_MIN) / 2, z) * deitada, BRANCO, nil, Enum.PartType.Cylinder)
	peca(pai, Vector3.new(3, d + 2, d + 2), CFrame.new(x, MOLA, z) * deitada, BRANCO_SOMBRA, nil, Enum.PartType.Cylinder)
end

-- Arco entre duas colunas, feito de 6 gomos.
local function arco(pai, x1, z1, x2, z2)
	local a = Vector3.new(x1, MOLA, z1)
	local b = Vector3.new(x2, MOLA, z2)
	local dir = (b - a).Unit
	local centro = (a + b) / 2
	local raio = (b - a).Magnitude / 2 - Mundo.RAIO_COLUNA
	local cima = Vector3.new(0, 1, 0)
	local atravessado = dir:Cross(cima).Unit
	local N = 6
	local anterior = centro + dir * raio
	for k = 1, N do
		local ang = math.pi * k / N
		local ponto = centro + dir * (raio * math.cos(ang)) + cima * (raio * math.sin(ang))
		local meio = (anterior + ponto) / 2
		local radial = (meio - centro).Unit
		local comprimento = (ponto - anterior).Magnitude + 1
		peca(pai, Vector3.new(4, 3.5, comprimento), CFrame.fromMatrix(meio, atravessado, radial), BRANCO)
		anterior = ponto
	end
end

-- Teto: vigas em grade com claraboias abertas (a luz entra por elas).
local function teto(pai, i)
	local z0 = i * Mundo.CHUNK
	local g = Mundo.GRADE
	local largura = Mundo.BORDA * 2 + 8
	local y = Mundo.TETO
	local vao = g - 24
	for f = 0, Mundo.CHUNK / g - 1 do
		local z = z0 + f * g
		peca(pai, Vector3.new(largura, 6, 24), CFrame.new(0, y, z), BRANCO)
		for m = 1, 2 do
			peca(pai, Vector3.new(largura, 1.2, 1.2), CFrame.new(0, y - 1.5, z + 12 + m * vao / 3), BRANCO)
		end
	end
	for gx = -Mundo.COLUNAS, Mundo.COLUNAS do
		local x = gx * g
		peca(pai, Vector3.new(24, 6, Mundo.CHUNK), CFrame.new(x, y, z0 + Mundo.CHUNK / 2), BRANCO)
		if gx < Mundo.COLUNAS then
			for m = 1, 2 do
				peca(pai, Vector3.new(1.2, 1.2, Mundo.CHUNK), CFrame.new(x + 12 + m * vao / 3, y - 1.5, z0 + Mundo.CHUNK / 2), BRANCO)
			end
		end
	end
end

local function paredes(pai, i)
	local z0 = i * Mundo.CHUNK
	local yBase, yTopo = Mundo.Y_MIN - 4, Mundo.TETO + 3
	for _, lado in ipairs({ -1, 1 }) do
		peca(pai, Vector3.new(4, yTopo - yBase, Mundo.CHUNK),
			CFrame.new(lado * (Mundo.BORDA + 2), (yTopo + yBase) / 2, z0 + Mundo.CHUNK / 2), BRANCO)
		for m = 0, 2 do
			local janela = peca(pai, Vector3.new(0.4, 34, 13),
				CFrame.new(lado * (Mundo.BORDA - 0.1), 58, z0 + 32 + m * 64), LUZ, Enum.Material.Neon)
			janela.CastShadow = false
		end
	end
end

local function paredeDoFundo(pai)
	local yBase, yTopo = Mundo.Y_MIN - 4, Mundo.TETO + 3
	local z = -Mundo.CHUNK - 2
	peca(pai, Vector3.new(Mundo.BORDA * 2 + 8, yTopo - yBase, 4), CFrame.new(0, (yTopo + yBase) / 2, z), BRANCO)
	for m = -2, 2 do
		local janela = peca(pai, Vector3.new(13, 34, 0.4), CFrame.new(m * 64 + 32, 58, z + 2.1), LUZ, Enum.Material.Neon)
		janela.CastShadow = false
	end
end

-- Casinha cor-de-rosa com a porta virada para a trilha.
local function casa(pai, c)
	local modelo = Instance.new("Model")
	modelo.Name = "CasaRosa"
	local centro = Mundo.altura(c.x, c.z)
	local cosg, sing = math.cos(c.giro), math.sin(c.giro)
	local menor = centro
	for _, k in ipairs({ { 8, 6 }, { -8, 6 }, { 8, -6 }, { -8, -6 } }) do
		local wx = c.x + k[1] * cosg + k[2] * sing
		local wz = c.z - k[1] * sing + k[2] * cosg
		local hk = Mundo.altura(wx, wz)
		if hk < menor then
			menor = hk
		end
	end
	local h = (menor + centro) / 2
	local base = CFrame.new(c.x, h, c.z) * CFrame.Angles(0, c.giro, 0)
	local function p(tamanho, deslocamento, cor, material)
		return peca(modelo, tamanho, base * deslocamento, cor, material)
	end
	local s = 12 / math.sqrt(2)
	p(Vector3.new(18, 9, 14), CFrame.new(0, -3.5, 0), CINZA, Enum.Material.Concrete)          -- fundação
	p(Vector3.new(16, 11, 12), CFrame.new(0, 6.5, 0), ROSA, Enum.Material.WoodPlanks)          -- paredes
	p(Vector3.new(16, s, s), CFrame.new(0, 12, 0) * CFrame.Angles(math.pi / 4, 0, 0), ROSA, Enum.Material.WoodPlanks) -- empenas
	p(Vector3.new(17.4, 0.8, 10), CFrame.new(0, 15.28, -3.28) * CFrame.Angles(-math.pi / 4, 0, 0), CINZA, Enum.Material.Slate)
	p(Vector3.new(17.4, 0.8, 10), CFrame.new(0, 15.28, 3.28) * CFrame.Angles(math.pi / 4, 0, 0), CINZA, Enum.Material.Slate)
	p(Vector3.new(1.8, 5, 1.8), CFrame.new(4.5, 16.5, 2.6), ROSA_ESCURO, Enum.Material.Brick)  -- chaminé
	p(Vector3.new(3.6, 6.8, 0.3), CFrame.new(0, 4.4, -6.1), MOLDURA)                           -- porta
	p(Vector3.new(2.8, 6.1, 0.34), CFrame.new(0, 4.1, -6.14), ROSA_ESCURO, Enum.Material.WoodPlanks)
	for _, lx in ipairs({ -5, 5 }) do
		p(Vector3.new(3.2, 3.4, 0.3), CFrame.new(lx, 7.2, -6.1), MOLDURA)
		p(Vector3.new(2.4, 2.6, 0.34), CFrame.new(lx, 7.2, -6.14), VIDRO)
	end
	for _, lx in ipairs({ -8.1, 8.1 }) do
		p(Vector3.new(0.3, 3.4, 3.2), CFrame.new(lx, 7.2, 0), MOLDURA)
		p(Vector3.new(0.34, 2.6, 2.4), CFrame.new(lx * 1.005, 7.2, 0), VIDRO)
	end
	modelo.Parent = pai
end

-- API ------------------------------------------------------------------------------

function Construtor.existe(i)
	return pedacos[i] ~= nil
end

function Construtor.pronto(i)
	return pedacos[i] ~= nil and pedacos[i].pronto == true
end

function Construtor.lista()
	local t = {}
	for i in pairs(pedacos) do
		table.insert(t, i)
	end
	return t
end

-- Monta o pedaço i (espera alguns quadros no meio para não travar o servidor).
function Construtor.criar(i)
	if pedacos[i] then
		return
	end
	local registro = { pronto = false }
	pedacos[i] = registro
	local pasta = Instance.new("Folder")
	pasta.Name = "Pedaco_" .. i
	registro.pasta = pasta

	escreverTerreno(i)
	task.wait()
	local plano = Mundo.planejar(i)
	for _, c in ipairs(plano.colunas) do
		coluna(pasta, c.x, c.z)
	end
	for _, a in ipairs(plano.arcos) do
		arco(pasta, a.x1, a.z1, a.x2, a.z2)
	end
	task.wait()
	teto(pasta, i)
	paredes(pasta, i)
	for _, c in ipairs(plano.casas) do
		casa(pasta, c)
	end
	if i == -1 then
		paredeDoFundo(pasta)
	end
	pasta.Parent = pastaMundo
	registro.pronto = true
end

-- Desmonta o pedaço i (se ainda estiver sendo montado, fica para a próxima).
function Construtor.remover(i)
	local registro = pedacos[i]
	if not registro or not registro.pronto then
		return
	end
	pedacos[i] = nil
	registro.pasta:Destroy()
	limparTerreno(i)
end

return Construtor
