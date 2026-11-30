#include "core/movement.h"
#include <cstdio>
#include <cstdlib>

#define CHECK(cond) do { if (!(cond)) { std::fprintf(stderr, "FALHOU %s:%d: %s\n", __FILE__, __LINE__, #cond); std::exit(1); } } while (0)

using namespace core;

int main() {
	CollisionGrid grid(10, 10);
	Body b{pxToSub(40), pxToSub(40), Direction::South};

	// Anda para a direita na velocidade padrão.
	step(b, {1, 0}, grid);
	CHECK(b.x == pxToSub(40) + DEFAULT_SPEED);
	CHECK(b.dir == Direction::East);

	// Diagonal é normalizada.
	Body d{pxToSub(40), pxToSub(40), Direction::South};
	step(d, {1, 1}, grid);
	CHECK(d.x - pxToSub(40) == DEFAULT_SPEED * 181 / 256);
	CHECK(d.dir == Direction::South);

	// Parede em x = tile 4 (64 px). O corpo para encostado.
	for (int y = 0; y < 10; ++y) grid.setSolid(4, y, true);
	Body w{pxToSub(50), pxToSub(40), Direction::East};
	for (int i = 0; i < 20; ++i) step(w, {1, 0}, grid);
	CHECK(w.x + FOOT_W / 2 == pxToSub(64));
	CHECK(!collides(grid, w.x, w.y));

	// Desliza ao longo da parede na diagonal.
	int32_t y0 = w.y;
	step(w, {1, 1}, grid);
	CHECK(w.y > y0);

	// Borda do mapa é sólida.
	Body e{pxToSub(8), pxToSub(8), Direction::West};
	for (int i = 0; i < 10; ++i) step(e, {-1, -1}, grid);
	CHECK(e.x - FOOT_W / 2 == 0);
	CHECK(e.y - FOOT_H / 2 == 0);

	// Hitbox de ataque fica na frente.
	Body a{pxToSub(40), pxToSub(40), Direction::East};
	Rect r = attackRect(a);
	CHECK(r.x > a.x);
	a.dir = Direction::North;
	r = attackRect(a);
	CHECK(r.y + r.h < a.y);

	std::puts("core: todos os testes passaram");
	return 0;
}
