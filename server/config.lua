-- Configuração do servidor (inspirada no config.lua do forgottenserver).
-- Copie para config.local.lua para sobrescrever localmente sem commitar.

-- Rede
-- O servidor fala HTTP + WebSocket em texto puro e deve ficar atrás de um proxy
-- reverso com TLS (Caddy em produção). Em produção use bindAddress = "127.0.0.1"
-- ou uma rede interna do Docker.
bindAddress = "0.0.0.0"
port = 7172
trustProxy = os.getenv("TRUST_PROXY") == "1"         -- true só atrás do proxy: usa X-Forwarded-For como IP do cliente

-- Proteções (equivalentes ao maxPacketsPerSecond / timeBetweenActions do TFS)
maxPacketsPerSecond = 40
maxConnectionsPerIp = 4
loginAttemptsPerMinute = 8
timeBetweenAttacks = 400    -- ms
chatCooldown = 1000         -- ms
gameTokenTtl = 60           -- s, token de uso único para entrar no jogo
sessionTtl = 900            -- s, sessão HTTP para listar e criar personagens
allowRegistration = true

-- MySQL / MariaDB
-- Variáveis de ambiente (MYSQL_HOST etc.) têm prioridade, útil no Docker.
mysqlHost = os.getenv("MYSQL_HOST") or "127.0.0.1"
mysqlUser = os.getenv("MYSQL_USER") or "mmo"
mysqlPass = os.getenv("MYSQL_PASSWORD") or "mmo"
mysqlDatabase = os.getenv("MYSQL_DATABASE") or "mmo"
mysqlPort = tonumber(os.getenv("MYSQL_PORT") or "3306")

-- Mundo
worldDir = "world"
itemsFile = "items/items.json"
scriptsDir = "scripts"
saveInterval = 60           -- s, salva jogadores online
maxCharactersPerAccount = 5
startingOutfits = { 1, 2, 3, 4 }
