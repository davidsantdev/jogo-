--[[
	TRILHA SEM FIM — servidor
	"POV: você foi pedalar e entrou nos Backrooms."

	Este script:
	  • monta o mapa em pedaços perto dos jogadores (e apaga os que ficam para trás);
	  • coloca cada jogador na largada, em cima de uma bike;
	  • cuida do Mascarado de cada jogador;
	  • guarda a distância e o recorde (o recorde fica salvo depois de publicar o jogo).
]]

local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Workspace = game:GetService("Workspace")
local Lighting = game:GetService("Lighting")
local SoundService = game:GetService("SoundService")
local PhysicsService = game:GetService("PhysicsService")
local DataStoreService = game:GetService("DataStoreService")

local Config = require(ReplicatedStorage:WaitForChild("Config"))
local Mundo = require(ReplicatedStorage:WaitForChild("Mundo"))
local Construtor = require(script.Parent:WaitForChild("Construtor"))
local Monstro = require(script.Parent:WaitForChild("Monstro"))

Players.CharacterAutoLoads = false

-- Remotos ---------------------------------------------------------------------------
local remotos = Instance.new("Folder")
remotos.Name = "Remotos"
local evento = Instance.new("RemoteEvent")
evento.Name = "Evento"
evento.Parent = remotos
local observar = Instance.new("RemoteEvent")
observar.Name = "Observar"
observar.Parent = remotos
remotos.Parent = ReplicatedStorage

-- Luz, névoa, eco e cores do terreno ------------------------------------------------
local function efeito(classe, propriedades)
	local e = Lighting:FindFirstChildOfClass(classe) or Instance.new(classe)
	for nome, valor in pairs(propriedades) do
		e[nome] = valor
	end
	e.Parent = Lighting
	return e
end

Lighting.Brightness = 2.6
Lighting.ClockTime = 14.5
Lighting.GlobalShadows = true
Lighting.Ambient = Color3.fromRGB(120, 120, 118)
Lighting.OutdoorAmbient = Color3.fromRGB(150, 150, 148)
Lighting.EnvironmentDiffuseScale = 1
Lighting.EnvironmentSpecularScale = 0.6
efeito("Atmosphere", {
	Density = 0.32, Offset = 0.1, Glare = 0.15, Haze = 1.6,
	Color = Color3.fromRGB(240, 240, 235), Decay = Color3.fromRGB(220, 225, 230),
})
efeito("BloomEffect", { Intensity = 0.5, Size = 28, Threshold = 1.3 })
efeito("SunRaysEffect", { Intensity = 0.05, Spread = 0.7 })
efeito("ColorCorrectionEffect", { Saturation = 0.05, Contrast = 0.04 })
SoundService.AmbientReverb = Enum.ReverbType.Hangar

local terreno = Workspace.Terrain
terreno:SetMaterialColor(Enum.Material.Grass, Color3.fromRGB(94, 158, 58))
terreno:SetMaterialColor(Enum.Material.Ground, Color3.fromRGB(128, 97, 66))
pcall(function()
	terreno.Decoration = true -- grama balançando
end)

-- Ciclistas não batem uns nos outros
pcall(function()
	PhysicsService:RegisterCollisionGroup("Ciclistas")
end)
pcall(function()
	PhysicsService:CollisionGroupSetCollidable("Ciclistas", "Ciclistas", false)
end)

-- Largada ------------------------------------------------------------------------------
local function cframeLargada()
	local z = Mundo.LARGADA_Z
	local x, y = Mundo.trilhaX(z), Mundo.alturaTrilha(z) - 0.4
	local dx, dz = Mundo.direcaoTrilha(z)
	local pos = Vector3.new(x, y - 0.5, z)
	return CFrame.lookAt(pos, pos + Vector3.new(dx, 0, dz))
end

local largada = Workspace:FindFirstChild("Largada")
if not largada then
	largada = Instance.new("SpawnLocation")
	largada.Name = "Largada"
	largada.Size = Vector3.new(8, 1, 8)
	largada.Transparency = 1
	largada.Anchored = true
	largada.Neutral = true
	largada.Duration = 0
	largada.Parent = Workspace
end
largada.CFrame = cframeLargada()

-- Recordes -------------------------------------------------------------------------------
local banco = nil
do
	local ok, resultado = pcall(function()
		return DataStoreService:GetDataStore("TrilhaSemFim_Recordes_v1")
	end)
	if ok then
		banco = resultado
	end
end
local avisouBanco = false

local function carregarRecorde(jogador)
	if not banco then
		return 0
	end
	local ok, valor = pcall(function()
		return banco:GetAsync("u_" .. jogador.UserId)
	end)
	if ok and type(valor) == "number" then
		return valor
	end
	if not ok and not avisouBanco then
		avisouBanco = true
		warn("[Trilha Sem Fim] O recorde só fica salvo depois de publicar o jogo e ligar o acesso às APIs.")
	end
	return 0
end

local function salvarRecorde(jogador, valor)
	if not banco or valor <= 0 then
		return
	end
	pcall(function()
		banco:UpdateAsync("u_" .. jogador.UserId, function(antigo)
			if type(antigo) == "number" and antigo >= valor then
				return nil
			end
			return valor
		end)
	end)
end

-- Bike que os OUTROS jogadores veem (a sua você vê pelo guidão, em primeira pessoa) ---------
local function montarBike(personagem, raiz, humanoide)
	local velha = personagem:FindFirstChild("Bike")
	if velha then
		velha:Destroy()
	end
	local modelo = Instance.new("Model")
	modelo.Name = "Bike"
	local cf0 = raiz.CFrame
	-- tudo em proporção ao tamanho da perna (cada avatar tem um tamanho)
	local perna = math.max(humanoide.HipHeight, 1)
	local chao = -(humanoide.HipHeight + raiz.Size.Y / 2) -- altura do chão em relação à raiz
	local r = math.clamp(perna * 0.42, 0.7, 1.5) -- raio das rodas

	local QUADRO = Color3.fromRGB(46, 48, 54)
	local AZUL = Color3.fromRGB(40, 96, 210)
	local PNEU = Color3.fromRGB(20, 20, 20)

	local function parte(tamanho, deslocamento, cor, forma)
		local p = Instance.new("Part")
		if forma then
			p.Shape = forma
		end
		p.Size = tamanho
		p.CFrame = cf0 * deslocamento
		p.Color = cor
		p.Material = Enum.Material.SmoothPlastic
		p.CanCollide = false
		p.CanTouch = false
		p.CanQuery = false
		p.Massless = true
		p.Anchored = false
		local solda = Instance.new("WeldConstraint")
		solda.Part0 = raiz
		solda.Part1 = p
		solda.Parent = p
		p.Parent = modelo
		return p
	end
	local function barra(a, b, espessura, cor)
		local meio = (a + b) / 2
		return parte(Vector3.new(espessura, espessura, (b - a).Magnitude), CFrame.lookAt(meio, b), cor)
	end

	-- a frente da raiz é -Z
	local CIMA = Vector3.new(0, 1, 0)
	local traseira = Vector3.new(0, chao + r, perna * 0.62)
	local dianteira = Vector3.new(0, chao + r, -perna * 0.68)
	local pedivela = Vector3.new(0, chao + perna * 0.24, -perna * 0.04)
	local selim = Vector3.new(0, chao + perna * 1.02, perna * 0.26)
	local direcao = Vector3.new(0, chao + perna * 0.98, -perna * 0.47) -- topo do garfo
	local guidao = Vector3.new(0, chao + perna * 1.2, -perna * 0.52)
	local meioGuidao = perna * 0.42

	parte(Vector3.new(0.22, 2 * r, 2 * r), CFrame.new(traseira), PNEU, Enum.PartType.Cylinder)
	parte(Vector3.new(0.22, 2 * r, 2 * r), CFrame.new(dianteira), PNEU, Enum.PartType.Cylinder)
	barra(direcao, pedivela, 0.2, QUADRO)
	barra(direcao + CIMA * 0.1, selim - CIMA * 0.25, 0.17, QUADRO)
	barra(pedivela, selim - CIMA * 0.05, 0.18, QUADRO)
	barra(pedivela, traseira, 0.13, QUADRO)
	barra(selim - CIMA * 0.35, traseira, 0.12, QUADRO)
	barra(direcao, guidao, 0.16, QUADRO)
	barra(direcao, dianteira, 0.18, AZUL) -- o garfo azul do vídeo
	parte(Vector3.new(0.4, 0.14, 0.9), CFrame.new(selim + CIMA * 0.05), PNEU)
	parte(Vector3.new(2 * meioGuidao + 0.3, 0.12, 0.12), CFrame.new(guidao), QUADRO, Enum.PartType.Cylinder)
	parte(Vector3.new(0.12, 0.55, 0.55), CFrame.new(pedivela), QUADRO, Enum.PartType.Cylinder)
	for _, lado in ipairs({ -1, 1 }) do
		parte(Vector3.new(0.4, 0.16, 0.16), CFrame.new(guidao + Vector3.new(lado * meioGuidao, 0, 0)), PNEU, Enum.PartType.Cylinder)
	end

	-- onde ficam as mãos e os pés (cada jogador usa isso para desenhar a pose de quem pedala)
	modelo:SetAttribute("Pedivela", pedivela)
	modelo:SetAttribute("RaioPedal", perna * 0.17)
	modelo:SetAttribute("PunhoE", guidao + Vector3.new(-meioGuidao, 0, 0))
	modelo:SetAttribute("PunhoD", guidao + Vector3.new(meioGuidao, 0, 0))
	modelo.Parent = personagem
end

-- Jogadores ----------------------------------------------------------------------------------
local estados = {} -- [Player] = { recorde = IntValue, distancia = IntValue, melhorZ, pego, monstro }

local function metros(z)
	return math.floor(math.max(0, z) * Config.STUD_EM_METROS)
end

local function nascer(jogador)
	if jogador.Parent == Players then
		jogador:LoadCharacter()
	end
end

local function aoPegar(jogador)
	local st = estados[jogador]
	if not st or st.pego then
		return
	end
	st.pego = true
	local raiz = jogador.Character and jogador.Character:FindFirstChild("HumanoidRootPart")
	if raiz then
		raiz.Anchored = true
	end
	task.spawn(salvarRecorde, jogador, st.recorde.Value)
	task.delay(4.4, nascer, jogador)
end

local function aoNascer(jogador, personagem)
	local st = estados[jogador]
	if not st then
		return
	end
	if st.monstro then
		st.monstro:destruir()
	end
	st.pego = false
	st.melhorZ = 0
	st.distancia.Value = 0

	local humanoide = personagem:WaitForChild("Humanoid")
	local raiz = personagem:WaitForChild("HumanoidRootPart")
	humanoide.UseJumpPower = false
	humanoide.JumpHeight = Config.PULO
	humanoide.AutoRotate = true

	local function grupo(d)
		if d:IsA("BasePart") then
			d.CollisionGroup = "Ciclistas"
		end
	end
	for _, d in ipairs(personagem:GetDescendants()) do
		grupo(d)
	end
	personagem.DescendantAdded:Connect(grupo)

	montarBike(personagem, raiz, humanoide)
	local monstro = Monstro.novo(jogador, evento, aoPegar)
	st.monstro = monstro

	humanoide.Died:Connect(function()
		monstro:destruir()
		if jogador.Character == personagem and not st.pego then
			task.delay(2.5, nascer, jogador)
		end
	end)
end

local function aoEntrar(jogador)
	local placar = Instance.new("Folder")
	placar.Name = "leaderstats"
	local recorde = Instance.new("IntValue")
	recorde.Name = "Recorde"
	recorde.Parent = placar
	local distancia = Instance.new("IntValue")
	distancia.Name = "Distância"
	distancia.Parent = placar
	placar.Parent = jogador

	estados[jogador] = { recorde = recorde, distancia = distancia, melhorZ = 0, pego = false }
	jogador.CharacterAdded:Connect(function(personagem)
		aoNascer(jogador, personagem)
	end)
	task.spawn(function()
		local salvo = carregarRecorde(jogador)
		if salvo > recorde.Value then
			recorde.Value = salvo
		end
	end)

	-- espera a largada ficar pronta antes de nascer
	local t0 = os.clock()
	while not Construtor.pronto(0) and os.clock() - t0 < 15 do
		task.wait(0.1)
	end
	nascer(jogador)
end

Players.PlayerRemoving:Connect(function(jogador)
	local st = estados[jogador]
	if st then
		if st.monstro then
			st.monstro:destruir()
		end
		salvarRecorde(jogador, st.recorde.Value)
	end
	estados[jogador] = nil
	for _, m in pairs(Monstro.porNome) do
		m.vistoPor[jogador] = nil
	end
end)

game:BindToClose(function()
	for jogador, st in pairs(estados) do
		salvarRecorde(jogador, st.recorde.Value)
	end
end)

-- Quem está olhando para qual Mascarado (cada jogador avisa várias vezes por segundo)
observar.OnServerEvent:Connect(function(jogador, lista)
	if type(lista) ~= "table" then
		return
	end
	local agora = os.clock()
	for k, nome in ipairs(lista) do
		if k > 16 then
			break
		end
		if type(nome) == "string" then
			local m = Monstro.porNome[nome]
			if m then
				m.vistoPor[jogador] = agora
			end
		end
	end
end)

-- Mapa: monta os pedaços perto dos jogadores e apaga os de trás -----------------------------
local function pedacosPerto(atras, frente)
	local precisa = {}
	for i = -1, 2 do
		precisa[i] = true
	end
	for _, jogador in ipairs(Players:GetPlayers()) do
		local raiz = jogador.Character and jogador.Character:FindFirstChild("HumanoidRootPart")
		if raiz then
			local c = math.floor(raiz.Position.Z / Mundo.CHUNK)
			for i = math.max(-1, c - atras), c + frente do
				precisa[i] = true
			end
		end
	end
	return precisa
end

Construtor.criar(0)
task.spawn(function()
	while true do
		local faltando = {}
		for i in pairs(pedacosPerto(1, 3)) do
			if not Construtor.existe(i) then
				table.insert(faltando, i)
			end
		end
		table.sort(faltando)
		for _, i in ipairs(faltando) do
			Construtor.criar(i)
		end
		local manter = pedacosPerto(2, 5)
		for _, i in ipairs(Construtor.lista()) do
			if not manter[i] then
				Construtor.remover(i)
			end
		end
		task.wait(0.25)
	end
end)

Players.PlayerAdded:Connect(aoEntrar)
for _, jogador in ipairs(Players:GetPlayers()) do
	task.spawn(aoEntrar, jogador)
end

-- A cada quadro: o Mascarado de cada um anda (ou não) ---------------------------------------
RunService.Heartbeat:Connect(function(dt)
	for jogador, st in pairs(estados) do
		local personagem = jogador.Character
		local raiz = personagem and personagem:FindFirstChild("HumanoidRootPart")
		if raiz and st.monstro and not st.pego then
			local v = raiz.AssemblyLinearVelocity
			st.monstro:atualizar(dt, raiz, Vector3.new(v.X, 0, v.Z).Magnitude)
			if raiz.Position.Z > st.melhorZ then
				st.melhorZ = raiz.Position.Z
			end
			if raiz.Position.Y < Mundo.Y_MIN - 40 then
				local humanoide = personagem:FindFirstChildOfClass("Humanoid")
				if humanoide and humanoide.Health > 0 then
					humanoide.Health = 0
				end
			end
		end
	end
end)

-- Placar (4 vezes por segundo)
task.spawn(function()
	while true do
		for _, st in pairs(estados) do
			local m = metros(st.melhorZ)
			st.distancia.Value = m
			if m > st.recorde.Value then
				st.recorde.Value = m
			end
		end
		task.wait(0.25)
	end
end)
