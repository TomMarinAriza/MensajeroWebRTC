# Mensajero WebRTC — Sistemas Distribuidos (UTP)

**Estado: interfaz web, chat, videollamada individual y grupal WebRTC, compartir pantalla y transferencia de archivos implementados.** La llamada grupal usa una malla entre pares: el servidor coordina salas y reenvía señales dirigidas, mientras los navegadores intercambian audio y video directamente. La prueba final con cuatro cámaras y micrófonos reales debe hacerse en los dispositivos de la sustentación.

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
Caddyfile            Proxy HTTPS opcional para dispositivos de la LAN
.env.example         Plantilla de configuración para HTTPS local
scripts/cliente.js   Cliente de consola para pruebas
docker-compose.yml   Dos nodos (nodo-a, nodo-b) en la red mensajero-net
docs/uml/            Fuentes Mermaid (.mmd) y PNG de los diagramas UML
docs/Informe_Mensajero_WebRTC.pdf               Informe de investigación y arquitectura
docs/Documento_Consolidado_Mensajero_WebRTC.pdf Documento final (manual técnico, manual de usuario y explicación)
BITACORA.md          Bitácora de sesiones
```

## Ejecutar

```bash
docker compose up --build        # levanta nodo-a y nodo-b
docker compose logs -f           # en otra terminal: logs de ambos nodos
docker compose down              # detener y borrar contenedores y red
```

El despliegue local publica los puertos 8081 y 8082 solo en `localhost`. Para permitir acceso desde otros dispositivos de la misma red, sigue la sección **Acceso desde otros dispositivos** y activa el perfil `lan`.

## Puertos

| Servicio | Puerto interno | Acceso desde el equipo anfitrión |
|---|---|---|---|
| nodo-a | 8080 | `http://localhost:8081` |
| nodo-b | 8080 | `http://localhost:8082` |
| Caddy (`lan`) → nodo-a | 8443 | `https://<IP-Wi-Fi>:8443` |
| Caddy (`lan`) → nodo-b | 8444 | `https://<IP-Wi-Fi>:8444` |

Entre contenedores, cada nodo se conecta al otro por `ws://nodo-a:8080/par` / `ws://nodo-b:8080/par` (nombre de servicio, resuelto por el DNS interno de Docker). La ruta `/par` no se usa desde el anfitrión.

## Acceso desde otros dispositivos

**Estado:** configurado y probado en el equipo anfitrión; no se alcanzó a validar en celulares y tabletas (falta instalar el certificado raíz en esos dispositivos).

El acceso a cámara y micrófono requiere un origen HTTPS confiable. El perfil opcional `lan` añade Caddy con una autoridad certificadora local y conserva su raíz en un volumen de Docker.

1. En el equipo anfitrión, ejecuta `ipconfig` y busca la IPv4 del adaptador **Wi-Fi**. No uses `localhost`, la dirección de WSL ni la de una VPN.
2. Copia `.env.example` como `.env` si aún no existe y cambia `LAN_IP` por esa IPv4. En PowerShell:

   ```powershell
   Copy-Item .env.example .env
   notepad .env
   ```

   En este equipo se usa `192.168.20.25`; si cambia la dirección del router, actualiza `.env`.
3. Desde la raíz del proyecto, inicia los nodos y el proxy HTTPS:

   ```powershell
   docker compose --profile lan up --build -d
   ```

4. Exporta el certificado raíz público de Caddy:

   ```powershell
   New-Item -ItemType Directory -Force .\certs | Out-Null
   docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt .\certs\mensajero-lan-root.crt
   ```

   Si todavía no existe, abre una de las direcciones HTTPS y repite la copia. No exportes ni compartas la clave privada de la autoridad certificadora; permanece dentro del volumen `caddy-data`.
5. Confía en `certs\mensajero-lan-root.crt` en el equipo anfitrión y en cada tablet o celular de prueba. En Windows, puedes añadirlo al almacén de certificados de tu usuario desde PowerShell:

   ```powershell
   certutil -user -addstore Root .\certs\mensajero-lan-root.crt
   ```

   Cierra y vuelve a abrir el navegador después de instalarlo. En Android, instala el archivo como certificado de CA según la versión del sistema. En iOS/iPadOS, después de instalar el perfil, activa la confianza completa en **Configuración → General → Información → Ajustes de confianza de certificados**. Comparte únicamente el `.crt`; nunca exportes ni compartas la clave privada de la autoridad certificadora.
6. Desde cada dispositivo conectado a la misma Wi-Fi, abre:
   - Nodo A: `https://<IP-Wi-Fi>:8443`
   - Nodo B: `https://<IP-Wi-Fi>:8444`

Si un dispositivo no puede abrir la página, permite los puertos TCP 8443 y 8444 en el Firewall de Windows para redes privadas. Si las páginas abren pero la llamada no conecta, revisa que la Wi-Fi no tenga aislamiento entre clientes y que la VPN permita acceso a la red local. El servidor TURN sigue sin configurarse, por lo que redes restrictivas pueden impedir WebRTC aunque el sitio cargue.

## Probar chat, videollamadas y transferencia de archivos

**1. Arrancar los dos nodos**

```bash
docker compose up --build
```

**2. Abrir dos navegadores** (o dos perfiles independientes)

- Usuario A: <http://localhost:8081>
- Usuario B: <http://localhost:8082>

**3. Probar chat:** escribe en una ventana y confirma que aparece en la otra.

**4. Probar llamada:** acepta el permiso de cámara y micrófono, pulsa el botón de llamada en uno de los navegadores y acepta la llamada entrante en el otro. Comprueba el video y audio en ambos sentidos; prueba silenciar, apagar la cámara, compartir pantalla y colgar. Para compartir pantalla, pulsa el botón con el icono de monitor y elige una pantalla, ventana o pestaña en el selector del navegador. La pantalla seleccionada reemplaza temporalmente la cámara que ve el otro usuario; al detener el uso compartido, vuelve el video de la cámara. El audio del micrófono de la llamada continúa, pero no se captura el audio del sistema. También puedes finalizarlo desde los controles del navegador o del sistema.

Compartir pantalla requiere que el navegador soporte `getDisplayMedia`, una acción explícita del usuario y un origen seguro (`localhost` o HTTPS). Si cancelas el selector o deniegas el permiso, la llamada continúa y aparece un aviso.

## Reto: llamada grupal y pantalla compartida

La aplicación usa **malla (mesh)**, sin SFU ni servidor de medios. El servidor de señalización guarda el roster de cada sala y dirige ofertas, respuestas y candidatos ICE al participante correspondiente. El audio y video viajan directamente entre navegadores. Con cuatro participantes se establecen seis conexiones entre pares; cada equipo envía su video a los otros tres. Cada emisor limita el bitrate y reduce la resolución para contener el consumo de subida. Las salas admiten hasta ocho participantes, aunque la demostración del laboratorio requiere como mínimo cuatro.

1. Abre cuatro navegadores, perfiles o dispositivos independientes. Reparte los usuarios entre `http://localhost:8081` y `http://localhost:8082`; para otros dispositivos, usa las direcciones HTTPS de la sección anterior.
2. En un navegador, pulsa **Crear sala** y comparte el código que aparece en **Código de sala**.
3. En los otros tres, pega el mismo código y pulsa **Unirse**. Cada participante debe permitir el acceso a cámara y micrófono. Comprueba el roster y la cuadrícula de videos.
4. Pulsa **Compartir pantalla** desde un participante y elige una pantalla, ventana o pestaña. Los demás verán el contenido y el nombre de quien comparte. Pulsa de nuevo o detén la captura desde el navegador para volver a la cámara. Solo se permite una pantalla compartida por sala; gana la primera solicitud aceptada por el servidor.
5. Prueba que un participante pueda salir y que el roster y las conexiones de los demás se actualicen. La llamada individual y la grupal se usan por separado en cada navegador.

En la malla, compartir pantalla reemplaza temporalmente la pista de video de cámara en las conexiones del participante; el micrófono continúa activo y no se captura el audio del sistema. En algunos navegadores móviles `getDisplayMedia` no está disponible. Si los medios no conectan aunque la página cargue, revisa el HTTPS, los permisos, el aislamiento de clientes Wi-Fi y las limitaciones de STUN/TURN indicadas en **Problemas conocidos**.

**Transferencia de archivos:** pulsa el botón de adjuntar en cualquiera de los navegadores, selecciona un archivo y espera a que el otro navegador muestre el progreso y el enlace de descarga. No es necesario iniciar una videollamada. Para verificar archivos grandes, crea uno de prueba de 20 MiB:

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
  "type": "profile | chat | offer | answer | ice | hangup | presence | file-offer | file-answer | file-ice | file-hangup | room-create | room-join | room-leave | room-list | room-signal | room-share-start | room-share-stop",
  "from": "usuario que lo originó",
  "to": "destinatario (null = el otro extremo)",
  "origin": "nodo que lo recibió del cliente",
  "payload": { "text": "..." },
  "ts": 1732400000000
}
```

`profile` anuncia el nombre elegido por el usuario para identificarlo en el otro nodo. `offer`, `answer` e `ice` llevan la descripción SDP y los candidatos ICE de la llamada; `file-offer`, `file-answer` y `file-ice` negocian el canal independiente de archivos. El servidor no interpreta SDP ni transporta audio, video o archivos: solo retransmite los mensajes de señalización entre nodos.

En una sala, `room-signal` incluye el ID del participante de destino y el tipo de señal (`offer`, `answer` o `ice`). `room-state` distribuye el código, el roster y el participante que comparte pantalla. `room-share-start` y `room-share-stop` aplican la regla de una sola pantalla por sala. Las salas se mantienen en memoria y se pierden al reiniciar el nodo propietario.

## Problemas conocidos

- No se ha configurado un servidor TURN; la videollamada y la transferencia de archivos pueden fallar en algunas redes con NAT o firewall restrictivos.
- La malla multiplica las conexiones y el ancho de banda de subida por participante; aunque el servidor limita la sala a ocho, la demostración objetivo es de cuatro.
- Fuera de `localhost`, el navegador requiere HTTPS para acceder a la cámara y el micrófono.
- La disponibilidad de compartir pantalla depende del navegador y del sistema operativo; algunos navegadores móviles no ofrecen `getDisplayMedia`. Solo un participante puede compartir pantalla a la vez.
- La cola de mensajes pendientes vive en memoria: si el nodo se reinicia se pierde.
  
# Video

[Ver el video de demostración en YouTube](https://youtu.be/MzT-kvnQ7EY)
