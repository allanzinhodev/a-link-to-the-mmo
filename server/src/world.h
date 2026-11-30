#pragma once
#include "core/fixed.h"
#include "core/grid.h"
#include "networkmessage.h"

#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>

struct Tile {
	uint16_t ground = 0;
	std::vector<uint16_t> items;
};

struct MonsterType {
	std::string id, name, script;
	uint16_t look = 0;
	int health = 10, speed = 32, damage = 5, sight = 96;
};

struct SpawnArea {
	std::string monster;
	int x = 0, y = 0, radius = 5, count = 1, respawnSeconds = 30; // em tiles
};

// Mapa de um andar só, carregado de world/map.json, com colisão derivada das flags dos itens.
class World {
public:
	bool load(const std::string& worldDir, const std::string& itemsFile);

	int width() const { return w; }
	int height() const { return h; }
	const core::CollisionGrid& grid() const { return collision; }
	int32_t spawnX() const { return spawnSubX; }
	int32_t spawnY() const { return spawnSubY; }
	const std::vector<SpawnArea>& spawns() const { return spawnAreas; }
	const std::unordered_map<std::string, MonsterType>& monsterTypes() const { return monsters; }

	// Serializa um chunk de 32x32 tiles no formato do opcode Chunk.
	void writeChunk(int cx, int cy, MessageWriter& out) const;

private:
	int w = 0, h = 0;
	int32_t spawnSubX = 0, spawnSubY = 0;
	std::vector<Tile> tiles;
	std::unordered_set<uint16_t> blocking;
	core::CollisionGrid collision;
	std::vector<SpawnArea> spawnAreas;
	std::unordered_map<std::string, MonsterType> monsters;
};
