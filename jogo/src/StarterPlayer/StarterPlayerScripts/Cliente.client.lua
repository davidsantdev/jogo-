--[[
	TRILHA SEM FIM — jogador
	Liga a bike, a tela, os sons e o susto, e avisa o servidor quais
	Mascarados você está vendo (quem está sendo visto não se mexe).
]]

local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local UserInputService = game:GetService("UserInputService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Workspace = game:GetService("Workspace")

local Config = require(ReplicatedStorage:WaitForChild("Config"))
local Mundo = require(ReplicatedStorage:WaitForChild("Mundo"))
local Bicicleta = require(script.Parent:WaitForChild("Bicicleta"))
local Interface = require(script.Parent:WaitForChild("Interface"))
local Ambiente = require(script.Parent:WaitForChild("Ambiente"))
local Susto = require(script.Parent:WaitForChild("Susto"))

local jogador = Players.LocalPlayer
local camera = Workspace.CurrentCamera
local remotos = ReplicatedStorage:WaitForChild("Remotos")
local evento = remotos:WaitForChild("Evento")
local observar = remotos:WaitForChild("Observar")
local controles = require(script.Parent:WaitForChild("PlayerModule")):GetControls()

local ui = Interface.novo(jogador)
local ambiente = Ambiente.novo(camera)

local bike = nil
local fase = "calma"
local pego = false
local primeiraVez = true
local avisouCacada = false
local dicasMostradas = 0
local nivelAtual = 1
local melhorZ = 0
local nomeMeu = "Mascarado_" .. jogador.UserId

local function metrosAte(z)
	return math.floor(math.max(0, z) * Config.STUD_EM_METROS)
end

local function recordeSalvo()
	local placar = jogador:FindFirstChild("leaderstats")
	local r = placar and placar:FindFirstChild("Recorde")
	return r and r.Value or 0
end

-- Olhar para trás: Q, botão direito do mouse, L2/B no controle, ou o botão 👀 no celular
local segurando = {}
local function botaoDeOlhar(entrada)
	if entrada.UserInputType == Enum.UserInputType.MouseButton2 then
		return "mouse"
	end
	local k = entrada.KeyCode
	if k == Enum.KeyCode.Q or k == Enum.KeyCode.ButtonL2 or k == Enum.KeyCode.ButtonB then
		return k.Name
	end
	return nil
end

UserInputService.InputBegan:Connect(function(entrada, processado)
	local nome = botaoDeOlhar(entrada)
	if nome and not processado then
		segurando[nome] = true
	end
end)
UserInputService.InputEnded:Connect(function(entrada)
	local nome = botaoDeOlhar(entrada)
	if nome then
		segurando[nome] = nil
	end
end)
UserInputService.WindowFocusReleased:Connect(function()
	segurando = {}
end)

local function querOlhar()
	return next(segurando) ~= nil or ui.olhandoToque
end

-- Cada vez que você nasce (na primeira vez, a legenda do vídeo) ---------------------------
local function aoNascer(personagem)
	pego = false
	fase = "calma"
	melhorZ = 0
	Susto.limpar()
	ambiente:novaCorrida()
	if bike then
		bike:destruir()
		bike = nil
	end
	camera.FieldOfView = 72

	local nova = Bicicleta.novo(personagem, camera, controles)
	bike = nova
	nova.aoBater = function()
		ambiente:tocar("queda", 0.8)
		ui:clarao(0.2, 0.25)
	end
	local humanoide = personagem:WaitForChild("Humanoid")
	humanoide.Died:Connect(function()
		if bike == nova and not pego then
			nova.ativo = false
			ui:mostrarHUD(false)
			ui:cortina(0, 1.2)
		end
	end)

	ui:mostrarHUD(false)
	if primeiraVez then
		primeiraVez = false
		ui:intro()
	else
		ui:renascer()
	end
	if bike == nova and not pego then
		nova.ativo = true
		ui:mostrarHUD(true)
		if dicasMostradas < 2 then
			dicasMostradas = dicasMostradas + 1
			ui:dicaControles()
		end
	end
end

jogador.CharacterAdded:Connect(aoNascer)
if jogador.Character then
	task.spawn(aoNascer, jogador.Character)
end

-- O que o servidor avisa sobre o seu Mascarado -------------------------------------------
evento.OnClientEvent:Connect(function(tipo)
	if tipo == "aparicao" then
		fase = "aparicao"
		ambiente:tocar("aparicao", 0.5)
	elseif tipo == "sumiu" then
		fase = "sumido"
	elseif tipo == "cacada" then
		fase = "cacada"
		ambiente:tocar("aparicao", 0.9)
		if not avisouCacada then
			avisouCacada = true
			ui:aviso("Tem alguém atrás de você.\nEle só se mexe quando ninguém está olhando: "
				.. ui:comoOlhar() .. " para olhar para trás.", 7)
		end
	elseif tipo == "emboscada" then
		ambiente:tocar("aparicao", 1)
	elseif tipo == "pego" and not pego then
		pego = true
		fase = "pego"
		if bike then
			bike.ativo = false
			bike:mostrarGuidao(false)
		end
		ui:mostrarHUD(false)
		local metros = metrosAte(melhorZ)
		Susto.tocar(camera, ambiente, ui, function()
			ui:mostrarMorte(metros, math.max(recordeSalvo(), metros))
		end)
	end
end)

-- A cada quadro (logo depois dos controles do Roblox, para a bike mandar no movimento) ----
local relogioVisao = 0
RunService:BindToRenderStep("TrilhaSemFim", Enum.RenderPriority.Input.Value + 1, function(dt)
	local personagem = jogador.Character
	local raiz = personagem and personagem:FindFirstChild("HumanoidRootPart")
	if bike and raiz and not pego then
		bike:atualizar(dt, querOlhar())
	end
	local pos = raiz and raiz.Position or camera.CFrame.Position
	if raiz and not pego and pos.Z > melhorZ then
		melhorZ = pos.Z
	end

	-- troca de nível
	local n = Mundo.nivel(pos.Z, Config.NIVEIS)
	if n ~= nivelAtual then
		if n > nivelAtual and not pego then
			ui:nivel(Config.NIVEIS[n].nome)
		end
		nivelAtual = n
	end

	-- quão perto o seu Mascarado está
	local perigo = 0
	local pasta = Workspace:FindFirstChild("Monstros")
	local meu = pasta and pasta:FindFirstChild(nomeMeu)
	if meu and meu.PrimaryPart and raiz then
		local m = meu.PrimaryPart.Position
		local d = Vector3.new(m.X - pos.X, 0, m.Z - pos.Z).Magnitude
		if fase == "cacada" then
			perigo = math.clamp(1 - (d - 12) / 150, 0, 1)
		elseif fase == "aparicao" then
			perigo = 0.12
		end
	end

	local velocidade = bike and bike.velocidade or 0
	ambiente:atualizar(dt, {
		z = pos.Z,
		pos = pos,
		velocidade = velocidade,
		fase = fase,
		perigo = perigo,
		farol = bike and bike.farol,
	})
	if bike then
		ui:atualizar({
			metros = metrosAte(melhorZ),
			nivel = Config.NIVEIS[n].nome,
			recorde = math.max(recordeSalvo(), metrosAte(melhorZ)),
			kmh = math.floor(velocidade * Config.STUD_EM_METROS * 3.6 + 0.5),
			folego = bike.folego / Config.OLHAR_MAXIMO,
			cansado = bike.cansado,
			olhando = bike.olharTras > 0.5,
			perigo = perigo,
		})
	end

	-- avisa o servidor quem você está vendo (umas 8 vezes por segundo)
	relogioVisao = relogioVisao + dt
	if relogioVisao >= 0.12 then
		relogioVisao = 0
		if not pego then
			local alcance = Config.ALCANCE_VISAO[n] or Config.ALCANCE_VISAO[#Config.ALCANCE_VISAO]
			local vistos = Susto.visiveis(camera, alcance)
			if #vistos > 0 then
				observar:FireServer(vistos)
			end
		end
	end
end)
