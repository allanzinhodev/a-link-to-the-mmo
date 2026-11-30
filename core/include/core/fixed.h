#pragma once
#include <cstdint>

// Posições usam ponto fixo: 1 pixel = 16 subpixels. Assim o cálculo é idêntico
// no servidor (nativo) e no cliente (WebAssembly), sem diferenças de float.
namespace core {

constexpr int32_t SUBPIXELS = 16;
constexpr int32_t TILE_PX = 16;
constexpr int32_t TILE_SUB = TILE_PX * SUBPIXELS;
constexpr int32_t CHUNK_TILES = 32;
constexpr int32_t TICK_RATE = 20;   // ticks por segundo no servidor
constexpr int32_t TICK_MS = 1000 / TICK_RATE;

constexpr int32_t pxToSub(int32_t px) { return px * SUBPIXELS; }
constexpr int32_t subToTile(int32_t sub) { return sub >= 0 ? sub / TILE_SUB : (sub - TILE_SUB + 1) / TILE_SUB; }

struct Rect {
	int32_t x, y, w, h; // subpixels
	bool overlaps(const Rect& o) const {
		return x < o.x + o.w && o.x < x + w && y < o.y + o.h && o.y < y + h;
	}
};

} // namespace core
