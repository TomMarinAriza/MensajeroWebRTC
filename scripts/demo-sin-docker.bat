@echo off
REM Plan B: corre los dos nodos con Node.js directamente (sin Docker).
REM Cada nodo usa un puerto distinto en localhost en lugar de un contenedor.
cd /d "%~dp0..\servidor"
if not exist node_modules (
  echo Instalando dependencias...
  call npm install
)
set NODE_PATH=%~dp0..\servidor\node_modules
start "nodo-a" cmd /k "set NODE_NAME=nodo-a&& set PORT=8081&& set PEER_URL=ws://localhost:8082/par&& node server.js"
start "nodo-b" cmd /k "set NODE_NAME=nodo-b&& set PORT=8082&& set PEER_URL=ws://localhost:8081/par&& node server.js"
timeout /t 3 >nul
start "usuario en nodo-a" cmd /k "node "%~dp0cliente.js" ws://localhost:8081/cliente ana"
start "usuario en nodo-b" cmd /k "node "%~dp0cliente.js" ws://localhost:8082/cliente luis"
echo Listo: se abrieron 4 ventanas (2 nodos y 2 usuarios). Escribe en una ventana de usuario y mira la otra.
