const messages = document.querySelector('#messages');
const messageForm = document.querySelector('#messageForm');
const messageInput = document.querySelector('#messageInput');
const userName = document.querySelector('#userName');
const peerStatus = document.querySelector('#peerStatus');
const nodeName = document.querySelector('#nodeName');
const conversationTitle = document.querySelector('#conversationTitle');
const callStatus = document.querySelector('#callStatus');
const callButton = document.querySelector('#callButton');
const hangupButton = document.querySelector('#hangupButton');
const muteButton = document.querySelector('#muteButton');
const cameraButton = document.querySelector('#cameraButton');
const videoStage = document.querySelector('#videoStage');
const localVideo = document.querySelector('#localVideo');
const remoteVideo = document.querySelector('#remoteVideo');
const incomingCall = document.querySelector('#incomingCall');
const incomingCallText = document.querySelector('#incomingCallText');
const acceptCallButton = document.querySelector('#acceptCallButton');
const rejectCallButton = document.querySelector('#rejectCallButton');

const protocolo = location.protocol === 'https:' ? 'wss:' : 'ws:';
const socket = new WebSocket(`${protocolo}//${location.host}/cliente`);
const iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];
let peerConnection = null;
let localStream = null;
let incomingOffer = null;
let pendingIceCandidates = [];
let peerConnected = false;
let callStarting = false;
let disconnectTimer = null;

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

function actualizarControles() {
  const conectado = socket.readyState === WebSocket.OPEN && peerConnected;
  callButton.disabled = !conectado || callStarting || Boolean(peerConnection) || Boolean(incomingOffer);
  hangupButton.disabled = !peerConnection;
  muteButton.disabled = !localStream || !localStream.getAudioTracks().length;
  cameraButton.disabled = !localStream || !localStream.getVideoTracks().length;
}

function mostrarEstadoLlamada(texto) {
  callStatus.textContent = texto;
  if (texto === 'En llamada' || texto.startsWith('Llamada conectada.')) {
    callStatus.dataset.state = 'active';
  } else if (/llamando|entrante|conectando|solicitando|inestable/i.test(texto)) {
    callStatus.dataset.state = 'pending';
  } else {
    callStatus.dataset.state = 'idle';
  }
}

function enviarSenal(type, payload = {}) {
  if (socket.readyState !== WebSocket.OPEN) {
    throw new Error('Se perdió la conexión con el servidor de señalización.');
  }
  socket.send(JSON.stringify({
    type,
    from: userName.value.trim() || 'Usuario',
    payload,
  }));
}

function detenerMedios() {
  if (localStream) {
    for (const track of localStream.getTracks()) track.stop();
    localStream = null;
  }
  localVideo.srcObject = null;
  remoteVideo.srcObject = null;
  videoStage.hidden = true;
}

function finalizarLlamada({ avisar = false, mensaje = '' } = {}) {
  if (avisar && socket.readyState === WebSocket.OPEN) {
    enviarSenal('hangup', { reason: 'ended' });
  }
  if (disconnectTimer) {
    clearTimeout(disconnectTimer);
    disconnectTimer = null;
  }
  if (peerConnection) {
    peerConnection.onicecandidate = null;
    peerConnection.ontrack = null;
    peerConnection.oniceconnectionstatechange = null;
    peerConnection.close();
    peerConnection = null;
  }
  detenerMedios();
  incomingOffer = null;
  pendingIceCandidates = [];
  incomingCall.hidden = true;
  muteButton.classList.remove('is-muted');
  muteButton.title = 'Silenciar micrófono';
  muteButton.setAttribute('aria-label', 'Silenciar micrófono');
  cameraButton.classList.remove('is-camera-off');
  cameraButton.title = 'Desactivar cámara';
  cameraButton.setAttribute('aria-label', 'Desactivar cámara');
  mostrarEstadoLlamada('Sin llamada');
  actualizarControles();
  if (mensaje) agregarMensaje(mensaje, 'Sistema');
}

async function agregarCandidatosPendientes() {
  if (!peerConnection || !peerConnection.remoteDescription) return;
  const candidatos = pendingIceCandidates;
  pendingIceCandidates = [];
  for (const candidato of candidatos) {
    try {
      await peerConnection.addIceCandidate(candidato);
    } catch (error) {
      agregarMensaje(`No se pudo agregar un candidato ICE: ${error.message}`, 'Sistema');
    }
  }
}

async function prepararMedios() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('El navegador no permite cámara y micrófono en este origen. Usa localhost o HTTPS.');
  }
  localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
  localVideo.srcObject = localStream;
  videoStage.hidden = false;
  actualizarControles();
}

function crearConexionPeer() {
  peerConnection = new RTCPeerConnection({ iceServers });
  for (const track of localStream.getTracks()) {
    peerConnection.addTrack(track, localStream);
  }

  peerConnection.onicecandidate = (evento) => {
    if (!evento.candidate || socket.readyState !== WebSocket.OPEN) return;
    enviarSenal('ice', { candidate: evento.candidate });
  };

  peerConnection.ontrack = (evento) => {
    remoteVideo.srcObject = evento.streams[0] || new MediaStream([evento.track]);
    videoStage.hidden = false;
    remoteVideo.play().catch(() => {
      if (!peerConnection || !remoteVideo.srcObject) return;
      mostrarEstadoLlamada('Llamada conectada. Toca el video para reproducirlo.');
    });
  };

  peerConnection.oniceconnectionstatechange = () => {
    const estado = peerConnection?.iceConnectionState;
    if (estado === 'connected' || estado === 'completed') {
      if (disconnectTimer) {
        clearTimeout(disconnectTimer);
        disconnectTimer = null;
      }
      mostrarEstadoLlamada('En llamada');
    } else if (estado === 'disconnected') {
      mostrarEstadoLlamada('Conexión inestable; intentando reconectar…');
      if (disconnectTimer) clearTimeout(disconnectTimer);
      disconnectTimer = setTimeout(() => {
        if (peerConnection?.iceConnectionState === 'disconnected') {
          finalizarLlamada({ mensaje: 'La llamada terminó porque se perdió la conexión.' });
        }
      }, 5000);
    } else if (estado === 'failed' || estado === 'closed') {
      finalizarLlamada({ mensaje: 'La conexión de la llamada se cerró.' });
    } else if (estado === 'checking') {
      mostrarEstadoLlamada('Conectando llamada…');
    }
  };

  actualizarControles();
}

async function iniciarLlamada() {
  if (callStarting || peerConnection || incomingOffer) return;
  callStarting = true;
  actualizarControles();
  try {
    mostrarEstadoLlamada('Solicitando acceso a cámara y micrófono…');
    await prepararMedios();
    crearConexionPeer();
    const oferta = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(oferta);
    enviarSenal('offer', { description: peerConnection.localDescription });
    mostrarEstadoLlamada('Llamando…');
  } catch (error) {
    finalizarLlamada();
    agregarMensaje(`No se pudo iniciar la llamada: ${error.message}`, 'Sistema');
  } finally {
    callStarting = false;
    actualizarControles();
  }
}

async function aceptarLlamada() {
  if (!incomingOffer) return;
  const oferta = incomingOffer;
  incomingCall.hidden = true;
  try {
    mostrarEstadoLlamada('Solicitando acceso a cámara y micrófono…');
    await prepararMedios();
    crearConexionPeer();
    await peerConnection.setRemoteDescription(oferta);
    await agregarCandidatosPendientes();
    const respuesta = await peerConnection.createAnswer();
    await peerConnection.setLocalDescription(respuesta);
    enviarSenal('answer', { description: peerConnection.localDescription });
    incomingOffer = null;
    mostrarEstadoLlamada(['connected', 'completed'].includes(peerConnection.iceConnectionState) ? 'En llamada' : 'Conectando llamada…');
    actualizarControles();
  } catch (error) {
    finalizarLlamada({ avisar: true });
    agregarMensaje(`No se pudo aceptar la llamada: ${error.message}`, 'Sistema');
  }
}

async function procesarSenal(mensaje) {
  const payload = mensaje.payload || {};
  if (mensaje.type === 'offer') {
    if (peerConnection || incomingOffer || callStarting) {
      enviarSenal('hangup', { reason: 'busy' });
      return;
    }
    incomingOffer = payload.description;
    incomingCallText.textContent = `${mensaje.from || 'Usuario remoto'} te está llamando`;
    incomingCall.hidden = false;
    mostrarEstadoLlamada('Llamada entrante');
    actualizarControles();
  } else if (mensaje.type === 'answer' && peerConnection) {
    await peerConnection.setRemoteDescription(payload.description);
    await agregarCandidatosPendientes();
    mostrarEstadoLlamada(['connected', 'completed'].includes(peerConnection.iceConnectionState) ? 'En llamada' : 'Conectando llamada…');
  } else if (mensaje.type === 'ice' && payload.candidate) {
    if (!peerConnection || !peerConnection.remoteDescription) {
      pendingIceCandidates.push(payload.candidate);
    } else {
      try {
        await peerConnection.addIceCandidate(payload.candidate);
      } catch (error) {
        agregarMensaje(`No se pudo agregar un candidato ICE: ${error.message}`, 'Sistema');
      }
    }
  } else if (mensaje.type === 'hangup') {
    const texto = payload.reason === 'busy'
      ? 'El otro usuario está ocupado.'
      : 'El otro usuario terminó la llamada.';
    finalizarLlamada({ mensaje: texto });
  }
}

socket.addEventListener('open', () => {
  agregarMensaje('Conectado al servidor de señalización.', 'Sistema');
  actualizarControles();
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
    peerConnected = mensaje.payload?.peer === 'online';
    peerStatus.textContent = peerConnected ? 'Conectado' : 'Desconectado';
    peerStatus.className = `status ${peerConnected ? 'online' : 'offline'}`;
    if (!peerConnected && (peerConnection || incomingOffer)) {
      finalizarLlamada({ mensaje: 'El otro nodo se desconectó.' });
    }
    actualizarControles();
  } else if (mensaje.type === 'ack') {
    // El mensaje local ya se añadió al enviarlo.
  } else if (mensaje.type === 'error') {
    agregarMensaje(mensaje.payload?.reason || 'Error del servidor.', 'Sistema');
  } else if (['offer', 'answer', 'ice', 'hangup'].includes(mensaje.type)) {
    procesarSenal(mensaje).catch((error) => {
      finalizarLlamada();
      agregarMensaje(`Error en la señalización de llamada: ${error.message}`, 'Sistema');
    });
  }
});

socket.addEventListener('close', () => {
  peerConnected = false;
  peerStatus.textContent = 'Sin conexión';
  peerStatus.className = 'status offline';
  finalizarLlamada();
  actualizarControles();
  agregarMensaje('Conexión con el servidor perdida.', 'Sistema');
});

socket.addEventListener('error', () => {
  agregarMensaje('No fue posible conectar con el servidor.', 'Sistema');
});

callButton.addEventListener('click', iniciarLlamada);
hangupButton.addEventListener('click', () => finalizarLlamada({ avisar: true }));
acceptCallButton.addEventListener('click', aceptarLlamada);
rejectCallButton.addEventListener('click', () => finalizarLlamada({ avisar: true, mensaje: 'Llamada rechazada.' }));

muteButton.addEventListener('click', () => {
  if (!localStream) return;
  const silenciado = localStream.getAudioTracks().every((track) => !track.enabled);
  for (const track of localStream.getAudioTracks()) track.enabled = silenciado;
  muteButton.classList.toggle('is-muted', !silenciado);
  muteButton.title = silenciado ? 'Silenciar micrófono' : 'Activar micrófono';
  muteButton.setAttribute('aria-label', muteButton.title);
});

cameraButton.addEventListener('click', () => {
  if (!localStream) return;
  const apagada = localStream.getVideoTracks().every((track) => !track.enabled);
  for (const track of localStream.getVideoTracks()) track.enabled = apagada;
  cameraButton.classList.toggle('is-camera-off', !apagada);
  cameraButton.title = apagada ? 'Desactivar cámara' : 'Activar cámara';
  cameraButton.setAttribute('aria-label', cameraButton.title);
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
