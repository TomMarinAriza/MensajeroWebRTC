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
const videoStage = document.querySelector('#videoStage');
const localVideo = document.querySelector('#localVideo');
const remoteVideo = document.querySelector('#remoteVideo');
const remoteVideoName = document.querySelector('#remoteVideoName');
const incomingCall = document.querySelector('#incomingCall');
const incomingCallText = document.querySelector('#incomingCallText');
const acceptCallButton = document.querySelector('#acceptCallButton');
const rejectCallButton = document.querySelector('#rejectCallButton');
const fileButton = document.querySelector('#fileButton');
const fileInput = document.querySelector('#fileInput');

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
let fileTransfer = null;
let pendingFileIceCandidates = [];
let fileDisconnectTimer = null;
let remoteUserName = 'Usuario remoto';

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
  callButton.disabled = !conectado || callStarting || Boolean(peerConnection) || Boolean(incomingOffer);
  hangupButton.disabled = !peerConnection;
  muteButton.disabled = !localStream || !localStream.getAudioTracks().length;
  cameraButton.disabled = !localStream || !localStream.getVideoTracks().length;
  fileButton.disabled = !conectado || Boolean(fileTransfer);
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

  if (mensaje.type !== 'presence' && mensaje.type !== 'ack' && mensaje.type !== 'error') {
    actualizarNombreRemoto(mensaje.from);
  }

  if (mensaje.type === 'chat') {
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
fileButton.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  const archivo = fileInput.files?.[0];
  fileInput.value = '';
  if (archivo) iniciarEnvioArchivo(archivo);
});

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
