#include "database.h"

#include <fstream>
#include <iostream>
#include <mysql.h>
#include <sstream>

Database::~Database() {
	if (handle) mysql_close(handle);
}

bool Database::connect(const std::string& host, const std::string& user, const std::string& pass,
                       const std::string& db, int port) {
	handle = mysql_init(nullptr);
	bool reconnect = true;
	mysql_optionsv(handle, MYSQL_OPT_RECONNECT, &reconnect);
	if (!mysql_real_connect(handle, host.c_str(), user.c_str(), pass.c_str(), db.c_str(), port, nullptr,
	                        CLIENT_MULTI_STATEMENTS)) {
		std::cerr << "[db] falha ao conectar: " << mysql_error(handle) << "\n";
		return false;
	}
	mysql_set_character_set(handle, "utf8mb4");
	return true;
}

bool Database::executeFile(const std::string& path) {
	std::ifstream in(path);
	if (!in) return false;
	std::stringstream ss;
	ss << in.rdbuf();
	if (mysql_query(handle, ss.str().c_str()) != 0) {
		std::cerr << "[db] erro no schema: " << mysql_error(handle) << "\n";
		return false;
	}
	do {
		if (MYSQL_RES* r = mysql_store_result(handle)) mysql_free_result(r);
	} while (mysql_next_result(handle) == 0);
	return true;
}

Database::Result Database::query(const std::string& sql, const std::vector<Param>& params) {
	Result result;
	MYSQL_STMT* stmt = mysql_stmt_init(handle);
	if (!stmt) return result;

	auto fail = [&](const char* where) {
		std::cerr << "[db] " << where << ": " << mysql_stmt_error(stmt) << "\n";
		mysql_stmt_close(stmt);
		return result;
	};

	if (mysql_stmt_prepare(stmt, sql.c_str(), sql.size()) != 0) return fail("prepare");

	std::vector<MYSQL_BIND> binds(params.size());
	std::vector<int64_t> ints(params.size());
	std::vector<unsigned long> lengths(params.size());
	for (size_t i = 0; i < params.size(); ++i) {
		MYSQL_BIND& b = binds[i];
		b = {};
		if (auto* v = std::get_if<int64_t>(&params[i])) {
			ints[i] = *v;
			b.buffer_type = MYSQL_TYPE_LONGLONG;
			b.buffer = &ints[i];
		} else {
			const auto& s = std::get<std::string>(params[i]);
			lengths[i] = s.size();
			b.buffer_type = MYSQL_TYPE_STRING;
			b.buffer = const_cast<char*>(s.data());
			b.buffer_length = s.size();
			b.length = &lengths[i];
		}
	}
	if (!binds.empty() && mysql_stmt_bind_param(stmt, binds.data()) != 0) return fail("bind");
	if (mysql_stmt_execute(stmt) != 0) return fail("execute");

	result.insertId = mysql_stmt_insert_id(stmt);
	result.affected = mysql_stmt_affected_rows(stmt);

	if (MYSQL_RES* meta = mysql_stmt_result_metadata(stmt)) {
		unsigned int cols = mysql_num_fields(meta);
		constexpr size_t CELL = 512;
		std::vector<MYSQL_BIND> out(cols);
		std::vector<std::vector<char>> bufs(cols, std::vector<char>(CELL));
		std::vector<unsigned long> outLen(cols);
		std::vector<my_bool> isNull(cols);
		for (unsigned int c = 0; c < cols; ++c) {
			out[c] = {};
			out[c].buffer_type = MYSQL_TYPE_STRING;
			out[c].buffer = bufs[c].data();
			out[c].buffer_length = CELL;
			out[c].length = &outLen[c];
			out[c].is_null = &isNull[c];
		}
		mysql_stmt_bind_result(stmt, out.data());
		while (true) {
			int rc = mysql_stmt_fetch(stmt);
			if (rc == 1 || rc == MYSQL_NO_DATA) break;
			Row row(cols);
			for (unsigned int c = 0; c < cols; ++c)
				if (!isNull[c]) row[c] = std::string(bufs[c].data(), std::min<size_t>(outLen[c], CELL));
			result.rows.push_back(std::move(row));
		}
		mysql_free_result(meta);
	}
	mysql_stmt_close(stmt);
	result.ok = true;
	return result;
}
