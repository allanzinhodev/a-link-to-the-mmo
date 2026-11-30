#pragma once
#include <chrono>
#include <cstdint>
#include <mutex>
#include <optional>
#include <string>
#include <unordered_map>

// Senhas em Argon2id (libsodium) e tokens aleatórios. Thread-safe: o login roda
// num pool de threads para o hash não travar o loop do jogo.
namespace auth {

bool init();
std::string hashPassword(const std::string& password);
bool verifyPassword(const std::string& hash, const std::string& password);
std::string randomToken(); // 32 bytes em hex

bool validAccountName(const std::string& name);
bool validCharacterName(const std::string& name);

struct GameTicket {
	uint32_t accountId;
	uint32_t characterId;
};

class Sessions {
public:
	using Clock = std::chrono::steady_clock;

	// Sessão HTTP (listar e criar personagens).
	std::string createSession(uint32_t accountId, int ttlSeconds);
	std::optional<uint32_t> session(const std::string& key);

	// Token de jogo: uso único, curto, ligado a um personagem.
	std::string createGameToken(uint32_t accountId, uint32_t characterId, int ttlSeconds);
	std::optional<GameTicket> consumeGameToken(const std::string& token);

	// Limite de tentativas de login por IP (janela de 1 minuto).
	bool allowLoginAttempt(const std::string& ip, int perMinute);

private:
	struct Entry {
		uint32_t accountId;
		uint32_t characterId;
		Clock::time_point expires;
	};
	void purge();

	std::mutex mutex;
	std::unordered_map<std::string, Entry> sessions, gameTokens;
	std::unordered_map<std::string, std::pair<Clock::time_point, int>> attempts;
};

} // namespace auth
