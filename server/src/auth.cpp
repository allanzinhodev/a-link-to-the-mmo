#include "auth.h"

#include <cctype>
#include <sodium.h>

namespace auth {

bool init() { return sodium_init() >= 0; }

std::string hashPassword(const std::string& password) {
	char out[crypto_pwhash_STRBYTES];
	if (crypto_pwhash_str(out, password.data(), password.size(), crypto_pwhash_OPSLIMIT_INTERACTIVE,
	                      crypto_pwhash_MEMLIMIT_INTERACTIVE) != 0)
		return {};
	return out;
}

bool verifyPassword(const std::string& hash, const std::string& password) {
	return crypto_pwhash_str_verify(hash.c_str(), password.data(), password.size()) == 0;
}

std::string randomToken() {
	unsigned char bytes[32];
	randombytes_buf(bytes, sizeof(bytes));
	char hex[65];
	sodium_bin2hex(hex, sizeof(hex), bytes, sizeof(bytes));
	return hex;
}

bool validAccountName(const std::string& name) {
	if (name.size() < 3 || name.size() > 32) return false;
	for (unsigned char c : name)
		if (!std::isalnum(c) && c != '_' && c != '.') return false;
	return true;
}

bool validCharacterName(const std::string& name) {
	if (name.size() < 3 || name.size() > 20 || name.front() == ' ' || name.back() == ' ') return false;
	for (unsigned char c : name)
		if (!std::isalpha(c) && c != ' ') return false;
	return true;
}

void Sessions::purge() {
	auto now = Clock::now();
	std::erase_if(sessions, [&](auto& e) { return e.second.expires < now; });
	std::erase_if(gameTokens, [&](auto& e) { return e.second.expires < now; });
	std::erase_if(attempts, [&](auto& e) { return now - e.second.first > std::chrono::minutes(1); });
}

std::string Sessions::createSession(uint32_t accountId, int ttl) {
	std::lock_guard lock(mutex);
	purge();
	auto key = randomToken();
	sessions[key] = {accountId, 0, Clock::now() + std::chrono::seconds(ttl)};
	return key;
}

std::optional<uint32_t> Sessions::session(const std::string& key) {
	std::lock_guard lock(mutex);
	auto it = sessions.find(key);
	if (it == sessions.end() || it->second.expires < Clock::now()) return std::nullopt;
	return it->second.accountId;
}

std::string Sessions::createGameToken(uint32_t accountId, uint32_t characterId, int ttl) {
	std::lock_guard lock(mutex);
	purge();
	auto token = randomToken();
	gameTokens[token] = {accountId, characterId, Clock::now() + std::chrono::seconds(ttl)};
	return token;
}

std::optional<GameTicket> Sessions::consumeGameToken(const std::string& token) {
	std::lock_guard lock(mutex);
	auto it = gameTokens.find(token);
	if (it == gameTokens.end()) return std::nullopt;
	Entry e = it->second;
	gameTokens.erase(it); // uso único
	if (e.expires < Clock::now()) return std::nullopt;
	return GameTicket{e.accountId, e.characterId};
}

bool Sessions::allowLoginAttempt(const std::string& ip, int perMinute) {
	std::lock_guard lock(mutex);
	auto now = Clock::now();
	auto& [start, count] = attempts[ip];
	if (count == 0 || now - start > std::chrono::minutes(1)) {
		start = now;
		count = 0;
	}
	return ++count <= perMinute;
}

} // namespace auth
