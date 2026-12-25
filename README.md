# Berik

"Berik" berarti "kejar" dalam bahasa Sunda. Nama lama game ini Kambing Kabur, dan nama itu masih dipakai di alamat situs.

Game lari 3D dengan mode **Goat vs farmer** untuk dua pemain. Pemain tidak perlu akun. Tautan undangan cukup. Teks game tersedia dalam bahasa Inggris dan Indonesia (gaya Betawi). Ganti lewat tombol **EN/ID** di menu.

Server ini menyajikan game, meneruskan posisi pemain dan menghitung pemain yang online. Server tidak menyimpan data. Jagung dan skor terbaik tersimpan di browser setiap pemain.

Kedua menu menampilkan jumlah pemain online. Setiap orang yang membuka game dihitung, termasuk yang bermain sendiri atau sedang bertanding. Layar yang ditinggal lebih dari 30 detik tidak dihitung, kecuali sedang menunggu lawan atau bertanding.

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

Pemasangan memutus pertandingan yang sedang berjalan. Paket gratis Cloudflare punya batas harian. Setiap game yang terbuka ikut memakai batas itu. Jika batas itu habis, mode dua pemain bisa berhenti sampai pukul 07.00 WIB.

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
| `MAX_PLAYERS` | `1000` | Jumlah pemain terhubung paling banyak, termasuk yang hanya membuka menu |

## Membuat karakter sendiri (mod)

Mod mengganti penampilan petani atau kambing. Mod adalah berkas data JSON, bukan kode. Mod tidak mengubah kecepatan, lompatan atau tabrakan.

1. Salin `public/mods/action-star.json` (petani) atau `public/mods/rock-star-goat.json` (kambing) menjadi `public/mods/nama-anda.json`. Pakai huruf kecil, angka dan tanda hubung, paling banyak 40. Jangan pakai nama `index` atau `stock`.
2. Ubah isinya.
3. Tambahkan `"nama-anda"` ke daftar di `public/mods/index.json`.
4. Pasang perubahan. Di komputer, jalankan `npm start` lagi. Di Docker, jalankan `docker compose up -d --build`. Di Cloudflare, jalankan `npm run deploy`.
5. Buka game. Pilih kambing dengan tombol panah di menu utama. Untuk petani, pilih **Goat vs farmer** dulu. Kambing dari mod tidak perlu dibeli dengan jagung.

Jika mod salah, game melewatinya. Konsol browser menyebut bagian yang salah. Untuk mencoba tanpa berkas, buka `/?debug` dan jalankan `kambing.mod({...})` di konsol.

Isian untuk semua mod:

| Isian | Nilai |
| --- | --- |
| `kambing` | `1` (versi format) |
| `for` | `"farmer"` (petani) atau `"goat"` (kambing) |
| `name` | 1 sampai 24 huruf |
| `colors` | Warna `#rrggbb` untuk setiap kelompok warna |
| `hide` | Daftar bagian yang disembunyikan |
| `headScale` | Ukuran kepala |
| `add` | Bentuk tambahan pada setiap sendi |

Pilihan untuk petani:

| Isian | Nilai |
| --- | --- |
| `body` | `"stout"` (gemuk, nilai awal) atau `"slim"` |
| `headScale` | `0.8` sampai `1.1`, atau `1.25` tanpa topi |
| `colors` | `skin`, `forearm`, `calf`, `foot`, `hair`, `shirt`, `hem`, `collar`, `sash`, `sarong`, `trousers`, `cuffs`, `hat`, `sandals`, `straps`, `pole`, `hoop`, `knot`, `cords` |
| `hide` | `hat`, `hair`, `brows`, `eyes`, `nose`, `moustache`, `mouth`, `sash`, `sarong`, `collar`, `cuffs`, `toes`, `sandals` |
| `add` | `head`, `chest`, `upperArm`, `foreArm`, `thigh`, `shin` |

Pilihan untuk kambing:

| Isian | Nilai |
| --- | --- |
| `horns` | `"sweep"` (nilai awal), `"curl"`, `"ram"`, `"heart"` atau `"spire"` |
| `fur` | Pola bulu: `"patches"` (nilai awal), `"plain"`, `"badger"`, `"latte"`, `"flower"` atau `"royal"` |
| `mood` | `[bukaan mata, kemiringan kelopak, ukuran pupil]`: `0` sampai `1.1`, `-0.4` sampai `0.4`, `0.2` sampai `0.55` |
| `headScale` | `0.8` sampai `1.15` |
| `colors` | `coat`, `belly`, `patch`, `beard`, `tuft`, `horn`, `tip`, `scarf`, `trim`, `eye`, `nose`, `bell`, `ring` |
| `hide` | `horns`, `eyes`, `brows`, `mouth`, `beard`, `tuft`, `scarf`, `bell`, `crown`, `ring` |
| `add` | `body`, `head`, `ear`, `tail`, `frontLeg`, `backLeg`, `frontShin`, `backShin` |

Setiap bentuk memakai satu jenis:

| Jenis | Nilai |
| --- | --- |
| `ball` | jari-jari |
| `box` | `[lebar, tinggi, tebal]` |
| `cyl` | `[jari-jari atas, jari-jari bawah, tinggi]` |
| `lathe` | `[[jari-jari, y], ...]` dari bawah ke atas |
| `tube` | `[[x, y, z], ...]`, dengan `r`: daftar jari-jari |
| `slab` | `[[x, y], ...]` garis tepi, dengan `deep`: tebal |

Isian lain untuk bentuk:

- `c`: warna atau nama dari `colors`. Wajib diisi.
- `c2`: warna di bagian bawah.
- `at`: posisi dari sendi, dalam meter. Depan adalah `-z`.
- `turn`: putaran dalam derajat.
- `size`: skala.
- `mirror`: `true` menambah salinan di sisi lain.
- `side`: `"L"` atau `"R"`, hanya untuk satu lengan, kaki atau telinga. Tanpa `side`, bentuk muncul di kedua sisi.

Untuk lengan, kaki dan telinga, tulis `at` dan `turn` seperti untuk sisi kanan (`+x` ke arah luar). Game mencerminkannya untuk sisi kiri, juga pada `side: "L"`.

Batas: 8 KB, 48 bentuk dan 4.000 segitiga per mod.

Semua berkas di `public/mods` bisa dilihat umum setelah game dipasang. Lawan di mode online belum melihat mod Anda.

## Batasan

- Jalankan **satu** instance saja. Kode pertandingan tersimpan di memori satu proses.
- Restart server memutus pertandingan yang sedang berjalan.
- Setiap ponsel melaporkan posisinya sendiri. Pemain yang ahli bisa curang. Ini cukup untuk bermain dengan teman, tetapi belum cukup untuk papan peringkat berhadiah.

## Isi folder

- `server.js`: server web untuk Node (komputer Anda, Render, VPS).
- `worker.js`, `wrangler.jsonc`, `public/_headers`: server web untuk Cloudflare.
- `relay.js`: koneksi langsung antar pemain. Dipakai oleh `server.js` dan `worker.js`.
- `public/index.html`: seluruh game. Angka untuk mengatur kecepatan, lompatan dan durasi ada di bagian **Tuning**.
- `public/mods/`: karakter tambahan. `index.json` berisi daftar dan urutannya.
- `public/live.js`: koneksi dari game ke server.
- `public/three.min.js`: pustaka three.js r128, lisensi MIT.

## Musik

| Dipakai di | Lagu | Pembuat |
|---|---|---|
| Menu (`sounds/lobby.mp3`) | [Chase Me](https://pixabay.com/music/cartoons-chase-me-366064/) | geoffharvey |
| Saat lari (`sounds/run.mp3`) | [Guitar Kendang Dangdut Indonesia](https://pixabay.com/music/solo-guitar-guitar-kendang-dangdut-indonesia-121442/) | kakchastories |

Kedua lagu dari Pixabay dengan Pixabay Content License, lalu dipotong agar bisa diulang. Keduanya terdaftar di Content ID, jadi video gameplay di YouTube bisa terkena klaim.
