const messages = document.querySelector('#messages');
const messageForm = document.querySelector('#messageForm');
const messageInput = document.querySelector('#messageInput');
const userName = document.querySelector('#userName');
const peerStatus = document.querySelector('#peerStatus');
const peerAvatar = document.querySelector('#peerAvatar');
const peerName = document.querySelector('#peerName');
const nodeName = document.querySelector('#nodeName');
const conversationTitle = document.querySelector('#conversationTitle');
const callStatus = document.querySelector('#callStatus');
const callButton = document.querySelector('#callButton');
const hangupButton = document.querySelector('#hangupButton');
const muteButton = document.querySelector('#muteButton');
const cameraButton = document.querySelector('#cameraButton');
const screenShareButton = document.querySelector('#screenShareButton');
const videoStage = document.querySelector('#videoStage');
const localVideo = document.querySelector('#localVideo');
const localVideoName = document.querySelector('#localVideoName');
const remoteVideo = document.querySelector('#remoteVideo');
const remoteVideoName = document.querySelector('#remoteVideoName');
const incomingCall = document.querySelector('#incomingCall');
const incomingCallText = document.querySelector('#incomingCallText');
const acceptCallButton = document.querySelector('#acceptCallButton');
const rejectCallButton = document.querySelector('#rejectCallButton');
const fileButton = document.querySelector('#fileButton');
const fileInput = document.querySelector('#fileInput');
const roomStatus = document.querySelector('#roomStatus');
const roomCodeInput = document.querySelector('#roomCodeInput');
const roomCreateButton = document.querySelector('#roomCreateButton');
const roomJoinButton = document.querySelector('#roomJoinButton');
const roomLeaveButton = document.querySelector('#roomLeaveButton');
const roomParticipants = document.querySelector('#roomParticipants');
const groupVideoGrid = document.querySelector('#groupVideoGrid');

const protocolo = location.protocol === 'https:' ? 'wss:' : 'ws:';
const socket = new WebSocket(`${protocolo}//${location.host}/cliente`);
const iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];
let peerConnection = null;
let localStream = null;
let videoSender = null;
let screenStream = null;
let incomingOffer = null;
let pendingIceCandidates = [];
let peerConnected = false;
let callStarting = false;
let screenShareStarting = false;
let disconnectTimer = null;
let fileTransfer = null;
let pendingFileIceCandidates = [];
let fileDisconnectTimer = null;
let remoteUserName = 'Usuario remoto';
let roomState = null;
let roomLocalStream = null;
let roomScreenStream = null;
let roomScreenStarting = false;
let roomJoinPending = false;
let roomJoinTimeout = null;
const roomPeers = new Map();
const roomTiles = new Map();
const roomShareRequests = new Map();

const FILE_CHUNK_SIZE = 16 * 1024;
const FILE_BUFFERED_AMOUNT_LIMIT = 256 * 1024;

function quitarEstadoVacio() {
  const empty = messages.querySelector('.empty-state');
  if (empty) empty.remove();
}

function agregarMensaje(texto, autor, propio = false) {
  if (autor !== 'Sistema') quitarEstadoVacio();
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
  const enSala = Boolean(roomState || roomJoinPending);
  const streamLocal = localStream || roomLocalStream;
  const compartiendo = screenStream || roomScreenStream;
  const salaShareOcupada = roomState?.screenSharerId && roomState.screenSharerId !== roomState.participantId;
  callButton.disabled = !conectado || callStarting || Boolean(peerConnection) || Boolean(incomingOffer) || enSala;
  hangupButton.disabled = !peerConnection;
  muteButton.disabled = !streamLocal || !streamLocal.getAudioTracks().length;
  cameraButton.disabled = !streamLocal || !streamLocal.getVideoTracks().length || Boolean(compartiendo);
  screenShareButton.disabled = screenShareStarting || roomScreenStarting
    || (roomState
      ? !roomLocalStream || roomState.participants.length < 2 || Boolean(salaShareOcupada)
      : !peerConnection || !videoSender);
  fileButton.disabled = !conectado || Boolean(fileTransfer);
  const roomActionsDisabled = socket.readyState !== WebSocket.OPEN || enSala
    || Boolean(peerConnection) || callStarting || Boolean(incomingOffer);
  roomCreateButton.disabled = roomActionsDisabled;
  roomJoinButton.disabled = roomActionsDisabled;
  roomCodeInput.disabled = Boolean(roomState || roomJoinPending);
  roomLeaveButton.disabled = !roomState || roomJoinPending;
}

function mostrarEstadoLlamada(texto) {
  callStatus.textContent = texto;
  if (texto === 'En llamada' || texto === 'Compartiendo pantalla' || texto.startsWith('Llamada conectada.')) {
    callStatus.dataset.state = 'active';
  } else if (/llamando|entrante|conectando|solicitando|inestable/i.test(texto)) {
    callStatus.dataset.state = 'pending';
  } else {
    callStatus.dataset.state = 'idle';
  }
}

function actualizarControlCompartirPantalla(compartiendo) {
  const etiqueta = compartiendo ? 'Dejar de compartir pantalla' : 'Compartir pantalla';
  screenShareButton.classList.toggle('is-screen-sharing', compartiendo);
  screenShareButton.title = etiqueta;
  screenShareButton.setAttribute('aria-label', etiqueta);
  screenShareButton.setAttribute('aria-pressed', String(compartiendo));
  localVideo.classList.toggle('screen-preview', compartiendo);
  localVideoName.textContent = compartiendo ? 'Tu pantalla' : 'Tú';
  const localTile = roomState && roomTiles.get(roomState.participantId);
  if (localTile) {
    localTile.video.classList.toggle('screen-preview', compartiendo);
    actualizarEtiquetaTile(localTile, roomState.participantId);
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

function actualizarNombreRemoto(nombre) {
  if (typeof nombre !== 'string') return;
  const nombreLimpio = Array.from(nombre.trim()).slice(0, 30).join('');
  if (!nombreLimpio) return;

  remoteUserName = nombreLimpio;
  peerName.textContent = nombreLimpio;
  conversationTitle.textContent = nombreLimpio;
  remoteVideoName.textContent = nombreLimpio;
  peerAvatar.textContent = Array.from(nombreLimpio)[0].toLocaleUpperCase();
}

function publicarPerfil() {
  if (socket.readyState !== WebSocket.OPEN || !peerConnected) return;
  socket.send(JSON.stringify({
    type: 'profile',
    from: userName.value.trim() || 'Usuario',
  }));
}

function enviarMensajeSala(type, payload = {}) {
  if (socket.readyState !== WebSocket.OPEN) {
    throw new Error('Se perdió la conexión con el servidor de señalización.');
  }
  socket.send(JSON.stringify({
    type,
    from: userName.value.trim() || 'Usuario',
    payload,
  }));
}

function actualizarEtiquetaTile(tile, participantId) {
  const participante = roomState?.participants.find((item) => item.id === participantId);
  if (!participante) return;
  const esPropio = participantId === roomState.participantId;
  const comparte = participantId === roomState.screenSharerId;
  tile.label.textContent = `${participante.name || 'Usuario'}${esPropio ? ' (tú)' : ''}${comparte ? ' · comparte pantalla' : ''}`;
  tile.element.classList.toggle('is-local', esPropio);
  tile.element.classList.toggle('is-screen-sharer', comparte);
}

function obtenerTileSala(participantId, participante) {
  let tile = roomTiles.get(participantId);
  if (tile) return tile;

  const element = document.createElement('div');
  element.className = 'video-tile group-video-tile';
  const video = document.createElement('video');
  video.autoplay = true;
  video.playsInline = true;
  video.muted = participantId === roomState?.participantId;
  video.controls = !video.muted;
  const label = document.createElement('span');
  element.append(video, label);
  tile = { element, video, label };
  roomTiles.set(participantId, tile);
  groupVideoGrid.append(element);
  actualizarEtiquetaTile(tile, participantId);
  if (participante.stream) video.srcObject = participante.stream;
  return tile;
}

function actualizarListaSala() {
  roomParticipants.replaceChildren();
  for (const participante of roomState.participants) {
    const item = document.createElement('li');
    item.textContent = `${participante.name || 'Usuario'}${participante.id === roomState.participantId ? ' (tú)' : ''}`;
    if (participante.id === roomState.screenSharerId) {
      item.classList.add('is-sharing');
      item.textContent += ' · comparte pantalla';
    }
    roomParticipants.append(item);
  }
  roomParticipants.hidden = false;
  groupVideoGrid.dataset.count = String(roomState.participants.length);
}

function mostrarErrorSala(texto) {
  roomStatus.textContent = texto;
  agregarMensaje(texto, 'Sistema');
}

function detenerRelojEntradaSala() {
  if (roomJoinTimeout) {
    clearTimeout(roomJoinTimeout);
    roomJoinTimeout = null;
  }
}

function detenerMediosSala() {
  if (roomScreenStream) {
    for (const track of roomScreenStream.getTracks()) track.stop();
    roomScreenStream = null;
  }
  if (roomLocalStream) {
    for (const track of roomLocalStream.getTracks()) track.stop();
    roomLocalStream = null;
  }
}

function cerrarPeerSala(participantId) {
  const peer = roomPeers.get(participantId);
  if (!peer) return;
  if (peer.disconnectTimer) clearTimeout(peer.disconnectTimer);
  peer.connection.onicecandidate = null;
  peer.connection.ontrack = null;
  peer.connection.oniceconnectionstatechange = null;
  peer.connection.close();
  roomPeers.delete(participantId);
  const tile = roomTiles.get(participantId);
  if (tile) tile.element.remove();
  roomTiles.delete(participantId);
}

function limpiarSala(estado = 'No estás en una sala.') {
  detenerRelojEntradaSala();
  for (const participantId of roomPeers.keys()) cerrarPeerSala(participantId);
  for (const [requestId, solicitud] of roomShareRequests) {
    clearTimeout(solicitud.timeout);
    solicitud.reject(new Error('La sala se cerró antes de autorizar la pantalla compartida.'));
    roomShareRequests.delete(requestId);
  }
  detenerMediosSala();
  roomState = null;
  roomJoinPending = false;
  roomScreenStarting = false;
  for (const tile of roomTiles.values()) tile.element.remove();
  roomTiles.clear();
  groupVideoGrid.replaceChildren();
  groupVideoGrid.hidden = true;
  delete groupVideoGrid.dataset.count;
  roomParticipants.replaceChildren();
  roomParticipants.hidden = true;
  actualizarControlCompartirPantalla(false);
  muteButton.classList.remove('is-muted');
  muteButton.title = 'Silenciar micrófono';
  muteButton.setAttribute('aria-label', muteButton.title);
  cameraButton.classList.remove('is-camera-off');
  cameraButton.title = 'Desactivar cámara';
  cameraButton.setAttribute('aria-label', cameraButton.title);
  roomStatus.textContent = estado;
  actualizarControles();
}

async function limitarAnchoBandaSala(sender) {
  const parameters = sender.getParameters();
  if (!parameters.encodings?.length) {
    agregarMensaje('El navegador no permite configurar el ancho de banda de video para esta conexión.', 'Sistema');
    return;
  }
  const cantidad = roomState?.participants.length || 2;
  const maxBitrate = cantidad >= 6 ? 180000 : cantidad >= 4 ? 250000 : 500000;
  parameters.encodings[0].maxBitrate = maxBitrate;
  parameters.encodings[0].scaleResolutionDownBy = cantidad >= 4 ? 1.5 : 1.25;
  try {
    await sender.setParameters(parameters);
  } catch (error) {
    const fallback = sender.getParameters();
    if (fallback.encodings?.length) {
      fallback.encodings[0].maxBitrate = maxBitrate;
      try {
        await sender.setParameters(fallback);
        return;
      } catch (fallbackError) {
        agregarMensaje(`No se pudo limitar el ancho de banda de video: ${fallbackError.message}`, 'Sistema');
        return;
      }
    }
    agregarMensaje(`No se pudo limitar el ancho de banda de video: ${error.message}`, 'Sistema');
  }
}

function enviarSenalSala(to, signal) {
  if (!roomState) return;
  enviarMensajeSala('room-signal', { roomId: roomState.roomId, to, signal });
}

function crearPeerSala(participantId) {
  const existente = roomPeers.get(participantId);
  if (existente) return existente;

  const connection = new RTCPeerConnection({ iceServers });
  const peer = {
    connection,
    stream: new MediaStream(),
    videoSender: null,
    pendingIceCandidates: [],
    disconnectTimer: null,
    bandwidthSetup: Promise.resolve(),
  };
  roomPeers.set(participantId, peer);

  for (const track of roomLocalStream.getTracks()) {
    const trackToSend = track.kind === 'video' && roomScreenStream
      ? roomScreenStream.getVideoTracks()[0]
      : track;
    const streamToSend = trackToSend === track ? roomLocalStream : roomScreenStream;
    const sender = connection.addTrack(trackToSend, streamToSend);
    if (track.kind === 'video') {
      peer.videoSender = sender;
      peer.bandwidthSetup = limitarAnchoBandaSala(sender);
    }
  }

  connection.onicecandidate = (evento) => {
    if (!evento.candidate || roomPeers.get(participantId) !== peer) return;
    try {
      enviarSenalSala(participantId, { kind: 'ice', candidate: evento.candidate });
    } catch (error) {
      mostrarErrorSala(`No se pudo enviar un candidato ICE: ${error.message}`);
    }
  };

  connection.ontrack = (evento) => {
    if (roomPeers.get(participantId) !== peer) return;
    peer.stream = evento.streams[0] || peer.stream;
    if (!evento.streams[0] && !peer.stream.getTracks().includes(evento.track)) {
      peer.stream.addTrack(evento.track);
    }
    const participante = roomState?.participants.find((item) => item.id === participantId);
    const tile = obtenerTileSala(participantId, participante || {});
    tile.video.srcObject = peer.stream;
    tile.video.play().catch(() => {
      roomStatus.textContent = 'Toca un video para permitir su reproducción.';
    });
  };

  connection.oniceconnectionstatechange = () => {
    const state = connection.iceConnectionState;
    if (state === 'connected' || state === 'completed') {
      if (peer.disconnectTimer) {
        clearTimeout(peer.disconnectTimer);
        peer.disconnectTimer = null;
      }
    } else if (state === 'disconnected') {
      if (peer.disconnectTimer) clearTimeout(peer.disconnectTimer);
      peer.disconnectTimer = setTimeout(() => {
        if (connection.iceConnectionState === 'disconnected') {
          roomStatus.textContent = 'Conexión de un participante inestable; intentando recuperar…';
        }
      }, 5000);
    } else if (state === 'failed') {
      roomStatus.textContent = 'No se pudo establecer una conexión con un participante.';
    }
  };

  return peer;
}

async function iniciarOfertaSala(participantId, peer) {
  await peer.bandwidthSetup;
  if (!roomState || roomPeers.get(participantId) !== peer || peer.connection.signalingState !== 'stable') return;
  const offer = await peer.connection.createOffer();
  await peer.connection.setLocalDescription(offer);
  enviarSenalSala(participantId, { kind: 'offer', description: peer.connection.localDescription });
}

function reconciliarPeersSala() {
  const participantes = new Set(roomState.participants.map((participante) => participante.id));
  for (const participantId of roomPeers.keys()) {
    if (!participantes.has(participantId)) cerrarPeerSala(participantId);
  }
  for (const participante of roomState.participants) {
    if (participante.id === roomState.participantId) continue;
    const tile = obtenerTileSala(participante.id, participante);
    actualizarEtiquetaTile(tile, participante.id);
    if (roomPeers.has(participante.id)) continue;
    const peer = crearPeerSala(participante.id);
    if (roomState.participantId.localeCompare(participante.id) < 0) {
      iniciarOfertaSala(participante.id, peer).catch((error) => {
        mostrarErrorSala(`No se pudo iniciar una conexión con ${participante.name || 'un participante'}: ${error.message}`);
      });
    }
  }
}

function procesarEstadoSala(payload) {
  if (typeof payload.roomId !== 'string' || typeof payload.participantId !== 'string'
    || !Array.isArray(payload.participants)) return;
  if (roomState && roomState.roomId !== payload.roomId) return;
  if (!payload.participants.some((participante) => participante.id === payload.participantId)) return;

  const cantidadAnterior = roomState?.participants.length || 0;
  detenerRelojEntradaSala();
  roomJoinPending = false;
  roomState = {
    roomId: payload.roomId,
    participantId: payload.participantId,
    participants: payload.participants,
    screenSharerId: payload.screenSharerId || null,
  };
  roomCodeInput.value = payload.roomId;
  videoStage.hidden = true;
  groupVideoGrid.hidden = false;
  actualizarListaSala();
  const nombreSharer = roomState.participants.find((item) => item.id === roomState.screenSharerId)?.name;

  const localParticipant = roomState.participants.find((participante) => participante.id === roomState.participantId);
  const localTile = obtenerTileSala(roomState.participantId, localParticipant || {});
  localTile.video.srcObject = roomScreenStream || roomLocalStream;
  actualizarEtiquetaTile(localTile, roomState.participantId);
  const cantidad = roomState.participants.length;
  if (cantidadAnterior !== cantidad) {
    for (const peer of roomPeers.values()) {
      if (!peer.videoSender) continue;
      peer.bandwidthSetup = peer.bandwidthSetup.then(() => limitarAnchoBandaSala(peer.videoSender));
    }
  }
  reconciliarPeersSala();
  roomStatus.textContent = `Sala ${roomState.roomId} · ${cantidad} ${cantidad === 1 ? 'participante' : 'participantes'}${nombreSharer ? ` · ${nombreSharer} comparte pantalla` : ''}`;
  actualizarControles();
}

async function entrarSala(type) {
  if (roomJoinPending || roomState) return;
  if (peerConnection || incomingOffer || callStarting) {
    mostrarErrorSala('Termina la llamada individual antes de entrar a una sala grupal.');
    return;
  }
  const roomId = roomCodeInput.value.trim();
  if (type === 'room-join' && !roomId) {
    roomStatus.textContent = 'Escribe el código de la sala.';
    roomCodeInput.focus();
    return;
  }

  roomJoinPending = true;
  roomStatus.textContent = 'Solicitando acceso a cámara y micrófono…';
  actualizarControles();
  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Este navegador necesita un origen seguro (localhost o HTTPS) para acceder a la cámara.');
    }
    roomLocalStream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 20 } },
    });
    if (socket.readyState !== WebSocket.OPEN) {
      throw new Error('No hay conexión con el servidor de señalización.');
    }
    enviarMensajeSala(type, type === 'room-join' ? { roomId } : {});
    roomStatus.textContent = 'Conectando a la sala…';
    roomJoinTimeout = setTimeout(() => {
      if (!roomJoinPending) return;
      limpiarSala('No se recibió respuesta del servidor. Verifica el código y vuelve a intentar.');
    }, 12000);
  } catch (error) {
    limpiarSala('No estás en una sala.');
    mostrarErrorSala(`No se pudo entrar a la sala: ${error.message}`);
  }
}

async function vaciarCandidatosSala(peer) {
  const candidatos = peer.pendingIceCandidates;
  peer.pendingIceCandidates = [];
  for (const candidate of candidatos) {
    try {
      await peer.connection.addIceCandidate(candidate);
    } catch (error) {
      agregarMensaje(`No se pudo agregar un candidato ICE de la sala: ${error.message}`, 'Sistema');
    }
  }
}

async function procesarSenalSala(mensaje) {
  const payload = mensaje.payload || {};
  const from = payload.fromParticipantId;
  const signal = payload.signal;
  if (!roomState || payload.roomId !== roomState.roomId || typeof from !== 'string'
    || !signal || !['offer', 'answer', 'ice'].includes(signal.kind)) return;
  const participante = roomState.participants.find((item) => item.id === from);
  if (!participante) return;
  const peer = crearPeerSala(from);

  if (signal.kind === 'ice') {
    if (!signal.candidate) return;
    if (!peer.connection.remoteDescription) {
      peer.pendingIceCandidates.push(signal.candidate);
    } else {
      try {
        await peer.connection.addIceCandidate(signal.candidate);
      } catch (error) {
        agregarMensaje(`No se pudo agregar un candidato ICE de la sala: ${error.message}`, 'Sistema');
      }
    }
    return;
  }

  await peer.bandwidthSetup;
  await peer.connection.setRemoteDescription(signal.description);
  await vaciarCandidatosSala(peer);
  if (signal.kind === 'offer') {
    const answer = await peer.connection.createAnswer();
    await peer.connection.setLocalDescription(answer);
    enviarSenalSala(from, { kind: 'answer', description: peer.connection.localDescription });
  }
}

function solicitarPermisoPantallaSala(requestId) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      roomShareRequests.delete(requestId);
      reject(new Error('El servidor no respondió a la solicitud para compartir pantalla.'));
    }, 10000);
    roomShareRequests.set(requestId, { resolve, reject, timeout });
    try {
      enviarMensajeSala('room-share-start', { roomId: roomState.roomId, requestId });
    } catch (error) {
      clearTimeout(timeout);
      roomShareRequests.delete(requestId);
      reject(error);
    }
  });
}

function procesarRespuestaPantallaSala(payload) {
  const solicitud = roomShareRequests.get(payload.requestId);
  if (!solicitud) return;
  clearTimeout(solicitud.timeout);
  roomShareRequests.delete(payload.requestId);
  solicitud.resolve(payload);
}

async function iniciarCompartirPantallaSala() {
  if (!roomState || roomScreenStarting || roomScreenStream) return;
  if (!navigator.mediaDevices?.getDisplayMedia) {
    mostrarErrorSala('Este navegador no permite compartir pantalla. Usa un navegador compatible y un origen seguro (localhost o HTTPS).');
    return;
  }

  roomScreenStarting = true;
  actualizarControles();
  let captura = null;
  let permisoSolicitado = false;
  const sendersReemplazados = [];
  try {
    captura = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    const screenTrack = captura.getVideoTracks()[0];
    if (!screenTrack) throw new Error('No se recibió una pista de video de la pantalla.');
    if (!roomState) throw new Error('Saliste de la sala antes de compartir la pantalla.');

    const requestId = crearIdTransferencia();
    permisoSolicitado = true;
    const respuesta = await solicitarPermisoPantallaSala(requestId);
    if (!respuesta.granted) throw new Error('Otra persona ya está compartiendo pantalla en esta sala.');
    roomScreenStream = captura;
    screenTrack.addEventListener('ended', () => {
      detenerCompartirPantallaSala().catch((error) => {
        agregarMensaje(`No se pudo detener la pantalla compartida: ${error.message}`, 'Sistema');
      });
    }, { once: true });

    for (const peer of roomPeers.values()) {
      if (!peer.videoSender) continue;
      await peer.videoSender.replaceTrack(screenTrack);
      sendersReemplazados.push(peer);
    }
    const localTile = roomTiles.get(roomState.participantId);
    if (localTile) localTile.video.srcObject = captura;
    actualizarControlCompartirPantalla(true);
    procesarEstadoSala({
      roomId: roomState.roomId,
      participantId: roomState.participantId,
      participants: roomState.participants,
      screenSharerId: roomState.participantId,
    });
    if (screenTrack.readyState === 'ended') await detenerCompartirPantallaSala();
  } catch (error) {
    const cameraTrack = roomLocalStream?.getVideoTracks()[0];
    for (const peer of sendersReemplazados) {
      if (!cameraTrack || peer.connection.signalingState === 'closed') continue;
      try {
        await peer.videoSender.replaceTrack(cameraTrack);
      } catch (restoreError) {
        agregarMensaje(`No se pudo restaurar la cámara de un participante: ${restoreError.message}`, 'Sistema');
      }
    }
    if (permisoSolicitado && roomState) {
      try {
        enviarMensajeSala('room-share-stop', { roomId: roomState.roomId });
      } catch (notifyError) {
        agregarMensaje(`No se pudo liberar el permiso de pantalla: ${notifyError.message}`, 'Sistema');
      }
    }
    if (captura) {
      for (const track of captura.getTracks()) track.stop();
    }
    roomScreenStream = null;
    const localTile = roomState && roomTiles.get(roomState.participantId);
    if (localTile) localTile.video.srcObject = roomLocalStream;
    actualizarControlCompartirPantalla(false);
    const detalle = error.name === 'NotAllowedError'
      ? 'Se canceló o denegó el permiso para compartir pantalla.'
      : error.message;
    mostrarErrorSala(`No se pudo compartir pantalla: ${detalle}`);
  } finally {
    roomScreenStarting = false;
    actualizarControles();
  }
}

async function detenerCompartirPantallaSala() {
  const captura = roomScreenStream;
  if (!captura) return;
  roomScreenStarting = true;
  actualizarControles();
  roomScreenStream = null;
  const cameraTrack = roomLocalStream?.getVideoTracks()[0];
  const fallos = [];
  try {
    for (const peer of roomPeers.values()) {
      if (!peer.videoSender || !cameraTrack || peer.connection.signalingState === 'closed') continue;
      try {
        await peer.videoSender.replaceTrack(cameraTrack);
      } catch (error) {
        fallos.push(error.message);
      }
    }
    if (roomState && socket.readyState === WebSocket.OPEN) {
      try {
        enviarMensajeSala('room-share-stop', { roomId: roomState.roomId });
      } catch (error) {
        fallos.push(error.message);
      }
    }
    for (const track of captura.getTracks()) track.stop();
    const localTile = roomState && roomTiles.get(roomState.participantId);
    if (localTile) localTile.video.srcObject = roomLocalStream;
    actualizarControlCompartirPantalla(false);
    if (roomState) {
      procesarEstadoSala({
        roomId: roomState.roomId,
        participantId: roomState.participantId,
        participants: roomState.participants,
        screenSharerId: null,
      });
    }
    if (fallos.length) throw new Error(`No se pudo restaurar la cámara para todos: ${fallos.join('; ')}`);
  } finally {
    roomScreenStarting = false;
    actualizarControles();
  }
}

async function salirDeSala() {
  if (!roomState) return;
  const roomId = roomState.roomId;
  roomLeaveButton.disabled = true;
  try {
    await detenerCompartirPantallaSala();
  } catch (error) {
    agregarMensaje(error.message, 'Sistema');
  }
  try {
    enviarMensajeSala('room-leave', { roomId });
  } catch (error) {
    agregarMensaje(`No se pudo avisar al servidor que saliste: ${error.message}`, 'Sistema');
  }
  limpiarSala('Saliste de la sala.');
}

function formatearTamanoArchivo(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function crearIdTransferencia() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function crearMensajeTransferencia(nombre, tamano, propio) {
  quitarEstadoVacio();
  const elemento = document.createElement('article');
  elemento.className = `message file-transfer-message${propio ? ' mine' : ''}`;

  const encabezado = document.createElement('div');
  encabezado.className = 'file-transfer-heading';
  const nombreElemento = document.createElement('strong');
  nombreElemento.className = 'file-transfer-name';
  nombreElemento.textContent = nombre;
  const tamanoElemento = document.createElement('span');
  tamanoElemento.className = 'file-transfer-size';
  tamanoElemento.textContent = formatearTamanoArchivo(tamano);
  encabezado.append(nombreElemento, tamanoElemento);

  const progreso = document.createElement('progress');
  progreso.className = 'file-progress';
  progreso.max = 100;
  progreso.value = 0;
  progreso.setAttribute('aria-label', `Progreso de ${nombre}`);

  const estado = document.createElement('span');
  estado.className = 'file-transfer-status';
  estado.setAttribute('role', 'status');
  estado.textContent = 'Preparando transferencia…';

  elemento.append(encabezado, progreso, estado);
  messages.append(elemento);
  messages.scrollTop = messages.scrollHeight;
  return { elemento, nombreElemento, tamanoElemento, progreso, estado };
}

function actualizarProgresoTransferencia(transferencia, bytes, total) {
  const porcentaje = total === 0 ? 100 : Math.min(100, (bytes / total) * 100);
  transferencia.mensaje.progreso.value = porcentaje;
  transferencia.mensaje.progreso.setAttribute(
    'aria-valuetext',
    `${Math.round(porcentaje)}%: ${formatearTamanoArchivo(bytes)} de ${formatearTamanoArchivo(total)}`,
  );
  transferencia.mensaje.estado.textContent = `${formatearTamanoArchivo(bytes)} de ${formatearTamanoArchivo(total)}`;
}

function actualizarEstadoTransferencia(transferencia, estado) {
  transferencia.mensaje.estado.textContent = estado;
}

function calcularSha256(blob) {
  if (!crypto.subtle) {
    throw new Error('Este navegador requiere localhost o HTTPS para verificar SHA-256.');
  }
  return blob.arrayBuffer()
    .then((buffer) => crypto.subtle.digest('SHA-256', buffer))
    .then((digest) => Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join(''));
}

function esperarBufferDisponible(canal) {
  if (canal.readyState !== 'open') {
    return Promise.reject(new Error('El canal de transferencia se cerró.'));
  }
  if (canal.bufferedAmount <= FILE_BUFFERED_AMOUNT_LIMIT) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const limpiar = () => {
      canal.removeEventListener('bufferedamountlow', alDesocupar);
      canal.removeEventListener('close', alCerrar);
    };
    const alDesocupar = () => {
      limpiar();
      resolve();
    };
    const alCerrar = () => {
      limpiar();
      reject(new Error('La conexión se interrumpió mientras se enviaba el archivo.'));
    };
    canal.addEventListener('bufferedamountlow', alDesocupar, { once: true });
    canal.addEventListener('close', alCerrar, { once: true });
    if (canal.bufferedAmount <= FILE_BUFFERED_AMOUNT_LIMIT) alDesocupar();
  });
}

function crearTransferenciaArchivo(transferId, role, nombre, tamano) {
  const transferencia = {
    transferId,
    role,
    nombre,
    tamano,
    tipo: 'application/octet-stream',
    hash: null,
    archivo: null,
    partes: [],
    bytesRecibidos: 0,
    metadataRecibida: false,
    estado: 'negotiating',
    peer: null,
    canal: null,
    timeoutId: null,
    mensaje: crearMensajeTransferencia(nombre, tamano, role === 'sender'),
  };
  fileTransfer = transferencia;
  actualizarControles();

  try {
    transferencia.peer = new RTCPeerConnection({ iceServers });
  } catch (error) {
    fileTransfer = null;
    transferencia.mensaje.elemento.classList.add('is-error');
    actualizarEstadoTransferencia(transferencia, `Error: No se pudo crear el canal de archivos: ${error.message}`);
    actualizarControles();
    throw new Error(`No se pudo crear el canal de archivos: ${error.message}`);
  }

  transferencia.peer.onicecandidate = (evento) => {
    if (!evento.candidate || socket.readyState !== WebSocket.OPEN || fileTransfer !== transferencia) return;
    try {
      enviarSenal('file-ice', { transferId, candidate: evento.candidate });
    } catch (error) {
      fallarTransferenciaArchivo(transferencia, error.message, { avisar: false });
    }
  };
  transferencia.peer.ondatachannel = (evento) => configurarCanalArchivo(transferencia, evento.channel);
  transferencia.peer.oniceconnectionstatechange = () => {
    const estado = transferencia.peer?.iceConnectionState;
    if (estado === 'connected' || estado === 'completed') {
      if (fileDisconnectTimer) {
        clearTimeout(fileDisconnectTimer);
        fileDisconnectTimer = null;
      }
    } else if (estado === 'disconnected') {
      if (fileDisconnectTimer) clearTimeout(fileDisconnectTimer);
      fileDisconnectTimer = setTimeout(() => {
        if (fileTransfer === transferencia && transferencia.peer?.iceConnectionState === 'disconnected') {
          fallarTransferenciaArchivo(transferencia, 'Se perdió la conexión con el otro navegador.');
        }
      }, 5000);
    } else if (estado === 'failed') {
      fallarTransferenciaArchivo(transferencia, 'No se pudo establecer la conexión entre los navegadores.');
    }
  };
  return transferencia;
}

function configurarCanalArchivo(transferencia, canal) {
  transferencia.canal = canal;
  canal.binaryType = 'arraybuffer';
  canal.bufferedAmountLowThreshold = FILE_BUFFERED_AMOUNT_LIMIT;
  canal.addEventListener('open', () => {
    if (transferencia.role === 'sender') {
      enviarArchivoPorCanal(transferencia).catch((error) => {
        fallarTransferenciaArchivo(transferencia, error.message);
      });
    }
  });
  canal.addEventListener('message', (evento) => {
    procesarMensajeCanalArchivo(transferencia, evento.data).catch((error) => {
      fallarTransferenciaArchivo(transferencia, error.message);
    });
  });
  canal.addEventListener('close', () => {
    if (fileTransfer === transferencia && transferencia.estado !== 'complete') {
      fallarTransferenciaArchivo(transferencia, 'El canal se cerró antes de completar la transferencia.');
    }
  });
  canal.addEventListener('error', () => {
    fallarTransferenciaArchivo(transferencia, 'Ocurrió un error en el canal de archivos.');
  });
}

function enviarControlArchivo(transferencia, control) {
  if (!transferencia.canal || transferencia.canal.readyState !== 'open') {
    throw new Error('El canal de archivos no está disponible.');
  }
  transferencia.canal.send(JSON.stringify({ ...control, transferId: transferencia.transferId }));
}

async function enviarArchivoPorCanal(transferencia) {
  if (fileTransfer !== transferencia || transferencia.estado !== 'negotiating') return;
  transferencia.estado = 'hashing';
  actualizarEstadoTransferencia(transferencia, 'Calculando SHA-256…');
  transferencia.hash = await calcularSha256(transferencia.archivo);
  if (fileTransfer !== transferencia) return;

  enviarControlArchivo(transferencia, {
    type: 'start',
    name: transferencia.archivo.name,
    size: transferencia.archivo.size,
    mimeType: transferencia.archivo.type || 'application/octet-stream',
    lastModified: transferencia.archivo.lastModified,
    sha256: transferencia.hash,
  });

  transferencia.estado = 'sending';
  actualizarEstadoTransferencia(transferencia, 'Enviando archivo…');
  for (let offset = 0; offset < transferencia.archivo.size;) {
    await esperarBufferDisponible(transferencia.canal);
    if (fileTransfer !== transferencia) return;
    const fin = Math.min(offset + FILE_CHUNK_SIZE, transferencia.archivo.size);
    const parte = await transferencia.archivo.slice(offset, fin).arrayBuffer();
    transferencia.canal.send(parte);
    offset += parte.byteLength;
    actualizarProgresoTransferencia(transferencia, offset, transferencia.archivo.size);
  }

  transferencia.estado = 'verifying';
  actualizarEstadoTransferencia(transferencia, 'Enviado; esperando la verificación SHA-256…');
  transferencia.timeoutId = setTimeout(() => {
    if (fileTransfer === transferencia) {
      fallarTransferenciaArchivo(transferencia, 'El otro navegador no confirmó la verificación del archivo.');
    }
  }, 120000);
}

async function enviarCandidatosArchivoPendientes(transferencia) {
  if (!transferencia.peer.remoteDescription) return;
  const candidatos = pendingFileIceCandidates.filter((item) => item.transferId === transferencia.transferId);
  pendingFileIceCandidates = pendingFileIceCandidates.filter((item) => item.transferId !== transferencia.transferId);
  for (const item of candidatos) {
    await transferencia.peer.addIceCandidate(item.candidate);
  }
}

async function verificarArchivoRecibido(transferencia) {
  transferencia.estado = 'verifying';
  actualizarEstadoTransferencia(transferencia, 'Verificando tamaño e integridad SHA-256…');
  const archivo = new Blob(transferencia.partes, { type: transferencia.tipo });
  if (archivo.size !== transferencia.tamano) {
    throw new Error('El tamaño recibido no coincide; se descartó el archivo incompleto.');
  }
  const hash = await calcularSha256(archivo);
  if (hash !== transferencia.hash) {
    throw new Error('La verificación SHA-256 falló; el archivo recibido fue descartado.');
  }

  const url = URL.createObjectURL(archivo);
  const enlace = document.createElement('a');
  const nombreDescarga = transferencia.nombre.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim() || 'archivo';
  enlace.className = 'file-download';
  enlace.href = url;
  enlace.download = nombreDescarga;
  enlace.textContent = `Descargar ${transferencia.nombre}`;
  enlace.addEventListener('click', () => {
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }, { once: true });
  transferencia.mensaje.elemento.append(enlace);

  enviarControlArchivo(transferencia, { type: 'complete', sha256: hash });
  transferencia.estado = 'awaiting-ack';
  actualizarProgresoTransferencia(transferencia, transferencia.tamano, transferencia.tamano);
  actualizarEstadoTransferencia(transferencia, 'Archivo verificado; preparando descarga…');
  transferencia.partes = [];
  transferencia.timeoutId = setTimeout(() => {
    if (fileTransfer === transferencia) {
      fallarTransferenciaArchivo(transferencia, 'No se confirmó la recepción del archivo.');
    }
  }, 120000);
}

function finalizarTransferenciaArchivo(transferencia) {
  if (transferencia.timeoutId) clearTimeout(transferencia.timeoutId);
  if (fileDisconnectTimer) {
    clearTimeout(fileDisconnectTimer);
    fileDisconnectTimer = null;
  }
  if (fileTransfer === transferencia) {
    fileTransfer = null;
    pendingFileIceCandidates = pendingFileIceCandidates.filter((item) => item.transferId !== transferencia.transferId);
  }
  if (transferencia.peer) {
    transferencia.peer.onicecandidate = null;
    transferencia.peer.ondatachannel = null;
    transferencia.peer.oniceconnectionstatechange = null;
    transferencia.peer.close();
    transferencia.peer = null;
  }
  if (transferencia.canal && transferencia.canal.readyState !== 'closed') transferencia.canal.close();
  actualizarControles();
}

function fallarTransferenciaArchivo(transferencia, razon, { avisar = true } = {}) {
  if (fileTransfer !== transferencia) return;
  transferencia.estado = 'failed';
  transferencia.mensaje.elemento.classList.add('is-error');
  actualizarEstadoTransferencia(transferencia, `Error: ${razon}`);

  if (avisar && transferencia.canal?.readyState === 'open') {
    try {
      enviarControlArchivo(transferencia, { type: 'abort', reason: razon });
    } catch (error) {
      console.error('No se pudo avisar del error por el canal de archivos:', error);
    }
  }
  if (avisar && socket.readyState === WebSocket.OPEN) {
    try {
      enviarSenal('file-hangup', { transferId: transferencia.transferId, reason: razon });
    } catch (error) {
      console.error('No se pudo avisar del error al otro nodo:', error);
    }
  }
  finalizarTransferenciaArchivo(transferencia);
}

function confirmarArchivoRecibido(transferId) {
  const transferencia = fileTransfer;
  if (transferencia?.transferId === transferId) {
    transferencia.estado = 'complete';
    actualizarEstadoTransferencia(transferencia, 'Archivo recibido y verificado correctamente.');
    finalizarTransferenciaArchivo(transferencia);
  }
}

async function procesarMensajeCanalArchivo(transferencia, datos) {
  if (typeof datos === 'string') {
    let control;
    try {
      control = JSON.parse(datos);
    } catch {
      throw new Error('Se recibió un mensaje de control inválido.');
    }
    if (control.transferId !== transferencia.transferId) return;

    if (control.type === 'start' && transferencia.role === 'receiver') {
      if (transferencia.metadataRecibida) throw new Error('El remitente envió metadatos duplicados.');
      if (typeof control.name !== 'string' || control.name.length === 0 || control.name.length > 255) {
        throw new Error('El nombre del archivo recibido no es válido.');
      }
      if (!Number.isSafeInteger(control.size) || control.size < 0) {
        throw new Error('El tamaño declarado para el archivo no es válido.');
      }
      if (typeof control.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(control.sha256)) {
        throw new Error('El hash SHA-256 del archivo no es válido.');
      }
      transferencia.metadataRecibida = true;
      transferencia.nombre = control.name;
      transferencia.tamano = control.size;
      transferencia.tipo = typeof control.mimeType === 'string' ? control.mimeType : 'application/octet-stream';
      transferencia.hash = control.sha256.toLowerCase();
      transferencia.mensaje.nombreElemento.textContent = transferencia.nombre;
      transferencia.mensaje.tamanoElemento.textContent = formatearTamanoArchivo(transferencia.tamano);
      transferencia.mensaje.progreso.setAttribute('aria-label', `Progreso de ${transferencia.nombre}`);
      transferencia.estado = 'receiving';
      actualizarEstadoTransferencia(transferencia, 'Recibiendo archivo…');
      if (transferencia.tamano === 0) await verificarArchivoRecibido(transferencia);
    } else if (control.type === 'complete' && transferencia.role === 'sender') {
      if (transferencia.estado !== 'verifying') throw new Error('La confirmación de archivo llegó fuera de secuencia.');
      if (control.sha256 !== transferencia.hash) {
        throw new Error('El hash confirmado por el receptor no coincide.');
      }
      enviarControlArchivo(transferencia, { type: 'ack' });
      transferencia.estado = 'complete';
      actualizarProgresoTransferencia(transferencia, transferencia.tamano, transferencia.tamano);
      actualizarEstadoTransferencia(transferencia, 'Envío verificado correctamente por el receptor.');
      finalizarTransferenciaArchivo(transferencia);
    } else if (control.type === 'ack' && transferencia.role === 'receiver') {
      if (transferencia.estado !== 'awaiting-ack') throw new Error('Confirmación de recepción inesperada.');
      confirmarArchivoRecibido(transferencia.transferId);
    } else if (control.type === 'abort' || control.type === 'error') {
      fallarTransferenciaArchivo(transferencia, control.reason || 'El otro navegador canceló la transferencia.', { avisar: false });
    } else {
      throw new Error('Se recibió un mensaje fuera de secuencia en la transferencia.');
    }
    return;
  }

  if (transferencia.role !== 'receiver' || !transferencia.metadataRecibida) {
    throw new Error('Se recibieron datos antes de los metadatos del archivo.');
  }
  const parte = datos instanceof ArrayBuffer ? datos : datos instanceof Blob ? await datos.arrayBuffer() : null;
  if (!parte || parte.byteLength === 0) throw new Error('Se recibió un fragmento de archivo inválido.');
  if (transferencia.bytesRecibidos + parte.byteLength > transferencia.tamano) {
    throw new Error('El remitente excedió el tamaño declarado del archivo.');
  }
  transferencia.partes.push(parte);
  transferencia.bytesRecibidos += parte.byteLength;
  actualizarProgresoTransferencia(transferencia, transferencia.bytesRecibidos, transferencia.tamano);
  if (transferencia.bytesRecibidos === transferencia.tamano) await verificarArchivoRecibido(transferencia);
}

async function procesarSenalArchivo(mensaje) {
  const payload = mensaje.payload || {};
  const transferId = payload.transferId;
  if (mensaje.type === 'file-offer') {
    if (typeof transferId !== 'string' || !payload.description) {
      throw new Error('La oferta de transferencia recibida no es válida.');
    }
    if (fileTransfer) {
      pendingFileIceCandidates = pendingFileIceCandidates.filter((item) => item.transferId !== transferId);
      enviarSenal('file-hangup', { transferId, reason: 'busy' });
      return;
    }
    const transferencia = crearTransferenciaArchivo(transferId, 'receiver', 'Archivo entrante', 0);
    try {
      await transferencia.peer.setRemoteDescription(payload.description);
      await enviarCandidatosArchivoPendientes(transferencia);
      const respuesta = await transferencia.peer.createAnswer();
      await transferencia.peer.setLocalDescription(respuesta);
      enviarSenal('file-answer', { transferId, description: transferencia.peer.localDescription });
      actualizarEstadoTransferencia(transferencia, 'Conectando para recibir el archivo…');
    } catch (error) {
      fallarTransferenciaArchivo(transferencia, error.message);
    }
  } else if (mensaje.type === 'file-answer' && fileTransfer?.role === 'sender' && transferId === fileTransfer.transferId) {
    await fileTransfer.peer.setRemoteDescription(payload.description);
    await enviarCandidatosArchivoPendientes(fileTransfer);
  } else if (mensaje.type === 'file-ice' && typeof transferId === 'string' && payload.candidate) {
    if (!fileTransfer || transferId !== fileTransfer.transferId || !fileTransfer.peer.remoteDescription) {
      if (pendingFileIceCandidates.length >= 100) {
        throw new Error('Se recibieron demasiados candidatos ICE para la transferencia.');
      }
      pendingFileIceCandidates.push({ transferId, candidate: payload.candidate });
      return;
    }
    await fileTransfer.peer.addIceCandidate(payload.candidate);
  } else if (mensaje.type === 'file-hangup' && fileTransfer?.transferId === transferId) {
    const razon = payload.reason === 'busy'
      ? 'El otro usuario ya está transfiriendo un archivo.'
      : 'El otro navegador interrumpió la transferencia.';
    fallarTransferenciaArchivo(fileTransfer, razon, { avisar: false });
  }
}

async function iniciarEnvioArchivo(archivo) {
  if (fileTransfer) {
    agregarMensaje('Espera a que termine la transferencia actual.', 'Sistema');
    return;
  }
  if (socket.readyState !== WebSocket.OPEN || !peerConnected) {
    agregarMensaje('Conecta ambos nodos antes de enviar archivos.', 'Sistema');
    return;
  }
  const transferId = crearIdTransferencia();
  let transferencia;
  try {
    transferencia = crearTransferenciaArchivo(transferId, 'sender', archivo.name, archivo.size);
    transferencia.archivo = archivo;
    transferencia.canal = transferencia.peer.createDataChannel('file-transfer', { ordered: true });
    configurarCanalArchivo(transferencia, transferencia.canal);
    actualizarEstadoTransferencia(transferencia, 'Negociando el canal seguro de archivos…');
    const oferta = await transferencia.peer.createOffer();
    await transferencia.peer.setLocalDescription(oferta);
    enviarSenal('file-offer', { transferId, description: transferencia.peer.localDescription });
  } catch (error) {
    if (transferencia) {
      fallarTransferenciaArchivo(transferencia, error.message);
    } else {
      agregarMensaje(`No se pudo preparar la transferencia: ${error.message}`, 'Sistema');
    }
  }
}

function detenerMedios() {
  if (screenStream) {
    for (const track of screenStream.getTracks()) track.stop();
    screenStream = null;
  }
  videoSender = null;
  screenShareStarting = false;
  actualizarControlCompartirPantalla(false);
  if (localStream) {
    for (const track of localStream.getTracks()) track.stop();
    localStream = null;
  }
  localVideo.srcObject = null;
  remoteVideo.srcObject = null;
  videoStage.hidden = true;
}

async function detenerCompartirPantalla() {
  const stream = screenStream;
  if (!stream) return;
  screenStream = null;
  screenShareStarting = true;
  actualizarControles();

  const cameraTrack = localStream?.getVideoTracks()[0];
  let errorRestauracion = null;
  try {
    if (peerConnection && videoSender && cameraTrack) {
      await videoSender.replaceTrack(cameraTrack);
    }
  } catch (error) {
    errorRestauracion = error;
  } finally {
    for (const track of stream.getTracks()) track.stop();
    if (localStream) localVideo.srcObject = localStream;
    actualizarControlCompartirPantalla(false);
    screenShareStarting = false;
    if (peerConnection) {
      const conectado = ['connected', 'completed'].includes(peerConnection.iceConnectionState);
      mostrarEstadoLlamada(conectado ? 'En llamada' : 'Conectando llamada…');
    }
    actualizarControles();
  }

  if (errorRestauracion) {
    throw new Error(`No se pudo restaurar la cámara: ${errorRestauracion.message}`);
  }
}

async function iniciarCompartirPantalla() {
  if (!peerConnection || !videoSender || screenShareStarting || screenStream) return;

  const llamada = peerConnection;
  const emisorVideo = videoSender;
  let captura = null;
  screenShareStarting = true;
  actualizarControles();

  try {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      throw new Error('Este navegador no permite compartir pantalla. Usa un navegador compatible y un origen seguro (localhost o HTTPS).');
    }

    mostrarEstadoLlamada('Solicitando permiso para compartir pantalla…');
    captura = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    const pistaPantalla = captura.getVideoTracks()[0];
    if (!pistaPantalla) throw new Error('No se recibió una pista de video de la pantalla.');
    if (peerConnection !== llamada || videoSender !== emisorVideo || !localStream) {
      throw new Error('La llamada terminó antes de iniciar la pantalla compartida.');
    }

    await emisorVideo.replaceTrack(pistaPantalla);
    if (peerConnection !== llamada || videoSender !== emisorVideo) {
      throw new Error('La llamada terminó antes de iniciar la pantalla compartida.');
    }

    screenStream = captura;
    pistaPantalla.addEventListener('ended', () => {
      detenerCompartirPantalla().catch((error) => {
        agregarMensaje(`No se pudo detener la pantalla compartida: ${error.message}`, 'Sistema');
      });
    }, { once: true });
    localVideo.srcObject = captura;
    actualizarControlCompartirPantalla(true);
    mostrarEstadoLlamada('Compartiendo pantalla');
    if (pistaPantalla.readyState === 'ended') await detenerCompartirPantalla();
  } catch (error) {
    if (captura && captura !== screenStream) {
      for (const track of captura.getTracks()) track.stop();
    }
    if (peerConnection) {
      const conectado = ['connected', 'completed'].includes(peerConnection.iceConnectionState);
      mostrarEstadoLlamada(conectado ? 'En llamada' : 'Conectando llamada…');
    }
    const detalle = error.name === 'NotAllowedError'
      ? 'Se canceló o denegó el permiso para compartir pantalla.'
      : error.message;
    agregarMensaje(`No se pudo compartir pantalla: ${detalle}`, 'Sistema');
  } finally {
    screenShareStarting = false;
    actualizarControles();
  }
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
  actualizarControlCompartirPantalla(false);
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
    const sender = peerConnection.addTrack(track, localStream);
    if (track.kind === 'video') videoSender = sender;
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
      mostrarEstadoLlamada(screenStream ? 'Compartiendo pantalla' : 'En llamada');
      actualizarControles();
    } else if (estado === 'disconnected') {
      mostrarEstadoLlamada('Conexión inestable; intentando reconectar…');
      if (disconnectTimer) clearTimeout(disconnectTimer);
      actualizarControles();
      disconnectTimer = setTimeout(() => {
        if (peerConnection?.iceConnectionState === 'disconnected') {
          finalizarLlamada({ mensaje: 'La llamada terminó porque se perdió la conexión.' });
        }
      }, 5000);
    } else if (estado === 'failed' || estado === 'closed') {
      finalizarLlamada({ mensaje: 'La conexión de la llamada se cerró.' });
    } else if (estado === 'checking') {
      mostrarEstadoLlamada('Conectando llamada…');
      actualizarControles();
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
    if (peerConnection || incomingOffer || callStarting || roomState || roomJoinPending) {
      enviarSenal('hangup', { reason: 'busy' });
      return;
    }
    incomingOffer = payload.description;
    incomingCallText.textContent = `${mensaje.from || remoteUserName} te está llamando`;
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

  const tiposSala = ['room-state', 'room-error', 'room-left', 'room-signal', 'room-share-response'];
  if (mensaje.type !== 'presence' && mensaje.type !== 'ack' && mensaje.type !== 'error' && !tiposSala.includes(mensaje.type)) {
    actualizarNombreRemoto(mensaje.from);
  }

  if (mensaje.type === 'room-state') {
    procesarEstadoSala(mensaje.payload || {});
  } else if (mensaje.type === 'room-error') {
    const reason = mensaje.payload?.reason || 'El servidor no pudo completar la operación de sala.';
    if (roomJoinPending) limpiarSala('No estás en una sala.');
    mostrarErrorSala(reason);
  } else if (mensaje.type === 'room-left') {
    if (roomState || roomJoinPending) {
      limpiarSala(mensaje.payload?.reason || 'Saliste de la sala.');
      if (mensaje.payload?.reason) mostrarErrorSala(mensaje.payload.reason);
    }
  } else if (mensaje.type === 'room-signal') {
    procesarSenalSala(mensaje).catch((error) => {
      mostrarErrorSala(`Error en la conexión grupal: ${error.message}`);
    });
  } else if (mensaje.type === 'room-share-response') {
    procesarRespuestaPantallaSala(mensaje.payload || {});
  } else if (mensaje.type === 'chat') {
    agregarMensaje(mensaje.payload?.text || '', mensaje.from || mensaje.origin);
  } else if (mensaje.type === 'presence') {
    peerConnected = mensaje.payload?.peer === 'online';
    peerStatus.textContent = peerConnected ? 'Conectado' : 'Desconectado';
    peerStatus.className = `status ${peerConnected ? 'online' : 'offline'}`;
    if (!peerConnected && fileTransfer) {
      fallarTransferenciaArchivo(fileTransfer, 'El otro nodo se desconectó durante la transferencia.', { avisar: false });
    }
    if (!peerConnected && (peerConnection || incomingOffer)) {
      finalizarLlamada({ mensaje: 'El otro nodo se desconectó.' });
    }
    if (peerConnected) publicarPerfil();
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
  } else if (['file-offer', 'file-answer', 'file-ice', 'file-hangup'].includes(mensaje.type)) {
    procesarSenalArchivo(mensaje).catch((error) => {
      if (fileTransfer?.transferId === mensaje.payload?.transferId) {
        fallarTransferenciaArchivo(fileTransfer, error.message);
      } else {
        agregarMensaje(`Error en la señalización de archivos: ${error.message}`, 'Sistema');
      }
    });
  }
});

socket.addEventListener('close', () => {
  peerConnected = false;
  peerStatus.textContent = 'Sin conexión';
  peerStatus.className = 'status offline';
  if (roomState || roomJoinPending) limpiarSala('Conexión con el servidor perdida.');
  finalizarLlamada();
  if (fileTransfer) {
    fallarTransferenciaArchivo(fileTransfer, 'Se perdió la conexión con el servidor de señalización.', { avisar: false });
  }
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
roomCreateButton.addEventListener('click', () => entrarSala('room-create'));
roomJoinButton.addEventListener('click', () => entrarSala('room-join'));
roomLeaveButton.addEventListener('click', salirDeSala);
roomCodeInput.addEventListener('keydown', (evento) => {
  if (evento.key === 'Enter' && !roomJoinButton.disabled) entrarSala('room-join');
});
fileButton.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  const archivo = fileInput.files?.[0];
  fileInput.value = '';
  if (archivo) iniciarEnvioArchivo(archivo);
});

muteButton.addEventListener('click', () => {
  const stream = localStream || roomLocalStream;
  if (!stream) return;
  const silenciado = stream.getAudioTracks().every((track) => !track.enabled);
  for (const track of stream.getAudioTracks()) track.enabled = silenciado;
  muteButton.classList.toggle('is-muted', !silenciado);
  muteButton.title = silenciado ? 'Silenciar micrófono' : 'Activar micrófono';
  muteButton.setAttribute('aria-label', muteButton.title);
});

cameraButton.addEventListener('click', () => {
  const stream = localStream || roomLocalStream;
  if (!stream || roomScreenStream || screenStream) return;
  const apagada = stream.getVideoTracks().every((track) => !track.enabled);
  for (const track of stream.getVideoTracks()) track.enabled = apagada;
  cameraButton.classList.toggle('is-camera-off', !apagada);
  cameraButton.title = apagada ? 'Desactivar cámara' : 'Activar cámara';
  cameraButton.setAttribute('aria-label', cameraButton.title);
});

screenShareButton.addEventListener('click', () => {
  if (roomState) {
    if (roomScreenStream) {
      detenerCompartirPantallaSala().catch((error) => {
        agregarMensaje(`No se pudo detener la pantalla compartida: ${error.message}`, 'Sistema');
      });
    } else {
      iniciarCompartirPantallaSala();
    }
  } else if (screenStream) {
    detenerCompartirPantalla().catch((error) => {
      agregarMensaje(`No se pudo detener la pantalla compartida: ${error.message}`, 'Sistema');
    });
  } else {
    iniciarCompartirPantalla();
  }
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
  if (nombre) document.title = `${nombre} — Mensajero WebRTC UTP`;
  publicarPerfil();
});

fetch('/health')
  .then((respuesta) => respuesta.json())
  .then((estado) => {
    nodeName.textContent = estado.node || 'Desconocido';
  })
  .catch(() => {
    nodeName.textContent = 'No disponible';
  });