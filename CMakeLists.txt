cmake_minimum_required(VERSION 3.20)
project(HashX VERSION 1.0.0 LANGUAGES CXX CUDA)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CUDA_STANDARD 17)
set(CMAKE_CUDA_ARCHITECTURES 75)

# SQLite3 (bundled or system)
find_package(SQLite3 REQUIRED)

# OpenSSL for Ed25519
find_package(OpenSSL REQUIRED)

# WebSocket library (use cpp-httplib or similar lightweight)
# For now, we'll use header-only websocketpp
include(FetchContent)
FetchContent_Declare(
  websocketpp
  GIT_REPOSITORY https://github.com/zaphoyd/websocketpp.git
  GIT_TAG 0.8.2
)
FetchContent_MakeAvailable(websocketpp)

# Core library (UI-agnostic)
add_library(hashx_core STATIC
  core/case/case_store.cpp
  core/case/audit_chain.cpp
  core/io/seq_reader.cpp
  core/io/bounded_queue.cpp
  core/detect/type_detector.cpp
  core/hash/sha256.cpp
  core/hash/sha3.cpp
  core/hash/merkle.cpp
  core/pipeline/worker_pool.cpp
  core/pipeline/ingest.cpp
  core/ipc/ws_server.cpp
)

target_include_directories(hashx_core PUBLIC 
  ${CMAKE_CURRENT_SOURCE_DIR}
  ${SQLite3_INCLUDE_DIRS}
  ${OPENSSL_INCLUDE_DIR}
  ${websocketpp_SOURCE_DIR}
)

target_link_libraries(hashx_core PUBLIC
  ${SQLite3_LIBRARIES}
  OpenSSL::Crypto
  ws2_32
)

# CUDA hash kernels
add_library(hashx_gpu STATIC
  core/hash/sha256_kernel.cu
  core/hash/sha3_kernel.cu
)

target_link_libraries(hashx_gpu PUBLIC
  hashx_core
)

# Backend executable
add_executable(hashx_backend
  backend/main.cpp
)

target_link_libraries(hashx_backend PRIVATE
  hashx_core
  hashx_gpu
)

# Tests
enable_testing()
add_executable(hashx_tests
  tests/test_vectors.cpp
  tests/test_detector.cpp
  tests/test_audit_chain.cpp
)

target_link_libraries(hashx_tests PRIVATE
  hashx_core
)

add_test(NAME vectors COMMAND hashx_tests)
