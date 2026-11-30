#pragma once
#include <cstdint>
#include <optional>
#include <string>
#include <variant>
#include <vector>

struct st_mysql;

// Conexão MySQL/MariaDB. Toda query usa prepared statements (nada de concatenar strings).
// Uma conexão não é thread-safe: cada thread usa a sua.
class Database {
public:
	using Param = std::variant<int64_t, std::string>;
	using Row = std::vector<std::optional<std::string>>;

	struct Result {
		bool ok = false;
		std::vector<Row> rows;
		uint64_t insertId = 0;
		uint64_t affected = 0;
	};

	Database() = default;
	~Database();
	Database(const Database&) = delete;
	Database& operator=(const Database&) = delete;

	bool connect(const std::string& host, const std::string& user, const std::string& pass,
	             const std::string& db, int port);
	bool executeFile(const std::string& path); // usado para aplicar schema.sql
	Result query(const std::string& sql, const std::vector<Param>& params = {});

private:
	st_mysql* handle = nullptr;
};
