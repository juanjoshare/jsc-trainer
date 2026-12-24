# JSCTrainer Side Panel Companion (Chrome / Edge)

Extensión ligera Manifest V3 que ancla **JSCTrainer** en el **Panel Lateral (Side Panel)** de Chrome o Edge mientras cualquier web externa configurada en los intervalos (**Songsterr**, Ultimate Guitar, Notion, Google Docs, PDFs, etc.) se abre y actualiza automáticamente en la pestaña principal izquierda **sin bloqueos de iframe ni bloqueador de popups**.

## Instalación rápida (15 segundos)

### En Google Chrome
1. Abre `chrome://extensions` en la barra de direcciones.
2. Activa **Modo de desarrollador** (esquina superior derecha).
3. Pulsa **Cargar descomprimida** (*Load unpacked*) y selecciona la carpeta:
   `d:\Proyecto\jsc-trainer\extension`
4. Fija el icono de **JSCTrainer Side Panel Companion** en la barra de herramientas y haz clic en él para abrir el panel lateral.

### En Microsoft Edge
1. Abre `edge://extensions`.
2. Activa **Modo de desarrollador** en el menú izquierdo.
3. Pulsa **Cargar extensión descomprimida** y selecciona `d:\Proyecto\jsc-trainer\extension`.
4. Pulsa el icono de la extensión en la barra superior para abrir el Side Panel.

## Uso
- Por defecto apunta a tu servidor de producción (`http://192.168.0.177:8017`). Puedes cambiarlo con el botón **⚙** de la barra superior del panel (por ejemplo a `http://localhost:5173` para desarrollo).
- Si necesitas iniciar sesión con Google por primera vez, pulsa **↗** en la cabecera del panel para iniciar sesión en pestaña normal y luego **↻** para recargar el panel con tu sesión activa.
- Al reproducir cualquier rutina con enlaces externos (`autoOpen` o clic manual), JSCTrainer reutiliza una única pestaña principal en la ventana actual y navega automáticamente al cambiar de intervalo.
