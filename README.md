# Kambing Kabur

Game lari 3D dengan mode **Goat vs farmer** untuk dua pemain. Pemain tidak perlu akun. Tautan undangan cukup.

Server ini menyajikan game dan meneruskan posisi pemain. Server tidak menyimpan data. Jagung dan skor terbaik tersimpan di browser setiap pemain.

## Coba di komputer Anda

1. Pasang Node.js versi 18 atau lebih baru.
2. Buka terminal di folder ini.
3. Jalankan `npm install`.
4. Jalankan `npm start`.
5. Buka `http://localhost:3000`.

Untuk mencoba dari ponsel di Wi-Fi yang sama, buka `http://ALAMAT-IP-KOMPUTER:3000`. Tombol **Copy link** membutuhkan HTTPS. Jika tombol gagal, salin tautan dari kotak.

## Pilihan utama: Cloudflare (tanpa mengelola server)

Game ini sudah online di <https://kambing-kabur.rachmizard-dev.workers.dev>.

Untuk memasang versi baru:

1. Pasang Node.js versi 22.19 atau lebih baru.
2. Jalankan `npx wrangler@4 login` satu kali.
3. Jalankan `npm run deploy`.

Pemasangan memutus pertandingan yang sedang berjalan. Paket gratis Cloudflare punya batas harian. Jika batas itu habis, mode dua pemain bisa berhenti sampai pukul 07.00 WIB.

## Pilihan A: Render (tanpa mengelola server)

1. Buat repositori GitHub baru.
2. Unggah semua file di folder ini ke repositori. Jangan unggah `node_modules`.
3. Masuk ke Render.
4. Pilih **New**, lalu pilih **Blueprint**.
5. Pilih repositori Anda.
6. Setujui pengaturan dari `render.yaml`.
7. Tunggu sampai proses selesai.
8. Buka alamat yang diberikan Render.

Paket gratis berhenti setelah 15 menit tanpa pengunjung. Pengunjung berikutnya menunggu sekitar satu menit.

## Pilihan B: VPS dengan Docker

Persiapan:

1. Arahkan DNS domain Anda ke alamat IP server.
2. Buka port 80 dan port 443.
3. Pasang Docker dan Docker Compose.

Pemasangan:

1. Salin folder ini ke server.
2. Masuk ke folder ini.
3. Jalankan `echo "DOMAIN=game.domain-anda.com" > .env`.
4. Jalankan `docker compose up -d --build`.
5. Buka `https://game.domain-anda.com`.

Caddy membuat sertifikat HTTPS secara otomatis.

### Jika server sudah memakai Nginx

Port 80 dan 443 sudah terpakai. Jangan jalankan Caddy. Jalankan game saja:

    docker build -t kambing-kabur .
    docker run -d --restart unless-stopped -p 127.0.0.1:3000:3000 --name kambing-kabur kambing-kabur

Lalu tambahkan bagian ini ke situs Nginx Anda:

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }

## Pengaturan

| Variabel | Nilai awal | Fungsi |
| --- | --- | --- |
| `PORT` | `3000` | Port server |
| `PUBLIC_URL` | otomatis | Alamat untuk gambar pratinjau di WhatsApp |
| `MAX_PLAYERS` | `1000` | Jumlah pemain terhubung paling banyak |

## Batasan

- Jalankan **satu** instance saja. Kode pertandingan tersimpan di memori satu proses.
- Restart server memutus pertandingan yang sedang berjalan.
- Setiap ponsel melaporkan posisinya sendiri. Pemain yang ahli bisa curang. Ini cukup untuk bermain dengan teman, tetapi belum cukup untuk papan peringkat berhadiah.

## Isi folder

- `server.js`: server web untuk Node (komputer Anda, Render, VPS).
- `worker.js`, `wrangler.jsonc`, `public/_headers`: server web untuk Cloudflare.
- `relay.js`: koneksi langsung antar pemain. Dipakai oleh `server.js` dan `worker.js`.
- `public/index.html`: seluruh game. Angka untuk mengatur kecepatan, lompatan dan durasi ada di bagian **Tuning**.
- `public/live.js`: koneksi dari game ke server.
- `public/three.min.js`: pustaka three.js r128, lisensi MIT.
