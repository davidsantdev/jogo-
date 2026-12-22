--[[
	BICICLETA — controle da bike, câmera em primeira pessoa (como no vídeo)
	e o guidão com as mangas laranja na frente da câmera.

	W/S (ou o analógico) pedala e freia, A/D vira, Espaço pula.
]]

local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Config = require(ReplicatedStorage:WaitForChild("Config"))
local Mundo = require(ReplicatedStorage:WaitForChild("Mundo"))

local Bicicleta = {}
Bicicleta.__index = Bicicleta

local PRETO = Color3.fromRGB(24, 24, 27)
local CINZA = Color3.fromRGB(52, 52, 56)
local LUVA = Color3.fromRGB(32, 32, 36)
local LARANJA = Color3.fromRGB(226, 104, 36)
local AZUL = Color3.fromRGB(40, 96, 210)
local PNEU = Color3.fromRGB(28, 28, 28)

-- Guidão em primeira pessoa: só existe no seu computador (fica dentro da câmera).
local function criarGuidao(camera)
	local modelo = Instance.new("Model")
	modelo.Name = "GuidaoPOV"
	local partes = {}
	local CILINDRO = Enum.PartType.Cylinder

	local function parte(tamanho, deslocamento, cor, material, forma)
		local p = Instance.new("Part")
		if forma then
			p.Shape = forma
		end
		p.Size = tamanho
		p.Color = cor
		p.Material = material or Enum.Material.SmoothPlastic
		p.Anchored = true
		p.CanCollide = false
		p.CanQuery = false
		p.CanTouch = false
		p.CastShadow = false
		p.TopSurface = Enum.SurfaceType.Smooth
		p.BottomSurface = Enum.SurfaceType.Smooth
		p.Parent = modelo
		local item = { parte = p, off = deslocamento }
		table.insert(partes, item)
		return p, item
	end

	-- a frente é -Z; o centro do guidão fica em (0, 0, 0)
	local guidao = parte(Vector3.new(3.8, 0.17, 0.17), CFrame.new(), PRETO, Enum.Material.Metal, CILINDRO)
	parte(Vector3.new(0.3, 0.26, 0.75), CFrame.new(0, -0.12, -0.3), PRETO, Enum.Material.Metal)
	parte(Vector3.new(0.95, 0.3, 0.3), CFrame.new(0, -0.55, -0.62) * CFrame.Angles(0, 0, math.pi / 2), PRETO, Enum.Material.Metal, CILINDRO)
	parte(Vector3.new(1.15, 0.24, 0.36), CFrame.new(0, -0.95, -0.7), PRETO, Enum.Material.Metal)
	parte(Vector3.new(0.4, 0.3, 0.32), CFrame.new(0, 0.16, -0.22), PRETO) -- farol
	for _, lado in ipairs({ -1, 1 }) do
		parte(Vector3.new(0.22, 2.3, 0.22), CFrame.new(lado * 0.5, -2.0, -1.03) * CFrame.Angles(0.3, 0, 0), PRETO, Enum.Material.Metal)
		parte(Vector3.new(0.26, 0.45, 0.26), CFrame.new(lado * 0.5, -1.25, -0.8) * CFrame.Angles(0.3, 0, 0), AZUL, Enum.Material.Metal)
		parte(Vector3.new(0.75, 0.3, 0.3), CFrame.new(lado * 1.55, 0, 0), CINZA, nil, CILINDRO) -- manopla
		parte(Vector3.new(0.7, 0.08, 0.12), CFrame.new(lado * 1.1, 0.05, -0.3) * CFrame.Angles(0, lado * 0.25, 0), PRETO, Enum.Material.Metal) -- freio
		parte(Vector3.new(0.62, 0.44, 0.58), CFrame.new(lado * 1.5, 0.12, 0.05), LUVA, Enum.Material.Fabric)
		-- manga laranja: da luva até o cotovelo, que fica embaixo e perto da câmera
		local punho = Vector3.new(lado * 1.6, -0.05, 0.25)
		local cotovelo = Vector3.new(lado * 1.95, -0.95, 1.75)
		parte(Vector3.new(0.58, 0.58, (cotovelo - punho).Magnitude + 0.3),
			CFrame.lookAt((punho + cotovelo) / 2, cotovelo), LARANJA, Enum.Material.Fabric)
	end
	local _, roda = parte(Vector3.new(0.34, 2.7, 2.7), CFrame.new(0, -3.05, -1.35), PNEU, nil, CILINDRO)

	local farol = Instance.new("SpotLight")
	farol.Face = Enum.NormalId.Front
	farol.Range = 90
	farol.Angle = 60
	farol.Brightness = 0
	farol.Shadows = true
	farol.Color = Color3.fromRGB(255, 244, 225)
	farol.Parent = guidao

	modelo.Parent = camera
	return modelo, partes, roda, farol
end

function Bicicleta.novo(personagem, camera, controles)
	local self = setmetatable({}, Bicicleta)
	self.personagem = personagem
	self.humanoide = personagem:WaitForChild("Humanoid")
	self.raiz = personagem:WaitForChild("HumanoidRootPart")
	self.camera = camera
	self.controles = controles

	local dx, dz = Mundo.direcaoTrilha(Mundo.LARGADA_Z)
	self.direcao = math.atan2(dx, dz) -- frente = (sen, 0, cos)
	self.velocidade = 0
	self.curva = 0
	self.inclinacao = 0
	self.arfagem = 0
	self.olharTras = 0
	self.folego = Config.OLHAR_MAXIMO
	self.cansado = false
	self.atordoado = 0
	self.tremor = 0
	self.balanco = 0
	self.travado = 0
	self.vivo = 0
	self.giroRoda = 0
	self.ativo = false -- liga depois da introdução
	self.aoBater = nil

	self.modelo, self.partes, self.roda, self.farol = criarGuidao(camera)

	-- o seu corpo some para você (os outros veem você pedalando)
	self.ocultar = {}
	local function marcar(d)
		if d:IsA("BasePart") or d:IsA("Decal") then
			table.insert(self.ocultar, d)
		end
	end
	for _, d in ipairs(personagem:GetDescendants()) do
		marcar(d)
	end
	self.conexao = personagem.DescendantAdded:Connect(marcar)

	camera.CameraType = Enum.CameraType.Scriptable
	return self
end

function Bicicleta:destruir()
	if self.conexao then
		self.conexao:Disconnect()
		self.conexao = nil
	end
	if self.modelo then
		self.modelo:Destroy()
		self.modelo = nil
	end
end

function Bicicleta:mostrarGuidao(sim)
	if self.modelo then
		self.modelo.Parent = sim and self.camera or nil
	end
end

-- Chamado a cada quadro, depois dos controles padrão do Roblox.
function Bicicleta:atualizar(dt, querOlhar)
	if not self.raiz.Parent then
		return
	end
	dt = math.min(dt, 0.1)
	self.vivo = self.vivo + dt
	local camera = self.camera
	if camera.CameraType ~= Enum.CameraType.Scriptable then
		camera.CameraType = Enum.CameraType.Scriptable
	end

	-- comandos (o vetor de movimento vem do teclado, do analógico ou do toque)
	local mv = self.controles:GetMoveVector()
	local acelerar, virar = -mv.Z, mv.X
	self.atordoado = math.max(0, self.atordoado - dt)
	if not self.ativo or self.atordoado > 0 then
		acelerar = 0
	end
	if not self.ativo then
		virar = 0
	end

	local pos = self.raiz.Position
	local frente = Vector3.new(math.sin(self.direcao), 0, math.cos(self.direcao))
	local naTrilha = Mundo.distTrilha(pos.X, pos.Z) < Mundo.LARGURA_TRILHA / 2 + 1.5
	local hFrente = Mundo.altura(pos.X + frente.X * 4, pos.Z + frente.Z * 4)
	local hTras = Mundo.altura(pos.X - frente.X * 4, pos.Z - frente.Z * 4)
	local ladeira = (hFrente - hTras) / 8
	local maxima = naTrilha and Config.VELOCIDADE_TRILHA or Config.VELOCIDADE_GRAMA
	maxima = math.clamp(maxima - ladeira * Config.EFEITO_LADEIRA, 14, 62)

	-- velocidade
	local v = self.velocidade
	if acelerar > 0.1 and v < maxima then
		v = math.min(maxima, v + Config.ACELERACAO * acelerar * dt)
	elseif acelerar < -0.1 then
		v = math.max(0, v + Config.FREIO * acelerar * dt)
	else
		v = math.max(0, v - Config.PERDA_SEM_PEDALAR * dt)
	end
	if ladeira < -0.04 then
		v = v + (-ladeira) * 26 * dt -- a descida embala
	end
	if v > maxima then
		v = math.max(maxima, v - 22 * dt)
	end
	self.velocidade = v

	-- direção (D vira para a direita)
	local fracao = math.clamp(v / Config.VELOCIDADE_TRILHA, 0, 1)
	local taxa = Config.CURVA_DEVAGAR + (Config.CURVA_RAPIDO - Config.CURVA_DEVAGAR) * fracao
	if v <= 0.5 then
		taxa = 1.2
	end
	self.curva = self.curva + (virar - self.curva) * math.min(1, dt * 8)
	self.direcao = self.direcao - self.curva * taxa * dt
	frente = Vector3.new(math.sin(self.direcao), 0, math.cos(self.direcao))

	local humanoide = self.humanoide
	humanoide.WalkSpeed = math.max(v, 0.01)
	if v > 0.3 then
		humanoide:Move(frente, false)
	else
		humanoide:Move(Vector3.zero, false)
	end

	-- bateu numa coluna ou casa?
	local vel = self.raiz.AssemblyLinearVelocity
	local real = Vector3.new(vel.X, 0, vel.Z).Magnitude
	if self.ativo and v > 24 and real < v * 0.35 and self.vivo > 1.5 then
		self.travado = self.travado + dt
		if self.travado > 0.15 then
			self.travado = 0
			self.velocidade = 0
			self.atordoado = 0.9
			self.tremor = 1
			if self.aoBater then
				self.aoBater()
			end
		end
	else
		self.travado = 0
	end

	-- olhar para trás (cansa: dá para segurar só alguns segundos)
	local pode = querOlhar and self.ativo and not self.cansado
	if pode then
		self.folego = self.folego - dt
		if self.folego <= 0 then
			self.folego = 0
			self.cansado = true
		end
	else
		self.folego = math.min(Config.OLHAR_MAXIMO, self.folego + Config.OLHAR_RECARGA * dt)
		if self.cansado and self.folego >= Config.OLHAR_MAXIMO * 0.35 then
			self.cansado = false
		end
	end
	self.olharTras = self.olharTras + ((pode and 1 or 0) - self.olharTras) * math.min(1, dt * 9)

	-- câmera na altura dos olhos, balançando com a trilha
	self.balanco = self.balanco + dt * v * 0.3
	local sobe = math.sin(self.balanco * 2) * 0.05 * fracao
	local direita = Vector3.new(-frente.Z, 0, frente.X)
	local t = self.olharTras
	local olho = pos + Vector3.new(0, 2.1 + sobe, 0) - direita * (0.6 * t)
	self.inclinacao = self.inclinacao + (-self.curva * 0.09 * fracao - self.inclinacao) * math.min(1, dt * 6)
	self.arfagem = self.arfagem + (math.atan(ladeira) * 0.55 - self.arfagem) * math.min(1, dt * 5)

	local guinada = self.direcao + t * math.pi
	local olhar = Vector3.new(math.sin(guinada), 0, math.cos(guinada))
	local cf = CFrame.lookAt(olho, olho + olhar)
		* CFrame.Angles(self.arfagem * (1 - t) - 0.06 * t, 0, 0)
		* CFrame.Angles(0, 0, self.inclinacao * (1 - t))
	self.tremor = math.max(0, self.tremor - dt * 2.5)
	if self.tremor > 0 then
		local k = self.tremor
		cf = cf * CFrame.Angles((math.random() - 0.5) * 0.06 * k, (math.random() - 0.5) * 0.06 * k, (math.random() - 0.5) * 0.04 * k)
	end
	camera.CFrame = cf
	camera.Focus = cf -- assim o Roblox também entende que é primeira pessoa
	camera.FieldOfView = camera.FieldOfView + ((72 + 14 * fracao) - camera.FieldOfView) * math.min(1, dt * 4)

	-- guidão preso na bike (não na cabeça): some da vista quando você olha para trás
	local olhoBike = pos + Vector3.new(0, 2.1 + sobe, 0)
	local base = CFrame.lookAt(olhoBike, olhoBike + frente)
		* CFrame.Angles(self.arfagem, 0, 0)
		* CFrame.Angles(0, 0, self.inclinacao * 1.6)
		* CFrame.new(0, -1.1 + sobe * 0.5, -1.75)
		* CFrame.Angles(0, -self.curva * 0.12, 0)
	for _, item in ipairs(self.partes) do
		item.parte.CFrame = base * item.off
	end
	self.giroRoda = self.giroRoda - v * dt / 1.35
	self.roda.parte.CFrame = base * self.roda.off * CFrame.Angles(self.giroRoda, 0, 0)

	for _, d in ipairs(self.ocultar) do
		d.LocalTransparencyModifier = 1
	end
end

return Bicicleta
