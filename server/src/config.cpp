#include "config.h"

#include <filesystem>
#include <iostream>
#include <lua.hpp>

namespace {

void readString(lua_State* L, const char* key, std::string& out) {
	lua_getglobal(L, key);
	if (lua_isstring(L, -1)) out = lua_tostring(L, -1);
	lua_pop(L, 1);
}

void readInt(lua_State* L, const char* key, int& out) {
	lua_getglobal(L, key);
	if (lua_isnumber(L, -1)) out = static_cast<int>(lua_tointeger(L, -1));
	lua_pop(L, 1);
}

void readBool(lua_State* L, const char* key, bool& out) {
	lua_getglobal(L, key);
	if (lua_isboolean(L, -1)) out = lua_toboolean(L, -1);
	lua_pop(L, 1);
}

} // namespace

bool Config::load(const std::string& baseDir) {
	lua_State* L = luaL_newstate();
	luaL_openlibs(L); // config.lua é confiável: permite os.getenv para Docker
	for (const char* name : {"config.lua", "config.local.lua"}) {
		auto path = std::filesystem::path(baseDir) / name;
		if (!std::filesystem::exists(path)) continue;
		if (luaL_dofile(L, path.string().c_str()) != LUA_OK) {
			std::cerr << "[config] erro em " << path << ": " << lua_tostring(L, -1) << "\n";
			lua_close(L);
			return false;
		}
	}
	readString(L, "bindAddress", bindAddress);
	readInt(L, "port", port);
	readBool(L, "trustProxy", trustProxy);
	readInt(L, "maxPacketsPerSecond", maxPacketsPerSecond);
	readInt(L, "maxConnectionsPerIp", maxConnectionsPerIp);
	readInt(L, "loginAttemptsPerMinute", loginAttemptsPerMinute);
	readInt(L, "timeBetweenAttacks", timeBetweenAttacks);
	readInt(L, "chatCooldown", chatCooldown);
	readInt(L, "gameTokenTtl", gameTokenTtl);
	readInt(L, "sessionTtl", sessionTtl);
	readBool(L, "allowRegistration", allowRegistration);
	readString(L, "mysqlHost", mysqlHost);
	readString(L, "mysqlUser", mysqlUser);
	readString(L, "mysqlPass", mysqlPass);
	readString(L, "mysqlDatabase", mysqlDatabase);
	readInt(L, "mysqlPort", mysqlPort);
	readString(L, "worldDir", worldDir);
	readString(L, "itemsFile", itemsFile);
	readString(L, "scriptsDir", scriptsDir);
	readInt(L, "saveInterval", saveInterval);
	readInt(L, "maxCharactersPerAccount", maxCharactersPerAccount);

	lua_getglobal(L, "startingOutfits");
	if (lua_istable(L, -1)) {
		startingOutfits.clear();
		lua_Integer n = luaL_len(L, -1);
		for (lua_Integer i = 1; i <= n; ++i) {
			lua_rawgeti(L, -1, i);
			startingOutfits.push_back(static_cast<int>(lua_tointeger(L, -1)));
			lua_pop(L, 1);
		}
	}
	lua_pop(L, 1);
	lua_close(L);
	return true;
}
