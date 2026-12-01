## Sesión 1 — 2026-11-13 · 2.5 h
- **Qué hice:** lectura de la guía del laboratorio y revisión de los temas del Bloque A (contenedores vs. máquinas virtuales y redes de Docker). Armé un borrador de notas con definiciones básicas y el esquema general de lo que pedía el informe.
- **Problema:** al comparar redes de Docker (`bridge`, `host`, `overlay`, `none`), no tenía claro cuándo basta con una red `bridge` definida por el usuario frente a usar la red por defecto o `overlay`, ni cómo funciona exactamente la resolución por nombre de servicio.
- **Solución:** revisé la documentación de redes de Docker y dejé anotado usar una red `bridge` propia para los dos nodos, ya que ahí sí se activa el DNS interno para resolver nombres de contenedor sin depender de IPs fijas.
- **Uso de IA:** usé IA para aclarar dudas puntuales sobre diferencias entre tipos de red de Docker y pedir ejemplos de cómo estructurar las respuestas del Bloque A.

## Sesión 2 — 2026-11-16 · 3.0 h
- **Qué hice:** estudié los Bloques B y C (WebRTC, señalización, SDP/oferta/respuesta, ICE/STUN/TURN, NAT y WebSockets frente a polling o alternativas) y avancé en la redacción del borrador del informe de investigación.
- **Problema:** me enredé un poco separando qué hace STUN, qué hace TURN y qué viaja por el canal de señalización antes de que exista la conexión P2P.
- **Solución:** separé el flujo en dos etapas en mis notas: primero el intercambio de SDP y candidatos ICE por WebSocket para descubrir rutas y negociar medios, y luego el tráfico directo (o relevado si la red lo bloquea) entre navegadores.
- **Uso de IA:** utilicé IA para revisar que no estuviera mezclando conceptos de señalización con transporte de medios y para corregir redacción de párrafos del informe.

## Sesión 3 — 2026-11-20 · 4.5 h
- **Qué hice:** monté el servidor de señalización en Node.js con `ws`, el `Dockerfile` y el `docker-compose.yml` con dos nodos en la red `mensajero-net`, y probé envío y recepción de mensajes por consola con `wscat` viendo los logs de ambos lados.
- **Problema:** al detener los contenedores (`docker compose down`) el proceso no terminaba con `SIGTERM`, porque la conexión WebSocket abierta con el otro nodo mantenía vivo el servidor HTTP; Docker esperaba 10 s y lo mataba con `SIGKILL`.
- **Solución:** manejador de `SIGTERM`/`SIGINT` que cierra la conexión saliente al par y todas las conexiones entrantes antes de `servidor.close()`.
- **Problema:** si `nodo-a` arranca antes que `nodo-b`, la primera conexión falla (`ECONNREFUSED`).
- **Solución:** reconexión automática cada 2 s y cola de mensajes pendientes. Se prefirió a `depends_on`, porque los dos nodos dependen uno del otro.
- **Uso de IA:** se usó un asistente de IA (Claude) para revisar la estructura del servidor y redactar el README; el código fue probado y entendido por mí.

## Sesión 4 — 2026-11-29 · 1.0 h
- **Qué hice:** revisé el estado del repositorio y su fase de entrega, contrastando el código, el despliegue Docker, el README, los diagramas UML y la bitácora con los requisitos del laboratorio. Separé los pendientes para abordar primero la documentación y después implementar la interfaz y WebRTC en tareas individuales.
- **Problema:** faltaba registrar de forma completa el trabajo realizado el día de la entrega y confirmar qué partes del proyecto estaban realmente implementadas frente a las que solo aparecían como planes en el informe.
- **Solución:** se documentó el estado real sin modificar el código ya existente y se dejó una lista priorizada: interfaz web, chat visual, videollamada, transferencia de archivos, video de demostración y PDF final.
- **Problema:** al intentar validar `docker compose`, Docker Desktop no estaba iniciado y el comando no pudo conectar con su motor Linux.
- **Solución:** quedó como tarea inmediata arrancar Docker Desktop y ejecutar `docker compose up --build` antes de continuar con la versión final.
- **Uso de IA:** utilicé asistencia de IA para inspeccionar el repositorio, identificar diferencias entre el avance implementado y los requisitos del laboratorio, y organizar esta entrada de la bitácora sin modificar el código existente.

## Sesión 5 — 2026-11-29 · 0.25 h
- **Qué hice:** inicié el punto 1 del desarrollo creando una interfaz web para el chat, con nombre de usuario, estado del nodo remoto e historial visible de mensajes. Probé la interfaz en los dos nodos locales.
- **Problema:** al intentar enviar un mensaje desde el navegador, el formulario fallaba con `ReferenceError: text is not defined`; el mensaje no se enviaba.
- **Solución:** corregí el objeto enviado por WebSocket para usar la variable `texto` que contiene el mensaje escrito. Recargué la página y confirmé que el mensaje aparecía en el chat del nodo A y llegaba al navegador conectado al nodo B.
- **Uso de IA:** utilicé asistencia de IA para localizar el error a partir de los eventos del navegador, corregir la referencia y comprobar el envío de extremo a extremo.

## Sesión 6 — 2026-11-29 · 0.5 h
- **Qué hice:** implementé la videollamada con `RTCPeerConnection`, intercambio de oferta/respuesta SDP y candidatos ICE por la señalización existente, vista previa local y video remoto. Añadí aceptar/rechazar llamadas, colgar, silenciar el micrófono, apagar la cámara y avisos ante errores de permisos o desconexiones.
- **Problema:** la interfaz solo tenía controles de llamada desactivados y el servidor no tenía lógica de WebRTC; además, los eventos de medios pueden llegar antes de completar la negociación o después de colgar.
- **Solución:** implementé el ciclo de llamada en el cliente, una cola de candidatos ICE hasta disponer de descripción remota, limpieza de pistas y estado al terminar, y un aviso de reproducción cuando el navegador bloquea el autoplay con audio.
- **Validación:** probé dos navegadores conectados a los nodos locales con pistas sintéticas de audio y video. Ambos llegaron al estado WebRTC `connected` y recibieron pistas remotas activas; probé silenciar, apagar cámara y colgar, y confirmé el cierre en el otro navegador. También ejecuté `node --check`. Después, el usuario probó la llamada con cámara y micrófono reales en Opera GX y Firefox: informó que inicialmente solo Opera GX activaba los medios y luego confirmó que la prueba también funcionó en Firefox. No se probó desde redes externas; fuera de `localhost` se requiere HTTPS y puede hacer falta configurar TURN.
- **Uso de IA:** utilicé asistencia de IA para implementar el intercambio WebRTC, depurar la negociación y verificar los estados y controles en los dos navegadores.

## Sesión 7 — 2026-11-29 · duración no registrada
- **Qué hice:** implementé la transferencia de archivos entre navegadores con un `RTCDataChannel` independiente de la videollamada. Añadí fragmentación, control de flujo, progreso, verificación SHA-256 y enlace de descarga; el servidor solo retransmite la señalización.
- **Problema:** una prueba automatizada inicial intentó crear el archivo desde un contexto donde `Buffer` no estaba disponible. Además, el navegador automatizado no confirmó el evento de descarga a disco.
- **Solución:** preparé los archivos de prueba fuera del navegador y los seleccioné desde la página. Verifiqué el enlace `blob:` comprobando tamaño y SHA-256; queda sin confirmar el guardado manual en disco.
- **Validación:** transferí un archivo de 20 MiB y comprobé que el hash recibido coincidía con el original. También pasaron transferencias de un archivo vacío y uno pequeño. No se probó una interrupción deliberada durante el envío. Sin un servidor TURN, la conexión aún puede fallar en redes restrictivas.
- **Uso de IA:** utilicé asistencia de IA para implementar el canal de datos, diagnosticar el problema de la automatización y comprobar transferencias de distintos tamaños.

## Sesión 8 — 2026-11-29 · duración no registrada
- **Qué hice:** añadí el anuncio del nombre elegido por cada usuario para mostrarlo en la tarjeta del contacto, el encabezado del chat, el avatar y la etiqueta del video remoto.
- **Problema:** la interfaz mantenía el texto genérico «Usuario remoto» porque el nombre del otro navegador no se anunciaba al conectarse. En una primera prueba, el navegador que se conectó más tarde no recibió el perfil que el otro nodo ya había enviado.
- **Solución:** añadí un mensaje de perfil a la señalización y el almacenamiento del último perfil recibido en cada nodo, para entregarlo a los navegadores que se conectan después. El nombre también se vuelve a anunciar cuando cambia.
- **Validación:** probé dos nodos con los nombres «Tomas» y «Angie»; cada lado mostró correctamente el nombre del otro, incluso al conectar uno de los navegadores más tarde. Pasaron `node --check`, `git diff --check` y la revisión de errores del editor.
- **Uso de IA:** utilicé asistencia de IA para implementar el intercambio de perfiles, detectar la condición de carrera y probar el flujo entre dos nodos.

## Sesión 9 — 2026-11-29 · duración no registrada
- **Qué hice:** reconstruí y levanté los dos servicios de Docker Compose con los cambios recientes de intercambio de nombres.
- **Problema:** la imagen anterior del servidor rechazaba el mensaje `profile`. Al intentar iniciar Compose, el puerto anfitrión 8082 también estaba ocupado por otro proceso `node server.js` iniciado desde la terminal de VS Code.
- **Solución:** se detuvo ese proceso desde su terminal y se inició Compose con reconstrucción (`docker compose up --build -d`), para que ambos contenedores incluyeran la versión actual del servidor.
- **Validación:** `nodo-a` y `nodo-b` quedaron activos; los endpoints `/health` informaron `peerConnected: true` en ambos y un navegador conectado a cada nodo.
- **Uso de IA:** utilicé asistencia de IA para identificar el proceso que ocupaba el puerto, explicar el error de la imagen anterior y verificar el estado de los contenedores.

## Sesión 10 — 2026-11-29 · duración no registrada
- **Qué hice:** configuré Caddy para publicar los dos nodos por HTTPS en la red local y documenté cómo exportar y confiar la CA local en los dispositivos.
- **Problema:** Caddy necesitaba resolver las solicitudes TLS dirigidas a una IP sin SNI; además, los navegadores no confían automáticamente en la CA privada.
- **Solución:** añadí `default_sni` a la configuración y reinicié Caddy. Documenté la instalación de la raíz pública en Windows, Android e iOS/iPadOS; la clave privada permanece dentro del volumen Docker.
- **Validación:** la configuración de Caddy pasó `caddy validate`. Con la raíz CA proporcionada explícitamente, HTTPS respondió correctamente en los puertos 8443 y 8444; también se verificó un intercambio de perfiles por WebSocket seguro entre ambos nodos. El navegador aún mostró `ERR_CERT_AUTHORITY_INVALID` porque la raíz no se ha instalado en su almacén de confianza; `curl.exe` también reportó estado de revocación desconocido. Falta instalar y confiar la raíz en dispositivos físicos y probar allí cámara, llamada y transferencia.
- **Uso de IA:** utilicé asistencia de IA para configurar y validar el proxy HTTPS, probar la señalización WSS y documentar la instalación de la CA.

## Sesión 11 — 2026-11-30 · duración no registrada
- **Qué hice:** añadí la opción para compartir pantalla durante una videollamada y actualizar la vista previa local. La pantalla reemplaza temporalmente el video de la cámara que recibe el otro usuario; al detenerla, se restaura la cámara. Actualicé el README y el guion de demostración.
- **Problema:** compartir pantalla requiere permiso explícito del usuario y no está disponible en todos los navegadores o dispositivos. Además, la vista previa local de cámara está espejada y no debe espejar el contenido compartido.
- **Solución:** usé `getDisplayMedia()` desde la acción del usuario y `RTCRtpSender.replaceTrack()` para cambiar la pista sin renegociar la llamada. Añadí estado accesible al control, restauración de cámara y mensajes cuando se cancela el permiso o falla la operación; la vista previa de pantalla no se espeja. Se conserva el audio del micrófono y no se captura el audio del sistema.
- **Validación:** pasaron `node --check` para el cliente y el servidor y `git diff --check`. En el navegador probé el estado de inicio y detención con pistas de video simuladas y un emisor WebRTC simulado: confirmó el cambio de vista previa y la restauración de cámara. También probé que al cancelar el permiso la llamada permanece activa y aparece un aviso. Falta validar la pista compartida en una llamada real entre dos dispositivos.
- **Uso de IA:** utilicé asistencia de IA para implementar compartir pantalla, revisar los estados y documentar las limitaciones y pruebas pendientes.

## Sesión 12 — 2026-11-30 · duración no registrada
- **Qué hice:** implementé la videollamada grupal en malla, con salas, roster dinámico, conexiones WebRTC por pareja, señalización dirigida entre participantes y controles para crear, unirse y salir. Integré compartir pantalla en todas las conexiones de quien comparte y el arbitraje para permitir una sola pantalla por sala. Añadí control de bitrate y una cuadrícula adaptable.
- **Problema:** la señalización de una sala debe distinguir a cada participante y enrutar ofertas, respuestas y candidatos ICE por destino; además, las entradas, salidas y solicitudes simultáneas de pantalla deben mantener un estado coherente entre nodos.
- **Solución:** usé IDs de participante y un iniciador determinista por pareja para evitar ofertas simultáneas. El servidor mantiene el roster en el nodo propietario y retransmite snapshots, señales dirigidas y el control de pantalla al otro nodo.
- **Validación:** pasaron `node --check` para cliente y servidor, `git diff --check` y `docker compose config` con y sin el perfil LAN. Una prueba automatizada con cuatro clientes WebSocket confirmó roster de cuatro, entrega de señal dirigida, un único ganador de dos solicitudes simultáneas de pantalla y roster de tres tras una salida. Probé en navegador la creación de sala con una pista de video sintética y revisé la interfaz en escritorio y ancho móvil. **Pendiente:** demostrar audio/video y pantalla reales entre cuatro navegadores/dispositivos, repartidos entre ambos nodos; la prueba automatizada no reemplaza esa sustentación.
- **Uso de IA:** utilicé asistencia de IA para implementar la coordinación de salas y la malla, verificar el protocolo y actualizar las instrucciones de prueba y el guion.

## Sesión 13 — 2026-11-30 · duración no registrada
- **Qué hice:** preparé manuales de apoyo con los comandos para ejecutar y probar el proyecto, además del guion para la demostración en video. Añadí el enlace del video a la sección correspondiente del README: https://youtu.be/MzT-kvnQ7EY.
- **Validación:** comprobé la videollamada grupal con cuatro participantes. El video de demostración quedó enlazado desde el README.
- **Uso de IA:** utilicé asistencia de IA para organizar y redactar los materiales de apoyo y dar formato al enlace del video en el README.