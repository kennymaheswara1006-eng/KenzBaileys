<p align="center">
  <img src="https://files.catbox.moe/l1400o.webp" alt="KenzBaileys" width="100%">
</p>

<p align="center">
  <strong>✨ Sentuhan khas KenzBaileys ✨</strong><br>
  👨‍💻 Developer: <strong>Kenny Maheswara</strong> &nbsp;•&nbsp;
  ✈️ Telegram: <a href="https://t.me/KenzBukanDev">@KenzBukanDev</a>
</p>

---

# Bot layer

Tambahan di atas Baileys: koneksi yang menyambung ulang sendiri, pairing code tanpa jeda, dan handler untuk semua tipe pesan.

- `connection-manager.ts` - `makeConnectionManager`: reconnect dengan backoff, pairing code, cache pesan dan metadata grup
- `message-parser.ts` - `parseMessage`: mengubah `WAMessage` apa pun menjadi objek datar (`kind`, `text`, `media`, `quoted`, ...)
- `message-handler.ts` - `makeMessageHandler`: middleware, `on(kind)`, `command()`, antrean per chat, anti-duplikat

Contoh lengkap: `Example/bot.ts` (`pnpm --filter baileys bot`).
