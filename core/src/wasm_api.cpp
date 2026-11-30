// API C exportada para o cliente web (Emscripten). O cliente mantém uma grade de
// colisão local e usa core_step para prever o próprio movimento com o mesmo código do servidor.
#include "core/movement.h"

namespace {
core::CollisionGrid g_grid;
int32_t g_out[3];
} // namespace

extern "C" {

void core_grid_resize(int32_t w, int32_t h) { g_grid.resize(w, h); }
void core_grid_set(int32_t tx, int32_t ty, int32_t solid) { g_grid.setSolid(tx, ty, solid != 0); }

// Retorna um ponteiro para [x, y, dir] depois do passo.
int32_t* core_step(int32_t x, int32_t y, int32_t dir, int32_t dx, int32_t dy, int32_t speed) {
	core::Body body{x, y, static_cast<core::Direction>(dir)};
	core::step(body, core::Input{static_cast<int8_t>(dx), static_cast<int8_t>(dy)}, g_grid, speed);
	g_out[0] = body.x;
	g_out[1] = body.y;
	g_out[2] = static_cast<int32_t>(body.dir);
	return g_out;
}

}
