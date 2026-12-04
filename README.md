# 🔊 lux-stickers

Aplicación de ejemplo de extremo a extremo construida con [**Lux v1.4.1**](https://github.com/carc3lt1/lux-lang) (lenguaje imperativo en español compilado a WebAssembly nativo) para crear y enviar **stickers con sonido de WhatsApp** (`Message.audioStickerMessage`, campo Protobuf `134`) desde **Termux** o un **VPS Linux 24/7**.

> *Nota: Este repositorio es una aplicación funcional de demostración para Lux, no una colección de stickers estáticos.*

## Arquitectura híbrida

Lux ejecuta toda la lógica de negocio, procesamiento multimedia y manipulación binaria dentro de su sandbox por capacidades (`pide`), mientras un puente mínimo en Node.js (`baileys`) se limita al transporte cifrado hacia WhatsApp mediante un WebSocket local:

```text
[ WhatsApp (Chat personal / Grupos) o Termux CLI ]
                        │
                        ▼
┌───────────────────────────────────────────────────────────┐
│              Puente mínimo (puente/servidor.mjs)          │
│  • Escucha comandos (/s, .s) o videos en tu chat "Tú"     │
│  • Sube WebP y OGG al CDN cifrado de WhatsApp (Baileys)   │
│  • Envía el binario final (relayMessage) al chat destino  │
└───────────────────────┬───────────────────────────────────┘
                        │ WebSocket binario local (127.0.0.1:9100)
                        ▼
┌───────────────────────────────────────────────────────────┐
│                Motor en Lux (WebAssembly)                 │
│  • motor/media.lux    -> ffprobe/ffmpeg (WebP + Opus)     │
│  • motor/exif.lux     -> inyección EXIF en RIFF/WebP puro │
│  • motor/protobuf.lux -> varint y campo 134 en WASM puro  │
│  • motor/principal.lux-> cliente WS + limpieza temporal   │
└───────────────────────────────────────────────────────────┘
```

### Qué demuestra sobre Lux v1.4.1

* **Sandbox granular (`pide`):** el motor declara explícitamente `pide archivos "."`, `pide sistema` y `pide red "127.0.0.1:9100"`, mientras `protobuf.lux` y `exif.lux` operan en WebAssembly puro sin imports externos.
* **Manipulación binaria de bajo nivel:** codificación `varint` y ensamblaje Protobuf (`26 → 26 → 1 → 134`), además de reescritura de chunks `RIFF/VP8X/EXIF` con operadores de bits (`&`, `|`, `<<`, `>>`).
* **WebSockets binarios nativos:** intercambio de metadatos JSON (`ws_enviar`) y payloads crudos (`ws_enviar_bytes` / `ws_recibir_bytes`) con el puente local.
* **Concurrencia segura para servidor:** cada trabajo utiliza un `LUX_JOB_ID` único para sus archivos temporales y los elimina automáticamente al terminar.

---

## Modos de uso en WhatsApp

Una vez levantado el puente (`node servidor.mjs`), puedes crear stickers sin tocar la terminal:

1. **Chat personal ("Tú"):** envía o reenvía cualquier video con sonido y el bot lo convierte automáticamente en sticker sonoro (sin escribir comandos).
2. **Cualquier chat o grupo:** responde a un video, foto, GIF o sticker (o escríbelo en el pie de foto) con `/s`, `.s` o `/stickersonido`.
3. **Flujo en 2 pasos (foto, GIF, sticker o video sin audio):** el bot te pedirá un audio o nota de voz (máx. 10 s, ventana de 2 minutos) y los unirá en un solo sticker con sonido.

---

## Variables de entorno

| Variable | Por defecto | Descripción |
| :--- | :--- | :--- |
| `SOLO_YO` | `no` | Si se define en `si`, solo responde a mensajes enviados por ti. |
| `AUTO_CHAT_PERSONAL` | `si` | Convierte videos automáticamente en tu chat "Tú" sin comando. |
| `LUX_PACK` | `Lux Sound Stickers` | Nombre del pack inyectado en el EXIF del WebP. |
| `LUX_AUTOR` | `CARC3LT` | Nombre del autor inyectado en el EXIF del WebP. |
| `MAX_VIDEO_SEG` | `60` | Duración máxima aceptada en videos entrantes (se recortan a 6 s de animación y 10 s de audio). |
| `LUX_BIN` | `~/.cargo/bin/lux` | Ruta explícita al binario del compilador `lux`. |

---

## Instalación en Termux (Android)

### Requisitos

* [Compilador Lux (`lux-compiler` v1.4.1+)](https://github.com/carc3lt1/lux-lang): `cargo install lux-compiler`
* `ffmpeg`, `ffprobe` y `nodejs-lts`

```bash
pkg install -y ffmpeg nodejs-lts
git clone https://github.com/carc3lt1/lux-stickers.git
cd lux-stickers/puente
npm install
```

### Vincular WhatsApp (una sola vez)

Usa tu número con código de país (sin `+` ni espacios) para obtener un código de 8 dígitos:

```bash
termux-wake-lock
node vincular.mjs 502XXXXXXXX
```

En WhatsApp ve a **Dispositivos vinculados → Vincular un dispositivo → Vincular con número de teléfono**, ingresa el código y espera `¡VINCULADO CON ÉXITO!`. La sesión queda guardada en `puente/sesion/` (ignorada por Git).

### Arrancar el bot

```bash
node servidor.mjs
```

### Uso opcional por CLI en Termux

```bash
cd ~/lux-stickers && ./instalar_termux.sh

stickersonido /sdcard/Download/video.mp4
stickersonido /sdcard/Download/foto.jpg /sdcard/Download/audio.mp3
```

---

## Despliegue 24/7 en VPS (Ubuntu / Debian)

### 1. Instalar dependencias y compilar Lux

```bash
sudo apt update && sudo apt install -y ffmpeg curl git build-essential
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
curl https://sh.rustup.rs -sSf | sh -s -- -y
source "$HOME/.cargo/env"
cargo install lux-compiler
```

### 2. Clonar y vincular por SSH

```bash
git clone https://github.com/carc3lt1/lux-stickers.git
cd lux-stickers/puente
npm install
node vincular.mjs 502XXXXXXXX
```

*(Cuando confirme `¡VINCULADO CON ÉXITO!`, presiona `Ctrl+C`.)*

### 3. Crear el servicio `systemd`

```bash
sudo tee /etc/systemd/system/lux-stickers.service > /dev/null << EOF
[Unit]
Description=Lux Stickers WhatsApp Bot (WASM + Baileys)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$USER
WorkingDirectory=$HOME/lux-stickers/puente
Environment="LUX_BIN=$HOME/.cargo/bin/lux"
Environment="LUX_PACK=Lux Sound Stickers"
Environment="LUX_AUTOR=CARC3LT"
Environment="SOLO_YO=no"
Environment="AUTO_CHAT_PERSONAL=si"
ExecStart=/usr/bin/node $HOME/lux-stickers/puente/servidor.mjs
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now lux-stickers
sudo journalctl -u lux-stickers -f
```

---

## Pruebas unitarias en Lux

```bash
lux ejecutar motor/test_protobuf.lux
```

---

## Créditos y licencia

* Inspirado en la estructura `Message.audioStickerMessage` (campo `134`) documentada para Baileys por [Ghost Developer](https://github.com/Gh0stDeveloper), reimplementada con motor binario y multimedia en **Lux**.
* Licencia [MIT](LICENSE) — **CARC3LT**.