-- IA simples: passeia perto de casa e persegue o jogador mais próximo que estiver à vista.
-- onThink é chamado 20 vezes por segundo. "memory" é uma tabela própria de cada monstro.
local M = {}

local function sign(v)
	if v > 2 then return 1 elseif v < -2 then return -1 end
	return 0
end

function M.onThink(monster, memory)
	local x, y = monster:position()
	local target = monster:nearestPlayer(monster:sight())

	if target then
		local tx, ty = target:position()
		monster:walk(sign(tx - x), sign(ty - y))
		return
	end

	-- Longe demais de casa: volta.
	local hx, hy = monster:home()
	if math.abs(hx - x) > 80 or math.abs(hy - y) > 80 then
		monster:walk(sign(hx - x), sign(hy - y))
		return
	end

	-- Passeio: escolhe uma direção, anda um pouco e para.
	memory.wait = (memory.wait or 0) - 1
	if memory.wait <= 0 then
		if random(1, 3) == 1 then
			memory.dx, memory.dy = random(-1, 1), random(-1, 1)
		else
			memory.dx, memory.dy = 0, 0
		end
		memory.wait = random(10, 40)
	end
	monster:walk(memory.dx or 0, memory.dy or 0)
end

return M
