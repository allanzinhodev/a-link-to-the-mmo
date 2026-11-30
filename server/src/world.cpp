#include "world.h"

#include <boost/json.hpp>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <sstream>

namespace json = boost::json;
namespace fs = std::filesystem;

namespace {

std::optional<json::value> readJson(const fs::path& path) {
	std::ifstream in(path);
	if (!in) {
		std::cerr << "[world] não achei " << path << "\n";
		return std::nullopt;
	}
	std::stringstream ss;
	ss << in.rdbuf();
	boost::system::error_code ec;
	auto v = json::parse(ss.str(), ec);
	if (ec) {
		std::cerr << "[world] JSON inválido em " << path << ": " << ec.message() << "\n";
		return std::nullopt;
	}
	return v;
}

int toInt(const json::value& v) { return static_cast<int>(v.to_number<double>()); }

} // namespace

bool World::load(const std::string& worldDir, const std::string& itemsFile) {
	auto items = readJson(itemsFile);
	auto map = readJson(fs::path(worldDir) / "map.json");
	auto spawnsJson = readJson(fs::path(worldDir) / "spawns.json");
	auto monstersJson = readJson(fs::path(worldDir) / "monsters.json");
	if (!items || !map || !spawnsJson || !monstersJson) return false;

	for (const char* group : {"ground", "items"})
		for (auto& it : items->at(group).as_array())
			for (auto& f : it.at("flags").as_array())
				if (f.as_string() == "blocking") blocking.insert(static_cast<uint16_t>(toInt(it.at("id"))));

	auto& m = map->as_object();
	w = toInt(m.at("width"));
	h = toInt(m.at("height"));
	tiles.assign(static_cast<size_t>(w) * h, {});
	collision.resize(w, h);

	auto& rows = m.at("ground").as_array();
	for (int y = 0; y < h && y < static_cast<int>(rows.size()); ++y) {
		std::string_view row = rows[y].as_string();
		int x = 0;
		size_t start = 0;
		while (start <= row.size() && x < w) {
			size_t end = row.find(',', start);
			if (end == std::string_view::npos) end = row.size();
			tiles[y * w + x].ground = static_cast<uint16_t>(std::stoi(std::string(row.substr(start, end - start))));
			++x;
			start = end + 1;
		}
	}
	for (auto& entry : m.at("items").as_array()) {
		auto& a = entry.as_array();
		int x = toInt(a[0]), y = toInt(a[1]);
		if (x < 0 || y < 0 || x >= w || y >= h) continue;
		for (size_t i = 2; i < a.size(); ++i) tiles[y * w + x].items.push_back(static_cast<uint16_t>(toInt(a[i])));
	}
	for (int y = 0; y < h; ++y)
		for (int x = 0; x < w; ++x) {
			const Tile& t = tiles[y * w + x];
			bool solid = blocking.contains(t.ground);
			for (auto id : t.items) solid = solid || blocking.contains(id);
			collision.setSolid(x, y, solid);
		}

	auto& sp = m.at("spawnPoint").as_object();
	spawnSubX = toInt(sp.at("x")) * core::TILE_SUB + core::TILE_SUB / 2;
	spawnSubY = toInt(sp.at("y")) * core::TILE_SUB + core::TILE_SUB / 2;

	for (auto& [key, v] : monstersJson->at("monsters").as_object()) {
		MonsterType t;
		t.id = key;
		t.name = v.at("name").as_string();
		t.script = v.at("script").as_string();
		t.look = static_cast<uint16_t>(toInt(v.at("look")));
		t.health = toInt(v.at("health"));
		t.speed = toInt(v.at("speed"));
		t.damage = toInt(v.at("damage"));
		t.sight = toInt(v.at("sight"));
		monsters[t.id] = t;
	}
	for (auto& v : spawnsJson->at("spawns").as_array()) {
		SpawnArea s;
		s.monster = v.at("monster").as_string();
		s.x = toInt(v.at("x"));
		s.y = toInt(v.at("y"));
		s.radius = toInt(v.at("radius"));
		s.count = toInt(v.at("count"));
		s.respawnSeconds = toInt(v.at("respawnSeconds"));
		if (!monsters.contains(s.monster)) {
			std::cerr << "[world] spawn com monstro desconhecido: " << s.monster << "\n";
			continue;
		}
		spawnAreas.push_back(s);
	}
	std::cout << "[world] mapa " << w << "x" << h << ", " << spawnAreas.size() << " áreas de spawn, "
	          << monsters.size() << " tipos de monstro\n";
	return true;
}

void World::writeChunk(int cx, int cy, MessageWriter& out) const {
	out.add<uint16_t>(static_cast<uint16_t>(cx)).add<uint16_t>(static_cast<uint16_t>(cy));
	uint8_t bits = 0;
	std::vector<uint8_t> solid;
	solid.reserve(core::CHUNK_TILES * core::CHUNK_TILES / 8);
	int n = 0;
	for (int ty = 0; ty < core::CHUNK_TILES; ++ty)
		for (int tx = 0; tx < core::CHUNK_TILES; ++tx) {
			int x = cx * core::CHUNK_TILES + tx, y = cy * core::CHUNK_TILES + ty;
			bool inside = x < w && y < h;
			const Tile* t = inside ? &tiles[y * w + x] : nullptr;
			out.add<uint16_t>(t ? t->ground : 0);
			uint8_t count = t ? static_cast<uint8_t>(std::min<size_t>(t->items.size(), 8)) : 0;
			out.add<uint8_t>(count);
			for (uint8_t i = 0; i < count; ++i) out.add<uint16_t>(t->items[i]);
			if (collision.isSolid(x, y)) bits |= static_cast<uint8_t>(1u << (n % 8));
			if (++n % 8 == 0) {
				solid.push_back(bits);
				bits = 0;
			}
		}
	for (uint8_t b : solid) out.add<uint8_t>(b);
}
