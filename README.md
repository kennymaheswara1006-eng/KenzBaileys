# KenzBaileys

KenzBaileys adalah fork siap-pakai dari [Baileys](https://github.com/WhiskeySockets/Baileys), library Node.js untuk WhatsApp Web. Repo ini sekarang berisi satu paket npm dengan hasil build JavaScript dan deklarasi TypeScript yang sudah disimpan; source TypeScript, workspace pnpm, dan proses build monorepo tidak diperlukan saat instalasi konsumen.

Ini proyek komunitas, bukan produk resmi atau afiliasi WhatsApp/Meta. Gunakan secara bertanggung jawab dan patuhi lisensi serta ketentuan layanan terkait.

## Instalasi

Tambahkan dependency berikut ke `package.json`:

```json
{
  "dependencies": {
    "@whiskeysockets/baileys": "github:kennymaheswara1006-eng/KenzBaileys"
  }
}
```

Lalu jalankan `npm install`. Instalasi tidak menjalankan script lifecycle, mengompilasi source, atau mengunduh/build WASM lokal. WASM disediakan oleh dependency npm `@whiskeysockets/baileys-core`.

Node.js 20 atau lebih baru diperlukan.

## Custom pairing code

Custom pairing code 8 karakter sudah didukung oleh implementasi Baileys yang disertakan:

```js
import makeWASocket, { useMultiFileAuthState } from '@whiskeysockets/baileys'

const { state, saveCreds } = await useMultiFileAuthState('./auth_info')
const sock = makeWASocket({ auth: state, printQRInTerminal: false })

sock.ev.on('creds.update', saveCreds)
const phoneNumber = process.env.WHATSAPP_PHONE_NUMBER
if (!phoneNumber) throw new Error('Set WHATSAPP_PHONE_NUMBER first')

sock.ev.on('connection.update', async ({ qr }) => {
  if (qr && !state.creds.registered) {
    const code = await sock.requestPairingCode(phoneNumber, 'KENZTZY1')
    console.log('Pairing code:', code)
  }
})
```

Atur `WHATSAPP_PHONE_NUMBER` ke nomor akun dalam format internasional tanpa tanda `+`. Kode dikembalikan setelah WhatsApp menerima permintaan pairing; proses ini memerlukan koneksi jaringan aktif dan nomor yang dapat dipasangkan.

## Tentang paket

Repo ini sebelumnya berupa monorepo pnpm. Sekarang branch default `main` memuat distribusi siap pakai di `lib/` dan `WAProto/`, serta menunjuk langsung ke hasil build tersebut melalui `main`, `types`, dan `exports`. Dependency runtime memakai paket npm yang sudah dipublikasikan, termasuk core WASM, sehingga pengguna tidak perlu pnpm, Rust, `wasm-pack`, proses fetch-prebuilt, ataupun lifecycle script untuk memakai paket.

Kredit dan lisensi tetap mengikuti proyek upstream Baileys dan para kontributornya.
