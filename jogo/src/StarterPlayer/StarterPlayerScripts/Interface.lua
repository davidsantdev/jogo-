--[[
	INTERFACE — o que aparece na tela: distância, nível, fôlego para olhar
	para trás, avisos, a introdução ("POV: você foi pedalar...") e a tela
	de quando ele te pega.
]]

local TweenService = game:GetService("TweenService")
local UserInputService = game:GetService("UserInputService")

local Interface = {}
Interface.__index = Interface

local BRANCO = Color3.new(1, 1, 1)
local PRETO = Color3.new(0, 0, 0)
local VERMELHO = Color3.fromRGB(225, 72, 60)

local function criar(classe, propriedades, pai)
	local o = Instance.new(classe)
	for nome, valor in pairs(propriedades) do
		o[nome] = valor
	end
	o.Parent = pai
	return o
end

local function texto(pai, propriedades)
	local t = criar("TextLabel", {
		BackgroundTransparency = 1,
		TextColor3 = BRANCO,
		TextStrokeColor3 = PRETO,
		TextStrokeTransparency = 0.55,
		Font = Enum.Font.GothamBold,
		TextSize = 20,
		Text = "",
	}, pai)
	for nome, valor in pairs(propriedades) do
		t[nome] = valor
	end
	return t
end

local function animar(objeto, tempo, propriedades)
	local tw = TweenService:Create(objeto, TweenInfo.new(tempo, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), propriedades)
	tw:Play()
	return tw
end

local function aparecerTexto(rotulo, tempo)
	animar(rotulo, tempo or 0.5, { TextTransparency = 0, TextStrokeTransparency = 0.55 })
end

local function sumirTexto(rotulo, tempo)
	animar(rotulo, tempo or 0.5, { TextTransparency = 1, TextStrokeTransparency = 1 })
end

function Interface.novo(jogador)
	local self = setmetatable({}, Interface)
	self.olhandoToque = false
	self.ids = {}
	self.cache = {}

	local gui = criar("ScreenGui", {
		Name = "TrilhaSemFim",
		ResetOnSpawn = false,
		IgnoreGuiInset = true,
		ZIndexBehavior = Enum.ZIndexBehavior.Sibling,
		DisplayOrder = 10,
	}, jogador:WaitForChild("PlayerGui"))
	self.gui = gui

	-- vinheta: quatro faixas escuras nas bordas (escurecem quando ele chega perto)
	self.faixas = {}
	local function faixa(posicao, tamanho, giro)
		local f = criar("Frame", {
			BackgroundColor3 = PRETO,
			BackgroundTransparency = 0.65,
			BorderSizePixel = 0,
			Position = posicao,
			Size = tamanho,
			ZIndex = 1,
		}, gui)
		criar("UIGradient", { Rotation = giro, Transparency = NumberSequence.new(0, 1) }, f)
		table.insert(self.faixas, f)
	end
	faixa(UDim2.new(0, 0, 0, 0), UDim2.new(1, 0, 0.3, 0), 90)
	faixa(UDim2.new(0, 0, 0.7, 0), UDim2.new(1, 0, 0.3, 0), 270)
	faixa(UDim2.new(0, 0, 0, 0), UDim2.new(0.22, 0, 1, 0), 0)
	faixa(UDim2.new(0.78, 0, 0, 0), UDim2.new(0.22, 0, 1, 0), 180)

	-- placar
	local hud = criar("Frame", { BackgroundTransparency = 1, Size = UDim2.fromScale(1, 1), ZIndex = 2, Visible = false }, gui)
	self.hud = hud
	self.distancia = texto(hud, {
		AnchorPoint = Vector2.new(0.5, 0), Position = UDim2.new(0.5, 0, 0, 14),
		Size = UDim2.fromOffset(320, 34), TextSize = 30, Text = "0 m",
	})
	self.nomeNivel = texto(hud, {
		AnchorPoint = Vector2.new(0.5, 0), Position = UDim2.new(0.5, 0, 0, 48),
		Size = UDim2.fromOffset(420, 18), Font = Enum.Font.GothamMedium, TextSize = 14, TextTransparency = 0.2,
	})
	self.recorde = texto(hud, {
		AnchorPoint = Vector2.new(0.5, 0), Position = UDim2.new(0.5, 0, 0, 67),
		Size = UDim2.fromOffset(420, 16), Font = Enum.Font.GothamMedium, TextSize = 12, TextTransparency = 0.35,
	})
	self.velocimetro = texto(hud, {
		AnchorPoint = Vector2.new(0.5, 1), Position = UDim2.new(0.5, 0, 1, -16),
		Size = UDim2.fromOffset(200, 26), TextSize = 22, Text = "0 km/h",
	})

	-- fôlego para olhar para trás
	local barra = criar("Frame", {
		AnchorPoint = Vector2.new(0.5, 1), Position = UDim2.new(0.5, 0, 1, -54),
		Size = UDim2.fromOffset(220, 6), BackgroundColor3 = PRETO, BackgroundTransparency = 0.45,
		BorderSizePixel = 0, Visible = false,
	}, hud)
	criar("UICorner", { CornerRadius = UDim.new(1, 0) }, barra)
	self.folegoCheio = criar("Frame", { Size = UDim2.fromScale(1, 1), BackgroundColor3 = BRANCO, BorderSizePixel = 0 }, barra)
	criar("UICorner", { CornerRadius = UDim.new(1, 0) }, self.folegoCheio)
	texto(barra, {
		AnchorPoint = Vector2.new(0.5, 1), Position = UDim2.new(0.5, 0, 0, -3),
		Size = UDim2.fromOffset(260, 15), Font = Enum.Font.GothamMedium, TextSize = 12,
		Text = "fôlego para olhar para trás",
	})
	self.barra = barra

	-- botão de olhar para trás (só no celular e no tablet)
	if UserInputService.TouchEnabled then
		local botao = criar("TextButton", {
			Name = "OlharParaTras", AnchorPoint = Vector2.new(1, 1), Position = UDim2.new(1, -28, 1, -175),
			Size = UDim2.fromOffset(86, 86), BackgroundColor3 = PRETO, BackgroundTransparency = 0.45,
			Text = "👀", TextSize = 38, TextColor3 = BRANCO, AutoButtonColor = false, ZIndex = 3,
		}, hud)
		criar("UICorner", { CornerRadius = UDim.new(1, 0) }, botao)
		criar("UIStroke", { Color = BRANCO, Transparency = 0.6, Thickness = 2 }, botao)
		botao.InputBegan:Connect(function(entrada)
			local tipo = entrada.UserInputType
			if tipo == Enum.UserInputType.Touch or tipo == Enum.UserInputType.MouseButton1 then
				self.olhandoToque = true
				self.toque = entrada
			end
		end)
		local function soltar(entrada)
			if entrada == self.toque or entrada.UserInputType == Enum.UserInputType.MouseButton1 then
				self.olhandoToque = false
				self.toque = nil
			end
		end
		botao.InputEnded:Connect(soltar)
		UserInputService.TouchEnded:Connect(soltar)
	end

	-- textos que aparecem e somem
	self.avisoTexto = texto(gui, {
		AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.28),
		Size = UDim2.new(0.8, 0, 0, 90), TextSize = 22, TextWrapped = true,
		TextTransparency = 1, TextStrokeTransparency = 1, ZIndex = 4,
	})
	self.dicaTexto = texto(gui, {
		AnchorPoint = Vector2.new(0.5, 1), Position = UDim2.new(0.5, 0, 1, -86),
		Size = UDim2.new(0.9, 0, 0, 44), Font = Enum.Font.GothamMedium, TextSize = 16, TextWrapped = true,
		TextTransparency = 1, TextStrokeTransparency = 1, ZIndex = 4,
	})
	self.tituloNivel = texto(gui, {
		AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.42),
		Size = UDim2.new(1, 0, 0, 56), Font = Enum.Font.SpecialElite, TextSize = 42,
		TextTransparency = 1, TextStrokeTransparency = 1, ZIndex = 4,
	})

	-- clarão, cortina preta e legendas por cima dela
	self.flash = criar("Frame", {
		Size = UDim2.fromScale(1, 1), BackgroundColor3 = BRANCO, BackgroundTransparency = 1,
		BorderSizePixel = 0, ZIndex = 8,
	}, gui)
	self.preto = criar("Frame", {
		Size = UDim2.fromScale(1, 1), BackgroundColor3 = PRETO, BackgroundTransparency = 0,
		BorderSizePixel = 0, ZIndex = 9,
	}, gui)
	self.legenda1 = texto(gui, {
		AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.45),
		Size = UDim2.new(0.9, 0, 0, 40), TextSize = 28, TextWrapped = true,
		TextTransparency = 1, TextStrokeTransparency = 1, ZIndex = 10,
	})
	self.legenda2 = texto(gui, {
		AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.53),
		Size = UDim2.new(0.9, 0, 0, 40), TextSize = 28, TextWrapped = true,
		TextTransparency = 1, TextStrokeTransparency = 1, ZIndex = 10,
	})

	-- tela de quando ele te pega
	local tela = criar("Frame", { Size = UDim2.fromScale(1, 1), BackgroundTransparency = 1, Visible = false, ZIndex = 10 }, gui)
	self.telaMorte = tela
	self.morteTitulo = texto(tela, {
		AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.4),
		Size = UDim2.new(1, 0, 0, 60), Font = Enum.Font.SpecialElite, TextSize = 46, TextWrapped = true,
		TextColor3 = Color3.fromRGB(235, 225, 215), Text = "VOCÊ NÃO ESTAVA SOZINHO",
	})
	self.morteInfo = texto(tela, {
		AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.5),
		Size = UDim2.new(1, 0, 0, 30), Font = Enum.Font.GothamMedium, TextSize = 20,
	})
	self.morteVolta = texto(tela, {
		AnchorPoint = Vector2.new(0.5, 0.5), Position = UDim2.fromScale(0.5, 0.6),
		Size = UDim2.new(1, 0, 0, 24), Font = Enum.Font.GothamMedium, TextSize = 16,
		Text = "De novo na trilha...",
	})

	-- enquanto o servidor monta a largada
	self.legenda1.Text = "carregando a trilha..."
	self.legenda1.TextTransparency = 0.4
	self.legenda1.TextStrokeTransparency = 0.85
	return self
end

-- Mostra um texto por um tempo; um texto novo no mesmo lugar substitui o anterior.
function Interface:mostrarTexto(rotulo, mensagem, duracao)
	self.ids[rotulo] = (self.ids[rotulo] or 0) + 1
	local id = self.ids[rotulo]
	rotulo.Text = mensagem
	aparecerTexto(rotulo, 0.35)
	task.delay(duracao or 3, function()
		if self.ids[rotulo] == id then
			sumirTexto(rotulo, 0.7)
		end
	end)
end

function Interface:aviso(mensagem, duracao)
	self:mostrarTexto(self.avisoTexto, mensagem, duracao)
end

function Interface:dica(mensagem, duracao)
	self:mostrarTexto(self.dicaTexto, mensagem, duracao)
end

function Interface:nivel(nome)
	self:mostrarTexto(self.tituloNivel, nome, 3.5)
end

function Interface:dicaControles()
	local mensagem
	if UserInputService.TouchEnabled and not UserInputService.KeyboardEnabled then
		mensagem = "Analógico: pedalar e virar   •   segure 👀 para olhar para trás"
	elseif UserInputService.GamepadEnabled and not UserInputService.KeyboardEnabled then
		mensagem = "Analógico: pedalar e virar   •   A: pular   •   segure L2 para olhar para trás"
	else
		mensagem = "W: pedalar   •   S: frear   •   A/D: virar   •   Espaço: pular   •   segure Q (ou o botão direito) para olhar para trás"
	end
	self:dica(mensagem, 9)
end

-- Como o jogador olha para trás neste aparelho (para os avisos).
function Interface:comoOlhar()
	if UserInputService.TouchEnabled and not UserInputService.KeyboardEnabled then
		return "segure 👀"
	elseif UserInputService.GamepadEnabled and not UserInputService.KeyboardEnabled then
		return "segure L2"
	end
	return "segure Q (ou o botão direito)"
end

function Interface:mostrarHUD(sim)
	self.hud.Visible = sim
end

local function trocar(self, rotulo, valor)
	if self.cache[rotulo] ~= valor then
		self.cache[rotulo] = valor
		rotulo.Text = valor
	end
end

-- Chamado a cada quadro.
function Interface:atualizar(d)
	trocar(self, self.distancia, d.metros .. " m")
	trocar(self, self.nomeNivel, d.nivel)
	trocar(self, self.recorde, "recorde: " .. d.recorde .. " m")
	trocar(self, self.velocimetro, d.kmh .. " km/h")

	local f = math.clamp(d.folego, 0, 1)
	self.folegoCheio.Size = UDim2.fromScale(f, 1)
	self.folegoCheio.BackgroundColor3 = d.cansado and VERMELHO or BRANCO
	self.barra.Visible = d.olhando or f < 0.995

	local forca = 0.35 + 0.6 * d.perigo
	if d.olhando then
		forca = forca + 0.12
	end
	local transparencia = 1 - math.min(forca, 0.97)
	for _, faixa in ipairs(self.faixas) do
		faixa.BackgroundTransparency = transparencia
	end
end

function Interface:clarao(forca, tempo)
	self.flash.BackgroundTransparency = 1 - (forca or 0.8)
	animar(self.flash, tempo or 0.5, { BackgroundTransparency = 1 })
end

function Interface:cortina(alvo, tempo)
	return animar(self.preto, tempo or 0.6, { BackgroundTransparency = alvo })
end

-- Primeira vez: a legenda do vídeo. Espera terminar.
function Interface:intro()
	self.telaMorte.Visible = false
	self.preto.BackgroundTransparency = 0
	local l1, l2 = self.legenda1, self.legenda2
	l1.TextTransparency = 1
	l1.TextStrokeTransparency = 1
	l1.Text = "POV: você foi pedalar..."
	l2.Text = "...e entrou nos Backrooms."
	task.wait(0.6)
	aparecerTexto(l1, 0.6)
	task.wait(1.7)
	aparecerTexto(l2, 0.6)
	task.wait(1.9)
	sumirTexto(l1, 0.6)
	sumirTexto(l2, 0.6)
	self:cortina(1, 1.4)
	task.wait(0.5)
end

-- Depois de ser pego: volta para a largada. Espera terminar.
function Interface:renascer()
	self.preto.BackgroundTransparency = 0
	self.telaMorte.Visible = false
	local l1 = self.legenda1
	l1.Text = "De novo na trilha..."
	aparecerTexto(l1, 0.4)
	task.wait(1.1)
	sumirTexto(l1, 0.4)
	self:cortina(1, 0.9)
	task.wait(0.3)
end

function Interface:mostrarMorte(metros, recorde)
	self.preto.BackgroundTransparency = 0
	self.morteInfo.Text = "Você pedalou " .. metros .. " m   •   recorde: " .. recorde .. " m"
	self.morteTitulo.TextTransparency = 1
	self.morteVolta.TextTransparency = 1
	self.morteVolta.TextStrokeTransparency = 1
	self.telaMorte.Visible = true
	animar(self.morteTitulo, 0.25, { TextTransparency = 0 })
	task.delay(1.2, function()
		animar(self.morteVolta, 0.6, { TextTransparency = 0, TextStrokeTransparency = 0.55 })
	end)
end

return Interface
