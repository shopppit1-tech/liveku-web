# LiveKu — Live YouTube Online

Web simpel layar HP: pilih video, MULAI LIVE, STOP. Live jalan dari server
Altare (console.altare.gg) yang selalu nyala — HP/aplikasi ditutup, live tetap jalan.

## Deploy ke Altare
1. Buka https://console.altare.gg — masuk dengan Google yang sudah ada.
2. Buat server/app dari template Node.js (atau deploy dari repo GitHub ini).
3. Startup: `npm start` / main file `server.js`. Pastikan `ffmpeg` tersedia di server.
4. Unggah video ke folder `data/videos/` lewat tombol Unggah di web, atau Storage di console.
5. Salin alamat server Altare, tempel di Pengaturan web LiveKu.
6. Isi kunci stream YouTube di Pengaturan (hanya tersimpan di HP + memori server, tidak tampil publik).

Web: https://shopppit1-tech.github.io/liveku-web/
