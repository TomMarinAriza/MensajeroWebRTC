---
name: "Mensajero UTP"
description: "Interfaz de mensajería y videollamada WebRTC en español con una paleta fría de pizarra, índigo y cian."
colors:
  page: "#0b1020"
  sidebar: "#151e31"
  surface: "#1a263b"
  surface-raised: "#202d45"
  surface-hover: "#293852"
  border: "#2c3a55"
  text: "#e5edf9"
  muted: "#a4b3ca"
  subtle: "#8799b5"
  indigo: "#8295ff"
  indigo-hover: "#a1aeff"
  cyan: "#42d6c8"
  danger: "#ed7482"
  danger-surface: "#572d39"
typography:
  title:
    fontFamily: "Manrope, sans-serif"
    fontSize: "19px"
    fontWeight: 700
    lineHeight: 1.3
  body:
    fontFamily: "Manrope, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Manrope, sans-serif"
    fontSize: "11px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "0.1em"
rounded:
  sm: "8px"
  md: "12px"
  lg: "13px"
  xl: "19px"
spacing:
  xs: "8px"
  sm: "10px"
  md: "12px"
  lg: "14px"
  xl: "20px"
  xxl: "26px"
components:
  button-primary:
    backgroundColor: "{colors.indigo}"
    textColor: "#11182a"
    rounded: "{rounded.md}"
    size: "44px"
  button-primary-hover:
    backgroundColor: "{colors.indigo-hover}"
    textColor: "#11182a"
    rounded: "{rounded.md}"
    size: "44px"
  button-danger:
    backgroundColor: "{colors.danger-surface}"
    textColor: "#ffdce0"
    rounded: "{rounded.md}"
    size: "42px"
  input:
    backgroundColor: "#151f33"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    height: "46px"
  peer-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.lg}"
    padding: "13px"
  message:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.lg}"
    padding: "11px 14px"
  message-mine:
    backgroundColor: "#303e69"
    textColor: "#f0f3ff"
    rounded: "{rounded.lg}"
    padding: "11px 14px"
---

# Design System: Mensajero UTP

## Overview

**Creative North Star: "La consola fría de laboratorio"**

La interfaz usa una densidad operativa y una atmósfera de pizarra oscura: superficies azuladas, texto frío y acentos precisos mantienen la mensajería y las llamadas como tareas principales. La paleta es deliberadamente contenida; el índigo identifica acciones de llamada y envío, mientras el cian comunica presencia y actividad.

La composición privilegia escaneo rápido, estados visibles y controles reconocibles. Las superficies se separan por tono y bordes finos en lugar de elevarse con sombras.

**Key Characteristics:**
- Pizarra fría con contraste alto y acentos índigo/cian.
- Contenedores compactos, bordes discretos y esquinas moderadamente redondeadas.
- Controles cuadrados de 40–44px con iconografía lineal.
- Español como lenguaje visible y estado de conexión como señal persistente.

## Colors

La identidad fría se construye sobre una pizarra casi negra, una cadena tonal de superficies azules y dos acentos con funciones diferentes.

### Primary
- **Indigo de acción** (#8295ff): botón de llamada, envío y bordes de foco activos.
- **Indigo de acción elevado** (#a1aeff): hover de los controles primarios.

### Secondary
- **Cian de presencia** (#42d6c8): conexión en línea, estado activo y caret de entrada.

### Neutral
- **Pizarra de página** (#0b1020): fondo principal de la aplicación.
- **Azul de barra lateral** (#151e31): superficie lateral y fondo del encabezado.
- **Azul de superficie** (#1a263b): tarjetas, mensajes recibidos y contenedor vacío.
- **Azul elevado** (#202d45): controles secundarios y fondo de inputs elevados.
- **Azul de hover** (#293852): estado elevado de controles secundarios.
- **Borde frío** (#2c3a55): separación estructural normal.
- **Texto principal** (#e5edf9): títulos, mensajes y nombres.
- **Texto atenuado** (#a4b3ca): contexto secundario y estados.
- **Texto discreto** (#8799b5): etiquetas y subtítulos.

### Danger
- **Rosa de peligro** (#ed7482): semántica visual reservada para estados peligrosos.
- **Superficie de colgar** (#572d39): fondo del control de fin de llamada.

## Typography

**Display Font:** Manrope, sans-serif  
**Body Font:** Manrope, sans-serif  
**Label Font:** Manrope, sans-serif

**Character:** Tipografía única y geométrica con peso variable, usada en pesos medios y altos para jerarquía compacta sin cambiar de familia.

### Hierarchy
- **Title** (700, 19px, 1.3): título de conversación en escritorio y marca de conversación.
- **Body** (400, 14px, 1.5): contenido de mensajes y texto descriptivo.
- **Label** (700, 11px, 1.2, 0.1em, mayúsculas): etiquetas “Tu nombre” y metadatos similares.
- **Compact** (12px): estado remoto, contexto del nodo y estados secundarios.
- **Brand** (800, tamaño base): inicial “M” y marca visible.

## Layout

El escritorio usa una cuadrícula principal de 280px para la barra lateral y el resto para la conversación. El lateral mantiene el perfil y el nodo en extremos opuestos; el área de conversación ocupa el alto completo con filas para encabezado, video, llamada entrante, mensajes y compositor.

El breakpoint principal es 720px: la aplicación pasa a dos filas, la barra lateral se convierte en una franja compacta de dos columnas y el contenido ocupa el espacio restante. Dentro de esa franja se usan áreas nombradas para marca, perfil, par remoto y nodo. A 360px se reducen aún más los límites laterales y los controles de llamada.

La captura a 1440×900 muestra la cuadrícula completa y el estado vacío centrado. La captura a 390×844 conserva una franja superior compacta, encabezado de conversación y compositor fijo debajo del historial.

El ritmo usa principalmente 8px, 10px, 12px, 14px, 20px y 26px. Los mensajes tienen hasta 72% del ancho en escritorio y 88% en móvil; el video usa 190px para el tile local en escritorio y 105px en móvil.

## Elevation & Depth

El sistema es casi completamente plano: no hay caja de elevación estructural ni sombras ambientales en botones y tarjetas. La profundidad procede de superficies anidadas, bordes fríos y diferencias de tono. El pulso de presencia usa un anillo temporal alrededor del punto de estado, no una sombra de superficie.

## Shapes

Las esquinas usan 8px como radio pequeño, 12px como radio compacto, 13px para tarjetas y video, y 19px para el icono vacío. Los botones cuadrados tienen esquinas de 11–12px y las entradas 10–12px según el contexto. Los mensajes usan una silueta en burbuja con una esquina de cola: 14px 14px 14px 5px para recibidos y 14px 14px 5px 14px para enviados.

Los estados en línea son circulares: 7–8px para presencia y 50% para avatares y círculos de estado.

## Components

### Brand
- **Shape:** marca cuadrada de 42px con radio 13px en escritorio y 34px con radio 10px en móvil.
- **Color:** fondo índigo con inicial M oscura.
- **Typography:** Manrope 800.

### Buttons
- **Primary:** fondo índigo (#8295ff), texto #11182a, radio 11–12px, 42–44px.
- **Hover:** eleva ligeramente el control secundario y cambia el primario a #a1aeff.
- **Focus:** contorno cian de 2px con separación de 3px.
- **Danger:** fondo #572d39 y texto #ffdce0 para colgar.
- **Disabled:** borde #2b3850, fondo #192438, texto #77869f y opacidad 0.72.

### Icon Controls
- **Shape:** 42px cuadrados con radio 11px en escritorio, 40px en móvil y 38px a 360px.
- **Default:** superficie #202d45, borde #394965 y icono #c0cce0.
- **Hover:** eleva 1px, fondo #293852 y borde #536687.
- **Muted / Camera off:** el icono toma #ffb6bf.

### Inputs
- **Style:** fondo #151f33, borde #34435e, radio 12px y altura 46px.
- **Hover:** borde #536583.
- **Focus:** borde índigo, fondo #17233a y contorno cian visible.
- **Placeholder:** #a0afc5.

### File Transfer
- **Acción:** el control de adjuntar abre un selector de archivos oculto y se habilita cuando el nodo remoto está conectado.
- **Elemento de transferencia:** una burbuja muestra el nombre, tamaño, barra de progreso nativa y estado actualizado.
- **Finalización:** el receptor ve el enlace de descarga después de verificar el tamaño y el hash SHA-256.
- **Error:** las interrupciones se marcan en rosa y se descarta la recepción incompleta.

### Navigation / Conversation Header
- **Style:** barra de 88px con fondo #111a2c y borde inferior #27344b.
- **Title:** 19px, peso 700; 17px en móvil.
- **State:** el estado de llamada usa gris en idle, índigo para pending y cian para active.

### Cards / Containers
- **Peer Card:** fondo #1a263b, borde #303f59, radio 13px y padding 13px.
- **Video Tile:** fondo #080d18, borde #354562 y radio 13px.
- **Message:** borde #2e3b54, radio asimétrico y fondo #1a263b.

### Messages
- **Received:** máximo 72% del ancho, alineación izquierda y burbuja con cola inferior izquierda.
- **Mine:** fondo #303e69, borde #48588c, texto #f0f3ff y cola inferior derecha.
- **Meta:** bloque superior de 11px en #aebbd0 o #c4ceff según el origen.
- **Empty State:** icono de 62px con radio 19px, fondo #1a2740 y texto centrado.

### Incoming Call
- **Style:** banda #1a2740 con borde superior/inferior frío y botones Aceptar/Rechazar.
- **Accept:** superficie #6bd8c9, texto oscuro y radio 9px.
- **Reject:** superficie #6b3542 con texto #ffe4e7.

## Do's and Don'ts

### Do:
- **Do** conservar el contraste frío y usar el cian solo para presencia, foco y actividad.
- **Do** mantener el español visible en títulos, estados, placeholders y acciones.
- **Do** usar Manrope y sus pesos existentes sin introducir una segunda familia.
- **Do** mantener controles compactos de 38–44px y estados de foco con contorno cian.
- **Do** respetar las cuadrículas de 280px de escritorio y el breakpoint de 720px.

### Don't:
- **Don't** sustituir superficies planas por sombras decorativas o elevaciones profundas.
- **Don't** usar índigo como color general de cuerpo; su función principal es acción y énfasis.
- **Don't** introducir otra familia tipográfica o nuevos tamaños como parte de un cambio superficial.
- **Don't** convertir el estado vacío o la estética de laboratorio en componentes promocionales.
