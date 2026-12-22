--[[
	MUNDO — a matemática do mapa. Este módulo não cria nada, só calcula.
	O servidor e os jogadores fazem as mesmas contas, então a trilha é
	igual para todo mundo.

	A trilha segue o eixo +Z a partir de Z = 0 (a largada) e não acaba.
]]

local Mundo = {}

Mundo.CHUNK = 192            -- comprimento de cada pedaço do mapa
Mundo.GRADE = 64             -- distância entre as colunas
Mundo.COLUNAS = 3            -- colunas de -3 a +3 (x de -192 a 192)
Mundo.BORDA = 212            -- o terreno vai de -BORDA a +BORDA em X
Mundo.TETO = 110             -- altura do teto
Mundo.RAIO_COLUNA = 5
Mundo.LARGURA_TRILHA = 10
Mundo.ACOSTAMENTO = 14       -- faixa em que a trilha se mistura com os morros
Mundo.LIVRE = 18             -- nenhuma coluna nasce a menos disso da trilha
Mundo.Y_MIN = -12            -- fundo do terreno
Mundo.Y_MAX = 40             -- topo da área do terreno
Mundo.LARGADA_Z = 8

local sin, cos, sqrt, floor, abs = math.sin, math.cos, math.sqrt, math.floor, math.abs

-- Centro da trilha (x) para cada z.
function Mundo.trilhaX(z)
	return 34 * sin(z * 0.0093 + 0.6) + 17 * sin(z * 0.023 + 2.1) + 3 * sin(z * 0.055 + 4.0)
end

-- Inclinação da trilha (dx/dz).
function Mundo.trilhaDX(z)
	return 34 * 0.0093 * cos(z * 0.0093 + 0.6)
		+ 17 * 0.023 * cos(z * 0.023 + 2.1)
		+ 3 * 0.055 * cos(z * 0.055 + 4.0)
end

-- Altura da trilha: sobe e desce devagar.
function Mundo.alturaTrilha(z)
	return 9 + 4 * sin(z * 0.012 + 1.0) + 2.5 * sin(z * 0.031 + 0.5)
end

-- Morros verdes "perfeitos demais".
function Mundo.alturaMorros(x, z)
	return 9
		+ 7 * sin(x * 0.031 + 1.3) * cos(z * 0.019 + 0.4)
		+ 4.5 * sin(z * 0.043 + x * 0.012 + 2.2)
		+ 3 * cos(x * 0.067 - z * 0.029 + 0.9)
		+ 2 * sin(x * 0.11 + z * 0.083)
end

-- Distância (quase perpendicular) de um ponto até o centro da trilha.
function Mundo.distTrilha(x, z)
	local d = Mundo.trilhaDX(z)
	return abs(x - Mundo.trilhaX(z)) / sqrt(1 + d * d)
end

-- Altura do chão em (x, z) e se ali é a terra da trilha.
function Mundo.altura(x, z)
	local d = Mundo.distTrilha(x, z)
	local meia = Mundo.LARGURA_TRILHA / 2
	local ht = Mundo.alturaTrilha(z) - 0.4
	if d <= meia then
		return ht, true
	end
	local hm = Mundo.alturaMorros(x, z)
	if d >= meia + Mundo.ACOSTAMENTO then
		return hm, false
	end
	local t = (d - meia) / Mundo.ACOSTAMENTO
	t = t * t * (3 - 2 * t)
	return ht + (hm - ht) * t, false
end

-- Direção da trilha em z (x, z normalizados).
function Mundo.direcaoTrilha(z)
	local dx = Mundo.trilhaDX(z)
	local n = sqrt(1 + dx * dx)
	return dx / n, 1 / n
end

-- Número "aleatório" fixo entre 0 e 1 (sempre o mesmo para os mesmos a, b).
function Mundo.sorteio(a, b)
	local s = sin(a * 12.9898 + b * 78.233) * 43758.5453
	return s - floor(s)
end

-- Casinhas cor-de-rosa do pedaço i (no máximo duas).
local cacheCasas = {}
function Mundo.casas(i)
	local lista = cacheCasas[i]
	if lista then
		return lista
	end
	lista = {}
	for k = 1, 2 do
		local chance = (k == 1) and 0.62 or 0.22
		if Mundo.sorteio(i, k * 7.1) < chance then
			local z = i * Mundo.CHUNK + 30 + Mundo.sorteio(i, k * 3.3) * 132
			local lado = (Mundo.sorteio(i, k * 5.7) < 0.5) and -1 or 1
			local dist = 24 + Mundo.sorteio(i, k * 9.9) * 26
			local x = Mundo.trilhaX(z) + lado * dist
			local ok = abs(x) < Mundo.BORDA - 30
				and abs(z - Mundo.LARGADA_Z) > 50
				and Mundo.distTrilha(x, z) > 19
			for _, outra in ipairs(lista) do
				if (outra.x - x) ^ 2 + (outra.z - z) ^ 2 < 40 * 40 then
					ok = false
				end
			end
			if ok then
				-- a porta fica virada para a trilha
				local giro = (lado > 0) and (math.pi / 2) or (-math.pi / 2)
				giro = giro + (Mundo.sorteio(i, k * 2.2) - 0.5) * 0.6
				table.insert(lista, { x = x, z = z, giro = giro })
			end
		end
	end
	cacheCasas[i] = lista
	return lista
end

function Mundo.casaPerto(x, z, raio)
	local i = floor(z / Mundo.CHUNK)
	for j = i - 1, i + 1 do
		for _, c in ipairs(Mundo.casas(j)) do
			if (c.x - x) ^ 2 + (c.z - z) ^ 2 < raio * raio then
				return true
			end
		end
	end
	return false
end

-- gx vai de -COLUNAS a COLUNAS; gz é o número global da fileira (z = gz * GRADE).
function Mundo.temColuna(gx, gz)
	local x, z = gx * Mundo.GRADE, gz * Mundo.GRADE
	if Mundo.distTrilha(x, z) < Mundo.LIVRE then
		return false
	end
	if Mundo.casaPerto(x, z, 18) then
		return false
	end
	return true
end

-- Tudo o que existe no pedaço i: colunas, arcos e casas.
function Mundo.planejar(i)
	local plano = { colunas = {}, arcos = {}, casas = Mundo.casas(i) }
	local g = Mundo.GRADE
	local fileiras = floor(Mundo.CHUNK / g)
	for f = 0, fileiras - 1 do
		local gz = i * fileiras + f
		for gx = -Mundo.COLUNAS, Mundo.COLUNAS do
			if Mundo.temColuna(gx, gz) then
				table.insert(plano.colunas, { x = gx * g, z = gz * g })
				if gx < Mundo.COLUNAS and Mundo.temColuna(gx + 1, gz) then
					table.insert(plano.arcos, { x1 = gx * g, z1 = gz * g, x2 = (gx + 1) * g, z2 = gz * g })
				end
				if Mundo.temColuna(gx, gz + 1) then
					table.insert(plano.arcos, { x1 = gx * g, z1 = gz * g, x2 = gx * g, z2 = (gz + 1) * g })
				end
			end
		end
	end
	return plano
end

-- Em que nível (1, 2, 3...) o z está.
function Mundo.nivel(z, niveis)
	local n = 1
	for k, nv in ipairs(niveis) do
		if z >= nv.inicio then
			n = k
		end
	end
	return n
end

return Mundo
