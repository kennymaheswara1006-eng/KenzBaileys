<p align="center">
  <img src="https://files.catbox.moe/l1400o.webp" alt="KenzBaileys — WhatsApp dan Telegram" width="100%">
</p>

<h1 align="center">✨ KenzBaileys ✨</h1>

<p align="center">
  <strong>Library TypeScript untuk berinteraksi dengan WhatsApp Web</strong><br>
  Dibangun dengan semangat open source, dirapikan dengan sentuhan khas KenzBaileys.
</p>

<p align="center">
  👨‍💻 Developer: <strong>Kenny Maheswara</strong> &nbsp;•&nbsp;
  ✈️ Telegram: <a href="https://t.me/KenzBukanDev">@KenzBukanDev</a>
</p>

---

> 💜 **Selamat datang di KenzBaileys!** README ini merangkum paket, dokumentasi, dan langkah pengembangan proyek.
>
> KenzBaileys merupakan fork/adaptasi dari proyek [Baileys](https://github.com/WhiskeySockets/Baileys) oleh WhiskeySockets. Proyek ini **bukan produk resmi atau afiliasi WhatsApp/Meta**; tetap hormati lisensi dan atribusi upstream.

## 🌟 Tentang KenzBaileys

KenzBaileys adalah monorepo yang berisi library TypeScript untuk WhatsApp Web beserta paket pendukungnya. Jika hanya ingin menggunakan library, instal paket yang dipublikasikan—tidak perlu meng-clone monorepo ini.

## 📦 Paket dalam monorepo

| Paket | Direktori | Kegunaan |
|---|---|---|
| [`baileys`](./packages/baileys) | `packages/baileys/` | Library TypeScript untuk WhatsApp Web. Dipublikasikan sebagai `baileys` dan juga tersedia sebagai `@whiskeysockets/baileys`. |
| [`baileys-core`](./packages/core) | `packages/core/` | Core Rust → WebAssembly untuk protokol biner, Noise, Signal, app-state, dan message-secret crypto. |
| [`protococktail`](./packages/proto) | `packages/proto/` | Skema protobuf WhatsApp dan generated bindings yang digunakan Baileys. |
| [`libsignal`](./packages/libsignal) | `packages/libsignal/` | Implementasi Signal sessions dan sender keys di atas core. |
| [`baileys-voip`](./packages/voip) | `packages/voip/` | Dukungan panggilan suara dan video berbasis WebAssembly. |

## 🚀 Mulai cepat

Untuk memakai library, instal paket `baileys` dari npm. Tidak perlu meng-clone repo ini jika tidak berniat mengembangkan monorepo.

### Untuk kontributor

```bash
corepack enable
pnpm install                    # Mengambil core prebuilt yang dipatok dari npm
pnpm build                      # Build libsignal, lalu library baileys
pnpm test                       # Unit test dan integration test
pnpm lint                       # TypeScript dan ESLint
```

Untuk mengerjakan crate Rust (memerlukan `cargo`, `wasm-pack`, `wasm-opt`, dan `bun`):

```bash
BAILEYS_CORE_SKIP_PREBUILT=1 pnpm install
pnpm build:core
```

Sebelum berkontribusi, baca [`AGENTS.md`](./AGENTS.md) untuk panduan setup, gaya kode, commit, dan proses pengembangan.

## 📚 Dokumentasi & sumber daya

- [Indeks dokumentasi untuk AI](https://baileys.wiki/llms.txt)
- [MCP dokumentasi Baileys](https://baileys.wiki/mcp)
- [Sentinel Protocol Browser](https://sentinel.polymorfa.com/protocol/explorer?kind=proto-message)
- [Status proyek upstream](https://baileys.wiki/status)
- [Panduan menjalankan Baileys di production](https://baileys.wiki/production)

## 🛠️ Rilis

Rilis paket monorepo mengikuti tag berikut:

- **baileys** — `v<version>`
- **protococktail** — `protococktail@<version>`; rilis sebelum versi baileys yang membutuhkannya.
- **baileys-core** — `baileys-core@<version>`; rilis sebelum versi baileys yang membutuhkannya.
- **libsignal** — `libsignal@<version>`; rilis setelah core yang menjadi dependensinya.
- **baileys-voip** — `baileys-voip@<version>`; rilis setelah versi baileys yang dibutuhkannya.

## 🗂️ Struktur proyek

```text
packages/
  baileys/                  # Library TypeScript WhatsApp Web
  core/                     # Core Rust dan loader TypeScript untuk WASM
  proto/                    # Skema protobuf dan generated bindings
  libsignal/                # Signal sessions dan sender keys
  voip/                     # Fitur panggilan suara/video berbasis WASM
docs/                       # Situs dokumentasi Baileys
.github/workflows/          # CI dan workflow rilis
```

## 👨‍💻 Developer

**Kenny Maheswara** — pengembang KenzBaileys  
Telegram: **[@KenzBukanDev](https://t.me/KenzBukanDev)**

---

<p align="center">
  💜 Dibuat dengan semangat oleh <strong>KenzBaileys</strong> 💜<br>
  <sub>Proyek komunitas; gunakan secara bertanggung jawab dan patuhi ketentuan layanan WhatsApp.</sub>
</p>
