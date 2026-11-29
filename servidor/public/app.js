const messages = document.querySelector('#messages');
const messageForm = document.querySelector('#messageForm');
const messageInput = document.querySelector('#messageInput');
const userName = document.querySelector('#userName');
const peerStatus = document.querySelector('#peerStatus');
const nodeName = document.querySelector('#nodeName');
const conversationTitle = document.querySelector('#conversationTitle');

const protocolo = location.protocol === 'https:' ? 'wss:' : 'ws:';
const socket = new WebSocket(`${protocolo}//${location.host}/cliente`);

function quitarEstadoVacio() {
  const empty = messages.querySelector('.empty-state');
  if (empty) empty.remove();
}

function agregarMensaje(texto, autor, propio = false) {
  quitarEstadoVacio();
  const elemento = document.createElement('article');
  elemento.className = `message${propio ? ' mine' : ''}`;

  const meta = document.createElement('span');
  meta.className = 'message-meta';
  meta.textContent = autor || 'Usuario';
  elemento.append(meta, document.createTextNode(texto));
  messages.append(elemento);
  messages.scrollTop = messages.scrollHeight;
}

socket.addEventListener('open', () => {
  agregarMensaje('Conectado al servidor de señalización.', 'Sistema');
});

socket.addEventListener('message', (evento) => {
  let mensaje;
  try {
    mensaje = JSON.parse(evento.data);
  } catch {
    return;
  }

  if (mensaje.type === 'chat') {
    agregarMensaje(mensaje.payload?.text || '', mensaje.from || mensaje.origin);
  } else if (mensaje.type === 'presence') {
    const conectado = mensaje.payload?.peer === 'online';
    peerStatus.textContent = conectado ? 'Conectado' : 'Desconectado';
    peerStatus.className = `status ${conectado ? 'online' : 'offline'}`;
  } else if (mensaje.type === 'ack') {
    // El mensaje local ya se añadió al enviarlo.
  } else if (mensaje.type === 'error') {
    agregarMensaje(mensaje.payload?.reason || 'Error del servidor.', 'Sistema');
  }
});

socket.addEventListener('close', () => {
  peerStatus.textContent = 'Sin conexión';
  peerStatus.className = 'status offline';
  agregarMensaje('Conexión con el servidor perdida.', 'Sistema');
});

socket.addEventListener('error', () => {
  agregarMensaje('No fue posible conectar con el servidor.', 'Sistema');
});

messageForm.addEventListener('submit', (evento) => {
  evento.preventDefault();
  const texto = messageInput.value.trim();
  if (!texto || socket.readyState !== WebSocket.OPEN) return;

  const nombre = userName.value.trim() || 'Usuario';
  socket.send(JSON.stringify({
    type: 'chat',
    from: nombre,
    payload: { text: texto },
  }));
  agregarMensaje(texto, nombre, true);
  messageInput.value = '';
  messageInput.focus();
});

userName.addEventListener('change', () => {
  const nombre = userName.value.trim();
  conversationTitle.textContent = 'Usuario remoto';
  if (nombre) document.title = `${nombre} — Mensajero WebRTC UTP`;
});

fetch('/health')
  .then((respuesta) => respuesta.json())
  .then((estado) => {
    nodeName.textContent = estado.node || 'Desconocido';
  })
  .catch(() => {
    nodeName.textContent = 'No disponible';
  });
