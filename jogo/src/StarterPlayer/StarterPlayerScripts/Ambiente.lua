--[[
	AMBIENTE — a luz de cada nível, os sons, os vultos da fase calma e a pose
	de quem está pedalando (você vê os outros jogadores em cima da bike).
]]

local Players = game:GetService("Players")
local Lighting = game:GetService("Lighting")
local RunService = game:GetService("RunService")
local SoundService = game:GetService("SoundService")
local Workspace = game:GetService("Workspace")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Config = require(ReplicatedStorage:WaitForChild("Config"))
local Mundo = require(ReplicatedStorage:WaitForChild("Mundo"))
local Figura = require(ReplicatedStorage:WaitForChild("Figura"))
local Susto = require(script.Parent:WaitForChild("Susto"))

local Ambiente = {}
Ambiente.__index = Ambiente

-- Luz de cada nível. O jogo vai misturando uma na outra perto da troca de nível.
local LUZES = {
	{ -- Nível 0: tarde tranquila (como no vídeo)
		hora = 14.5, brilho = 2.6, exposicao = 0,
		ambiente = Color3.fromRGB(120, 120, 118), ambienteFora = Color3.fromRGB(150, 150, 148),
		densidade = 0.32, neblina = 1.6, brilhoSol = 0.15,
		corNevoa = Color3.fromRGB(240, 240, 235), corFundo = Color3.fromRGB(220, 225, 230),
		saturacao = 0.05, contraste = 0.04, tinta = Color3.fromRGB(255, 255, 255),
		farol = 0, zumbido = 1,
	},
	{ -- Nível 1: entardecer
		hora = 17.4, brilho = 1.7, exposicao = -0.1,
		ambiente = Color3.fromRGB(110, 96, 90), ambienteFora = Color3.fromRGB(130, 110, 100),
		densidade = 0.4, neblina = 2.1, brilhoSol = 0.4,
		corNevoa = Color3.fromRGB(250, 205, 165), corFundo = Color3.fromRGB(150, 110, 110),
		saturacao = 0, contraste = 0.08, tinta = Color3.fromRGB(255, 238, 222),
		farol = 0.6, zumbido = 0.8,
	},
	{ -- Nível 2: apagão (a luz acaba; só o farol da bike)
		hora = 24.6, brilho = 0.3, exposicao = -0.3,
		ambiente = Color3.fromRGB(16, 16, 20), ambienteFora = Color3.fromRGB(24, 24, 30),
		densidade = 0.52, neblina = 1.2, brilhoSol = 0,
		corNevoa = Color3.fromRGB(26, 26, 32), corFundo = Color3.fromRGB(12, 12, 16),
		saturacao = -0.45, contraste = 0.14, tinta = Color3.fromRGB(205, 215, 235),
		farol = 3.2, zumbido = 0,
	},
}

local function misturar(a, b, t)
	local r = {}
	for nome, va in pairs(a) do
		local vb = b[nome]
		if typeof(va) == "Color3" then
			r[nome] = va:Lerp(vb, t)
		else
			r[nome] = va + (vb - va) * t
		end
	end
	return r
end

local function luzEm(z)
	local atual = LUZES[1]
	for k = 2, #Config.NIVEIS do
		local inicio = Config.NIVEIS[k].inicio
		local t = math.clamp((z - (inicio - 260)) / 520, 0, 1)
		if t <= 0 then
			break
		end
		t = t * t * (3 - 2 * t)
		atual = misturar(atual, LUZES[math.min(k, #LUZES)], t)
	end
	return atual
end

-- Sons ----------------------------------------------------------------------------------
-- Usados quando Config.SONS está vazio (sons que já vêm com o Roblox).
local IMPROVISO = {
	ambiente = { id = "rbxasset://sounds/action_falling.mp3", velocidade = 0.55, volume = 0.12 },
	vento = { id = "rbxasset://sounds/action_falling.mp3", velocidade = 1, volume = 0.45 },
	coracao = { id = "rbxasset://sounds/action_jump_land.mp3", velocidade = 0.5, volume = 0.7 },
	aparicao = { id = "rbxasset://sounds/impact_water.mp3", velocidade = 0.32, volume = 0.9 },
	grito = { id = "rbxasset://sounds/uuhhh.mp3", velocidade = 0.6, volume = 1 },
	queda = { id = "rbxasset://sounds/action_jump_land.mp3", velocidade = 0.8, volume = 1 },
}
local VOLUME_PROPRIO = { ambiente = 0.35, vento = 0.4, perseguicao = 0.6, coracao = 0.8, aparicao = 0.8, grito = 1, queda = 0.8 }

local function criarSom(nome, emLoop)
	local proprio = Config.SONS[nome]
	local s = Instance.new("Sound")
	s.Name = "Trilha_" .. nome
	if proprio and proprio ~= "" then
		s.SoundId = proprio
		s.Volume = VOLUME_PROPRIO[nome] or 0.7
	else
		local p = IMPROVISO[nome]
		if not p then
			return nil
		end
		s.SoundId = p.id
		s.PlaybackSpeed = p.velocidade
		s.Volume = p.volume
	end
	s.Looped = emLoop
	s.Parent = SoundService
	return s
end

-- Pose de quem pedala (só os outros: o seu corpo fica invisível para você) --------------------
local function lerJuntas(personagem)
	local function motor(parte, nome)
		local p = personagem:FindFirstChild(parte)
		local m = p and p:FindFirstChild(nome)
		if m and m:IsA("Motor6D") then
			return m
		end
		return nil
	end
	local j = {
		raiz = motor("LowerTorso", "Root"),
		cintura = motor("UpperTorso", "Waist"),
		pescoco = motor("Head", "Neck"),
		ombro = { motor("LeftUpperArm", "LeftShoulder"), motor("RightUpperArm", "RightShoulder") },
		cotovelo = { motor("LeftLowerArm", "LeftElbow"), motor("RightLowerArm", "RightElbow") },
		pulso = { motor("LeftHand", "LeftWrist"), motor("RightHand", "RightWrist") },
		quadril = { motor("LeftUpperLeg", "LeftHip"), motor("RightUpperLeg", "RightHip") },
		joelho = { motor("LeftLowerLeg", "LeftKnee"), motor("RightLowerLeg", "RightKnee") },
		tornozelo = { motor("LeftFoot", "LeftAnkle"), motor("RightFoot", "RightAnkle") },
	}
	if not (j.raiz and j.cintura) then
		return nil -- não é R15
	end
	for _, par in ipairs({ j.ombro, j.cotovelo, j.pulso, j.quadril, j.joelho, j.tornozelo }) do
		if not (par[1] and par[2]) then
			return nil
		end
	end
	j.braco, j.perna = {}, {}
	for k = 1, 2 do
		j.braco[k] = {
			(j.ombro[k].C1.Position - j.cotovelo[k].C0.Position).Magnitude,
			(j.cotovelo[k].C1.Position - j.pulso[k].C0.Position).Magnitude + 0.25,
		}
		j.perna[k] = {
			(j.quadril[k].C1.Position - j.joelho[k].C0.Position).Magnitude,
			(j.joelho[k].C1.Position - j.tornozelo[k].C0.Position).Magnitude,
		}
	end
	j.giro = math.random() * math.pi * 2
	j.inclina = 0
	return j
end

-- Dois ossos (ombro-cotovelo-mão ou quadril-joelho-pé) até um alvo no plano da junta.
local function doisOssos(l1, l2, y, z)
	local d = math.sqrt(y * y + z * z)
	d = math.clamp(d, math.abs(l1 - l2) + 0.05, l1 + l2 - 0.01)
	local fi = math.atan2(-z, -y)
	local a = math.acos(math.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1))
	local b = math.acos(math.clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1))
	return fi, a, math.pi - b
end

local function posar(personagem, j, dt)
	local raiz = personagem:FindFirstChild("HumanoidRootPart")
	local bike = personagem:FindFirstChild("Bike")
	if not raiz or not bike then
		return
	end
	local pedivela = bike:GetAttribute("Pedivela")
	if not pedivela then
		return
	end
	local cf = raiz.CFrame
	local vel = raiz.AssemblyLinearVelocity
	local v = Vector3.new(vel.X, 0, vel.Z).Magnitude
	j.giro = j.giro + math.min(v * 0.22, 11) * dt
	local alvoInclina = math.clamp(raiz.AssemblyAngularVelocity.Y * 0.12, -0.3, 0.3)
	j.inclina = j.inclina + (alvoInclina - j.inclina) * math.min(1, dt * 5)

	j.raiz.Transform = CFrame.Angles(-0.12, 0, j.inclina)
	j.cintura.Transform = CFrame.Angles(-0.38, 0, 0)
	if j.pescoco then
		j.pescoco.Transform = CFrame.Angles(0.42, 0, 0)
	end

	local raio = bike:GetAttribute("RaioPedal") or 0.35
	local punhos = { bike:GetAttribute("PunhoE"), bike:GetAttribute("PunhoD") }
	local centro = cf * pedivela
	for k = 1, 2 do
		-- mãos no guidão
		local ombro = j.ombro[k]
		if punhos[k] and ombro.Part0 then
			local rel = (ombro.Part0.CFrame * ombro.C0):PointToObjectSpace(cf * punhos[k])
			local fi, a, dobra = doisOssos(j.braco[k][1], j.braco[k][2], rel.Y, rel.Z)
			ombro.Transform = CFrame.Angles(fi - a, 0, 0)
			j.cotovelo[k].Transform = CFrame.Angles(dobra, 0, 0)
		end
		-- pés nos pedais (um de cada lado do pedivela)
		local quadril = j.quadril[k]
		if quadril.Part0 then
			local ang = j.giro + ((k == 2) and math.pi or 0)
			local pedal = centro + cf:VectorToWorldSpace(Vector3.new(0, raio * math.cos(ang) + 0.18, -raio * math.sin(ang)))
			local rel = (quadril.Part0.CFrame * quadril.C0):PointToObjectSpace(pedal)
			local fi, a, dobra = doisOssos(j.perna[k][1], j.perna[k][2], rel.Y, rel.Z)
			quadril.Transform = CFrame.Angles(fi + a, 0, 0)
			j.joelho[k].Transform = CFrame.Angles(-dobra, 0, 0)
		end
	end
end

-- Objeto principal -----------------------------------------------------------------------
function Ambiente.novo(camera)
	local self = setmetatable({}, Ambiente)
	self.camera = camera
	self.atmosfera = Lighting:FindFirstChildOfClass("Atmosphere")
	self.cor = Lighting:FindFirstChildOfClass("ColorCorrectionEffect")
	self.sons = {}
	for _, nome in ipairs({ "ambiente", "vento", "perseguicao" }) do
		self.sons[nome] = criarSom(nome, true)
	end
	for _, nome in ipairs({ "coracao", "aparicao", "grito", "queda" }) do
		self.sons[nome] = criarSom(nome, false)
	end
	self.base = {}
	for nome, s in pairs(self.sons) do
		self.base[nome] = s.Volume
	end
	if self.sons.ambiente then
		self.sons.ambiente:Play()
	end
	if self.sons.vento then
		self.sons.vento.Volume = 0
		self.sons.vento:Play()
	end
	if self.sons.perseguicao then
		self.sons.perseguicao.Volume = 0
	end
	self.proximoCoracao = 0
	self.volumeCaca = 0

	-- vultos da fase calma
	self.vulto = nil
	self.proximoVulto = 18 + math.random() * 14
	self.contagemVultos = 0

	-- pose dos outros ciclistas, antes da física de cada quadro
	self.juntas = {}
	RunService.Stepped:Connect(function(_, dt)
		self:posarTodos(dt)
	end)
	return self
end

-- Toca um som curto (pode tocar vários ao mesmo tempo).
function Ambiente:tocar(nome, volume)
	local base = self.sons[nome]
	if not base then
		return
	end
	local s = base:Clone()
	s.Looped = false
	s.Volume = self.base[nome] * (volume or 1)
	s.Parent = SoundService
	s:Play()
	s.Ended:Connect(function()
		s:Destroy()
	end)
	task.delay(15, function()
		if s.Parent then
			s:Destroy()
		end
	end)
end

function Ambiente:novaCorrida()
	self.contagemVultos = 0
	self.proximoVulto = 18 + math.random() * 14
	self:tirarVulto()
end

function Ambiente:posarTodos(dt)
	local eu = Players.LocalPlayer
	local agora = os.clock()
	local vivos = {}
	for _, jogador in ipairs(Players:GetPlayers()) do
		local personagem = jogador.Character
		if jogador ~= eu and personagem then
			vivos[personagem] = true
			local j = self.juntas[personagem]
			if j == nil or (j.falta and agora > j.falta) then
				-- o corpo pode ainda estar chegando pela rede: tenta de novo daqui a pouco
				j = lerJuntas(personagem) or { falta = agora + 0.5 }
				self.juntas[personagem] = j
			end
			if not j.falta then
				posar(personagem, j, dt)
			end
		end
	end
	for personagem in pairs(self.juntas) do
		if not vivos[personagem] then
			self.juntas[personagem] = nil
		end
	end
end

-- Vultos: na fase calma, ele aparece rapidinho de longe (só na sua tela)
-- e some quando você desvia o olhar.
function Ambiente:tirarVulto()
	if self.vulto then
		self.vulto.modelo.Parent = nil
		self.vulto = nil
	end
end

function Ambiente:lugarDoVulto(pos)
	local alvoZ = pos.Z + 130 + math.random() * 70
	local gz = math.floor(alvoZ / Mundo.GRADE + 0.5)
	local colunas = {}
	for gx = -Mundo.COLUNAS, Mundo.COLUNAS do
		if Mundo.temColuna(gx, gz) then
			local cx, cz = gx * Mundo.GRADE, gz * Mundo.GRADE
			local d = Mundo.distTrilha(cx, cz)
			if d > 22 and d < 120 then
				table.insert(colunas, Vector3.new(cx, 0, cz))
			end
		end
	end
	if #colunas > 0 then
		-- espiando de trás de uma coluna
		local c = colunas[math.random(1, #colunas)]
		local olhar = Vector3.new(c.X - pos.X, 0, c.Z - pos.Z).Unit
		local lado = Vector3.new(-olhar.Z, 0, olhar.X) * ((math.random() < 0.5) and -1 or 1)
		return c + lado * (Mundo.RAIO_COLUNA + 1.4) + olhar * 1.5
	end
	local x = Mundo.trilhaX(alvoZ) + ((math.random() < 0.5) and -1 or 1) * (40 + math.random() * 40)
	x = math.clamp(x, -Mundo.BORDA + 20, Mundo.BORDA - 20)
	return Vector3.new(x, 0, alvoZ)
end

function Ambiente:vultos(dt, fase, pos)
	local v = self.vulto
	if v then
		v.tempo = v.tempo + dt
		local alvo = v.pos + Vector3.new(0, Config.ALTURA_MONSTRO * 0.6, 0)
		if Susto.pontoVisivel(self.camera, alvo) then
			v.visto = v.visto + dt
			v.fora = 0
		else
			v.fora = v.fora + dt
		end
		local longe = Vector3.new(v.pos.X - pos.X, 0, v.pos.Z - pos.Z).Magnitude
		if (v.visto > 0.5 and v.fora > 0.25) or longe < 55 or v.tempo > 16 or fase ~= "calma" then
			self:tirarVulto()
			self.proximoVulto = 25 + math.random() * 25
		end
		return
	end
	if fase ~= "calma" or pos.Z < 450 or self.contagemVultos >= 3 then
		return
	end
	self.proximoVulto = self.proximoVulto - dt
	if self.proximoVulto > 0 then
		return
	end
	local lugar = self:lugarDoVulto(pos)
	local y = Mundo.altura(lugar.X, lugar.Z)
	local p = Vector3.new(lugar.X, y, lugar.Z)
	if not self.modeloVulto then
		self.modeloVulto = Figura.criar(true)
		self.modeloVulto.Name = "Vulto"
	end
	self.modeloVulto:PivotTo(CFrame.lookAt(p, Vector3.new(pos.X, y, pos.Z)))
	self.modeloVulto.Parent = Workspace
	self.vulto = { modelo = self.modeloVulto, pos = p, tempo = 0, visto = 0, fora = 0 }
	self.contagemVultos = self.contagemVultos + 1
end

-- Chamado a cada quadro. d = { z, velocidade, fase, perigo, farol }
function Ambiente:atualizar(dt, d)
	local L = luzEm(d.z)
	Lighting.ClockTime = L.hora % 24
	Lighting.Brightness = L.brilho
	Lighting.ExposureCompensation = L.exposicao
	Lighting.Ambient = L.ambiente
	Lighting.OutdoorAmbient = L.ambienteFora
	local atm = self.atmosfera
	if atm then
		atm.Density = L.densidade
		atm.Haze = L.neblina
		atm.Glare = L.brilhoSol
		atm.Color = L.corNevoa
		atm.Decay = L.corFundo
	end
	local cc = self.cor
	if cc then
		cc.Saturation = L.saturacao
		cc.Contrast = L.contraste
		cc.TintColor = L.tinta
	end
	if d.farol then
		d.farol.Brightness = L.farol
	end

	-- zumbido do salão (some no apagão) e vento da velocidade
	local s = self.sons
	if s.ambiente then
		s.ambiente.Volume = self.base.ambiente * L.zumbido
	end
	if s.vento then
		local k = math.clamp(d.velocidade / 50, 0, 1)
		s.vento.Volume = self.base.vento * k
		if Config.SONS.vento == "" then
			s.vento.PlaybackSpeed = 0.8 + k * 0.5
		end
	end

	-- música da caçada (se você colocou uma)
	if s.perseguicao then
		local alvo = (d.fase == "cacada") and (0.3 + 0.7 * d.perigo) or 0
		self.volumeCaca = self.volumeCaca + (alvo - self.volumeCaca) * math.min(1, dt * 2)
		s.perseguicao.Volume = self.base.perseguicao * self.volumeCaca
		if self.volumeCaca > 0.02 and not s.perseguicao.IsPlaying then
			s.perseguicao:Play()
		elseif self.volumeCaca <= 0.02 and s.perseguicao.IsPlaying then
			s.perseguicao:Stop()
		end
	end

	-- coração: mais rápido quanto mais perto ele está
	if d.perigo > 0.05 then
		self.proximoCoracao = self.proximoCoracao - dt
		if self.proximoCoracao <= 0 then
			self.proximoCoracao = 1.05 - 0.6 * d.perigo
			local volume = 0.35 + 0.65 * d.perigo
			self:tocar("coracao", volume)
			if Config.SONS.coracao == "" then
				task.delay(0.2, function()
					self:tocar("coracao", volume * 0.6)
				end)
			end
		end
	else
		self.proximoCoracao = 0
	end

	self:vultos(dt, d.fase, d.pos)
end

return Ambiente
