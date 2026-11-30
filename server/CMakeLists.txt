find_package(Threads REQUIRED)
find_package(Boost 1.81 REQUIRED)
find_package(PkgConfig)

# Lua 5.4, MariaDB/MySQL e libsodium: pkg-config no Linux, vcpkg no Windows.
if(PkgConfig_FOUND)
  pkg_check_modules(LUA lua5.4)
  if(NOT LUA_FOUND)
    pkg_check_modules(LUA REQUIRED lua)
  endif()
  pkg_check_modules(MARIADB REQUIRED libmariadb)
  pkg_check_modules(SODIUM REQUIRED libsodium)
else()
  find_package(Lua 5.4 REQUIRED)
  find_package(unofficial-libmariadb CONFIG REQUIRED)
  find_package(unofficial-sodium CONFIG REQUIRED)
  set(LUA_INCLUDE_DIRS ${LUA_INCLUDE_DIR})
  set(LUA_LIBRARIES ${LUA_LIBRARIES})
  set(MARIADB_LIBRARIES unofficial::libmariadb)
  set(SODIUM_LIBRARIES unofficial-sodium::sodium)
endif()

add_executable(mmo-server
  src/main.cpp
  src/config.cpp
  src/database.cpp
  src/auth.cpp
  src/world.cpp
  src/game.cpp
  src/scripting.cpp
  src/net.cpp
  src/json.cpp
)
target_compile_definitions(mmo-server PRIVATE BOOST_JSON_NO_LIB BOOST_CONTAINER_NO_LIB)
target_include_directories(mmo-server PRIVATE ${LUA_INCLUDE_DIRS} ${MARIADB_INCLUDE_DIRS} ${SODIUM_INCLUDE_DIRS})
target_link_directories(mmo-server PRIVATE ${LUA_LIBRARY_DIRS} ${MARIADB_LIBRARY_DIRS} ${SODIUM_LIBRARY_DIRS})
target_link_libraries(mmo-server PRIVATE core Boost::boost Threads::Threads ${LUA_LIBRARIES} ${MARIADB_LIBRARIES} ${SODIUM_LIBRARIES})
if(MSVC)
  target_compile_options(mmo-server PRIVATE /W4 /bigobj)
else()
  target_compile_options(mmo-server PRIVATE -Wall -Wextra)
endif()
