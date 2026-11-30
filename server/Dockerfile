FROM ubuntu:24.04 AS build
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    build-essential cmake ninja-build pkg-config libboost-dev liblua5.4-dev libmariadb-dev libsodium-dev \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY CMakeLists.txt ./
COPY core core
COPY server server
RUN cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release && cmake --build build --target mmo-server

FROM ubuntu:24.04
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    liblua5.4-0 libmariadb3 libsodium23 && rm -rf /var/lib/apt/lists/* \
    && useradd --system --home /app mmo
WORKDIR /app
COPY --from=build /src/build/server/mmo-server /usr/local/bin/mmo-server
COPY server/config.lua server/schema.sql ./
COPY server/world world
COPY server/items items
COPY server/scripts scripts
USER mmo
EXPOSE 7172
CMD ["mmo-server", "/app"]
