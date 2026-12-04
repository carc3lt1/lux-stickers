# 🔊 lux-stickers

Demo real construida con [**Lux v1.4.1**](https://github.com/carc3lt1/lux-lang) (lenguaje imperativo en español compilado a WebAssembly nativo) para crear y enviar **stickers con sonido de WhatsApp** (`Message.audioStickerMessage`, campo Protobuf `134`) directamente desde **Termux**.

## Arquitectura híbrida

Lux ejecuta toda la lógica pesada, binaria y multimedia dentro de su sandbox por capacidades (`pide`), mientras un puente mínimo en Node.js (`baileys`) actúa únicamente como capa de transporte cifrado hacia WhatsApp a través de un WebSocket local:

```text
[ Termux CLI: stickersonido ]
            │
            ▼
┌───────────────────────────────────────────────────────────┐
│                Motor en Lux (WebAssembly)                 │
│  • motor/media.lux    -> ffprobe/ffmpeg (WebP + Opus)     │
│  • motor/exif.lux     -> inyección EXIF en RIFF/WebP puro │
│  • motor/protobuf.lux -> varint y campo 134 en WASM puro  │
│  • motor/principal.lux-> cliente WS (127.0.0.1:9100)      │
└───────────────────────────┬───────────────────────────────┘
                            │ WebSocket binario local
                            ▼
┌───────────────────────────────────────────────────────────┐
│              Puente mínimo (puente/servidor.mjs)          │
│  • Sube WebP y OGG al CDN cifrado de WhatsApp (Baileys)   │
│  • Devuelve los nodos a Lux para ensamblar el campo 134   │
│  • Envía el binario final (relayMessage) a tu chat "Tú"   │
└───────────────────────────────────────────────────────────┘
```

### Qué demuestra sobre Lux v1.4.1

* **Sandbox granular (`pide`):** el motor declara explícitamente `pide archivos "."`, `pide sistema` y `pide red "127.0.0.1:9100"`, mientras `protobuf.lux` y `exif.lux` operan en WASM puro sin imports externos.
* **Manipulación binaria de bajo nivel:** codificación `varint` y ensamblaje Protobuf (`26 → 26 → 1 → 134`), además de reescritura de chunks `RIFF/VP8X/EXIF` con operadores de bits (`&`, `|`, `<<`, `>>`).
* **WebSockets binarios nativos:** intercambio de metadatos JSON (`ws_enviar`) y payloads crudos (`ws_enviar_bytes` / `ws_recibir_bytes`) con el puente local.

---

## Requisitos (Termux / Linux)

* [Compilador Lux (`lux-compiler` v1.4.1+)](https://github.com/carc3lt1/lux-lang): `cargo install lux-compiler`
* `ffmpeg` y `ffprobe`
* `nodejs-lts` (v20+)

```bash
pkg install -y ffmpeg nodejs-lts
```

---

## Instalación y uso

### 1. Instalar el puente local

```bash
git clone https://github.com/carc3lt1/lux-stickers.git
cd lux-stickers/puente
npm install
```

### 2. Vincular WhatsApp (una sola vez)

Usa tu número con código de país (sin `+` ni espacios) para generar un código de 8 dígitos:

```bash
termux-wake-lock
node vincular.mjs 502XXXXXXXX
```

En WhatsApp ve a **Dispositivos vinculados → Vincular un dispositivo → Vincular con número de teléfono**, ingresa el código y espera el mensaje `¡VINCULADO CON ÉXITO!`. La sesión queda guardada localmente en `puente/sesion/` (ignorada por Git).

### 3. Levantar el puente WebSocket

```bash
node servidor.mjs
```

### 4. Crear y enviar stickers desde otra pestaña

Opcionalmente instala el atajo global en Termux:

```bash
cd ~/lux-stickers && ./instalar_termux.sh
```

Envía un video con sonido (se recorta a 6 s en animación y hasta 10 s en audio Opus) o combina una imagen/GIF/sticker con un audio:

```bash
# Desde un video con sonido propio
stickersonido /sdcard/Download/video.mp4

# Combinando foto, GIF o sticker + archivo de audio
stickersonido /sdcard/Download/foto.jpg /sdcard/Download/audio.mp3

# Personalizando el pack y el autor en el EXIF del WebP
LUX_PACK="Mis Stickers" LUX_AUTOR="CARC3LT" stickersonido /sdcard/Download/video.mp4
```

El sticker llegará a tu propio chat (**Tú**) en WhatsApp: tócalo para escuchar el audio y añádelo a favoritos.

---

## Pruebas unitarias en Lux

```bash
lux ejecutar motor/test_protobuf.lux
```

---

## Créditos y licencia

* Inspirado en la estructura de protocolo `Message.audioStickerMessage` (campo `134`) documentada para Baileys por [Ghost Developer](https://github.com/Gh0stDeveloper), reimplementada con motor binario y multimedia en **Lux**.
* Licencia [MIT](LICENSE) — **CARC3LT**.