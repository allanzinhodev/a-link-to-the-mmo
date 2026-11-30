#pragma once
#include "core/fixed.h"
#include "core/grid.h"

namespace core {

enum class Direction : uint8_t { South = 0, West = 1, North = 2, East = 3 };

struct Input {
	int8_t dx = 0; // -1, 0, 1
	int8_t dy = 0; // -1, 0, 1
};

// Corpo físico: (x, y) é o centro dos pés, em subpixels.
struct Body {
	int32_t x = 0;
	int32_t y = 0;
	Direction dir = Direction::South;
};

// Caixa de colisão dos pés (10×8 px), centrada em (x, y).
constexpr int32_t FOOT_W = pxToSub(10);
constexpr int32_t FOOT_H = pxToSub(8);

inline Rect footRect(int32_t x, int32_t y) { return {x - FOOT_W / 2, y - FOOT_H / 2, FOOT_W, FOOT_H}; }

bool collides(const CollisionGrid& grid, int32_t x, int32_t y);

// Velocidade padrão: 4,5 px por tick (90 px/s).
constexpr int32_t DEFAULT_SPEED = 72;

// Avança um tick. Diagonal é normalizada (≈ 1/√2). Cada eixo é resolvido
// separadamente, então o corpo desliza ao encostar numa parede.
void step(Body& body, Input input, const CollisionGrid& grid, int32_t speed = DEFAULT_SPEED);

// Empurrão (knockback) com a mesma regra de colisão.
void push(Body& body, int32_t dx, int32_t dy, const CollisionGrid& grid);

// Hitbox do golpe de espada, na frente do corpo (16×16 px).
Rect attackRect(const Body& body);

} // namespace core
