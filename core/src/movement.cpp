#include "core/movement.h"

namespace core {

bool collides(const CollisionGrid& grid, int32_t x, int32_t y) {
	Rect r = footRect(x, y);
	int32_t tx0 = subToTile(r.x);
	int32_t ty0 = subToTile(r.y);
	int32_t tx1 = subToTile(r.x + r.w - 1);
	int32_t ty1 = subToTile(r.y + r.h - 1);
	for (int32_t ty = ty0; ty <= ty1; ++ty)
		for (int32_t tx = tx0; tx <= tx1; ++tx)
			if (grid.isSolid(tx, ty)) return true;
	return false;
}

namespace {

// Move um eixo em passos de no máximo 1 px, parando antes de entrar num tile sólido.
void moveAxis(Body& body, int32_t amount, bool horizontal, const CollisionGrid& grid) {
	while (amount != 0) {
		int32_t delta = amount > 0 ? (amount > SUBPIXELS ? SUBPIXELS : amount)
		                           : (amount < -SUBPIXELS ? -SUBPIXELS : amount);
		int32_t nx = horizontal ? body.x + delta : body.x;
		int32_t ny = horizontal ? body.y : body.y + delta;
		if (collides(grid, nx, ny)) {
			// Aproxima subpixel por subpixel até encostar.
			int32_t unit = delta > 0 ? 1 : -1;
			while (delta != 0) {
				nx = horizontal ? body.x + unit : body.x;
				ny = horizontal ? body.y : body.y + unit;
				if (collides(grid, nx, ny)) return;
				body.x = nx;
				body.y = ny;
				delta -= unit;
			}
			return;
		}
		body.x = nx;
		body.y = ny;
		amount -= delta;
	}
}

} // namespace

void step(Body& body, Input input, const CollisionGrid& grid, int32_t speed) {
	int32_t dx = input.dx > 0 ? 1 : (input.dx < 0 ? -1 : 0);
	int32_t dy = input.dy > 0 ? 1 : (input.dy < 0 ? -1 : 0);
	if (dx == 0 && dy == 0) return;

	// Direção visual: o eixo vertical vence na diagonal, como nos action RPGs clássicos,
	// a menos que o corpo já esteja virado para um dos dois eixos pressionados.
	Direction wanted = dy > 0 ? Direction::South : dy < 0 ? Direction::North : dx < 0 ? Direction::West : Direction::East;
	if (dx != 0 && dy != 0) {
		Direction horiz = dx < 0 ? Direction::West : Direction::East;
		if (body.dir == horiz) wanted = horiz;
	}
	body.dir = wanted;

	int32_t s = (dx != 0 && dy != 0) ? (speed * 181) / 256 : speed;
	moveAxis(body, dx * s, true, grid);
	moveAxis(body, dy * s, false, grid);
}

void push(Body& body, int32_t dx, int32_t dy, const CollisionGrid& grid) {
	moveAxis(body, dx, true, grid);
	moveAxis(body, dy, false, grid);
}

Rect attackRect(const Body& body) {
	const int32_t size = pxToSub(16);
	switch (body.dir) {
		case Direction::South: return {body.x - size / 2, body.y, size, size};
		case Direction::North: return {body.x - size / 2, body.y - size - pxToSub(8), size, size};
		case Direction::West: return {body.x - size - pxToSub(4), body.y - size / 2 - pxToSub(4), size, size};
		case Direction::East: default: return {body.x + pxToSub(4), body.y - size / 2 - pxToSub(4), size, size};
	}
}

} // namespace core
