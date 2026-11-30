#pragma once
#include "auth.h"
#include "config.h"
#include "game.h"

#include <boost/asio.hpp>
#include <unordered_map>

namespace asio = boost::asio;

// HTTP (API de login) + WebSocket (jogo) na mesma porta, com Boost.Beast.
// Tudo que mexe no jogo roda na thread do io_context; o hash de senha e o MySQL
// do login rodam num pool separado.
class Server {
public:
	Server(asio::io_context& io, const Config& config, Game& game);
	void start();

	// Contagem de conexões por IP (limite do config).
	bool acquireIp(const std::string& ip);
	void releaseIp(const std::string& ip);

	asio::io_context& io;
	const Config& config;
	Game& game;
	auth::Sessions sessions;
	asio::thread_pool workers{2};

private:
	void accept();

	asio::ip::tcp::acceptor acceptor;
	std::unordered_map<std::string, int> connectionsPerIp;
};
