# DriveBatch — Google Drive Bulk Downloader

**DriveBatch** adalah aplikasi web full-stack untuk mengekstrak seluruh tautan Google Drive dan Google Docs/Sheets/Slides dari sebuah dokumen PDF, memverifikasi aksesnya, mengunduh seluruh file secara paralel melalui Google Drive API v3 / endpoint resmi Google, dan mengemas hasilnya ke dalam satu file **ZIP** siap unduh.

---

## Fitur Utama

1. **PDF Link Extractor (`PDF.js`)**
   - Membaca seluruh halaman PDF secara berurutan.
   - Mengekstrak hyperlink tersembunyi pada objek anotasi PDF (`/Subtype /Link`).
   - Mengekstrak URL dari teks halaman, termasuk URL yang terpotong ke beberapa baris.
   - Mendukung format:
     - `drive.google.com/file/d/FILE_ID/view`
     - `drive.google.com/open?id=FILE_ID`
     - `drive.google.com/uc?id=FILE_ID`
     - `drive.google.com/drive/folders/FOLDER_ID`
     - `docs.google.com/document/d/FILE_ID`
     - `docs.google.com/spreadsheets/d/FILE_ID`
     - `docs.google.com/presentation/d/FILE_ID`
   - Deduplikasi otomatis berdasarkan tipe dan ID resource.

2. **Google Drive Download Engine**
   - **File Binary**: Mengambil metadata, nama file asli, MIME type, ukuran, dan mengunduh via streaming (termasuk penanganan konfirmasi resmi file besar Google Drive).
   - **Google Docs Export**: Ekspor resmi ke `DOCX`/`PDF` (Docs), `XLSX`/`CSV` (Sheets), dan `PPTX`/`PDF` (Slides).
   - **Folder Support**: Membaca isi folder Google Drive (termasuk subfolder) dan mengizinkan pemilihan file di dalamnya.
   - **Google OAuth 2.0**: Login aman untuk file privat & folder dengan penyimpanan token terenkripsi `AES-256-GCM` di backend (tanpa menyimpan plaintext credential).

3. **Download Manager & Real-Time SSE Progress**
   - Concurrent queue (default **3** unduhan paralel, dapat diatur 1–6 di Settings).
   - Real-time progress per file dan keseluruhan melalui **Server-Sent Events (SSE)** beserta kecepatan transfer dan estimasi waktu (ETA).
   - Auto-retry untuk kegagalan jaringan sementara, pembatalan per-item maupun seluruh job, dan retry manual.

4. **Streaming ZIP Generator (`Archiver`)**
   - Mengemas file hasil unduhan secara streaming agar hemat RAM.
   - Menangani bentrok nama file duplikat secara otomatis (`nama (1).ext`).
   - Tetap menghasilkan ZIP jika sebagian file gagal dan menampilkan daftar file yang gagal.

5. **Keamanan**
   - Validasi ketat domain Google Drive/Docs pada setiap URL dan redirect (pencegahan SSRF).
   - Validasi magic bytes PDF (`%PDF-`) serta batas ukuran upload.
   - Cookie sesi bertanda tangan HMAC dan token terenkripsi di server.
   - Pembersihan otomatis file sementara secara berkala.

---

## Struktur Proyek

```text
├── .env.example
├── package.json
├── server/
│   ├── src/
│   │   ├── index.ts
│   │   ├── config.ts
│   │   ├── types.ts
│   │   ├── modules/
│   │   │   ├── pdfExtractor.ts
│   │   │   ├── googleDriveParser.ts
│   │   │   ├── googleDriveService.ts
│   │   │   ├── googleOAuth.ts
│   │   │   ├── downloadManager.ts
│   │   │   ├── zipGenerator.ts
│   │   │   ├── progressTracker.ts
│   │   │   ├── fileValidator.ts
│   │   │   └── sessionStore.ts
│   │   └── routes/
│   │       ├── auth.ts
│   │       ├── pdf.ts
│   │       ├── links.ts
│   │       ├── download.ts
│   │       └── settings.ts
│   └── tests/
│       └── core.test.ts
└── client/
    └── src/
        ├── App.tsx
        ├── api/client.ts
        ├── components/
        └── pages/
            ├── Dashboard.tsx
            ├── UploadScanner.tsx
            ├── ExtractedLinks.tsx
            ├── DownloadCenter.tsx
            ├── CompletedDownloads.tsx
            └── Settings.tsx
```

---

## Cara Menjalankan Secara Lokal

### Prasyarat
- **Node.js** v20+ (direkomendasikan v22)
- **npm** v10+

### 1. Instalasi Dependensi
Jalankan di folder root proyek:
```bash
npm install
```

### 2. Konfigurasi Environment (`.env`)
Salin `.env.example` menjadi `.env`:
```bash
cp .env.example .env
```
*(Di Windows PowerShell: `Copy-Item .env.example .env`)*

Lalu isi `SESSION_SECRET`. Untuk mengunduh file privat dan membaca folder Google Drive, isi juga kredensial Google OAuth 2.0:

#### Cara Mendapatkan Google OAuth 2.0 Credentials
1. Buka [Google Cloud Console](https://console.cloud.google.com/).
2. Buat project baru (atau pilih project yang sudah ada).
3. Masuk ke **APIs & Services → Library**, cari dan aktifkan **Google Drive API**.
4. Masuk ke **APIs & Services → OAuth consent screen**:
   - Pilih **External** (atau Internal jika menggunakan Google Workspace).
   - Isi nama aplikasi (`DriveBatch`), email dukungan, dan tambahkan scope `.../auth/drive.readonly`.
   - Jika status masih *Testing*, tambahkan email Google Anda di daftar **Test users**.
5. Masuk ke **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - Authorized JavaScript origins: `http://localhost:5173`
   - Authorized redirect URIs: `http://localhost:3001/api/auth/google/callback`
6. Salin **Client ID** dan **Client Secret** ke file `.env`:
   ```env
   GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=your-client-secret
   GOOGLE_REDIRECT_URI=http://localhost:3001/api/auth/google/callback
   ```

> **Catatan**: File Google Drive/Docs yang berstatus publik (*Anyone with the link*) tetap bisa dipindai dan diunduh tanpa mengisi kredensial OAuth.

### 3. Menjalankan Mode Development
```bash
npm run dev
```
- Frontend Vite berjalan di: `http://localhost:5173`
- Backend Express API berjalan di: `http://localhost:3001`

### 4. Build & Jalankan Mode Production
```bash
npm run build
npm start
```
Server Express akan melayani API sekaligus file statis hasil build React di `http://localhost:3001`.

### 5. Menjalankan Automated Tests
```bash
npm test
```

---

## Daftar Endpoint API

| Method | Endpoint | Fungsi |
|---|---|---|
| `GET` | `/api/health` | Health check backend |
| `GET` | `/api/auth/status` | Status koneksi Google OAuth |
| `GET` | `/api/auth/google` | Memulai alur Google OAuth 2.0 |
| `GET` | `/api/auth/google/callback` | Callback penukaran token OAuth |
| `POST` | `/api/auth/logout` | Memutuskan koneksi akun Google |
| `POST` | `/api/pdf/upload` | Mengunggah dan memvalidasi PDF |
| `POST` | `/api/pdf/scan` | Mengekstrak seluruh URL Google Drive dari PDF |
| `POST` | `/api/links/validate` | Memeriksa akses, ukuran, nama asli, & isi folder |
| `POST` | `/api/download/start` | Memulai job download paralel |
| `GET` | `/api/download/progress/:jobId` | Stream progress real-time (SSE) |
| `POST` | `/api/download/cancel/:jobId` | Membatalkan job atau item individual |
| `POST` | `/api/download/retry/:jobId/:itemId` | Mengulangi unduhan item gagal |
| `GET` | `/api/download/zip/:jobId` | Mengunduh paket ZIP |
| `GET` | `/api/download/file/:fileId` | Mengunduh file individual |
| `GET` / `PUT` | `/api/settings` | Membaca/menyimpan preferensi |
| `GET` | `/api/stats` | Statistik dashboard & aktivitas terbaru |
