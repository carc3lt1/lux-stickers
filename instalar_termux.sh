#!/data/data/com.termux/files/usr/bin/bash
set -e

PROYECTO_DIR="$(cd "$(dirname "$0")" && pwd)"

cat << SCRIPT > "$PREFIX/bin/stickersonido"
#!/data/data/com.termux/files/usr/bin/bash
set -e

if [ -z "\$1" ]; then
  echo "Uso:"
  echo "  stickersonido <video.mp4>"
  echo "  stickersonido <foto.jpg|gif|webp> <audio.mp3|ogg>"
  echo "Opcional: LUX_PACK='Mi Pack' LUX_AUTOR='CARC3LT' stickersonido ..."
  exit 1
fi

MEDIA="\$(realpath "\$1")"
AUDIO=""
if [ -n "\$2" ]; then
  AUDIO="\$(realpath "\$2")"
fi

if ! (echo > /dev/tcp/127.0.0.1/9100) 2>/dev/null; then
  echo "El puente de WhatsApp no está activo en 127.0.0.1:9100."
  echo "Inícialo en otra pestaña con: cd $PROYECTO_DIR/puente && node servidor.mjs"
  exit 1
fi

cd "$PROYECTO_DIR"
LUX_MEDIA="\$MEDIA" LUX_AUDIO="\$AUDIO" lux ejecutar motor/principal.lux
SCRIPT

chmod +x "$PREFIX/bin/stickersonido"
echo "Comando 'stickersonido' instalado en $PREFIX/bin/stickersonido"
