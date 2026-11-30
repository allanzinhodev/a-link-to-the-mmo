#include "game.h"

#include "scripting.h"

#include <algorithm>
#include <iostream>

using namespace core;
using namespace core::protocol;
using Clock = std::chrono::steady_clock;

namespace {

constexpr int SWORD_DAMAGE = 10;
constexpr int ATTACK_TICKS = 6;
constexpr int RESPAWN_TICKS = TICK_RATE * 2;
constexpr int VIEW_W = pxToSub(TILE_PX * 14); // meia largura visível + folga
constexpr int VIEW_H = pxToSub(TILE_PX * 12);
constexpr size_t MAX_QUEUED_INPUTS = 6;

uint32_t chunkKey(int cx, int cy) { return static_cast<uint32_t>(cy) * 65536u + static_cast<uint32_t>(cx); }

int sign(int v) { return v > 0 ? 1 : v < 0 ? -1 : 0; }

} // namespace

Game::Game(const Config& config, World& world, Database& db)
    : config(config), world(world), db(db), scripting(std::make_unique<Scripting>(*this)) {}

Game::~Game() = default;

bool Game::init() {
	if (!scripting->loadMonsterScripts(config.scriptsDir + "/monsters")) return false;
	spawnStates.resize(world.spawns().size());
	// Povoa todas as áreas logo no início.
	for (size_t i = 0; i < world.spawns().size(); ++i)
		for (int n = 0; n < world.spawns()[i].count; ++n) spawnStates[i].respawnAt.push_back(0);
	spawnMonsters();
	return true;
}

Creature* Game::creature(uint32_t id) {
	if (auto it = players.find(id); it != players.end()) return it->second.get();
	if (auto it = monsters.find(id); it != monsters.end()) return it->second.get();
	return nullptr;
}

Player* Game::nearestPlayer(const Creature& from, int rangePx) {
	Player* best = nullptr;
	int64_t bestDist = static_cast<int64_t>(pxToSub(rangePx)) * pxToSub(rangePx);
	for (auto& [id, p] : players) {
		if (!p->alive()) continue;
		int64_t dx = p->body.x - from.body.x, dy = p->body.y - from.body.y;
		int64_t d = dx * dx + dy * dy;
		if (d <= bestDist) {
			bestDist = d;
			best = p.get();
		}
	}
	return best;
}

bool Game::canSee(const Creature& viewer, const Creature& other) const {
	return std::abs(viewer.body.x - other.body.x) <= VIEW_W && std::abs(viewer.body.y - other.body.y) <= VIEW_H;
}

void Game::say(Creature& c, const std::string& text) {
	MessageWriter w(static_cast<uint8_t>(ServerOp::Chat));
	w.add<uint32_t>(c.id).addString(c.name).addString(text.substr(0, MAX_CHAT_LENGTH));
	broadcastNear(c, std::move(w.bytes()));
}

void Game::broadcastNear(const Creature& c, std::vector<uint8_t> bytes) {
	for (auto& [id, p] : players)
		if (p->id == c.id || p->known.contains(c.id)) p->client->send(bytes);
}

std::vector<uint8_t> Game::entityAdd(const Creature& c) const {
	MessageWriter w(static_cast<uint8_t>(ServerOp::EntityAdd));
	w.add<uint32_t>(c.id)
	    .add<uint8_t>(static_cast<uint8_t>(c.kind))
	    .addString(c.name)
	    .add<uint16_t>(c.look)
	    .add<int32_t>(c.body.x)
	    .add<int32_t>(c.body.y)
	    .add<uint8_t>(static_cast<uint8_t>(c.body.dir))
	    .add<uint16_t>(static_cast<uint16_t>(c.health))
	    .add<uint16_t>(static_cast<uint16_t>(c.maxHealth));
	return std::move(w.bytes());
}

// ---------- Entrada e saída de jogadores ----------

uint32_t Game::join(uint32_t accountId, uint32_t characterId, std::shared_ptr<Client> client) {
	if (charactersOnline.contains(characterId)) {
		client->kick("Este personagem já está online.");
		return 0;
	}
	auto res = db.query("SELECT name, look, pos_x, pos_y, health, max_health FROM characters WHERE id = ? AND account_id = ?",
	                    {int64_t{characterId}, int64_t{accountId}});
	if (!res.ok || res.rows.empty()) {
		client->kick("Personagem não encontrado.");
		return 0;
	}
	auto& row = res.rows[0];
	auto p = std::make_unique<Player>();
	p->id = nextId++;
	p->kind = Kind::Player;
	p->client = std::move(client);
	p->accountId = accountId;
	p->characterId = characterId;
	p->name = *row[0];
	p->look = static_cast<uint16_t>(std::stoi(*row[1]));
	p->body.x = std::stoi(*row[2]);
	p->body.y = std::stoi(*row[3]);
	p->maxHealth = std::max(1, std::stoi(*row[5]));
	p->health = std::clamp(std::stoi(*row[4]), 1, p->maxHealth);
	if ((p->body.x == 0 && p->body.y == 0) || collides(world.grid(), p->body.x, p->body.y)) {
		p->body.x = world.spawnX();
		p->body.y = world.spawnY();
	}

	MessageWriter w(static_cast<uint8_t>(ServerOp::Welcome));
	w.add<uint32_t>(p->id)
	    .add<uint16_t>(static_cast<uint16_t>(world.width()))
	    .add<uint16_t>(static_cast<uint16_t>(world.height()))
	    .add<uint16_t>(static_cast<uint16_t>(p->speed));
	p->client->send(std::move(w.bytes()));
	p->client->send(entityAdd(*p));

	uint32_t id = p->id;
	charactersOnline.insert(characterId);
	std::cout << "[game] " << p->name << " entrou (" << players.size() + 1 << " online)\n";
	players[id] = std::move(p);
	sendView(*players[id]);
	return id;
}

void Game::leave(uint32_t playerId) {
	auto it = players.find(playerId);
	if (it == players.end()) return;
	Player& p = *it->second;
	savePlayer(p);
	charactersOnline.erase(p.characterId);
	std::cout << "[game] " << p.name << " saiu\n";
	MessageWriter w(static_cast<uint8_t>(ServerOp::EntityRemove));
	w.add<uint32_t>(p.id);
	auto bytes = w.bytes();
	for (auto& [id, other] : players)
		if (other->known.erase(p.id)) other->client->send(bytes);
	players.erase(it);
}

void Game::savePlayer(const Player& p) {
	int32_t x = p.alive() ? p.body.x : world.spawnX();
	int32_t y = p.alive() ? p.body.y : world.spawnY();
	db.query("UPDATE characters SET look = ?, pos_x = ?, pos_y = ?, health = ? WHERE id = ?",
	         {int64_t{p.look}, int64_t{x}, int64_t{y}, int64_t{std::max(1, p.health)}, int64_t{p.characterId}});
}

void Game::saveAll() {
	for (auto& [id, p] : players) savePlayer(*p);
}

// ---------- Mensagens do cliente ----------

void Game::onMessage(uint32_t playerId, MessageReader& msg) {
	auto it = players.find(playerId);
	if (it == players.end()) return;
	Player& p = *it->second;
	auto op = static_cast<ClientOp>(msg.get<uint8_t>());

	switch (op) {
		case ClientOp::Ping: {
			uint32_t t = msg.get<uint32_t>();
			MessageWriter w(static_cast<uint8_t>(ServerOp::Pong));
			w.add<uint32_t>(t);
			if (msg.ok()) p.client->send(std::move(w.bytes()));
			break;
		}
		case ClientOp::Input: {
			PendingInput in{};
			in.seq = msg.get<uint32_t>();
			in.input.dx = static_cast<int8_t>(std::clamp<int>(msg.get<int8_t>(), -1, 1));
			in.input.dy = static_cast<int8_t>(std::clamp<int>(msg.get<int8_t>(), -1, 1));
			in.buttons = msg.get<uint8_t>();
			if (!msg.ok() || in.seq <= p.lastInputSeq) break;
			if (!p.inputs.empty() && in.seq <= p.inputs.back().seq) break;
			p.inputs.push_back(in);
			// Fila longa demais = cliente adiantado ou trapaceando: descarta o excesso
			// (o servidor nunca anda mais de um input por tick).
			while (p.inputs.size() > MAX_QUEUED_INPUTS) p.inputs.pop_front();
			break;
		}
		case ClientOp::SetOutfit: {
			uint16_t look = msg.get<uint16_t>();
			if (!msg.ok()) break;
			if (std::find(config.startingOutfits.begin(), config.startingOutfits.end(), look) == config.startingOutfits.end()) break;
			p.look = look;
			MessageWriter w(static_cast<uint8_t>(ServerOp::OutfitChanged));
			w.add<uint32_t>(p.id).add<uint16_t>(look);
			broadcastNear(p, std::move(w.bytes()));
			break;
		}
		case ClientOp::Chat: {
			std::string text = msg.getString(MAX_CHAT_LENGTH);
			if (!msg.ok() || text.empty()) break;
			auto now = Clock::now();
			if (now - p.lastChat < std::chrono::milliseconds(config.chatCooldown)) break;
			p.lastChat = now;
			for (char& c : text)
				if (static_cast<unsigned char>(c) < 32) c = ' ';
			say(p, text);
			break;
		}
		default:
			p.client->kick("Pacote inválido.");
			break;
	}
}

// ---------- Simulação ----------

void Game::hit(Creature& attacker, Creature& target, int damage, int knockPx) {
	if (!target.alive() || target.invulnerableTicks > 0) return;
	target.health = std::max(0, target.health - damage);
	target.invulnerableTicks = target.kind == Kind::Player ? 20 : 6;
	int dx = target.body.x - attacker.body.x, dy = target.body.y - attacker.body.y;
	if (dx == 0 && dy == 0) dy = 1;
	// Knockback na direção dominante.
	if (std::abs(dx) >= std::abs(dy)) dy = 0; else dx = 0;
	target.knockX = sign(dx) * pxToSub(knockPx);
	target.knockY = sign(dy) * pxToSub(knockPx);
	target.knockTicks = 4;
	target.state = State::Hurt;
	target.stateTicks = 4;

	MessageWriter w(static_cast<uint8_t>(ServerOp::Damage));
	w.add<uint32_t>(target.id).add<uint32_t>(attacker.id).add<uint16_t>(static_cast<uint16_t>(damage));
	broadcastNear(target, std::move(w.bytes()));

	if (target.health > 0) return;
	if (target.kind == Kind::Monster) {
		killMonster(static_cast<Monster&>(target));
	} else {
		auto& p = static_cast<Player&>(target);
		p.state = State::Dead;
		p.deadTicks = RESPAWN_TICKS;
		p.knockTicks = 0;
	}
}

void Game::killMonster(Monster& m) {
	m.state = State::Dead;
	if (m.spawnIndex >= 0) {
		auto& s = spawnStates[m.spawnIndex];
		s.alive--;
		s.respawnAt.push_back(tickCount + world.spawns()[m.spawnIndex].respawnSeconds * TICK_RATE);
	}
}

void Game::processPlayer(Player& p) {
	if (p.invulnerableTicks > 0) p.invulnerableTicks--;

	if (p.state == State::Dead) {
		p.inputs.clear();
		if (--p.deadTicks <= 0) {
			p.body.x = world.spawnX();
			p.body.y = world.spawnY();
			p.body.dir = Direction::South;
			p.health = p.maxHealth;
			p.state = State::Idle;
			p.invulnerableTicks = TICK_RATE * 2;
		}
		return;
	}

	PendingInput in{};
	bool hasInput = !p.inputs.empty();
	if (hasInput) {
		in = p.inputs.front();
		p.inputs.pop_front();
		p.lastInputSeq = in.seq;
	}

	if (p.stateTicks > 0 && --p.stateTicks == 0) p.state = State::Idle;

	if (p.knockTicks > 0) {
		push(p.body, p.knockX, p.knockY, world.grid());
		p.knockTicks--;
	} else if (hasInput && p.state != State::Attack) {
		step(p.body, in.input, world.grid(), p.speed);
		if (p.state != State::Hurt) p.state = (in.input.dx || in.input.dy) ? State::Walk : State::Idle;
	}

	if (hasInput && (in.buttons & BUTTON_ATTACK) && p.state != State::Attack) {
		auto now = Clock::now();
		if (now - p.lastAttack >= std::chrono::milliseconds(config.timeBetweenAttacks)) {
			p.lastAttack = now;
			p.state = State::Attack;
			p.stateTicks = ATTACK_TICKS;
			Rect area = attackRect(p.body);
			for (auto& [id, m] : monsters)
				if (m->alive() && area.overlaps(m->hurtRect())) hit(p, *m, SWORD_DAMAGE, 6);
		}
	}
}

void Game::processMonster(Monster& m) {
	if (!m.alive()) return;
	if (m.invulnerableTicks > 0) m.invulnerableTicks--;
	if (m.stateTicks > 0 && --m.stateTicks == 0) m.state = State::Idle;

	if (m.knockTicks > 0) {
		push(m.body, m.knockX, m.knockY, world.grid());
		m.knockTicks--;
		return;
	}

	m.next = {};
	scripting->onThink(m, m.type->script);
	step(m.body, m.next, world.grid(), m.speed);
	if (m.state != State::Hurt) m.state = (m.next.dx || m.next.dy) ? State::Walk : State::Idle;

	// Dano por contato.
	Rect body = m.hurtRect();
	for (auto& [id, p] : players)
		if (p->alive() && body.overlaps(p->hurtRect())) hit(m, *p, m.type->damage, 5);
}

void Game::spawnMonsters() {
	for (size_t i = 0; i < spawnStates.size(); ++i) {
		auto& s = spawnStates[i];
		const SpawnArea& area = world.spawns()[i];
		while (!s.respawnAt.empty() && s.respawnAt.front() <= tickCount) {
			// Procura um tile livre dentro do raio.
			std::uniform_int_distribution<int> d(-area.radius, area.radius);
			bool placed = false;
			for (int attempt = 0; attempt < 20 && !placed; ++attempt) {
				int32_t x = (area.x + d(random)) * TILE_SUB + TILE_SUB / 2;
				int32_t y = (area.y + d(random)) * TILE_SUB + TILE_SUB / 2;
				if (collides(world.grid(), x, y)) continue;
				// Não nasce na cara de um jogador.
				bool nearPlayer = false;
				for (auto& [pid, p] : players)
					if (std::abs(p->body.x - x) < pxToSub(48) && std::abs(p->body.y - y) < pxToSub(48)) nearPlayer = true;
				if (nearPlayer) continue;

				auto m = std::make_unique<Monster>();
				const MonsterType& t = world.monsterTypes().at(area.monster);
				m->id = nextId++;
				m->kind = Kind::Monster;
				m->type = &t;
				m->name = t.name;
				m->look = t.look;
				m->health = m->maxHealth = t.health;
				m->speed = t.speed;
				m->body = {x, y, Direction::South};
				m->homeX = x;
				m->homeY = y;
				m->spawnIndex = static_cast<int>(i);
				m->memoryRef = scripting->newMemory();
				monsters[m->id] = std::move(m);
				placed = true;
			}
			if (!placed) break; // tenta de novo no próximo tick
			s.respawnAt.pop_front();
			s.alive++;
		}
	}
}

void Game::sendView(Player& p) {
	// Chunks em volta (3x3).
	int pcx = subToTile(p.body.x) / CHUNK_TILES, pcy = subToTile(p.body.y) / CHUNK_TILES;
	for (int cy = pcy - 1; cy <= pcy + 1; ++cy)
		for (int cx = pcx - 1; cx <= pcx + 1; ++cx) {
			if (cx < 0 || cy < 0 || cx * CHUNK_TILES >= world.width() || cy * CHUNK_TILES >= world.height()) continue;
			if (!p.sentChunks.insert(chunkKey(cx, cy)).second) continue;
			MessageWriter w(static_cast<uint8_t>(ServerOp::Chunk));
			world.writeChunk(cx, cy, w);
			p.client->send(std::move(w.bytes()));
		}

	// Criaturas que entram e saem da visão.
	std::vector<const Creature*> visible;
	auto consider = [&](const Creature& c) {
		if (c.id == p.id) return;
		bool see = canSee(p, c) && (c.kind == Kind::Player || c.alive());
		bool knows = p.known.contains(c.id);
		if (see && !knows) {
			p.known.insert(c.id);
			p.client->send(entityAdd(c));
		}
		if (see) visible.push_back(&c);
	};
	for (auto& [id, o] : players) consider(*o);
	for (auto& [id, m] : monsters) consider(*m);

	for (auto it = p.known.begin(); it != p.known.end();) {
		const Creature* c = creature(*it);
		bool stillVisible = c && std::find(visible.begin(), visible.end(), c) != visible.end();
		if (!stillVisible) {
			MessageWriter w(static_cast<uint8_t>(ServerOp::EntityRemove));
			w.add<uint32_t>(*it);
			p.client->send(std::move(w.bytes()));
			it = p.known.erase(it);
		} else {
			++it;
		}
	}

	// Snapshot com a própria posição + criaturas visíveis.
	MessageWriter w(static_cast<uint8_t>(ServerOp::Snapshot));
	w.add<uint32_t>(tickCount).add<uint32_t>(p.lastInputSeq).add<uint16_t>(static_cast<uint16_t>(visible.size() + 1));
	auto write = [&](const Creature& c) {
		w.add<uint32_t>(c.id)
		    .add<int32_t>(c.body.x)
		    .add<int32_t>(c.body.y)
		    .add<uint8_t>(static_cast<uint8_t>(c.body.dir))
		    .add<uint8_t>(static_cast<uint8_t>(c.state))
		    .add<uint16_t>(static_cast<uint16_t>(c.health));
	};
	write(p);
	for (const Creature* c : visible) write(*c);
	p.client->send(std::move(w.bytes()));
}

void Game::tick() {
	++tickCount;
	for (auto& [id, p] : players) processPlayer(*p);
	for (auto& [id, m] : monsters) processMonster(*m);

	// Remove monstros mortos (os clientes recebem EntityRemove no sendView).
	for (auto it = monsters.begin(); it != monsters.end();) {
		if (!it->second->alive()) {
			scripting->freeMemory(it->second->memoryRef);
			it = monsters.erase(it);
		} else {
			++it;
		}
	}
	spawnMonsters();
	for (auto& [id, p] : players) sendView(*p);

	if (config.saveInterval > 0 && tickCount % (config.saveInterval * TICK_RATE) == 0) saveAll();
}
