#pragma once
#include <string>
#include <unordered_map>

struct lua_State;
class Game;
struct Monster;

// Comportamento em Lua (como o forgottenserver). Cada script de monstro retorna uma tabela
// com onThink(monster, memory), chamada a cada tick para cada monstro vivo.
class Scripting {
public:
	explicit Scripting(Game& game);
	~Scripting();

	bool loadMonsterScripts(const std::string& dir);
	int newMemory();            // cria uma tabela de memória e devolve a referência
	void freeMemory(int ref);
	void onThink(Monster& monster, const std::string& script);

private:
	lua_State* L = nullptr;
	std::unordered_map<std::string, int> scripts; // nome do arquivo -> referência da tabela
};
