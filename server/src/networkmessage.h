#pragma once
// Leitura e escrita de mensagens binárias little-endian, no espírito do NetworkMessage do forgottenserver.
#include <cstdint>
#include <cstring>
#include <string>
#include <string_view>
#include <vector>

class MessageReader {
public:
	MessageReader(const uint8_t* data, size_t size) : data(data), size(size) {}

	bool ok() const { return !failed; }
	size_t remaining() const { return failed ? 0 : size - pos; }

	template <typename T>
	T get() {
		T v{};
		if (failed || pos + sizeof(T) > size) { failed = true; return v; }
		std::memcpy(&v, data + pos, sizeof(T)); // hosts e WASM são little-endian
		pos += sizeof(T);
		return v;
	}

	std::string getString(size_t maxLen) {
		auto len = get<uint16_t>();
		if (failed || len > maxLen || pos + len > size) { failed = true; return {}; }
		std::string s(reinterpret_cast<const char*>(data + pos), len);
		pos += len;
		return s;
	}

private:
	const uint8_t* data;
	size_t size;
	size_t pos = 0;
	bool failed = false;
};

class MessageWriter {
public:
	explicit MessageWriter(uint8_t opcode) { buf.reserve(64); add<uint8_t>(opcode); }

	template <typename T>
	MessageWriter& add(T v) {
		size_t at = buf.size();
		buf.resize(at + sizeof(T));
		std::memcpy(buf.data() + at, &v, sizeof(T));
		return *this;
	}

	MessageWriter& addString(std::string_view s) {
		add<uint16_t>(static_cast<uint16_t>(s.size()));
		buf.insert(buf.end(), s.begin(), s.end());
		return *this;
	}

	std::vector<uint8_t>& bytes() { return buf; }

private:
	std::vector<uint8_t> buf;
};
