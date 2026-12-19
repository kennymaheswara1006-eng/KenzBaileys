# Bot layer

Tambahan di atas Baileys: koneksi yang menyambung ulang sendiri, pairing code tanpa jeda, dan handler untuk semua tipe pesan.

- `connection-manager.ts` - `makeConnectionManager`: reconnect dengan backoff, pairing code, cache pesan dan metadata grup
- `message-parser.ts` - `parseMessage`: mengubah `WAMessage` apa pun menjadi objek datar (`kind`, `text`, `media`, `quoted`, ...)
- `message-handler.ts` - `makeMessageHandler`: middleware, `on(kind)`, `command()`, antrean per chat, anti-duplikat

Contoh lengkap: `Example/bot.ts` (`pnpm --filter baileys bot`).
