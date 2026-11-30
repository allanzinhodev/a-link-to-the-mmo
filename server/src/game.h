#pragma once
#include "config.h"
#include "core/movement.h"
#include "core/protocol.h"
#include "database.h"
#include "networkmessage.h"
#include "world.h"

#include <chrono>
#include <deque>
#include <memory>
#include <random>
#include <unordered_map>
#include <unordered_set>

class Scripting;

// Canal de saída de um jogador (implementado pela sessão WebSocket).
class Client {
public:
	virtual ~Client() = default;
	virtual void send(std::vector<uint8_t> bytes) = 0;
	virtual void kick(const std::string& reason) = 0;
};

using Kind = core::protocol::EntityKind;
using State = core::protocol::EntityState;

struct Creature {
	uint32_t id = 0;
	Kind kind = Kind::Monster;
	std::string name;
	uint16_t look = 0;
	core::Body body;
	int health = 1, maxHealth = 1;
	int speed = core::DEFAULT_SPEED;
	State state = State::Idle;
	int stateTicks = 0;
	int invulnerableTicks = 0;
	int knockX = 0, knockY = 0, knockTicks = 0;

	bool alive() const { return state != State::Dead; }
	// Caixa do corpo para receber golpes (14x16 px acima dos pés).
	core::Rect hurtRect() const {
		return {body.x - core::pxToSub(7), body.y - core::pxToSub(14), core::pxToSub(14), core::pxToSub(18)};
	}
};

struct PendingInput {
	uint32_t seq;
	core::Input input;
	uint8_t buttons;
};

struct Player : Creature {
	std::shared_ptr<Client> client;
	uint32_t accountId = 0, characterId = 0;
	std::deque<PendingInput> inputs;
	uint32_t lastInputSeq = 0;
	std::unordered_set<uint32_t> sentChunks; // chave cy * 65536 + cx
	std::unordered_set<uint32_t> known;      // criaturas que o cliente conhece
	std::chrono::steady_clock::time_point lastAttack{}, lastChat{};
	int deadTicks = 0;
};

struct Monster : Creature {
	const MonsterType* type = nullptr;
	int spawnIndex = -1;
	int32_t homeX = 0, homeY = 0;
	core::Input next{};
	int memoryRef = 0; // tabela Lua de memória do monstro
};

class Game {
public:
	Game(const Config& config, World& world, Database& db);
	~Game();

	bool init();
	void tick();
	void saveAll();

	// Chamado pela rede depois de validar o token de jogo. Retorna o id do jogador ou 0.
	uint32_t join(uint32_t accountId, uint32_t characterId, std::shared_ptr<Client> client);
	void leave(uint32_t playerId);
	void onMessage(uint32_t playerId, MessageReader& msg);

	size_t onlineCount() const { return players.size(); }

	// Usados pela API Lua.
	Creature* creature(uint32_t id);
	Player* nearestPlayer(const Creature& from, int rangePx);
	void say(Creature& c, const std::string& text);
	std::mt19937& rng() { return random; }

private:
	void processPlayer(Player& p);
	void processMonster(Monster& m);
	void spawnMonsters();
	void hit(Creature& attacker, Creature& target, int damage, int knockPx);
	void killMonster(Monster& m);
	void sendView(Player& p);
	void broadcastNear(const Creature& c, std::vector<uint8_t> bytes);
	std::vector<uint8_t> entityAdd(const Creature& c) const;
	void savePlayer(const Player& p);
	bool canSee(const Creature& viewer, const Creature& other) const;

	const Config& config;
	World& world;
	Database& db;
	std::unique_ptr<Scripting> scripting;
	std::mt19937 random{std::random_device{}()};

	uint32_t tickCount = 0;
	uint32_t nextId = 1;
	std::unordered_map<uint32_t, std::unique_ptr<Player>> players;
	std::unordered_map<uint32_t, std::unique_ptr<Monster>> monsters;
	std::unordered_set<uint32_t> charactersOnline;

	struct SpawnState {
		int alive = 0;
		std::deque<uint32_t> respawnAt; // tick em que cada monstro morto volta
	};
	std::vector<SpawnState> spawnStates;
};
