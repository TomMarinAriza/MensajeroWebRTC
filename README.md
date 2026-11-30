# Mensajero WebRTC — Sistemas Distribuidos (UTP)

**Estado: interfaz web, chat, videollamada WebRTC y transferencia de archivos implementados.** Dos contenedores Docker, cada uno con señalización WebSocket y una interfaz web, se encuentran por nombre en una red bridge propia. El chat y la negociación de llamadas/transferencias usan señalización entre nodos; audio, video y archivos se transmiten entre navegadores mediante WebRTC.

## Requisitos

- Docker Engine 24+ con Docker Compose v2 (`docker compose version`)
- Opcional para probar: `wscat` (`npm install -g wscat`) o Node.js 18+ para `scripts/cliente.js`

## Estructura

```
servidor/            Código del servidor de señalización + Dockerfile
  server.js
  package.json
  Dockerfile
  public/            Interfaz web HTML, CSS y JavaScript
scripts/cliente.js   Cliente de consola para pruebas
docker-compose.yml   Dos nodos (nodo-a, nodo-b) en la red mensajero-net
docs/uml/            Fuentes Mermaid (.mmd) y PNG de los diagramas UML
docs/informe.pdf     Informe de investigación (fuente: docs/informe.md)
BITACORA.md          Bitácora de sesiones
```

## Ejecutar

```bash
docker compose up --build        # levanta nodo-a y nodo-b
docker compose logs -f           # en otra terminal: logs de ambos nodos
docker compose down              # detener y borrar contenedores y red
```

## Puertos

| Servicio | Puerto interno | Puerto publicado en el anfitrión | Rutas |
|---|---|---|---|
| nodo-a | 8080 | 8081 | `ws://localhost:8081/cliente`, `GET /health`, `POST /send` |
| nodo-b | 8080 | 8082 | `ws://localhost:8082/cliente`, `GET /health`, `POST /send` |

Entre contenedores, cada nodo se conecta al otro por `ws://nodo-a:8080/par` / `ws://nodo-b:8080/par` (nombre de servicio, resuelto por el DNS interno de Docker). La ruta `/par` no se usa desde el anfitrión.

## Probar chat, videollamada y transferencia de archivos

**1. Arrancar los dos nodos**

```bash
docker compose up --build
```

**2. Abrir dos navegadores** (o dos perfiles independientes)

- Usuario A: <http://localhost:8081>
- Usuario B: <http://localhost:8082>

**3. Probar chat:** escribe en una ventana y confirma que aparece en la otra.

**4. Probar llamada:** acepta el permiso de cámara y micrófono, pulsa el botón de llamada en uno de los navegadores y acepta la llamada entrante en el otro. Comprueba el video y audio en ambos sentidos; prueba silenciar, apagar la cámara y colgar.

**5. Probar transferencia de archivos:** pulsa el botón de adjuntar en cualquiera de los navegadores, selecciona un archivo y espera a que el otro navegador muestre el progreso y el enlace de descarga. No es necesario iniciar una videollamada. Para verificar archivos grandes, crea uno de prueba de 20 MiB:

```bash
node -e "require('fs').writeFileSync('prueba-20mb.bin', Buffer.alloc(20 * 1024 * 1024))"
```

El navegador calcula SHA-256, transmite el archivo por un `RTCDataChannel` independiente en fragmentos de 16 KiB y limita el búfer para respetar el backpressure. El receptor verifica el tamaño y el hash antes de habilitar la descarga. Si se interrumpe la conexión durante la transferencia, ambos lados muestran el error y se descarta la recepción incompleta. El archivo de prueba queda local; elimínalo al terminar.

El navegador requiere un origen seguro para `getUserMedia`; `localhost` cumple ese requisito. Para abrir desde otros equipos hace falta servir la aplicación por HTTPS. La conexión usa STUN público para ayudar a encontrar rutas ICE; no hay servidor TURN configurado, así que ciertas redes restrictivas pueden impedir una conexión directa.

Para revisar el estado de cada nodo:

```bash
curl localhost:8081/health
curl localhost:8082/health
```

Ambas respuestas deben mostrar `"peerConnected": true`.

Para probar la reconexión entre nodos: `docker compose stop nodo-b` y luego `docker compose start nodo-b`.

## Formato de los mensajes de señalización

```json
{
  "id": "uuid",
  "type": "profile | chat | offer | answer | ice | hangup | presence | file-offer | file-answer | file-ice | file-hangup",
  "from": "usuario que lo originó",
  "to": "destinatario (null = el otro extremo)",
  "origin": "nodo que lo recibió del cliente",
  "payload": { "text": "..." },
  "ts": 1732400000000
}
```

`profile` anuncia el nombre elegido por el usuario para identificarlo en el otro nodo. `offer`, `answer` e `ice` llevan la descripción SDP y los candidatos ICE de la llamada; `file-offer`, `file-answer` y `file-ice` negocian el canal independiente de archivos. El servidor no interpreta SDP ni transporta audio, video o archivos: solo retransmite los mensajes de señalización entre nodos.

## Problemas conocidos

- No se ha configurado un servidor TURN; la videollamada y la transferencia de archivos pueden fallar en algunas redes con NAT o firewall restrictivos.
- Fuera de `localhost`, el navegador requiere HTTPS para acceder a la cámara y el micrófono.
- La cola de mensajes pendientes vive en memoria: si el nodo se reinicia se pierde.
