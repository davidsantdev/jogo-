--[[
	MONSTRO — o Mascarado. Cada ciclista tem o seu.

	Como no vídeo:
	  1. calma      — nada acontece; tudo parece normal.
	  2. aparição   — ele surge parado na trilha, lá na frente, olhando.
	  3. sumido     — você chega perto e ele some.
	  4. caçada     — ele vem atrás de você. REGRA DE OURO: ele só se mexe
	                  quando NINGUÉM está olhando para ele.
	  5. pegou      — queda, a cara dele em cima de você, fim da corrida.
]]

local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Workspace = game:GetService("Workspace")

local Config = require(ReplicatedStorage:WaitForChild("Config"))
local Mundo = require(ReplicatedStorage:WaitForChild("Mundo"))
local Figura = require(ReplicatedStorage:WaitForChild("Figura"))

local Monstro = {}
Monstro.__index = Monstro
Monstro.porNome = {}

local pasta = Instance.new("Folder")
pasta.Name = "Monstros"
pasta.Parent = Workspace

local function sortear(intervalo)
	return intervalo[1] + math.random() * (intervalo[2] - intervalo[1])
end

function Monstro.novo(jogador, evento, aoPegar)
	local self = setmetatable({}, Monstro)
	self.jogador = jogador
	self.evento = evento
	self.aoPegar = aoPegar
	self.fase = "calma"
	self.inicio = os.clock()
	self.gatilho = Config.PRIMEIRA_APARICAO + math.random() * Config.SORTEIO_APARICAO
	self.vistoPor = {}
	self.semSerVisto = 0
	self.nome = "Mascarado_" .. jogador.UserId
	return self
end

function Monstro:destruir()
	if self.modelo then
		self.modelo:Destroy()
		self.modelo = nil
	end
	if Monstro.porNome[self.nome] == self then
		Monstro.porNome[self.nome] = nil
	end
	self.fase = "fim"
end

-- Algum jogador está olhando para ele agora?
function Monstro:observado(agora)
	for _, quando in pairs(self.vistoPor) do
		if agora - quando < 0.45 then
			return true
		end
	end
	return false
end

function Monstro:garantirModelo()
	if self.modelo then
		return
	end
	local modelo, raiz = Figura.criar(false)
	modelo.Name = self.nome
	modelo:SetAttribute("Alvo", self.jogador.UserId)
	self.modelo = modelo
	self.raiz = raiz

	-- um zumbido grave que só se ouve de perto
	local som = Instance.new("Sound")
	som.Name = "Zumbido"
	som.Looped = true
	som.RollOffMode = Enum.RollOffMode.InverseTapered
	som.RollOffMinDistance = 8
	som.RollOffMaxDistance = 110
	if Config.SONS.perseguicao ~= "" then
		som.SoundId = Config.SONS.perseguicao
		som.Volume = 0.8
	else
		som.SoundId = "rbxasset://sounds/action_falling.mp3"
		som.PlaybackSpeed = 0.2
		som.Volume = 1.2
	end
	som.Parent = raiz
	Monstro.porNome[self.nome] = self
end

function Monstro:colocar(x, z, olharX, olharZ)
	local y = Mundo.altura(x, z)
	local pos = Vector3.new(x, y, z)
	local alvo = Vector3.new(olharX, y, olharZ)
	if (alvo - pos).Magnitude < 0.05 then
		alvo = pos + Vector3.new(0, 0, -1)
	end
	local cf = CFrame.lookAt(pos, alvo)
	if self.modelo.Parent then
		self.raiz.CFrame = cf -- no mapa: as soldas levam o corpo junto
	else
		self.modelo:PivotTo(cf) -- fora do mapa as soldas não agem: move peça por peça
	end
	self.pos = pos
end

function Monstro:mostrar(sim)
	if self.modelo then
		self.modelo.Parent = sim and pasta or nil
	end
end

function Monstro:aparecer(p)
	self:garantirModelo()
	local z = p.Z + Config.DISTANCIA_APARICAO
	self:colocar(Mundo.trilhaX(z), z, p.X, p.Z)
	self:mostrar(true)
	self.fase = "aparicao"
	self.desde = os.clock()
	self.evento:FireClient(self.jogador, "aparicao")
end

function Monstro:sumir(agora)
	self:mostrar(false)
	self.fase = "sumido"
	self.volta = agora + sortear(Config.ESPERA_CACADA)
	self.evento:FireClient(self.jogador, "sumiu")
end

function Monstro:comecarCacada(p, agora)
	local z = p.Z - Config.COMECA_ATRAS
	self:colocar(Mundo.trilhaX(z), z, p.X, p.Z)
	self:mostrar(true)
	self.fase = "cacada"
	self.semSerVisto = 0
	self.proximaEmboscada = agora + sortear(Config.INTERVALO_EMBOSCADA)
	local som = self.raiz:FindFirstChild("Zumbido")
	if som then
		som:Play()
	end
	self.evento:FireClient(self.jogador, "cacada")
end

function Monstro:cacar(dt, p, vJogador, agora)
	local delta = Vector3.new(p.X - self.pos.X, 0, p.Z - self.pos.Z)
	local d = delta.Magnitude
	if d < Config.DISTANCIA_PEGAR then
		self.fase = "pegou"
		local som = self.raiz:FindFirstChild("Zumbido")
		if som then
			som:Stop()
		end
		self.evento:FireClient(self.jogador, "pego")
		self.aoPegar(self.jogador)
		return
	end

	-- alguém está olhando: ele fica parado como uma estátua
	if self:observado(agora) then
		self.semSerVisto = 0
		return
	end
	self.semSerVisto = self.semSerVisto + dt

	-- ficou para trás demais: aparece de novo atrás de você
	if d > Config.DISTANCIA_TELEPORTE then
		local z = p.Z - Config.COMECA_ATRAS
		self:colocar(Mundo.trilhaX(z), z, p.X, p.Z)
		return
	end

	-- emboscada: surge parado na trilha, à sua frente
	if agora > self.proximaEmboscada and d > 40 then
		self.proximaEmboscada = agora + sortear(Config.INTERVALO_EMBOSCADA)
		local z = p.Z + 150 + math.random() * 40
		self:colocar(Mundo.trilhaX(z), z, p.X, p.Z)
		self.evento:FireClient(self.jogador, "emboscada")
		return
	end

	-- anda até você (mais rápido se você passa muito tempo sem olhar)
	local nivel = Mundo.nivel(p.Z, Config.NIVEIS)
	local bonus = Config.BONUS_VELOCIDADE[nivel] or Config.BONUS_VELOCIDADE[#Config.BONUS_VELOCIDADE]
	bonus = bonus * (1 + math.min(self.semSerVisto / 6, 1) * 0.6)
	local v = math.max(Config.VELOCIDADE_MINIMA, vJogador + bonus)
	local passo = math.min(v * dt, d - 1.5)
	local dir = delta / d
	self:colocar(self.pos.X + dir.X * passo, self.pos.Z + dir.Z * passo, p.X, p.Z)
end

-- Chamado a cada quadro pelo servidor.
function Monstro:atualizar(dt, raizJogador, vJogador)
	local agora = os.clock()
	local p = raizJogador.Position
	if self.fase == "calma" then
		if p.Z > self.gatilho or (agora - self.inicio > Config.TEMPO_MAXIMO_CALMO and p.Z > 300) then
			self:aparecer(p)
		end
	elseif self.fase == "aparicao" then
		local d = Vector3.new(self.pos.X - p.X, 0, self.pos.Z - p.Z).Magnitude
		if d < 70 or agora - self.desde > 12 or p.Z > self.pos.Z - 4 then
			self:sumir(agora)
		end
	elseif self.fase == "sumido" then
		if agora > self.volta then
			self:comecarCacada(p, agora)
		end
	elseif self.fase == "cacada" then
		self:cacar(dt, p, vJogador, agora)
	end
end

return Monstro
