// Servidor de señalización del mensajero WebRTC — Primer avance (sin interfaz)
//
// Cada nodo (contenedor) corre este mismo programa. Tiene dos rutas WebSocket:
//   /cliente -> donde se conectan los usuarios locales (navegadores o clientes de prueba).
//   /par     -> donde se conecta el OTRO nodo para enviarle mensajes.
//
// Cada nodo abre una conexión SALIENTE hacia el otro nodo usando su NOMBRE de servicio
// (ej. ws://nodo-b:8080/par). El DNS interno de Docker traduce ese nombre a la IP.
// Nunca hay una IP escrita en el código: todo llega por variables de entorno.

const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { WebSocketServer, WebSocket } = require('ws');

const NOMBRE_NODO = process.env.NODE_NAME || 'nodo-local';
const PUERTO = parseInt(process.env.PORT || '8080', 10);
const URL_PAR = process.env.PEER_URL || ''; // ej. ws://nodo-b:8080/par
const NOMBRE_PAR = process.env.PEER_NAME || (() => {
  try { return new URL(URL_PAR).hostname; } catch { return ''; }
})();
const REINTENTO_MS = 2000;
const MAX_PARTICIPANTES_SALA = 8;

// El servidor acepta perfiles, chat y señalización WebRTC, pero solo retransmite sus contenidos.
const TIPOS = new Set([
  'profile', 'chat', 'offer', 'answer', 'ice', 'hangup', 'presence',
  'file-offer', 'file-answer', 'file-ice', 'file-hangup',
  'room-create', 'room-join', 'room-leave', 'room-list',
  'room-signal', 'room-share-start', 'room-share-stop',
]);

function log(...args) {
  console.log(`[${new Date().toISOString()}] [${NOMBRE_NODO}]`, ...args);
}

function crearMensaje(tipo, datos = {}) {
  return {
    id: crypto.randomUUID(),
    type: tipo,
    from: datos.from || NOMBRE_NODO,
    to: datos.to || null,
    origin: NOMBRE_NODO,
    payload: datos.payload ?? null,
    ts: Date.now(),
  };
}

// ---------- Clientes locales ----------
const clientes = new Set();

function enviarAClientes(msg) {
  const texto = JSON.stringify(msg);
  for (const c of clientes) if (c.readyState === WebSocket.OPEN) c.send(texto);
}

const salas = new Map();
const membresiasSala = new Map();
const socketsParticipante = new Map();

// ---------- Conexión saliente hacia el otro nodo ----------
let socketPar = null;
let parConectado = false;
let perfilPar = null;
const pendientes = []; // mensajes que esperan a que el par esté disponible

function conectarAlPar() {
  if (!URL_PAR) {
    log('PEER_URL vacío: este nodo funciona solo.');
    return;
  }
  log(`Conectando al par en ${URL_PAR} ...`);
  socketPar = new WebSocket(URL_PAR, { headers: { 'x-node-name': NOMBRE_NODO } });

  socketPar.on('open', () => {
    parConectado = true;
    log(`Conectado al par ${URL_PAR}`);
    enviarAClientes(crearMensaje('presence', { payload: { peer: 'online' } }));
    while (pendientes.length) socketPar.send(pendientes.shift());
  });

  socketPar.on('close', () => {
    if (parConectado) {
      log('Se perdió la conexión con el par.');
      enviarAClientes(crearMensaje('presence', { payload: { peer: 'offline' } }));
      limpiarSalasPorCaidaDelPar();
    }
    parConectado = false;
    perfilPar = null;
    setTimeout(conectarAlPar, REINTENTO_MS); // reconexión automática
  });

  socketPar.on('error', (err) => {
    log(`No se pudo conectar al par (${err.code || err.message}); reintento en ${REINTENTO_MS} ms`);
  });
}

function enviarAlPar(msg, encolar = true) {
  const texto = JSON.stringify(msg);
  if (parConectado && socketPar.readyState === WebSocket.OPEN) {
    socketPar.send(texto);
    return true;
  }
  if (encolar) pendientes.push(texto);
  return false;
}

function enviarEvento(ws, tipo, payload, from = NOMBRE_NODO) {
  if (ws?.readyState !== WebSocket.OPEN) return false;
  ws.send(JSON.stringify(crearMensaje(tipo, { from, payload })));
  return true;
}

function enviarInternoSala(accion, payload) {
  return enviarAlPar(crearMensaje('room-internal', { payload: { action: accion, ...payload } }), false);
}

function obtenerPropietarioSala(roomId) {
  if (typeof roomId !== 'string' || roomId.length > 80 || !/^[a-zA-Z0-9-]+$/.test(roomId)) return null;
  if (roomId.startsWith(`${NOMBRE_NODO}-`)) return NOMBRE_NODO;
  if (NOMBRE_PAR && roomId.startsWith(`${NOMBRE_PAR}-`)) return NOMBRE_PAR;
  return null;
}

function salaComoPayload(sala) {
  return {
    roomId: sala.id,
    participants: [...sala.participants.values()],
    screenSharerId: sala.screenSharerId,
  };
}

function enviarEstadoSala(ws, sala, participantId) {
  enviarEvento(ws, 'room-state', { ...salaComoPayload(sala), participantId });
}

function notificarEstadoSala(sala) {
  const nodosRemotos = new Set();
  for (const participante of sala.participants.values()) {
    if (participante.node === NOMBRE_NODO) {
      enviarEstadoSala(socketsParticipante.get(participante.id), sala, participante.id);
    } else {
      nodosRemotos.add(participante.node);
    }
  }
  if (nodosRemotos.size) enviarInternoSala('snapshot', salaComoPayload(sala));
}

function borrarMembresiaSala(ws) {
  const membresia = membresiasSala.get(ws);
  if (!membresia) return null;
  membresiasSala.delete(ws);
  socketsParticipante.delete(membresia.participantId);
  return membresia;
}

function enviarErrorSala(ws, reason) {
  enviarEvento(ws, 'room-error', { reason });
}

function enviarAParticipante(participante, mensaje) {
  if (participante.node === NOMBRE_NODO) {
    enviarEvento(socketsParticipante.get(participante.id), mensaje.type, mensaje.payload, mensaje.from);
    return true;
  }
  return enviarInternoSala('deliver', {
    participantId: participante.id,
    roomId: mensaje.payload?.roomId,
    message: mensaje,
  });
}

function crearMiembro(ws, roomId, owner, nombre) {
  const participante = {
    id: crypto.randomUUID(),
    name: (typeof nombre === 'string' ? nombre.trim() : '').slice(0, 30) || 'Usuario',
    node: NOMBRE_NODO,
  };
  membresiasSala.set(ws, { roomId, owner, participantId: participante.id });
  socketsParticipante.set(participante.id, ws);
  return participante;
}

function salirDeSala(ws, notificarCliente = true) {
  const membresia = membresiasSala.get(ws);
  if (!membresia) return;
  const sala = salas.get(membresia.roomId);
  if (membresia.owner === NOMBRE_NODO && sala) {
    sala.participants.delete(membresia.participantId);
    if (sala.screenSharerId === membresia.participantId) sala.screenSharerId = null;
    if (sala.participants.size) notificarEstadoSala(sala);
    else salas.delete(sala.id);
  } else if (membresia.owner !== NOMBRE_NODO) {
    enviarInternoSala('leave', { roomId: membresia.roomId, participantId: membresia.participantId });
  }
  borrarMembresiaSala(ws);
  if (notificarCliente) enviarEvento(ws, 'room-left', { roomId: membresia.roomId });
}

function iniciarSala(ws, type, payload) {
  if (membresiasSala.has(ws)) {
    enviarErrorSala(ws, 'Sal de la sala actual antes de entrar o crear otra.');
    return;
  }

  if (type === 'room-create') {
    const id = `${NOMBRE_NODO}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const participante = crearMiembro(ws, id, NOMBRE_NODO, payload.from);
    const sala = { id, participants: new Map([[participante.id, participante]]), screenSharerId: null };
    salas.set(id, sala);
    notificarEstadoSala(sala);
    return;
  }

  const roomId = typeof payload.roomId === 'string' ? payload.roomId.trim() : '';
  const owner = obtenerPropietarioSala(roomId);
  if (!owner) {
    enviarErrorSala(ws, 'El código de sala no es válido para estos nodos.');
    return;
  }

  const participante = crearMiembro(ws, roomId, owner, payload.from);
  if (owner === NOMBRE_NODO) {
    const sala = salas.get(roomId);
    if (!sala) {
      borrarMembresiaSala(ws);
      enviarErrorSala(ws, 'No se encontró esa sala. Verifica el código.');
      return;
    }
    if (sala.participants.size >= MAX_PARTICIPANTES_SALA) {
      borrarMembresiaSala(ws);
      enviarErrorSala(ws, `La sala alcanzó el límite de ${MAX_PARTICIPANTES_SALA} participantes.`);
      return;
    }
    sala.participants.set(participante.id, participante);
    notificarEstadoSala(sala);
    return;
  }

  const enviado = enviarInternoSala('join', { roomId, participant: participante });
  if (!enviado) {
    borrarMembresiaSala(ws);
    enviarErrorSala(ws, 'El nodo propietario de la sala no está conectado.');
  }
}

function procesarSenalSala(ws, payload) {
  const membresia = membresiasSala.get(ws);
  if (!membresia || payload.roomId !== membresia.roomId || typeof payload.to !== 'string') return;
  const señal = payload.signal;
  if (!señal || !['offer', 'answer', 'ice'].includes(señal.kind)) return;

  const mensaje = {
    type: 'room-signal',
    from: NOMBRE_NODO,
    payload: {
      roomId: membresia.roomId,
      fromParticipantId: membresia.participantId,
      to: payload.to,
      signal: señal,
    },
  };

  if (membresia.owner !== NOMBRE_NODO) {
    enviarInternoSala('signal', { ...mensaje.payload });
    return;
  }

  const sala = salas.get(membresia.roomId);
  const emisor = sala?.participants.get(membresia.participantId);
  const destinatario = sala?.participants.get(payload.to);
  if (!emisor || !destinatario) return;
  mensaje.from = emisor.name;
  enviarAParticipante(destinatario, {
    type: 'room-signal',
    from: emisor.name,
    payload: {
      roomId: sala.id,
      fromParticipantId: emisor.id,
      signal: señal,
    },
  });
}

function procesarControlPantalla(ws, type, payload) {
  const membresia = membresiasSala.get(ws);
  if (!membresia || payload.roomId !== membresia.roomId) return;
  const accion = type === 'room-share-start' ? 'share-start' : 'share-stop';
  const datos = {
    roomId: membresia.roomId,
    participantId: membresia.participantId,
    requestId: payload.requestId,
  };
  if (membresia.owner !== NOMBRE_NODO) {
    enviarInternoSala(accion, datos);
    return;
  }
  procesarControlPantallaPropietario(datos);
}

function procesarControlPantallaPropietario({ roomId, participantId, requestId, notifyNode = '' }) {
  const sala = salas.get(roomId);
  const participante = sala?.participants.get(participantId);
  if (!sala || !participante) return;
  if (notifyNode) participante.node = notifyNode;

  if (requestId) {
    const concedido = !sala.screenSharerId || sala.screenSharerId === participantId;
    if (concedido) {
      sala.screenSharerId = participantId;
      notificarEstadoSala(sala);
    }
    enviarAParticipante(participante, {
      type: 'room-share-response',
      from: NOMBRE_NODO,
      payload: { roomId, requestId, granted: concedido, sharerId: sala.screenSharerId },
    });
  } else if (sala.screenSharerId === participantId) {
    sala.screenSharerId = null;
    notificarEstadoSala(sala);
  }
}

function procesarMensajeInternoSala(payload) {
  if (!payload || typeof payload.action !== 'string') return;
  if (payload.action === 'join') {
    const sala = salas.get(payload.roomId);
    const participante = payload.participant;
    if (!sala || !participante?.id || !participante.name || participante.node !== NOMBRE_PAR) {
      enviarInternoSala('deliver', {
        participantId: participante?.id,
        roomId: payload.roomId,
        message: { type: 'room-error', from: NOMBRE_NODO, payload: { reason: 'No se encontró la sala.' } },
      });
      return;
    }
    if (sala.participants.size >= MAX_PARTICIPANTES_SALA) {
      enviarInternoSala('deliver', {
        participantId: participante.id,
        roomId: payload.roomId,
        message: { type: 'room-error', from: NOMBRE_NODO, payload: { reason: `La sala alcanzó el límite de ${MAX_PARTICIPANTES_SALA} participantes.` } },
      });
      return;
    }
    sala.participants.set(participante.id, participante);
    notificarEstadoSala(sala);
  } else if (payload.action === 'leave') {
    const sala = salas.get(payload.roomId);
    if (!sala) return;
    sala.participants.delete(payload.participantId);
    if (sala.screenSharerId === payload.participantId) sala.screenSharerId = null;
    if (sala.participants.size) notificarEstadoSala(sala);
    else salas.delete(sala.id);
  } else if (payload.action === 'snapshot') {
    for (const [ws, membresia] of membresiasSala) {
      if (membresia.roomId === payload.roomId) {
        enviarEvento(ws, 'room-state', { ...payload, participantId: membresia.participantId });
      }
    }
  } else if (payload.action === 'list') {
    const sala = salas.get(payload.roomId);
    if (sala?.participants.has(payload.participantId)) notificarEstadoSala(sala);
  } else if (payload.action === 'deliver') {
    const ws = socketsParticipante.get(payload.participantId);
    const membresia = ws && membresiasSala.get(ws);
    if (membresia?.roomId === payload.roomId && payload.message?.type) {
      enviarEvento(ws, payload.message.type, payload.message.payload, payload.message.from || NOMBRE_NODO);
    }
  } else if (payload.action === 'signal') {
    const sala = salas.get(payload.roomId);
    const emisor = sala?.participants.get(payload.fromParticipantId);
    const destinatario = sala?.participants.get(payload.to);
    if (emisor && emisor.node === NOMBRE_PAR && destinatario) {
      enviarAParticipante(destinatario, {
        type: 'room-signal',
        from: emisor.name,
        payload: {
          roomId: sala.id,
          fromParticipantId: emisor.id,
          signal: payload.signal,
        },
      });
    }
  } else if (payload.action === 'share-start' || payload.action === 'share-stop') {
    procesarControlPantallaPropietario({
      roomId: payload.roomId,
      participantId: payload.participantId,
      requestId: payload.action === 'share-start' ? payload.requestId : '',
      notifyNode: NOMBRE_PAR,
    });
  }
}

function limpiarSalasPorCaidaDelPar() {
  for (const sala of salas.values()) {
    let cambio = false;
    for (const participante of sala.participants.values()) {
      if (participante.node === NOMBRE_PAR) {
        sala.participants.delete(participante.id);
        if (sala.screenSharerId === participante.id) sala.screenSharerId = null;
        cambio = true;
      }
    }
    if (cambio) {
      if (sala.participants.size) notificarEstadoSala(sala);
      else salas.delete(sala.id);
    }
  }

  for (const [ws, membresia] of membresiasSala) {
    if (membresia.owner === NOMBRE_PAR) {
      borrarMembresiaSala(ws);
      enviarEvento(ws, 'room-left', { roomId: membresia.roomId, reason: 'Se perdió la conexión entre nodos.' });
    }
  }
}

function procesarMensajeSala(type, payload, wsCliente) {
  if (type === 'room-create' || type === 'room-join') {
    iniciarSala(wsCliente, type, payload);
  } else if (type === 'room-leave') {
    salirDeSala(wsCliente);
  } else if (type === 'room-list') {
    const membresia = membresiasSala.get(wsCliente);
    const sala = membresia && membresia.owner === NOMBRE_NODO ? salas.get(membresia.roomId) : null;
    if (sala) enviarEstadoSala(wsCliente, sala, membresia.participantId);
    else if (membresia) enviarInternoSala('list', { roomId: membresia.roomId, participantId: membresia.participantId });
  } else if (type === 'room-signal') {
    procesarSenalSala(wsCliente, payload);
  } else if (type === 'room-share-start' || type === 'room-share-stop') {
    procesarControlPantalla(wsCliente, type, payload);
  }
}

// ---------- Procesamiento de un mensaje que llega de un cliente local ----------
function procesarDeCliente(datos, wsCliente) {
  let entrada;
  try {
    entrada = JSON.parse(datos);
  } catch {
    // Si alguien escribe texto plano en wscat, lo tratamos como chat.
    entrada = { type: 'chat', payload: { text: datos.toString() } };
  }
  if (!TIPOS.has(entrada.type)) {
    wsCliente.send(JSON.stringify(crearMensaje('error', { payload: { reason: `tipo desconocido: ${entrada.type}` } })));
    return;
  }
  if (entrada.type.startsWith('room-')) {
    procesarMensajeSala(entrada.type, { ...(entrada.payload || {}), from: entrada.from }, wsCliente);
    wsCliente.send(JSON.stringify({ type: 'ack', id: crypto.randomUUID(), delivered: true }));
    return;
  }
  const msg = crearMensaje(entrada.type, entrada);
  log(`ENVIADO   -> par | ${msg.type} | ${JSON.stringify(msg.payload)}`);
  const entregado = enviarAlPar(msg);
  if (!entregado) log('El par no está disponible: mensaje en cola.');
  wsCliente.send(JSON.stringify({ type: 'ack', id: msg.id, delivered: entregado }));
}

// ---------- Servidor HTTP + WebSocket ----------
const servidor = http.createServer((req, res) => {
  // GET /health: estado del nodo.  POST /send: enviar un chat con curl.
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ node: NOMBRE_NODO, peer: URL_PAR, peerConnected: parConectado, clients: clientes.size }));
  }
  if (req.method === 'POST' && req.url === '/send') {
    let cuerpo = '';
    req.on('data', (c) => (cuerpo += c));
    req.on('end', () => {
      let texto;
      try { texto = JSON.parse(cuerpo).text; } catch { texto = cuerpo; }
      const msg = crearMensaje('chat', { from: 'curl', payload: { text: texto } });
      log(`ENVIADO   -> par | chat (HTTP) | ${JSON.stringify(msg.payload)}`);
      const entregado = enviarAlPar(msg);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: msg.id, delivered: entregado }));
    });
    return;
  }
  if (req.method === 'GET' || req.method === 'HEAD') {
    const ruta = new URL(req.url, 'http://x').pathname;
    const relativa = ruta === '/' ? 'index.html' : ruta.replace(/^\/+/, '');
    const segura = path.resolve(__dirname, 'public', relativa);
    if (!segura.startsWith(path.resolve(__dirname, 'public') + path.sep) && segura !== path.resolve(__dirname, 'public', 'index.html')) {
      res.writeHead(403);
      return res.end('Acceso denegado\n');
    }
    fs.readFile(segura, (error, contenido) => {
      if (error) {
        res.writeHead(error.code === 'ENOENT' ? 404 : 500);
        return res.end(error.code === 'ENOENT' ? 'Archivo no encontrado\n' : 'Error interno\n');
      }
      const tipos = {
        '.html': 'text/html; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.js': 'text/javascript; charset=utf-8',
        '.svg': 'image/svg+xml',
        '.png': 'image/png',
      };
      res.writeHead(200, { 'Content-Type': tipos[path.extname(segura)] || 'application/octet-stream' });
      res.end(req.method === 'HEAD' ? undefined : contenido);
    });
    return;
  }
  res.writeHead(404);
  res.end('Ruta no encontrada\n');
});

const wssClientes = new WebSocketServer({ noServer: true });
const wssPar = new WebSocketServer({ noServer: true });

servidor.on('upgrade', (req, socket, head) => {
  const ruta = new URL(req.url, 'http://x').pathname;
  if (ruta === '/cliente') wssClientes.handleUpgrade(req, socket, head, (ws) => wssClientes.emit('connection', ws, req));
  else if (ruta === '/par') wssPar.handleUpgrade(req, socket, head, (ws) => wssPar.emit('connection', ws, req));
  else socket.destroy();
});

wssClientes.on('connection', (ws) => {
  clientes.add(ws);
  log(`Cliente local conectado (total: ${clientes.size})`);
  ws.send(JSON.stringify(crearMensaje('presence', { payload: { peer: parConectado ? 'online' : 'offline' } })));
  if (perfilPar) ws.send(JSON.stringify(perfilPar));
  ws.on('message', (datos) => procesarDeCliente(datos, ws));
  ws.on('close', () => {
    salirDeSala(ws, false);
    clientes.delete(ws);
    log(`Cliente local desconectado (total: ${clientes.size})`);
  });
});

wssPar.on('connection', (ws, req) => {
  const quien = req.headers['x-node-name'] || req.socket.remoteAddress;
  log(`El nodo ${quien} se conectó a /par`);
  ws.on('message', (datos) => {
    let msg;
    try { msg = JSON.parse(datos); } catch { return log('Mensaje del par inválido, descartado'); }
    log(`RECIBIDO  <- ${msg.origin} | ${msg.type} | ${JSON.stringify(msg.payload)}`);
    if (msg.type === 'room-internal') {
      procesarMensajeInternoSala(msg.payload);
      return;
    }
    if (msg.type === 'profile') perfilPar = msg;
    enviarAClientes(msg); // se entrega a los usuarios conectados a este nodo
  });
  ws.on('close', () => log(`El nodo ${quien} cerró su conexión a /par`));
});

servidor.listen(PUERTO, () => {
  log(`Servidor de señalización escuchando en el puerto ${PUERTO}`);
  conectarAlPar();
});

// Apagado limpio cuando Docker detiene el contenedor
let cerrando = false;
function apagar(senal) {
  if (cerrando) return;
  cerrando = true;
  log(`${senal} recibido, cerrando conexiones.`);
  if (socketPar) { socketPar.removeAllListeners('close'); socketPar.terminate(); }
  for (const ws of [...wssClientes.clients, ...wssPar.clients]) ws.terminate();
  servidor.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
}
process.on('SIGTERM', () => apagar('SIGTERM'));
process.on('SIGINT', () => apagar('SIGINT'));
