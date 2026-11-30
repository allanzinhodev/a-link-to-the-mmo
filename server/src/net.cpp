#include "net.h"

#include "core/protocol.h"
#include "networkmessage.h"

#include <boost/beast.hpp>
#include <boost/json.hpp>
#include <deque>
#include <iostream>

namespace beast = boost::beast;
namespace http = beast::http;
namespace websocket = beast::websocket;
namespace json = boost::json;
using tcp = asio::ip::tcp;
using namespace core::protocol;

namespace {

constexpr size_t MAX_HTTP_BODY = 8 * 1024;
constexpr int HELLO_TIMEOUT_SECONDS = 5;

// Conexão MySQL própria de cada thread do pool de login.
Database& workerDb(const Config& c) {
	thread_local Database db;
	thread_local bool connected = false;
	if (!connected) connected = db.connect(c.mysqlHost, c.mysqlUser, c.mysqlPass, c.mysqlDatabase, c.mysqlPort);
	return db;
}

std::string clientIp(const tcp::socket& socket, const http::request<http::string_body>& req, bool trustProxy) {
	if (trustProxy) {
		auto fwd = req["X-Forwarded-For"];
		if (!fwd.empty()) {
			std::string s(fwd);
			return s.substr(0, s.find(','));
		}
	}
	boost::system::error_code ec;
	auto ep = socket.remote_endpoint(ec);
	return ec ? "?" : ep.address().to_string();
}

json::value err(const std::string& message) { return json::object{{"error", message}}; }

std::string str(const json::object& o, const char* key) {
	auto* v = o.if_contains(key);
	return v && v->is_string() ? std::string(v->as_string()) : std::string();
}

int64_t num(const json::object& o, const char* key) {
	auto* v = o.if_contains(key);
	return v && v->is_number() ? static_cast<int64_t>(v->to_number<double>()) : -1;
}

// ---------- WebSocket do jogo ----------

class GameSession : public std::enable_shared_from_this<GameSession>, public Client {
public:
	GameSession(tcp::socket socket, Server& server, std::string ip)
	    : ws(std::move(socket)), server(server), ip(std::move(ip)), helloTimer(ws.get_executor()) {}

	~GameSession() override { server.releaseIp(ip); }

	void start(http::request<http::string_body> req) {
		ws.binary(true);
		ws.read_message_max(MAX_MESSAGE_SIZE);
		ws.set_option(websocket::stream_base::timeout::suggested(beast::role_type::server));
		ws.async_accept(req, [self = shared_from_this()](beast::error_code ec) {
			if (ec) return;
			self->helloTimer.expires_after(std::chrono::seconds(HELLO_TIMEOUT_SECONDS));
			self->helloTimer.async_wait([weak = std::weak_ptr(self)](beast::error_code ec) {
				if (auto s = weak.lock(); s && !ec && s->playerId == 0) s->kick("Tempo esgotado.");
			});
			self->read();
		});
	}

	void send(std::vector<uint8_t> bytes) override {
		if (closing) return;
		if (outbox.size() > 512) { // cliente não está lendo: derruba
			kick("Conexão lenta.");
			return;
		}
		outbox.push_back(std::move(bytes));
		if (outbox.size() == 1) write();
	}

	void kick(const std::string& reason) override {
		if (closing) return;
		MessageWriter w(static_cast<uint8_t>(ServerOp::Kick));
		w.addString(reason);
		outbox.push_back(std::move(w.bytes()));
		closing = true;
		if (outbox.size() == 1) write();
	}

private:
	void read() {
		ws.async_read(buffer, [self = shared_from_this()](beast::error_code ec, size_t) {
			if (ec) return self->disconnect();
			self->handle();
			self->buffer.consume(self->buffer.size());
			if (!self->closing) self->read();
		});
	}

	void write() {
		ws.async_write(asio::buffer(outbox.front()), [self = shared_from_this()](beast::error_code ec, size_t) {
			if (ec) return self->disconnect();
			self->outbox.pop_front();
			if (!self->outbox.empty()) return self->write();
			if (self->closing) self->ws.async_close(websocket::close_code::normal, [self](beast::error_code) { self->disconnect(); });
		});
	}

	void disconnect() {
		closing = true;
		helloTimer.cancel();
		if (playerId) {
			server.game.leave(playerId);
			playerId = 0;
		}
	}

	// Limite de pacotes por segundo (balde de fichas).
	bool allowPacket() {
		auto now = std::chrono::steady_clock::now();
		double elapsed = std::chrono::duration<double>(now - lastRefill).count();
		lastRefill = now;
		double rate = server.config.maxPacketsPerSecond;
		tokens = std::min(rate, tokens + elapsed * rate);
		if (tokens < 1.0) return false;
		tokens -= 1.0;
		return true;
	}

	void handle() {
		if (!ws.got_binary()) return kick("Formato inválido.");
		if (!allowPacket()) return kick("Pacotes demais.");
		auto data = buffer.data();
		MessageReader msg(static_cast<const uint8_t*>(data.data()), data.size());

		// Sequência estrita, como o checksum por sequência do forgottenserver: rejeita replay e reordenação.
		uint32_t seq = msg.get<uint32_t>();
		if (!msg.ok() || seq != expectedSeq) return kick("Sequência inválida.");
		++expectedSeq;

		if (playerId == 0) {
			if (static_cast<ClientOp>(msg.get<uint8_t>()) != ClientOp::Hello) return kick("Esperava Hello.");
			uint16_t version = msg.get<uint16_t>();
			std::string token = msg.getString(64);
			uint32_t characterId = msg.get<uint32_t>();
			if (!msg.ok()) return kick("Hello inválido.");
			if (version != VERSION) return kick("Versão do cliente desatualizada.");
			auto ticket = server.sessions.consumeGameToken(token);
			if (!ticket || ticket->characterId != characterId) return kick("Token inválido ou expirado.");
			helloTimer.cancel();
			playerId = server.game.join(ticket->accountId, ticket->characterId, shared_from_this());
			if (playerId == 0) closing = true;
			return;
		}
		server.game.onMessage(playerId, msg);
	}

	websocket::stream<beast::tcp_stream> ws;
	Server& server;
	std::string ip;
	asio::steady_timer helloTimer;
	beast::flat_buffer buffer;
	std::deque<std::vector<uint8_t>> outbox;
	uint32_t playerId = 0;
	uint32_t expectedSeq = 1;
	bool closing = false;
	double tokens = 10;
	std::chrono::steady_clock::time_point lastRefill = std::chrono::steady_clock::now();
};

// ---------- HTTP: API de login e upgrade para WebSocket ----------

class HttpSession : public std::enable_shared_from_this<HttpSession> {
public:
	HttpSession(tcp::socket socket, Server& server) : stream(std::move(socket)), server(server) {}

	void start() { read(); }

private:
	void read() {
		parser.emplace();
		parser->body_limit(MAX_HTTP_BODY);
		parser->header_limit(8 * 1024);
		stream.expires_after(std::chrono::seconds(15));
		http::async_read(stream, buffer, *parser, [self = shared_from_this()](beast::error_code ec, size_t) {
			if (ec) return;
			self->route(self->parser->release());
		});
	}

	void route(http::request<http::string_body> req) {
		ip = clientIp(stream.socket(), req, server.config.trustProxy);

		if (websocket::is_upgrade(req)) {
			if (req.target() != "/ws") return respond(req, http::status::not_found, err("Rota inválida."));
			if (!server.acquireIp(ip)) return respond(req, http::status::too_many_requests, err("Conexões demais deste IP."));
			stream.expires_never();
			std::make_shared<GameSession>(stream.release_socket(), server, ip)->start(std::move(req));
			return;
		}

		std::string target(req.target());
		if (req.method() == http::verb::get && target == "/api/status") {
			return respond(req, http::status::ok, json::object{{"online", server.game.onlineCount()}, {"version", VERSION}});
		}
		if (req.method() != http::verb::post) return respond(req, http::status::method_not_allowed, err("Use POST."));

		boost::system::error_code ec;
		json::value body = json::parse(req.body(), ec);
		if (ec || !body.is_object()) return respond(req, http::status::bad_request, err("JSON inválido."));

		// O trabalho pesado (Argon2id + MySQL) vai para o pool e a resposta volta para cá.
		auto work = [self = shared_from_this(), req = std::move(req), target, obj = body.as_object()]() mutable {
			auto [status, result] = self->api(target, obj);
			asio::post(self->stream.get_executor(), [self, req = std::move(req), status, result]() {
				self->respond(req, status, result);
			});
		};
		asio::post(server.workers, std::move(work));
	}

	std::pair<http::status, json::value> api(const std::string& target, const json::object& body) {
		const Config& c = server.config;
		auto& sessions = server.sessions;

		if (target == "/api/register" || target == "/api/login") {
			if (!sessions.allowLoginAttempt(ip, c.loginAttemptsPerMinute))
				return {http::status::too_many_requests, err("Muitas tentativas. Espere um minuto.")};
			std::string account = str(body, "account"), password = str(body, "password");
			if (!auth::validAccountName(account)) return {http::status::bad_request, err("Conta inválida (3 a 32 letras, números, _ ou .).")};
			if (password.size() < 8 || password.size() > 128) return {http::status::bad_request, err("A senha precisa de 8 a 128 caracteres.")};
			Database& db = workerDb(c);

			if (target == "/api/register") {
				if (!c.allowRegistration) return {http::status::forbidden, err("Cadastro fechado.")};
				std::string hash = auth::hashPassword(password);
				auto r = db.query("INSERT INTO accounts (name, password) VALUES (?, ?)", {account, hash});
				if (!r.ok) return {http::status::conflict, err("Essa conta já existe.")};
				return {http::status::created, json::object{{"ok", true}}};
			}

			auto r = db.query("SELECT id, password FROM accounts WHERE name = ?", {account});
			// Mesma mensagem para conta inexistente e senha errada.
			if (!r.ok || r.rows.empty() || !auth::verifyPassword(*r.rows[0][1], password))
				return {http::status::unauthorized, err("Conta ou senha incorretas.")};
			uint32_t accountId = static_cast<uint32_t>(std::stoul(*r.rows[0][0]));
			return {http::status::ok, sessionPayload(db, accountId, sessions.createSession(accountId, c.sessionTtl))};
		}

		std::string key = str(body, "session");
		auto accountId = sessions.session(key);
		if (!accountId) return {http::status::unauthorized, err("Sessão expirada. Entre de novo.")};
		Database& db = workerDb(c);

		if (target == "/api/characters") {
			std::string name = str(body, "name");
			int64_t look = num(body, "look");
			if (!auth::validCharacterName(name)) return {http::status::bad_request, err("Nome inválido (3 a 20 letras).")};
			if (std::find(c.startingOutfits.begin(), c.startingOutfits.end(), look) == c.startingOutfits.end())
				return {http::status::bad_request, err("Outfit inválido.")};
			auto count = db.query("SELECT COUNT(*) FROM characters WHERE account_id = ?", {int64_t{*accountId}});
			if (count.ok && std::stoi(*count.rows[0][0]) >= c.maxCharactersPerAccount)
				return {http::status::bad_request, err("Limite de personagens atingido.")};
			auto r = db.query("INSERT INTO characters (account_id, name, look) VALUES (?, ?, ?)", {int64_t{*accountId}, name, look});
			if (!r.ok) return {http::status::conflict, err("Esse nome já está em uso.")};
			return {http::status::created, sessionPayload(db, *accountId, key)};
		}

		if (target == "/api/play") {
			int64_t characterId = num(body, "characterId");
			auto r = db.query("SELECT id FROM characters WHERE id = ? AND account_id = ?", {characterId, int64_t{*accountId}});
			if (!r.ok || r.rows.empty()) return {http::status::not_found, err("Personagem não encontrado.")};
			auto token = sessions.createGameToken(*accountId, static_cast<uint32_t>(characterId), c.gameTokenTtl);
			return {http::status::ok, json::object{{"token", token}, {"characterId", characterId}}};
		}

		return {http::status::not_found, err("Rota inválida.")};
	}

	json::value sessionPayload(Database& db, uint32_t accountId, const std::string& key) {
		json::array chars;
		auto r = db.query("SELECT id, name, look FROM characters WHERE account_id = ? ORDER BY id", {int64_t{accountId}});
		for (auto& row : r.rows)
			chars.push_back(json::object{{"id", std::stoll(*row[0])}, {"name", *row[1]}, {"look", std::stoi(*row[2])}});
		json::array outfits;
		for (int o : server.config.startingOutfits) outfits.push_back(o);
		return json::object{{"session", key}, {"characters", chars}, {"outfits", outfits}};
	}

	void respond(const http::request<http::string_body>& req, http::status status, const json::value& body) {
		auto res = std::make_shared<http::response<http::string_body>>(status, req.version());
		res->set(http::field::content_type, "application/json; charset=utf-8");
		res->set(http::field::cache_control, "no-store");
		res->set("X-Content-Type-Options", "nosniff");
		res->keep_alive(false);
		res->body() = json::serialize(body);
		res->prepare_payload();
		http::async_write(stream, *res, [self = shared_from_this(), res](beast::error_code, size_t) {
			beast::error_code ec;
			self->stream.socket().shutdown(tcp::socket::shutdown_send, ec);
		});
	}

	beast::tcp_stream stream;
	Server& server;
	beast::flat_buffer buffer;
	std::optional<http::request_parser<http::string_body>> parser;
	std::string ip;
};

} // namespace

Server::Server(asio::io_context& io, const Config& config, Game& game)
    : io(io), config(config), game(game), acceptor(io) {}

void Server::start() {
	tcp::endpoint ep(asio::ip::make_address(config.bindAddress), static_cast<unsigned short>(config.port));
	acceptor.open(ep.protocol());
	acceptor.set_option(asio::socket_base::reuse_address(true));
	acceptor.bind(ep);
	acceptor.listen();
	std::cout << "[net] ouvindo em " << config.bindAddress << ":" << config.port << " (HTTP /api, WebSocket /ws)\n";
	accept();
}

void Server::accept() {
	acceptor.async_accept(asio::make_strand(io), [this](beast::error_code ec, tcp::socket socket) {
		if (!ec) {
			socket.set_option(tcp::no_delay(true));
			std::make_shared<HttpSession>(std::move(socket), *this)->start();
		}
		accept();
	});
}

bool Server::acquireIp(const std::string& ip) {
	int& n = connectionsPerIp[ip];
	if (n >= config.maxConnectionsPerIp) return false;
	++n;
	return true;
}

void Server::releaseIp(const std::string& ip) {
	auto it = connectionsPerIp.find(ip);
	if (it != connectionsPerIp.end() && --it->second <= 0) connectionsPerIp.erase(it);
}
