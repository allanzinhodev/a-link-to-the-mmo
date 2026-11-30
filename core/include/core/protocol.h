#pragma once
#include <cstdint>

// Opcodes do protocolo binário (little-endian). Espelhados em client/src/net/protocol.ts;
// tools/check-protocol.mjs confere se os dois lados batem.
namespace core::protocol {

constexpr uint16_t VERSION = 1;
constexpr uint32_t MAX_MESSAGE_SIZE = 4096;
constexpr uint8_t BUTTON_ATTACK = 1;
constexpr uint16_t MAX_CHAT_LENGTH = 120;

// Cliente -> servidor. Todo pacote começa com u32 de sequência e u8 de opcode.
enum class ClientOp : uint8_t {
	Hello = 0x01,     // u16 version, string token, u32 characterId
	Ping = 0x02,      // u32 clientTime
	Input = 0x10,     // u32 inputSeq, i8 dx, i8 dy, u8 buttons (bit 0 = atacar)
	SetOutfit = 0x20, // u16 outfitId
	Chat = 0x30,      // string text
};

// Servidor -> cliente. Todo pacote começa com u8 de opcode.
enum class ServerOp : uint8_t {
	Welcome = 0x81,       // u32 playerId, u16 mapW, u16 mapH, u16 speed
	Pong = 0x82,          // u32 clientTime
	Chunk = 0x83,         // u16 cx, u16 cy, 32*32 * (u16 ground, u8 n, n * u16 item), 32*32 bits solid
	EntityAdd = 0x84,     // u32 id, u8 kind, string name, u16 look, i32 x, i32 y, u8 dir, u16 hp, u16 maxHp
	EntityRemove = 0x85,  // u32 id
	Snapshot = 0x86,      // u32 tick, u32 lastInputSeq, u16 n, n * (u32 id, i32 x, i32 y, u8 dir, u8 state, u16 hp)
	Damage = 0x87,        // u32 targetId, u32 attackerId, u16 amount
	OutfitChanged = 0x88, // u32 id, u16 look
	Chat = 0x89,          // u32 id, string name, string text
	Kick = 0x8F,          // string reason
};

enum class EntityKind : uint8_t { Player = 0, Monster = 1, Npc = 2 };

// Estado de animação enviado no snapshot.
enum class EntityState : uint8_t { Idle = 0, Walk = 1, Attack = 2, Hurt = 3, Dead = 4 };

} // namespace core::protocol
