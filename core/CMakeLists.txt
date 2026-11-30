add_library(core STATIC src/movement.cpp)
target_include_directories(core PUBLIC include)
target_compile_features(core PUBLIC cxx_std_20)

if(NOT EMSCRIPTEN)
  add_executable(core_tests tests/movement_test.cpp)
  target_link_libraries(core_tests PRIVATE core)
  add_test(NAME core_tests COMMAND core_tests)
endif()
