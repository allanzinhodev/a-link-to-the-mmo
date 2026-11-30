#pragma once
#include <string>
#include <vector>

struct Config {
	std::string bindAddress = "0.0.0.0";
	int port = 7172;
	bool trustProxy = false;

	int maxPacketsPerSecond = 40;
	int maxConnectionsPerIp = 4;
	int loginAttemptsPerMinute = 8;
	int timeBetweenAttacks = 400;
	int chatCooldown = 1000;
	int gameTokenTtl = 60;
	int sessionTtl = 900;
	bool allowRegistration = true;

	std::string mysqlHost = "127.0.0.1", mysqlUser = "mmo", mysqlPass = "mmo", mysqlDatabase = "mmo";
	int mysqlPort = 3306;

	std::string worldDir = "world", itemsFile = "items/items.json", scriptsDir = "scripts";
	int saveInterval = 60;
	int maxCharactersPerAccount = 5;
	std::vector<int> startingOutfits{1, 2, 3, 4};

	// Lê config.lua e, se existir, config.local.lua por cima.
	bool load(const std::string& baseDir);
};
