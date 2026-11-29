# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Estudiantes y evaluadores que prueban el chat y la videollamada entre dos nodos del laboratorio.

## Product Purpose

Permitir probar mensajería de texto y comunicación de audio/video entre navegadores conectados a dos nodos de señalización.

## Positioning

La señalización entre nodos coordina la sesión; audio y video se transmiten entre los navegadores mediante WebRTC.

## Operating Context

Se ejecuta como dos nodos, normalmente en Docker, y se prueba desde dos navegadores. La interfaz y sus mensajes están en español.

## Capabilities and Constraints

- El chat de texto y las llamadas WebRTC son las funciones disponibles que deben conservarse.
- El servidor Node.js sirve HTML, CSS y JavaScript estáticos y retransmite señalización WebSocket.
- El audio y video requieren un origen seguro para el acceso a cámara y micrófono; `localhost` es válido para la prueba local.
- Esta iteración cambia únicamente la apariencia; no debe alterar el comportamiento existente.

## Brand Commitments

- Mantener el producto en español.
- La referencia a Discord aplica solo a la sensación visual de una interfaz de conversación; no implica copiar su identidad ni cambiar las funciones.
- Usar una paleta fría.

## Evidence on Hand

- La interfaz y el código están en `servidor/public/`.
- El usuario confirmó pruebas de llamada con cámara y micrófono en Opera GX y Firefox.

## Product Principles

- Mantener claros el estado de conexión y el estado de llamada.
- Hacer visibles y fáciles de reconocer los controles de conversación y llamada.
- Preservar el chat y la llamada como flujos existentes, sin añadir comportamiento en un cambio visual.
