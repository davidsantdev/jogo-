--[[
	FIGURA — monta o visual do Mascarado.

	Para usar o SEU modelo: importe jogo/modelos/Mascarado.glb no Studio
	(já com a textura limpa), renomeie o Model para "Monstro" e arraste para
	dentro do ReplicatedStorage. O jogo usa ele no lugar do boneco provisório
	e ajusta o tamanho para Config.ALTURA_MONSTRO.

	Não precisa de animação: ele só se mexe quando ninguém está olhando.
]]

local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Config = require(ReplicatedStorage:WaitForChild("Config"))

local Figura = {}

local PRETO = Color3.fromRGB(14, 14, 16)
local PELE = Color3.fromRGB(236, 233, 226)
local CABELO = Color3.fromRGB(8, 8, 9)

local function ruido(k)
	local s = math.sin(k * 91.7) * 1000
	return s - math.floor(s)
end

local function novaRaiz(cf)
	local raiz = Instance.new("Part")
	raiz.Name = "Raiz"
	raiz.Size = Vector3.new(1, 1, 1)
	raiz.Transparency = 1
	raiz.Anchored = true
	raiz.CanCollide = false
	raiz.CanTouch = false
	raiz.CanQuery = false
	raiz.CastShadow = false
	raiz.CFrame = cf
	return raiz
end

-- Prende a peça na raiz (solda) ou deixa ancorada (cópias só de enfeite).
local function prender(parte, raiz, ancorado)
	parte.CanCollide = false
	parte.CanTouch = false
	parte.CanQuery = false
	parte.Massless = true
	if ancorado then
		parte.Anchored = true
	else
		parte.Anchored = false
		local solda = Instance.new("WeldConstraint")
		solda.Part0 = raiz
		solda.Part1 = parte
		solda.Parent = parte
	end
end

-- Boneco provisório feito de peças: alto, magro, máscara branca e cabelo preto.
function Figura.provisorio(ancorado)
	local modelo = Instance.new("Model")
	modelo.Name = "Mascarado"
	local raiz = novaRaiz(CFrame.new())
	raiz.Parent = modelo

	local function parte(nome, tamanho, cf, cor, esfera)
		local p = Instance.new("Part")
		p.Name = nome
		p.Size = tamanho
		p.CFrame = cf
		p.Color = cor
		p.Material = Enum.Material.SmoothPlastic
		p.TopSurface = Enum.SurfaceType.Smooth
		p.BottomSurface = Enum.SurfaceType.Smooth
		if esfera then
			local malha = Instance.new("SpecialMesh")
			malha.MeshType = Enum.MeshType.Sphere
			malha.Parent = p
		end
		prender(p, raiz, ancorado)
		p.Parent = modelo
		return p
	end

	-- pernas e pés (a frente é -Z)
	for _, lado in ipairs({ -1, 1 }) do
		parte("Perna", Vector3.new(0.5, 5.5, 0.5), CFrame.new(lado * 0.55, 2.85, 0) * CFrame.Angles(0, 0, lado * 0.04), PRETO)
		parte("Pe", Vector3.new(0.55, 0.3, 1.1), CFrame.new(lado * 0.62, 0.15, -0.25), PRETO)
	end
	parte("Quadril", Vector3.new(1.3, 0.8, 0.65), CFrame.new(0, 5.85, 0), PRETO)
	parte("Tronco", Vector3.new(1.45, 3.1, 0.7), CFrame.new(0, 7.7, -0.05) * CFrame.Angles(-0.15, 0, 0), PRETO)
	parte("Ombros", Vector3.new(2.2, 0.45, 0.6), CFrame.new(0, 9.15, -0.25), PRETO)

	-- braços compridos com garras
	for _, lado in ipairs({ -1, 1 }) do
		local braco = CFrame.new(lado * 1.22, 6.1, -0.25) * CFrame.Angles(0.04, 0, lado * 0.07)
		parte("Braco", Vector3.new(0.38, 6.3, 0.38), braco, PRETO)
		local mao = braco * CFrame.new(0, -3.15, 0)
		for f = -1, 1 do
			local frente = (f == 0) and -0.08 or 0
			parte("Garra", Vector3.new(0.09, 1.25, 0.09),
				mao * CFrame.new(f * 0.12, -0.6, frente) * CFrame.Angles(0.1, 0, f * 0.12 * lado), PRETO)
		end
	end
	parte("Pescoco", Vector3.new(0.32, 1.0, 0.32), CFrame.new(0, 9.75, -0.3), PRETO)

	-- cabeça: máscara branca, inclinada de lado
	local cabeca = CFrame.new(0, 10.9, -0.35) * CFrame.Angles(0.05, 0, 0.14)
	parte("Cabeca", Vector3.new(1.2, 1.65, 1.25), cabeca, PELE, true)
	for _, lado in ipairs({ -1, 1 }) do
		parte("Olho", Vector3.new(0.3, 0.42, 0.14), cabeca * CFrame.new(lado * 0.26, 0.15, -0.56), PRETO, true)
	end
	parte("Nariz", Vector3.new(0.13, 0.36, 0.16), cabeca * CFrame.new(0, -0.08, -0.62), PELE)
	parte("Boca", Vector3.new(0.34, 0.08, 0.08), cabeca * CFrame.new(0, -0.45, -0.56), PRETO)

	-- cabelo preto comprido
	parte("CabeloFundo", Vector3.new(1.35, 1.75, 1.0), cabeca * CFrame.new(0, 0.1, 0.32), CABELO, true)
	parte("CabeloTopo", Vector3.new(1.3, 0.6, 1.3), cabeca * CFrame.new(0, 0.66, 0.05), CABELO, true)
	local mechas = {
		{ -0.55, -1.45, -0.32, 3.2 }, { 0.55, -1.45, -0.32, 3.2 },
		{ -0.42, -1.85, -0.42, 4.0 }, { 0.42, -1.85, -0.42, 4.0 },
		{ -0.7, -1.5, 0.05, 3.3 }, { 0.7, -1.5, 0.05, 3.3 },
		{ -0.35, -1.6, 0.45, 3.4 }, { 0, -1.7, 0.5, 3.6 }, { 0.35, -1.6, 0.45, 3.4 },
	}
	for k, m in ipairs(mechas) do
		local giro = (ruido(k) - 0.5) * 0.25
		parte("Mecha", Vector3.new(0.26, m[4], 0.12),
			cabeca * CFrame.new(m[1], m[2], m[3]) * CFrame.Angles(giro, 0, giro * 0.6), CABELO)
	end

	modelo:SetAttribute("AlturaRosto", 10.9)
	modelo:SetAttribute("LadoRosto", 0)
	modelo.PrimaryPart = raiz
	return modelo, raiz
end

-- Tira a textura e pinta tudo de uma cor só (Config.TEXTURA_DO_MODELO = false).
local function pintar(modelo, cor)
	for _, d in ipairs(modelo:GetDescendants()) do
		if d:IsA("SurfaceAppearance") or d:IsA("Decal") or d:IsA("Texture") then
			d:Destroy()
		elseif d:IsA("SpecialMesh") then
			d.TextureId = ""
		elseif d:IsA("BasePart") then
			if d:IsA("MeshPart") then
				pcall(function()
					d.TextureID = ""
				end)
			end
			d.Color = cor
			d.Material = Enum.Material.SmoothPlastic
		end
	end
end

-- Prepara um modelo seu: tira scripts, ajusta o tamanho e cria a raiz no chão.
function Figura.preparar(modelo, ancorado)
	for _, d in ipairs(modelo:GetDescendants()) do
		if d:IsA("BaseScript") then
			d:Destroy()
		elseif d:IsA("Humanoid") then
			d.DisplayDistanceType = Enum.HumanoidDisplayDistanceType.None
			d.HealthDisplayType = Enum.HumanoidHealthDisplayType.AlwaysOff
		end
	end
	if not Config.TEXTURA_DO_MODELO then
		pintar(modelo, Config.COR_DO_CORPO)
	end
	local _, tamanho = modelo:GetBoundingBox()
	if tamanho.Y > 0.05 then
		modelo:ScaleTo(modelo:GetScale() * Config.ALTURA_MONSTRO / tamanho.Y)
	end
	local cf, tam = modelo:GetBoundingBox()
	local pe = cf.Position - Vector3.new(0, tam.Y / 2, 0)
	local raiz = novaRaiz(CFrame.new(pe) * CFrame.Angles(0, math.rad(Config.GIRO_MONSTRO), 0))
	for _, p in ipairs(modelo:GetDescendants()) do
		if p:IsA("BasePart") then
			prender(p, raiz, ancorado)
		end
	end
	raiz.Parent = modelo
	modelo:SetAttribute("AlturaRosto", tam.Y * Config.ALTURA_ROSTO)
	modelo:SetAttribute("LadoRosto", tam.Y * Config.LADO_ROSTO)
	modelo.PrimaryPart = raiz
	return modelo, raiz
end

-- Cria o Mascarado: o seu modelo, se existir, ou o provisório.
-- Retorna (modelo, raiz). A raiz fica no chão, entre os pés, olhando para -Z.
function Figura.criar(ancorado)
	local seu = ReplicatedStorage:FindFirstChild("Monstro")
	if seu and seu:IsA("Model") then
		local ok, modelo, raiz = pcall(function()
			return Figura.preparar(seu:Clone(), ancorado)
		end)
		if ok and modelo then
			modelo.Name = "Mascarado"
			return modelo, raiz
		end
		warn("[Trilha Sem Fim] Não deu para usar o seu modelo 'Monstro': " .. tostring(modelo))
	end
	return Figura.provisorio(ancorado)
end

return Figura
