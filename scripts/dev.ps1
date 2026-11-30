# Sobe tudo para desenvolvimento no Windows: MySQL (Docker Desktop), servidor C++, cliente e editor.
# Precisa de: Visual Studio 2022 (C++), CMake, vcpkg (VCPKG_ROOT definido), Node 20+ e Docker Desktop.
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")
docker compose up -d --wait mysql
cmake --preset windows
cmake --build --preset windows --target mmo-server
if (-not (Test-Path node_modules)) { npm install }
$server = Start-Process -PassThru -NoNewWindow "build/windows/server/RelWithDebInfo/mmo-server.exe" -ArgumentList "server"
$client = Start-Process -PassThru -NoNewWindow npm -ArgumentList "run", "dev:client"
$editor = Start-Process -PassThru -NoNewWindow npm -ArgumentList "run", "dev:editor"
Write-Host "Cliente: http://localhost:5173  |  Editor: http://127.0.0.1:5174  (Ctrl+C para parar)"
try { Wait-Process -Id $server.Id } finally { $client, $editor | ForEach-Object { Stop-Process -Id $_.Id -ErrorAction SilentlyContinue } }
