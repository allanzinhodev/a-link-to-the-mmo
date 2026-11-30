#include "scripting.h"

#include "game.h"

#include <filesystem>
#include <iostream>
#include <lua.hpp>

namespace {

Game* g_game = nullptr;
constexpr const char* CREATURE_MT = "Creature";

void pushCreature(lua_State* L, uint32_t id) {
	auto* ud = static_cast<uint32_t*>(lua_newuserdatauv(L, sizeof(uint32_t), 0));
	*ud = id;
	luaL_setmetatable(L, CREATURE_MT);
}

Creature* checkCreature(lua_State* L, int idx = 1) {
	auto* ud = static_cast<uint32_t*>(luaL_checkudata(L, idx, CREATURE_MT));
	return g_game->creature(*ud);
}

int luaId(lua_State* L) {
	Creature* c = checkCreature(L);
	lua_pushinteger(L, c ? c->id : 0);
	return 1;
}

// Posição em pixels (o Lua não precisa saber de subpixels).
int luaPosition(lua_State* L) {
	Creature* c = checkCreature(L);
	if (!c) return 0;
	lua_pushinteger(L, c->body.x / core::SUBPIXELS);
	lua_pushinteger(L, c->body.y / core::SUBPIXELS);
	return 2;
}

int luaHome(lua_State* L) {
	Creature* c = checkCreature(L);
	if (!c || c->kind != Kind::Monster) return 0;
	auto* m = static_cast<Monster*>(c);
	lua_pushinteger(L, m->homeX / core::SUBPIXELS);
	lua_pushinteger(L, m->homeY / core::SUBPIXELS);
	return 2;
}

int luaHealth(lua_State* L) {
	Creature* c = checkCreature(L);
	if (!c) return 0;
	lua_pushinteger(L, c->health);
	lua_pushinteger(L, c->maxHealth);
	return 2;
}

int luaSight(lua_State* L) {
	Creature* c = checkCreature(L);
	if (!c || c->kind != Kind::Monster) return 0;
	lua_pushinteger(L, static_cast<Monster*>(c)->type->sight);
	return 1;
}

int luaNearestPlayer(lua_State* L) {
	Creature* c = checkCreature(L);
	int range = static_cast<int>(luaL_optinteger(L, 2, 96));
	Player* p = c ? g_game->nearestPlayer(*c, range) : nullptr;
	if (!p) {
		lua_pushnil(L);
		return 1;
	}
	pushCreature(L, p->id);
	return 1;
}

// Define a intenção de movimento deste tick: dx, dy em {-1, 0, 1}.
int luaWalk(lua_State* L) {
	Creature* c = checkCreature(L);
	if (!c || c->kind != Kind::Monster) return 0;
	auto clamp = [](lua_Integer v) { return static_cast<int8_t>(v > 0 ? 1 : v < 0 ? -1 : 0); };
	static_cast<Monster*>(c)->next = {clamp(luaL_checkinteger(L, 2)), clamp(luaL_checkinteger(L, 3))};
	return 0;
}

int luaSay(lua_State* L) {
	Creature* c = checkCreature(L);
	if (c) g_game->say(*c, luaL_checkstring(L, 2));
	return 0;
}

int luaRandom(lua_State* L) {
	lua_Integer lo = luaL_checkinteger(L, 1), hi = luaL_checkinteger(L, 2);
	if (hi < lo) std::swap(lo, hi);
	std::uniform_int_distribution<lua_Integer> d(lo, hi);
	lua_pushinteger(L, d(g_game->rng()));
	return 1;
}

} // namespace

Scripting::Scripting(Game& game) {
	g_game = &game;
	L = luaL_newstate();
	// Só bibliotecas seguras: sem io/os/package para scripts não mexerem no sistema.
	luaL_requiref(L, "_G", luaopen_base, 1);
	luaL_requiref(L, LUA_MATHLIBNAME, luaopen_math, 1);
	luaL_requiref(L, LUA_STRLIBNAME, luaopen_string, 1);
	luaL_requiref(L, LUA_TABLIBNAME, luaopen_table, 1);
	lua_pop(L, 4);
	for (const char* unsafe : {"dofile", "loadfile", "load", "require"}) {
		lua_pushnil(L);
		lua_setglobal(L, unsafe);
	}

	luaL_newmetatable(L, CREATURE_MT);
	static const luaL_Reg methods[] = {
	    {"id", luaId},       {"position", luaPosition}, {"home", luaHome},
	    {"health", luaHealth}, {"sight", luaSight},     {"nearestPlayer", luaNearestPlayer},
	    {"walk", luaWalk},   {"say", luaSay},           {nullptr, nullptr},
	};
	luaL_newlib(L, methods);
	lua_setfield(L, -2, "__index");
	lua_pop(L, 1);

	lua_pushcfunction(L, luaRandom);
	lua_setglobal(L, "random");
}

Scripting::~Scripting() {
	if (L) lua_close(L);
}

bool Scripting::loadMonsterScripts(const std::string& dir) {
	namespace fs = std::filesystem;
	if (!fs::exists(dir)) return false;
	for (auto& entry : fs::directory_iterator(dir)) {
		if (entry.path().extension() != ".lua") continue;
		if (luaL_loadfile(L, entry.path().string().c_str()) != LUA_OK || lua_pcall(L, 0, 1, 0) != LUA_OK) {
			std::cerr << "[lua] " << lua_tostring(L, -1) << "\n";
			lua_pop(L, 1);
			return false;
		}
		if (!lua_istable(L, -1)) {
			std::cerr << "[lua] " << entry.path() << " precisa retornar uma tabela\n";
			lua_pop(L, 1);
			return false;
		}
		scripts[entry.path().filename().string()] = luaL_ref(L, LUA_REGISTRYINDEX);
	}
	std::cout << "[lua] " << scripts.size() << " scripts de monstro carregados\n";
	return true;
}

int Scripting::newMemory() {
	lua_newtable(L);
	return luaL_ref(L, LUA_REGISTRYINDEX);
}

void Scripting::freeMemory(int ref) { luaL_unref(L, LUA_REGISTRYINDEX, ref); }

void Scripting::onThink(Monster& monster, const std::string& script) {
	auto it = scripts.find(script);
	if (it == scripts.end()) return;
	int top = lua_gettop(L);
	lua_rawgeti(L, LUA_REGISTRYINDEX, it->second);
	lua_getfield(L, -1, "onThink");
	if (lua_isfunction(L, -1)) {
		pushCreature(L, monster.id);
		lua_rawgeti(L, LUA_REGISTRYINDEX, monster.memoryRef);
		if (lua_pcall(L, 2, 0, 0) != LUA_OK) std::cerr << "[lua] " << script << ": " << lua_tostring(L, -1) << "\n";
	}
	lua_settop(L, top);
}
