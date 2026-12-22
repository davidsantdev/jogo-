--[[
	SUSTO — duas coisas:
	  1. descobre quais Mascarados você está vendo agora (o servidor congela
	     quem está sendo visto);
	  2. a cena final do vídeo: você cai na grama e a cara dele aparece em
	     cima de você.
]]

local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local Workspace = game:GetService("Workspace")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Config = require(ReplicatedStorage:WaitForChild("Config"))
local Mundo = require(ReplicatedStorage:WaitForChild("Mundo"))
local Figura = require(ReplicatedStorage:WaitForChild("Figura"))

local Susto = {}

local parametros = RaycastParams.new()
parametros.FilterType = Enum.RaycastFilterType.Exclude
parametros.IgnoreWater = true

-- O que não pode "tapar" a visão: você, os outros ciclistas, a câmera e os próprios Mascarados.
function Susto.atualizarFiltro(camera)
	local lista = { camera }
	local pasta = Workspace:FindFirstChild("Monstros")
	if pasta then
		table.insert(lista, pasta)
	end
	for _, j in ipairs(Players:GetPlayers()) do
		if j.Character then
			table.insert(lista, j.Character)
		end
	end
	parametros.FilterDescendantsInstances = lista
end

-- Um ponto do mundo está na tela, sem nada na frente?
function Susto.pontoVisivel(camera, ponto)
	local tela = camera:WorldToViewportPoint(ponto)
	if tela.Z <= 0 then
		return false
	end
	local vp = camera.ViewportSize
	if tela.X < 0 or tela.Y < 0 or tela.X > vp.X or tela.Y > vp.Y then
		return false
	end
	local origem = camera.CFrame.Position
	return Workspace:Raycast(origem, ponto - origem, parametros) == nil
end

-- Nomes dos Mascarados que aparecem na sua tela (de qualquer jogador).
function Susto.visiveis(camera, alcance)
	Susto.atualizarFiltro(camera)
	local vistos = {}
	local pasta = Workspace:FindFirstChild("Monstros")
	if not pasta then
		return vistos
	end
	local origem = camera.CFrame.Position
	local h = Config.ALTURA_MONSTRO
	for _, modelo in ipairs(pasta:GetChildren()) do
		local raiz = modelo:IsA("Model") and modelo.PrimaryPart
		if raiz then
			local base = raiz.Position
			local longe = Vector3.new(base.X - origem.X, 0, base.Z - origem.Z).Magnitude
			if longe <= alcance then
				local lado = raiz.CFrame.RightVector * (h * 0.11)
				local meio = base + Vector3.new(0, h * 0.6, 0)
				local pontos = {
					base + Vector3.new(0, h * 0.88, 0),
					meio,
					base + Vector3.new(0, h * 0.2, 0),
					meio + lado,
					meio - lado,
				}
				for _, p in ipairs(pontos) do
					if Susto.pontoVisivel(camera, p) then
						table.insert(vistos, modelo.Name)
						break
					end
				end
			end
		end
	end
	return vistos
end

-- A cena do susto -----------------------------------------------------------------------
local cena = nil

function Susto.limpar()
	if cena then
		if cena.conexao then
			cena.conexao:Disconnect()
		end
		if cena.modelo then
			cena.modelo:Destroy()
		end
		if cena.luz then
			cena.luz:Destroy()
		end
		cena = nil
	end
end

-- Quanto falta para a superfície do modelo ficar onde queremos (o rosto pode estar
-- mais à frente que o corpo, dependendo do modelo).
local function medirRecuo(modelo, raiz, de, direcao, desejado)
	local partes = {}
	for _, d in ipairs(modelo:GetDescendants()) do
		if d:IsA("BasePart") and d ~= raiz then
			d.CanQuery = true
			table.insert(partes, d)
		end
	end
	local p = RaycastParams.new()
	p.FilterType = Enum.RaycastFilterType.Include
	p.FilterDescendantsInstances = { modelo }
	local acerto = Workspace:Raycast(de, direcao * 12, p)
	for _, d in ipairs(partes) do
		d.CanQuery = false
	end
	if not acerto then
		return 0
	end
	local distancia = (acerto.Position - de).Magnitude
	return math.clamp(desejado - distancia, -1.5, 4)
end

-- Toca a cena inteira. aoTerminar() é chamada quando é hora da tela preta.
function Susto.tocar(camera, ambiente, ui, aoTerminar)
	Susto.limpar()
	local estado = {}
	cena = estado
	camera.CameraType = Enum.CameraType.Scriptable

	local inicio = camera.CFrame
	local p0 = inicio.Position
	local chao = Mundo.altura(p0.X, p0.Z) + 0.75
	local giro = inicio - inicio.Position
	-- deitado na grama, olhando para cima, torto
	local fim = CFrame.new(p0.X, chao, p0.Z) * giro * CFrame.Angles(0.95, 0, 1.35)
	local fov0 = camera.FieldOfView

	ambiente:tocar("queda")
	ui:clarao(0.3, 0.3)

	local t = 0
	local DISTANCIA = 3.4
	local modelo, alturaRosto, ladoRosto, recuo = nil, 0, 0, 0
	local terminou = false

	local function colocarRosto(distancia)
		-- de frente para a câmera e quase de cabeça para baixo, como alguém debruçado sobre você
		local rosto = fim * CFrame.new(0, 0, -distancia) * CFrame.Angles(0, math.pi, 0) * CFrame.Angles(0, 0, 2.6)
		modelo:PivotTo(rosto * CFrame.new(-ladoRosto, -alturaRosto, recuo))
	end

	estado.conexao = RunService.RenderStepped:Connect(function(dt)
		t = t + dt
		-- 1. a queda
		if t < 0.55 then
			local e = t / 0.55
			camera.CFrame = inicio:Lerp(fim, e * e)
		else
			local tremor = 0.012 + math.max(0, 1 - (t - 0.55) * 2) * 0.03
			camera.CFrame = fim * CFrame.Angles((math.random() - 0.5) * tremor, (math.random() - 0.5) * tremor, 0)
		end

		-- 2. a cara dele
		if not modelo and t >= 0.95 then
			local raiz
			modelo, raiz = Figura.criar(true)
			alturaRosto = modelo:GetAttribute("AlturaRosto") or Config.ALTURA_MONSTRO * Config.ALTURA_ROSTO
			ladoRosto = modelo:GetAttribute("LadoRosto") or 0
			modelo.Parent = camera
			estado.modelo = modelo
			colocarRosto(DISTANCIA)
			recuo = medirRecuo(modelo, raiz, fim.Position, fim.LookVector, DISTANCIA - 0.6)
			colocarRosto(DISTANCIA)

			local luz = Instance.new("Part")
			luz.Name = "LuzDoSusto"
			luz.Anchored = true
			luz.CanCollide = false
			luz.CanQuery = false
			luz.CanTouch = false
			luz.Transparency = 1
			luz.Size = Vector3.new(0.2, 0.2, 0.2)
			luz.CFrame = fim * CFrame.new(0, 0.8, 0.4)
			local ponto = Instance.new("PointLight")
			ponto.Range = 10
			ponto.Brightness = 1.6
			ponto.Color = Color3.fromRGB(215, 225, 255)
			ponto.Parent = luz
			luz.Parent = camera
			estado.luz = luz

			ambiente:tocar("grito")
			ui:clarao(0.85, 0.45)
		end
		if modelo then
			local k = math.clamp((t - 0.95) / 1.3, 0, 1)
			local tremido = (math.random() - 0.5) * 0.05
			colocarRosto(DISTANCIA - 1.1 * k + tremido)
			camera.FieldOfView = fov0 + (46 - fov0) * math.min(1, (t - 0.95) / 0.25)
		end

		-- 3. tela preta
		if not terminou and t >= 2.3 then
			terminou = true
			if aoTerminar then
				aoTerminar()
			end
		end
	end)
end

return Susto
