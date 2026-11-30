-- Morcego: voo errático. Persegue o jogador, mas muda de direção aleatoriamente.
local M = {}

local function sign(v)
	if v > 2 then return 1 elseif v < -2 then return -1 end
	return 0
end

function M.onThink(monster, memory)
	local x, y = monster:position()
	memory.jitter = (memory.jitter or 0) - 1
	if memory.jitter <= 0 then
		memory.jx, memory.jy = random(-1, 1), random(-1, 1)
		memory.jitter = random(4, 10)
	end

	local target = monster:nearestPlayer(monster:sight())
	if target and random(1, 4) > 1 then
		local tx, ty = target:position()
		monster:walk(sign(tx - x), sign(ty - y))
	else
		monster:walk(memory.jx, memory.jy)
	end
end

return M
