import { WebSocketServer } from 'ws'
import pino from 'pino'
import * as baileysMod from 'baileys'

const pick = (k) => baileysMod[k] || (baileysMod.default && baileysMod.default[k])
const makeWASocket = typeof baileysMod.default === 'function' ? baileysMod.default : pick('makeWASocket')
const useMultiFileAuthState = pick('useMultiFileAuthState')
const fetchLatestBaileysVersion = pick('fetchLatestBaileysVersion')
const DisconnectReason = pick('DisconnectReason')
const Browsers = pick('Browsers')
const proto = pick('proto')
const prepareWAMessageMedia = pick('prepareWAMessageMedia')
const generateMessageIDV2 = pick('generateMessageIDV2') || pick('generateMessageID')
const jidNormalizedUser = pick('jidNormalizedUser')

const PUERTO = 9100
const TELEFONO = (process.argv[2] || process.env.WA_PHONE || '').replace(/\D/g, '')

function varint(n) {
  const out = []
  n = Number(n)
  while (n > 127) {
    out.push((n & 0x7f) | 0x80)
    n = Math.floor(n / 128)
  }
  out.push(n)
  return Buffer.from(out)
}

const campo = (num, bytes) =>
  Buffer.concat([varint(num * 8 + 2), varint(bytes.length), Buffer.from(bytes)])

let parcheado = false
function parchearEncode() {
  if (parcheado) return
  parcheado = true
  const orig = proto.Message.encode.bind(proto.Message)
  const comoWriter = (bytes) => ({ finish: () => new Uint8Array(bytes) })
  proto.Message.encode = function (m, w) {
    if (m && m.__crudo && !w) return comoWriter(m.__crudo)
    const dsm = m && m.deviceSentMessage
    if (!w && dsm && dsm.message && dsm.message.__crudo) {
      const resto = { ...m }
      delete resto.deviceSentMessage
      const base = Buffer.from(orig(resto).finish())
      const partes = []
      if (dsm.destinationJid) partes.push(campo(1, Buffer.from(String(dsm.destinationJid))))
      partes.push(campo(2, dsm.message.__crudo))
      if (dsm.phash) partes.push(campo(3, Buffer.from(String(dsm.phash))))
      return comoWriter(Buffer.concat([base, campo(31, Buffer.concat(partes))]))
    }
    return orig(m, w)
  }
}

let sock = null
let listo = false
let codigoSolicitado = false

async function iniciarWhatsApp() {
  const { state, saveCreds } = await useMultiFileAuthState('./sesion')
  const { version } = await fetchLatestBaileysVersion()

  sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: Browsers.ubuntu('Chrome'),
    syncFullHistory: false,
  })

  sock.ev.on('creds.update', saveCreds)

  if (!state.creds.registered && !codigoSolicitado) {
    if (!TELEFONO) {
      console.error('Falta tu número para vincular. Ejecuta: node servidor.mjs 502XXXXXXXX')
      process.exit(1)
    }
    codigoSolicitado = true
    setTimeout(async () => {
      try {
        const codigo = await sock.requestPairingCode(TELEFONO)
        console.log('\n========================================')
        console.log(' CÓDIGO DE VINCULACIÓN WHATSAPP:', codigo)
        console.log(' WhatsApp -> Dispositivos vinculados -> Vincular con número')
        console.log('========================================\n')
      } catch (e) {
        console.error('Error pidiendo código:', e.message)
      }
    }, 3000)
  }

  sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
    if (connection === 'open') {
      listo = true
      const yo = jidNormalizedUser(sock.user.id)
      console.log(`[WA] Conectado como ${yo}`)
      console.log(`[WS] Puente listo para Lux en ws://127.0.0.1:${PUERTO}`)
    } else if (connection === 'close') {
      listo = false
      const status = lastDisconnect?.error?.output?.statusCode
      if (status === DisconnectReason.loggedOut) {
        console.log('[WA] Sesión cerrada. Borra la carpeta ./sesion para vincular de nuevo.')
        process.exit(1)
      }
      console.log('[WA] Reconectando...')
      setTimeout(iniciarWhatsApp, 2000)
    }
  })
}

const wss = new WebSocketServer({ host: '127.0.0.1', port: PUERTO })

wss.on('connection', (ws) => {
  let paso = 0
  let meta = null
  let webpBuf = null

  ws.on('message', async (data, isBinary) => {
    try {
      if (!listo || !sock) {
        ws.send(JSON.stringify({ ok: 'no', error: 'WhatsApp todavía no está conectado' }))
        return
      }

      if (paso === 0 && !isBinary) {
        meta = JSON.parse(data.toString('utf8'))
        paso = 1
        return
      }

      if (paso === 1 && isBinary) {
        webpBuf = Buffer.from(data)
        paso = 2
        return
      }

      if (paso === 2 && isBinary) {
        const oggBuf = Buffer.from(data)
        const seg = Math.max(1, Math.min(10, Number(meta.seg || 1)))
        const opts = { upload: sock.waUploadToServer }

        const s = await prepareWAMessageMedia({ sticker: webpBuf }, opts)
        const a = await prepareWAMessageMedia(
          { audio: oggBuf, mimetype: 'audio/ogg; codecs=opus', ptt: false, seconds: seg },
          opts,
        )

        const stickerMessage = s.stickerMessage
        const audioMessage = a.audioMessage
        stickerMessage.isAnimated = meta.animado === 'si'
        stickerMessage.width = stickerMessage.width || 512
        stickerMessage.height = stickerMessage.height || 512
        audioMessage.seconds = seg

        const stickerBytes = Buffer.from(proto.Message.StickerMessage.encode(stickerMessage).finish())
        const audioBytes = Buffer.from(proto.Message.AudioMessage.encode(audioMessage).finish())

        paso = 3
        // Devolvemos los bloques al motor Lux para que WASM ensamble el campo 134
        ws.send(stickerBytes)
        ws.send(audioBytes)
        return
      }

      if (paso === 3 && isBinary) {
        const crudo = Buffer.from(data)
        const yo = jidNormalizedUser(sock.user.id)
        const destino = meta.destino && meta.destino.length > 0 ? meta.destino : yo

        parchearEncode()
        const messageId = generateMessageIDV2.length
          ? generateMessageIDV2(sock.user && sock.user.id)
          : generateMessageIDV2()

        await sock.relayMessage(destino, { __crudo: crudo, audioStickerMessage: {} }, { messageId })
        console.log(`[WA] Sticker con sonido enviado a ${destino} (id=${messageId})`)
        ws.send(JSON.stringify({ ok: 'si', destino, id: messageId }))
        paso = 0
        meta = null
        webpBuf = null
      }
    } catch (e) {
      console.error('[WS] Error:', e.message)
      ws.send(JSON.stringify({ ok: 'no', error: String(e.message || e) }))
      paso = 0
    }
  })
})

iniciarWhatsApp()
