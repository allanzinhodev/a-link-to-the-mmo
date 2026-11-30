#include "auth.h"
#include "config.h"
#include "core/fixed.h"
#include "database.h"
#include "game.h"
#include "net.h"
#include "world.h"

#include <boost/asio.hpp>
#include <filesystem>
#include <iostream>

namespace asio = boost::asio;

int main(int argc, char** argv) {
	// O servidor roda a partir da pasta /server (config.lua, world/, items/, scripts/).
	std::string baseDir = argc > 1 ? argv[1] : ".";
	std::filesystem::current_path(baseDir);

	std::cout << "a-link-to-the-mmo server\n";
	Config config;
	if (!config.load(".")) return 1;
	if (!auth::init()) {
		std::cerr << "falha ao iniciar libsodium\n";
		return 1;
	}

	Database db;
	if (!db.connect(config.mysqlHost, config.mysqlUser, config.mysqlPass, config.mysqlDatabase, config.mysqlPort)) return 1;
	if (!db.executeFile("schema.sql")) return 1;

	World world;
	if (!world.load(config.worldDir, config.itemsFile)) return 1;

	Game game(config, world, db);
	if (!game.init()) return 1;

	asio::io_context io(1);
	Server server(io, config, game);
	server.start();

	// Loop do jogo a 20 ticks/s, com relógio fixo (não acumula atraso).
	asio::steady_timer timer(io);
	auto next = std::chrono::steady_clock::now();
	std::function<void()> schedule = [&] {
		next += std::chrono::milliseconds(core::TICK_MS);
		timer.expires_at(next);
		timer.async_wait([&](boost::system::error_code ec) {
			if (ec) return;
			game.tick();
			schedule();
		});
	};
	schedule();

	asio::signal_set signals(io, SIGINT, SIGTERM);
	signals.async_wait([&](auto, int) {
		std::cout << "desligando, salvando jogadores...\n";
		game.saveAll();
		io.stop();
	});

	io.run();
	server.workers.join();
	return 0;
}
