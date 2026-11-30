#pragma once
#include <cstdint>
#include <vector>

namespace core {

// Grade de colisão por tile. O servidor monta a partir do mapa e das flags dos itens.
// O cliente monta a partir dos chunks recebidos (tiles desconhecidos são sólidos).
class CollisionGrid {
public:
	CollisionGrid() = default;
	CollisionGrid(int32_t width, int32_t height) { resize(width, height); }

	void resize(int32_t width, int32_t height) {
		w = width;
		h = height;
		cells.assign(static_cast<size_t>(w) * h, 0);
	}

	int32_t width() const { return w; }
	int32_t height() const { return h; }

	void setSolid(int32_t tx, int32_t ty, bool solid) {
		if (inside(tx, ty)) cells[index(tx, ty)] = solid ? 1 : 0;
	}

	bool isSolid(int32_t tx, int32_t ty) const {
		if (!inside(tx, ty)) return true;
		return cells[index(tx, ty)] != 0;
	}

private:
	bool inside(int32_t tx, int32_t ty) const { return tx >= 0 && ty >= 0 && tx < w && ty < h; }
	size_t index(int32_t tx, int32_t ty) const { return static_cast<size_t>(ty) * w + tx; }

	int32_t w = 0, h = 0;
	std::vector<uint8_t> cells;
};

} // namespace core
