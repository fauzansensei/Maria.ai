# Maria AI

Asisten AI serba bisa oleh **Zan.dev** untuk membantu produktivitas harian: berdiskusi, mencari informasi web langsung, membaca halaman website, membuat gambar, menganalisis file/media, hingga percakapan suara secara real-time.

## Fitur Utama

- **Chat & Penalaran Adaptif** — Streaming respons cepat dengan beberapa profil model (`Maria Meta 1.0`, `Maria 0.5`, `Maria Web 1.0`, `Maria 0.1`, `Maria Science 1.0`, `Maria Maps 1.0`, `Maria Vision 1.0`) dan pilihan tingkat upaya berpikir (*effort*).
- **Browser Bawaan Maria** — Pencarian web langsung dan pembaca artikel bersih di dalam aplikasi. Mendukung navigasi maju/mundur/muat ulang, auto-ringkas halaman ke chat, serta pencarian cadangan otomatis (DuckDuckGo & Wikipedia) dan data cuaca live (Open-Meteo).
- **Maria Live (Suara & Visual)** — Percakapan suara dua arah real-time lengkap dengan pilihan persona suara, dikte, dan catatan suara.
- **Studio Gambar AI** — Pembuatan dan pengeditan gambar dengan dukungan Cloudflare Workers AI (`flux-1-schnell`) dan mesin gambar Gemini.
- **Memori Jangka Panjang & Sinkronisasi Cloud** — Menyimpan riwayat percakapan, pustaka, dan preferensi pengguna menggunakan Firebase Auth & Firestore.
- **Keamanan Berlapis** — Validasi input Zod, pembatasan laju (*rate limiting*) dengan dukungan Upstash Redis, verifikasi URL publik sebelum diakses browser bawaan, serta seluruh API key disimpan aman di sisi server.
- **Pengalaman Nyaman di Desktop & Mobile** — Beranda dinamis yang otomatis berganti tata letak & inspirasi prompt saat dibuka, tema terang/gelap, dan dukungan tombol `Enter` cerdas (`Enter` kirim / `Shift + Enter` baris baru di desktop; `Enter` baris baru di mobile).

## Teknologi

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS 4, Lucide Icons, Motion, Three.js
- **Backend**: Node.js, Express, WebSocket (`ws`), `@google/genai`, Zod
- **Database & Auth**: Firebase (Firestore & Authentication)
- **Gambar & Utilitas**: Cloudflare Workers AI (Flux 1 Schnell), Open-Meteo API, Upstash Redis (opsional)

## Konfigurasi Environment

Salin `.env.example` menjadi `.env` lalu isi variabel yang diperlukan. Jangan pernah menaruh kredensial privat dengan awalan `VITE_`.

| Variabel | Wajib | Keterangan |
| --- | --- | --- |
| `GEMINI_API_KEY` | Ya | API key Gemini (server-only) |
| `APP_URL` | Opsional | URL utama tempat aplikasi di-host |
| `CF_ACCOUNT_ID` | Opsional | Account ID Cloudflare Workers AI (Flux 1 Schnell) |
| `CF_API_TOKEN` | Opsional | API token Cloudflare Workers AI (Flux 1 Schnell) |
| `UPSTASH_REDIS_REST_URL` | Opsional | URL Upstash Redis untuk rate limit / kuota terdistribusi |
| `UPSTASH_REDIS_REST_TOKEN` | Opsional | Token Upstash Redis |
| `FIREBASE_DATABASE_URL` | Opsional | Override URL Firebase Realtime Database |

## Menjalankan Secara Lokal

```bash
# Install dependensi
npm install

# Jalankan mode pengembangan (frontend + server Express)
npm run dev

# Cek tipe TypeScript
npm run lint

# Tes keamanan server
npm run test:security

# Build produksi
npm run build
npm start
```

## Lisensi & Pembuat

Dikembangkan oleh **Fauzan (Zan.dev)** — [`fauzansensei/Maria.ai`](https://github.com/fauzansensei/Maria.ai)
