// =========================================================================
// URL WEB APP GOOGLE SCRIPT
// =========================================================================
const GAS_WEB_APP_URL = "https://script.google.com/macros/s/AKfycbzdh0mxfJ2AKUhWuAweRdMkG7TvBLYihnqOOE0mXlW03cWTuMdHx9RMEJ-ANYl0vPbtGw/exec";

// STATE GLOBAL
let appSettings = {};
let daftarSekolahGlobal = [];
let kontakAdminGlobal = [];
let activeSekolah = null;
let cameraStream = null;
let capturedFotoBase64 = "";
let adminSessionToken = localStorage.getItem("rat_admin_token") || "";
let adminDataCache = null;
let deferredPrompt = null;

// REGISTER SERVICE WORKER & PWA INSTALL
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(console.error);
}
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  ["pwa-install-wrap", "landing-pwa-wrap"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.remove("hidden");
  });
});

async function triggerPwaInstall() {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  ["pwa-install-wrap", "landing-pwa-wrap"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.add("hidden");
  });
}
const btnInstall = document.getElementById("btn-install-pwa");
if (btnInstall) btnInstall.addEventListener("click", triggerPwaInstall);
const btnInstallLanding = document.getElementById("btn-install-pwa-landing");
if (btnInstallLanding) btnInstallLanding.addEventListener("click", triggerPwaInstall);

// HELPER API & LOADER
function showLoader(show, text = "Memproses...") {
  const lt = document.getElementById("loader-text");
  const ld = document.getElementById("loader");
  if (lt) lt.textContent = text;
  if (ld) ld.classList.toggle("hidden", !show);
}

async function callApi(payload) {
  if (!GAS_WEB_APP_URL || GAS_WEB_APP_URL.includes("GANTI_DENGAN_ID_DEPLOY_ANDA")) {
    throw new Error("URL Web App Google Script (GAS_WEB_APP_URL) di file app.js belum diisi!");
  }
  const res = await fetch(GAS_WEB_APP_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload)
  });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error("Respon server Google Script tidak valid. Pastikan Deployment Web App diset 'Siapa saja (Anyone)'.");
  }
}

// HELPER GAMBAR GOOGLE DRIVE AGAR PASTI MUNCUL (DENGAN FALLBACK OTOMATIS)
function setDriveImage(imgEl, url) {
  if (!imgEl) return;
  if (!url) {
    imgEl.classList.add("hidden");
    imgEl.removeAttribute("src");
    return;
  }
  imgEl.dataset.retried = "0";
  imgEl.onerror = () => {
    if (imgEl.dataset.retried === "0") {
      imgEl.dataset.retried = "1";
      const match = url.match(/id=([a-zA-Z0-9_-]+)/);
      if (match && match[1]) {
        imgEl.src = `https://lh3.googleusercontent.com/d/${match[1]}=w1600`;
        return;
      }
    }
    imgEl.classList.add("hidden");
  };
  imgEl.src = url;
  imgEl.classList.remove("hidden");
}

function showView(viewId, isWide = false) {
  const landingEl = document.getElementById("view-landing");
  const mainWrapper = document.getElementById("main-wrapper");
  const appBgImg = document.getElementById("app-bg-img");

  if (viewId === "view-landing") {
    document.body.classList.add("landing-mode");
    if (landingEl) landingEl.classList.remove("hidden");
    if (mainWrapper) mainWrapper.classList.add("hidden");
    if (appBgImg) appBgImg.classList.add("hidden");
    return;
  }

  document.body.classList.remove("landing-mode");
  if (landingEl) landingEl.classList.add("hidden");
  if (mainWrapper) {
    mainWrapper.classList.remove("hidden");
    mainWrapper.classList.toggle("narrow", !isWide);
  }
  if (appBgImg && appSettings.bg_type === "image" && appSettings.bg_value) {
    appBgImg.classList.remove("hidden");
  }

  const views = [
    "view-peserta-login", "view-peserta-form", "view-peserta-sukses",
    "view-permohonan", "view-admin-login", "view-admin-dashboard"
  ];
  views.forEach(v => {
    const el = document.getElementById(v);
    if (el) el.classList.add("hidden");
  });
  const target = document.getElementById(viewId);
  if (target) target.classList.remove("hidden");

  const isAnggotaLogin = viewId === "view-peserta-login";
  const pgmBox = document.getElementById("pengumuman-box");
  if (pgmBox) {
    pgmBox.classList.toggle("hidden", !(isAnggotaLogin && appSettings.pengumuman_aktif === "true"));
  }

  const isAdminView = viewId === "view-admin-dashboard" || viewId === "view-admin-login";
  const pgm2Box = document.getElementById("pengumuman-2-box");
  if (pgm2Box) {
    pgm2Box.classList.toggle("hidden", !(!isAdminView && appSettings.pengumuman2_aktif === "true" && appSettings.pengumuman2_isi));
  }
}

function applyAppearance(settings) {
  appSettings = settings || {};
  const judul = settings.judul_aplikasi || "Pendaftaran Peserta RAT 2026";
  const subjudul = settings.subjudul || "KSP KPRI Handayani Tanjung";

  if (settings.warna_tema) {
    document.documentElement.style.setProperty("--primary", settings.warna_tema);
  }

  const titleEl = document.getElementById("app-title");
  const subEl = document.getElementById("app-subtitle");
  if (titleEl) titleEl.textContent = judul;
  if (subEl) subEl.textContent = subjudul;

  setDriveImage(document.getElementById("app-logo-top"), settings.logo_url);
  setDriveImage(document.getElementById("app-logo"), settings.foto_profil);

  // Gambar Full Layar Pembuka (via tag <img> agar selalu muncul di HP/PC)
  const landingBgImg = document.getElementById("landing-bg-img");
  const landingImgUrl = settings.landing_bg_url || (settings.bg_type === "image" ? settings.bg_value : "");
  setDriveImage(landingBgImg, landingImgUrl);

  // Background Halaman Dalam
  const appBgImg = document.getElementById("app-bg-img");
  if (settings.bg_type === "image" && settings.bg_value) {
    setDriveImage(appBgImg, settings.bg_value);
    if (!document.getElementById("view-landing").classList.contains("hidden")) {
      appBgImg.classList.add("hidden");
    }
  } else {
    if (appBgImg) appBgImg.classList.add("hidden");
    document.body.style.backgroundColor = settings.bg_value || "#f1f5f9";
  }

  // Pengumuman Melayang di Layar Awal & Kotak di Login Peserta
  const pgmJudulText = settings.pengumuman_judul || "";
  const pgmIsiText = settings.pengumuman_isi || "";
  const pgmAktif = settings.pengumuman_aktif === "true" && (pgmJudulText || pgmIsiText);

  const lPgmBox = document.getElementById("landing-pengumuman-box");
  if (lPgmBox) {
    document.getElementById("landing-pengumuman-judul").textContent = pgmJudulText;
    document.getElementById("landing-pengumuman-isi").textContent = pgmIsiText;
    lPgmBox.classList.toggle("hidden", !pgmAktif);
  }

  const pgmBox = document.getElementById("pengumuman-box");
  if (pgmBox) {
    document.getElementById("pengumuman-judul").textContent = pgmJudulText || "Pengumuman";
    document.getElementById("pengumuman-isi").textContent = pgmIsiText;
    const loginView = document.getElementById("view-peserta-login");
    const isAnggotaVisible = loginView && !loginView.classList.contains("hidden");
    pgmBox.classList.toggle("hidden", !(isAnggotaVisible && pgmAktif));
  }

  // Running Text (Merah - Putih)
  const marqueeAktif = settings.pengumuman2_aktif === "true" && Boolean(settings.pengumuman2_isi);
  const lMarqueeBox = document.getElementById("landing-marquee-box");
  if (lMarqueeBox) {
    document.getElementById("landing-marquee-text").textContent = settings.pengumuman2_isi || "";
    lMarqueeBox.classList.toggle("hidden", !marqueeAktif);
  }

  const pgm2TextEl = document.getElementById("pengumuman-2-text");
  const pgm2BoxEl = document.getElementById("pengumuman-2-box");
  if (pgm2TextEl && pgm2BoxEl) {
    pgm2TextEl.textContent = settings.pengumuman2_isi || "";
    const admDash = document.getElementById("view-admin-dashboard");
    const admLogin = document.getElementById("view-admin-login");
    const isAdminNow = (admDash && !admDash.classList.contains("hidden")) ||
                       (admLogin && !admLogin.classList.contains("hidden"));
    pgm2BoxEl.classList.toggle("hidden", !(!isAdminNow && marqueeAktif));
  }
}

function renderKontakAdminPeserta() {
  const wrap = document.getElementById("peserta-kontak-admin");
  const container = document.getElementById("peserta-kontak-buttons");
  if (!wrap || !container) return;
  if (!kontakAdminGlobal || kontakAdminGlobal.length === 0) {
    wrap.classList.add("hidden");
    return;
  }
  wrap.classList.remove("hidden");
  container.innerHTML = kontakAdminGlobal.map((c, idx) =>
    `<a href="https://wa.me/${c.noWa}" target="_blank" class="btn btn-success btn-sm">Admin ${kontakAdminGlobal.length > 1 ? (idx + 1) : ""} (${c.nama})</a>`
  ).join("");
}

function isiDroplistTempatTugas(selectedSekolah) {
  const select = document.getElementById("p-tugas");
  if (!select) return;
  const list = Array.from(new Set([...(daftarSekolahGlobal || []), selectedSekolah].filter(Boolean)))
    .sort((a, b) => a.localeCompare(b));
  select.innerHTML = list.map(nama =>
    `<option value="${nama}" ${nama === selectedSekolah ? "selected" : ""}>${nama}</option>`
  ).join("");
}

// NAVIGASI DARI TOMBOL LANDING PAGE
document.getElementById("btn-enter-peserta").addEventListener("click", () => showView("view-peserta-login"));
document.getElementById("btn-enter-admin").addEventListener("click", () => {
  if (adminSessionToken) {
    loadAdminDashboard();
  } else {
    showView("view-admin-login");
  }
});
document.getElementById("btn-peserta-to-landing").addEventListener("click", () => showView("view-landing"));

// INISIALISASI APLIKASI
window.addEventListener("DOMContentLoaded", async () => {
  initSignaturePad();
  showLoader(true, "Memuat aplikasi...");
  try {
    const res = await callApi({ action: "getInitData" });
    if (res.status === "ok") {
      daftarSekolahGlobal = res.daftarNamaSekolah || [];
      kontakAdminGlobal = res.kontakAdminList || [];
      applyAppearance(res.pengaturan);
      renderKontakAdminPeserta();
      const dl = document.getElementById("datalist-sekolah");
      if (dl) dl.innerHTML = daftarSekolahGlobal.map(n => `<option value="${n}"></option>`).join("");
    }
  } catch (err) {
    console.error(err);
  } finally {
    showLoader(false);
  }

  const params = new URLSearchParams(window.location.search);
  const prmToken = params.get("permohonan");
  if (prmToken) {
    bukaHalamanPermohonan(prmToken);
  } else if (adminSessionToken) {
    loadAdminDashboard();
  } else {
    showView("view-landing");
  }
});

// =========================================================================
// LOGIKA PESERTA (LOGIN SEKOLAH, SELFIE KAMERA, TANDA TANGAN, DAFTAR)
// =========================================================================
document.getElementById("form-login-peserta").addEventListener("submit", async (e) => {
  e.preventDefault();
  const namaSekolah = document.getElementById("login-nama-sekolah").value.trim();
  const npsn = document.getElementById("login-npsn").value.trim();
  const alertEl = document.getElementById("login-peserta-alert");
  alertEl.classList.add("hidden");

  showLoader(true, "Memeriksa kuota sekolah...");
  try {
    const res = await callApi({ action: "loginPeserta", namaSekolah, npsn });
    if (res.status === "quota_full") {
      const listKontak = (res.kontakAdminList && res.kontakAdminList.length > 0)
        ? res.kontakAdminList
        : kontakAdminGlobal;

      let waHtml = "";
      if (listKontak.length > 0) {
        const pesanWa = encodeURIComponent(
          `Halo Admin, saya dari ${res.namaSekolah} (kuota terdaftar atas nama ${res.daftarNama}) ingin mengajukan perubahan peserta RAT 2026.`
        );
        waHtml = `
          <div style="margin-top:10px;padding-top:10px;border-top:1px dashed #fca5a5;">
            <div style="font-weight:700;margin-bottom:6px;">Hubungi Admin via WhatsApp:</div>
            <div style="display:flex;flex-direction:column;gap:6px;">
              ${listKontak.map((c, idx) => `
                <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;background:#fff;padding:8px 10px;border-radius:8px;border:1px solid #fecaca;">
                  <span style="color:#1e293b;"><strong>Admin ${listKontak.length > 1 ? (idx + 1) : ""} (${c.nama})</strong>: ${c.noTampil || c.noWa}</span>
                  <a href="https://wa.me/${c.noWa}?text=${pesanWa}" target="_blank" class="btn btn-success btn-sm">Chat WA</a>
                </div>
              `).join("")}
            </div>
          </div>`;
      }
      alertEl.innerHTML = `<strong>Peringatan Kuota Penuh!</strong><br>${res.message}${waHtml}`;
      alertEl.classList.remove("hidden");
    } else if (res.status === "ok") {
      activeSekolah = res.sekolah;
      document.getElementById("form-school-name").textContent = `${activeSekolah.namaSekolah} (${activeSekolah.npsn})`;
      document.getElementById("form-quota-badge").textContent = `Sisa Kuota: ${activeSekolah.sisaKuota} dari ${activeSekolah.kuota}`;
      isiDroplistTempatTugas(activeSekolah.namaSekolah);
      showView("view-peserta-form");
      resizeSignatureCanvas();
    } else {
      alertEl.innerHTML = `<strong>Gagal Masuk!</strong><br>${res.message || "Nama Sekolah atau NPSN tidak sesuai."}`;
      alertEl.classList.remove("hidden");
    }
  } catch (err) {
    alertEl.innerHTML = `<strong>Terjadi Kesalahan!</strong><br>${err.message}`;
    alertEl.classList.remove("hidden");
  } finally {
    showLoader(false);
  }
});

document.getElementById("btn-back-login").addEventListener("click", () => {
  stopCamera();
  showView("view-peserta-login");
});

// KAMERA SELFIE
function stopCamera() {
  if (cameraStream) {
    cameraStream.getTracks().forEach(t => t.stop());
    cameraStream = null;
  }
}

document.getElementById("btn-open-cam").addEventListener("click", async () => {
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
    const video = document.getElementById("camera-video");
    video.srcObject = cameraStream;
    video.classList.remove("hidden");
    document.getElementById("foto-preview").classList.add("hidden");
    document.getElementById("btn-open-cam").classList.add("hidden");
    document.getElementById("btn-snap-cam").classList.remove("hidden");
    document.getElementById("btn-retake-cam").classList.add("hidden");
  } catch (err) {
    alert("Tidak dapat mengakses kamera. Pastikan izin kamera diaktifkan dan diakses via HTTPS.");
  }
});

document.getElementById("btn-snap-cam").addEventListener("click", () => {
  const video = document.getElementById("camera-video");
  const canvas = document.getElementById("foto-canvas");
  const scale = Math.min(1, 600 / (video.videoWidth || 600));
  canvas.width = (video.videoWidth || 480) * scale;
  canvas.height = (video.videoHeight || 360) * scale;
  canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);

  capturedFotoBase64 = canvas.toDataURL("image/jpeg", 0.8);
  document.getElementById("foto-preview").src = capturedFotoBase64;
  document.getElementById("foto-preview").classList.remove("hidden");
  video.classList.add("hidden");
  stopCamera();

  document.getElementById("btn-snap-cam").classList.add("hidden");
  document.getElementById("btn-retake-cam").classList.remove("hidden");
});

document.getElementById("btn-retake-cam").addEventListener("click", () => {
  capturedFotoBase64 = "";
  document.getElementById("btn-open-cam").click();
});

// TANDA TANGAN DIGITAL
let ttdHasStroke = false;
function resizeSignatureCanvas() {
  const canvas = document.getElementById("ttd-canvas");
  const rect = canvas.getBoundingClientRect();
  if (rect.width > 0) {
    canvas.width = rect.width;
    canvas.height = rect.height;
  }
}

function initSignaturePad() {
  const canvas = document.getElementById("ttd-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  let drawing = false;

  const getPos = (e) => {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  canvas.addEventListener("pointerdown", (e) => {
    drawing = true;
    ttdHasStroke = true;
    const p = getPos(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#0f172a";
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drawing) return;
    const p = getPos(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  });
  window.addEventListener("pointerup", () => { drawing = false; });

  document.getElementById("btn-clear-ttd").addEventListener("click", () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ttdHasStroke = false;
  });
}

// SUBMIT PENDAFTARAN PESERTA
document.getElementById("form-daftar-peserta").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!capturedFotoBase64) return alert("Silakan ambil pas foto selfie lewat kamera terlebih dahulu.");
  if (!ttdHasStroke) return alert("Silakan bubuhkan tanda tangan Anda.");

  const ttdBase64 = document.getElementById("ttd-canvas").toDataURL("image/png");
  showLoader(true, "Mengunggah foto, tanda tangan & menyimpan data...");
  try {
    const res = await callApi({
      action: "daftarPeserta",
      npsn: activeSekolah.npsn,
      namaSekolah: activeSekolah.namaSekolah,
      nama: document.getElementById("p-nama").value.trim(),
      nik: document.getElementById("p-nik").value.trim(),
      noWa: document.getElementById("p-wa").value.trim(),
      email: document.getElementById("p-email").value.trim(),
      tempatTugas: document.getElementById("p-tugas").value,
      fotoBase64: capturedFotoBase64,
      ttdBase64: ttdBase64
    });

    if (res.status === "ok") {
      document.getElementById("sukses-nama").textContent = res.data.nama;
      document.getElementById("sukses-sekolah").textContent = res.data.namaSekolah;
      document.getElementById("sukses-id").textContent = res.data.idPeserta;
      document.getElementById("sukses-waktu").textContent = res.data.timestamp;
      showView("view-peserta-sukses");
    } else {
      alert(res.message);
    }
  } catch (err) {
    alert("Gagal menyimpan pendaftaran: " + err.message);
  } finally {
    showLoader(false);
  }
});

// =========================================================================
// LOGIKA HALAMAN PERMOHONAN PERUBAHAN (LINK DARI ADMIN PEMBANTU)
// =========================================================================
let activePermohonanToken = "";
let activePermohonanNpsn = "";

async function bukaHalamanPermohonan(token) {
  showView("view-permohonan");
  showLoader(true, "Memvalidasi link permohonan...");
  try {
    const res = await callApi({ action: "cekLinkPermohonan", token });
    const msgEl = document.getElementById("permohonan-status-msg");
    if (res.status !== "ok") {
      msgEl.className = "alert-box alert-danger";
      msgEl.textContent = res.message;
      msgEl.classList.remove("hidden");
      return;
    }

    activePermohonanToken = token;
    document.getElementById("form-permohonan").classList.remove("hidden");
    if (res.tokenInfo.npsn === "SEMUA") {
      document.getElementById("permohonan-npsn-wrap").classList.remove("hidden");
    } else {
      activePermohonanNpsn = res.tokenInfo.npsn;
      document.getElementById("prm-nama-sekolah").value = res.tokenInfo.namaSekolah;
      isiDropdownTargetPeserta(res.pesertaTerdaftar);
    }
  } catch (err) {
    alert("Gagal memvalidasi link: " + err.message);
  } finally {
    showLoader(false);
  }
}

function isiDropdownTargetPeserta(list) {
  const sel = document.getElementById("prm-target-peserta");
  if (!list || list.length === 0) {
    sel.innerHTML = `<option value="">Tidak ada peserta terdaftar aktif di sekolah ini</option>`;
  } else {
    sel.innerHTML = list.map(p => `<option value="${p.idPeserta}">${p.nama} (NIK: ${p.nik})</option>`).join("");
  }
}

document.getElementById("btn-cari-npsn-prm").addEventListener("click", async () => {
  const npsn = document.getElementById("prm-npsn-input").value.trim();
  if (!npsn) return;
  showLoader(true, "Mencari peserta sekolah...");
  try {
    const res = await callApi({ action: "cariPesertaSekolahByNpsn", npsn });
    if (res.status === "ok") {
      activePermohonanNpsn = npsn;
      document.getElementById("prm-nama-sekolah").value = res.namaSekolah;
      isiDropdownTargetPeserta(res.pesertaTerdaftar);
    } else {
      alert(res.message);
    }
  } catch (err) {
    alert("Gagal mencari NPSN: " + err.message);
  } finally {
    showLoader(false);
  }
});

document.getElementById("form-permohonan").addEventListener("submit", async (e) => {
  e.preventDefault();
  const idPesertaTarget = document.getElementById("prm-target-peserta").value;
  if (!activePermohonanNpsn || !idPesertaTarget) return alert("Pilih peserta yang akan diganti/dibatalkan.");

  showLoader(true, "Mengirim permohonan perubahan...");
  try {
    const res = await callApi({
      action: "kirimPermohonan",
      token: activePermohonanToken,
      npsn: activePermohonanNpsn,
      idPesertaTarget,
      pemohonNama: document.getElementById("prm-pemohon-nama").value.trim(),
      pemohonWa: document.getElementById("prm-pemohon-wa").value.trim(),
      alasan: document.getElementById("prm-alasan").value.trim()
    });
    if (res.status === "ok") {
      document.getElementById("form-permohonan").classList.add("hidden");
      const msgEl = document.getElementById("permohonan-status-msg");
      msgEl.className = "alert-box alert-success";
      msgEl.textContent = res.message;
      msgEl.classList.remove("hidden");
    } else {
      alert(res.message);
    }
  } catch (err) {
    alert("Gagal mengirim permohonan: " + err.message);
  } finally {
    showLoader(false);
  }
});

// =========================================================================
// LOGIKA ADMIN PEMBANTU & SUPER ADMIN
// =========================================================================
document.getElementById("link-to-admin").addEventListener("click", () => showView("view-admin-login"));
document.getElementById("link-back-peserta").addEventListener("click", () => showView("view-landing"));

document.getElementById("form-login-admin").addEventListener("submit", async (e) => {
  e.preventDefault();
  showLoader(true, "Memverifikasi akun...");
  try {
    const res = await callApi({
      action: "loginAdmin",
      username: document.getElementById("adm-username").value.trim(),
      password: document.getElementById("adm-password").value.trim()
    });
    if (res.status === "ok") {
      adminSessionToken = res.sessionToken;
      localStorage.setItem("rat_admin_token", adminSessionToken);
      loadAdminDashboard();
    } else {
      alert(res.message);
    }
  } catch (err) {
    alert("Gagal login Admin: " + err.message);
  } finally {
    showLoader(false);
  }
});

document.getElementById("btn-logout-admin").addEventListener("click", () => {
  adminSessionToken = "";
  localStorage.removeItem("rat_admin_token");
  showView("view-landing");
});

document.getElementById("btn-refresh-dash").addEventListener("click", loadAdminDashboard);

// TABS
document.querySelectorAll(".tab-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach(p => p.classList.add("hidden"));
    btn.classList.add("active");
    document.getElementById(btn.dataset.tab).classList.remove("hidden");
  });
});

async function loadAdminDashboard() {
  showLoader(true, "Memuat data dashboard...");
  try {
    const res = await callApi({ action: "getAdminDashboard", sessionToken: adminSessionToken });
    if (res.status === "unauthorized") {
      adminSessionToken = "";
      localStorage.removeItem("rat_admin_token");
      showView("view-admin-login");
      return;
    }
    if (res.status !== "ok") return alert(res.message);

    adminDataCache = res;
    showView("view-admin-dashboard", true);

    document.getElementById("adm-info-nama").textContent = res.user.nama;
    document.getElementById("adm-info-role").textContent = res.user.role === "superadmin" ? "SUPER ADMIN" : "ADMIN PEMBANTU";

    const isSuper = res.user.role === "superadmin";
    document.querySelectorAll(".superadmin-only").forEach(el => el.classList.toggle("hidden", !isSuper));

    document.getElementById("stat-terdaftar").textContent = res.peserta.filter(p => p.Status === "Terdaftar").length;
    document.getElementById("stat-batal").textContent = res.peserta.filter(p => p.Status === "Dibatalkan").length;
    document.getElementById("stat-permohonan").textContent = res.permohonan.filter(p => p.Status_Permohonan === "Menunggu Verifikasi").length;
    document.getElementById("stat-sekolah").textContent = res.sekolah.length;

    renderTabelPeserta(res.peserta);
    renderTabelPermohonan(res.permohonan);
    renderTabelSekolah(res.sekolah);
    isiDropdownSekolahLink(res.sekolah);

    const myWaInput = document.getElementById("my-wa-input");
    if (myWaInput) myWaInput.value = res.user.noWa || "";
    renderTabelKontakAdmin(res.kontakAdmins || []);

    if (isSuper) {
      renderTabelUsers(res.users);
      isiFormPengaturan(res.pengaturan);
    }
  } catch (err) {
    alert("Gagal memuat dashboard: " + err.message);
  } finally {
    showLoader(false);
  }
}

function renderTabelKontakAdmin(list) {
  const tbody = document.getElementById("tbody-kontak-admin");
  if (!tbody) return;
  tbody.innerHTML = list.map(u => {
    const waClean = String(u.noWa || "").replace(/[^0-9]/g, "");
    const waFormatted = waClean.startsWith("0") ? "62" + waClean.substring(1) : waClean;
    const roleLabel = u.role === "superadmin"
      ? `<span class="badge badge-blue">Super Admin</span>`
      : `<span class="badge badge-yellow">Admin Pembantu</span>`;
    const tesBtn = waFormatted
      ? `<a href="https://wa.me/${waFormatted}" target="_blank" class="btn btn-success btn-sm">Chat WA</a>`
      : `<span style="color:var(--muted);">Belum diisi</span>`;
    return `
      <tr>
        <td><strong>${u.namaLengkap}</strong></td>
        <td>${roleLabel}</td>
        <td>${u.noWa || "-"}</td>
        <td>${tesBtn}</td>
      </tr>
    `;
  }).join("");
}

const formMyWa = document.getElementById("form-my-wa");
if (formMyWa) {
  formMyWa.addEventListener("submit", async (e) => {
    e.preventDefault();
    showLoader(true, "Menyimpan nomor WA...");
    try {
      const res = await callApi({
        action: "updateMyWa",
        sessionToken: adminSessionToken,
        noWa: document.getElementById("my-wa-input").value.trim()
      });
      alert(res.message);
      if (res.status === "ok") loadAdminDashboard();
    } catch (err) {
      alert("Gagal menyimpan WA: " + err.message);
    } finally {
      showLoader(false);
    }
  });
}

function renderTabelPeserta(list) {
  const keyword = document.getElementById("filter-peserta").value.trim().toLowerCase();
  const filtered = list.filter(p =>
    p.Nama.toLowerCase().includes(keyword) ||
    p.Nama_Sekolah.toLowerCase().includes(keyword) ||
    p.NIK.includes(keyword)
  );
  const tbody = document.getElementById("tbody-peserta");
  tbody.innerHTML = filtered.map(p => {
    const badge = p.Status === "Terdaftar"
      ? `<span class="badge badge-green">Terdaftar</span>`
      : `<span class="badge badge-red">Dibatalkan</span><br><small>${p.Keterangan_Batal}</small>`;
    const aksi = p.Status === "Terdaftar"
      ? `<button class="btn btn-danger btn-sm" onclick="batalkanPesertaPrompt('${p.ID_Peserta}','${p.Nama}')">Batalkan</button>`
      : "-";
    return `
      <tr>
        <td><strong>${p.ID_Peserta}</strong><br><small>${p.Timestamp}</small></td>
        <td><strong>${p.Nama}</strong><br><small>NIK: ${p.NIK} | WA: ${p.No_WA}</small><br><small>${p.Email}</small></td>
        <td>${p.Nama_Sekolah}<br><small>Tugas: ${p.Tempat_Tugas}</small></td>
        <td><button class="btn btn-outline btn-sm" onclick="lihatBerkas('${p.Nama}','${p.URL_Foto}','${p.URL_TTD}')">Foto & TTD</button></td>
        <td>${badge}</td>
        <td>${aksi}</td>
      </tr>
    `;
  }).join("") || `<tr><td colspan="6" style="text-align:center;">Belum ada data peserta.</td></tr>`;
}

document.getElementById("filter-peserta").addEventListener("input", () => {
  if (adminDataCache) renderTabelPeserta(adminDataCache.peserta);
});

window.lihatBerkas = (nama, foto, ttd) => {
  document.getElementById("modal-berkas-title").textContent = "Berkas: " + nama;
  setDriveImage(document.getElementById("modal-foto"), foto);
  setDriveImage(document.getElementById("modal-ttd"), ttd);
  document.getElementById("modal-berkas").classList.remove("hidden");
};

window.batalkanPesertaPrompt = async (idPeserta, nama) => {
  const alasan = prompt(`Batalkan pendaftaran peserta atas nama "${nama}"?\nMasukkan alasan pembatalan:`);
  if (alasan === null) return;
  showLoader(true, "Membatalkan peserta...");
  try {
    const res = await callApi({
      action: "batalkanPeserta",
      sessionToken: adminSessionToken,
      idPeserta,
      alasan: alasan || "Dibatalkan oleh Admin"
    });
    alert(res.message);
    if (res.status === "ok") loadAdminDashboard();
  } catch (err) {
    alert("Gagal membatalkan: " + err.message);
  } finally {
    showLoader(false);
  }
});

// EXPORT CSV
document.getElementById("btn-export-csv").addEventListener("click", () => {
  if (!adminDataCache || !adminDataCache.peserta.length) return alert("Data kosong.");
  const cols = ["ID_Peserta", "Timestamp", "NPSN", "Nama_Sekolah", "Nama", "NIK", "No_WA", "Email", "Tempat_Tugas", "Status", "URL_Foto", "URL_TTD"];
  const rows = [cols.join(",")];
  adminDataCache.peserta.forEach(p => {
    rows.push(cols.map(c => `"${String(p[c] || "").replace(/"/g, '""')}"`).join(","));
  });
  const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "Peserta_RAT_Handayani_2026.csv";
  a.click();
});

// LINK PERMOHONAN & VERIFIKASI
function isiDropdownSekolahLink(sekolahList) {
  const sel = document.getElementById("select-sekolah-link");
  sel.innerHTML = `<option value="SEMUA">Semua Sekolah (Input NPSN Manual)</option>` +
    sekolahList.map(s => `<option value="${s.npsn}">${s.namaSekolah} (${s.npsn})</option>`).join("");
}

document.getElementById("btn-generate-link").addEventListener("click", async () => {
  const npsn = document.getElementById("select-sekolah-link").value;
  showLoader(true, "Membuat link permohonan...");
  try {
    const res = await callApi({ action: "buatLinkPermohonan", sessionToken: adminSessionToken, npsn });
    if (res.status === "ok") {
      const baseUrl = window.location.href.split("?")[0];
      const fullUrl = `${baseUrl}?permohonan=${res.token}`;
      document.getElementById("generated-link-url").value = fullUrl;
      document.getElementById("btn-share-wa").href =
        `https://wa.me/?text=${encodeURIComponent("Silakan isi Form Permohonan Perubahan Peserta RAT 2026 (" + res.namaSekolah + ") melalui link berikut: " + fullUrl)}`;
      document.getElementById("generated-link-box").classList.remove("hidden");
    } else {
      alert(res.message);
    }
  } catch (err) {
    alert("Gagal membuat link: " + err.message);
  } finally {
    showLoader(false);
  }
});

document.getElementById("btn-copy-link").addEventListener("click", () => {
  const input = document.getElementById("generated-link-url");
  input.select();
  navigator.clipboard.writeText(input.value);
  alert("Link berhasil disalin!");
});

function renderTabelPermohonan(list) {
  const tbody = document.getElementById("tbody-permohonan");
  tbody.innerHTML = list.map(p => {
    let badgeClass = "badge-yellow";
    if (p.Status_Permohonan === "Disetujui") badgeClass = "badge-green";
    if (p.Status_Permohonan === "Ditolak") badgeClass = "badge-red";

    const aksi = p.Status_Permohonan === "Menunggu Verifikasi"
      ? `<div style="display:flex;gap:4px;">
          <button class="btn btn-success btn-sm" onclick="verifikasiPermohonan('${p.ID_Permohonan}','Disetujui')">Verifikasi (Auto-Batal)</button>
          <button class="btn btn-danger btn-sm" onclick="verifikasiPermohonan('${p.ID_Permohonan}','Ditolak')">Tolak</button>
         </div>`
      : `<small>${p.Diverifikasi_Oleh}<br>${p.Tgl_Verifikasi}</small>`;

    return `
      <tr>
        <td><strong>${p.ID_Permohonan}</strong><br><small>${p.Timestamp}</small></td>
        <td>${p.Nama_Sekolah}</td>
        <td><strong>${p.Nama_Target}</strong><br><small>${p.ID_Peserta_Target}</small></td>
        <td>${p.Pemohon_Nama} (${p.Pemohon_WA})<br><small>Alasan: ${p.Alasan}</small></td>
        <td><span class="badge ${badgeClass}">${p.Status_Permohonan}</span></td>
        <td>${aksi}</td>
      </tr>
    `;
  }).join("") || `<tr><td colspan="6" style="text-align:center;">Belum ada permohonan masuk.</td></tr>`;
}

window.verifikasiPermohonan = async (idPermohonan, keputusan) => {
  const msg = keputusan === "Disetujui"
    ? "Verifikasi & setujui permohonan ini? Peserta yang dituju akan OTOMATIS dibatalkan."
    : "Tolak permohonan ini?";
  if (!confirm(msg)) return;
  showLoader(true, "Memproses verifikasi...");
  try {
    const res = await callApi({ action: "verifikasiPermohonan", sessionToken: adminSessionToken, idPermohonan, keputusan });
    alert(res.message);
    if (res.status === "ok") loadAdminDashboard();
  } catch (err) {
    alert("Gagal verifikasi: " + err.message);
  } finally {
    showLoader(false);
  }
};

// KUOTA SEKOLAH
function renderTabelSekolah(list) {
  const isSuper = adminDataCache.user.role === "superadmin";
  document.getElementById("tbody-sekolah").innerHTML = list.map(s => `
    <tr>
      <td>${s.npsn}</td>
      <td>${s.namaSekolah}</td>
      <td>${s.kuota}</td>
      <td>${s.terisi}</td>
      <td><strong>${Math.max(0, s.kuota - s.terisi)}</strong></td>
      ${isSuper ? `<td>
        <button class="btn btn-outline btn-sm" onclick="editSekolah('${s.npsn}','${s.namaSekolah}',${s.kuota})">Edit</button>
        <button class="btn btn-danger btn-sm" onclick="hapusSekolah('${s.npsn}')">Hapus</button>
      </td>` : ""}
    </tr>
  `).join("");
}

window.editSekolah = (npsn, nama, kuota) => {
  document.getElementById("sch-npsn").value = npsn;
  document.getElementById("sch-nama").value = nama;
  document.getElementById("sch-kuota").value = kuota;
};

window.hapusSekolah = async (npsn) => {
  if (!confirm("Hapus sekolah NPSN " + npsn + "?")) return;
  showLoader(true, "Menghapus...");
  try {
    const res = await callApi({ action: "deleteSekolah", sessionToken: adminSessionToken, npsn });
    alert(res.message);
    loadAdminDashboard();
  } catch (err) {
    alert("Gagal menghapus sekolah: " + err.message);
  } finally {
    showLoader(false);
  }
};

document.getElementById("form-sekolah").addEventListener("submit", async (e) => {
  e.preventDefault();
  showLoader(true, "Menyimpan sekolah...");
  try {
    const res = await callApi({
      action: "saveSekolah",
      sessionToken: adminSessionToken,
      npsn: document.getElementById("sch-npsn").value.trim(),
      namaSekolah: document.getElementById("sch-nama").value.trim(),
      kuota: document.getElementById("sch-kuota").value
    });
    alert(res.message);
    e.target.reset();
    loadAdminDashboard();
  } catch (err) {
    alert("Gagal menyimpan sekolah: " + err.message);
  } finally {
    showLoader(false);
  }
});

// KELOLA USERS (SUPER ADMIN)
function renderTabelUsers(list) {
  document.getElementById("tbody-users").innerHTML = list.map(u => `
    <tr>
      <td>${u.username}</td>
      <td>${u.namaLengkap}</td>
      <td>${u.noWa || "-"}</td>
      <td><span class="badge ${u.role === 'superadmin' ? 'badge-blue' : 'badge-yellow'}">${u.role}</span></td>
      <td>
        <button class="btn btn-outline btn-sm" onclick="editUser('${u.username}','${u.password}','${u.namaLengkap}','${u.role}','${u.noWa || ""}')">Edit</button>
        <button class="btn btn-danger btn-sm" onclick="hapusUser('${u.username}')">Hapus</button>
      </td>
    </tr>
  `).join("");
}

window.editUser = (u, p, n, r, w) => {
  document.getElementById("usr-username").value = u;
  document.getElementById("usr-password").value = p;
  document.getElementById("usr-nama").value = n;
  document.getElementById("usr-role").value = r;
  document.getElementById("usr-wa").value = w || "";
};

window.hapusUser = async (username) => {
  if (!confirm("Hapus akun " + username + "?")) return;
  showLoader(true, "Menghapus akun...");
  try {
    const res = await callApi({ action: "deleteUser", sessionToken: adminSessionToken, username });
    alert(res.message);
    loadAdminDashboard();
  } catch (err) {
    alert("Gagal menghapus akun: " + err.message);
  } finally {
    showLoader(false);
  }
};

document.getElementById("form-user").addEventListener("submit", async (e) => {
  e.preventDefault();
  showLoader(true, "Menyimpan akun...");
  try {
    const res = await callApi({
      action: "saveUser",
      sessionToken: adminSessionToken,
      username: document.getElementById("usr-username").value.trim(),
      password: document.getElementById("usr-password").value.trim(),
      namaLengkap: document.getElementById("usr-nama").value.trim(),
      noWa: document.getElementById("usr-wa").value.trim(),
      role: document.getElementById("usr-role").value
    });
    alert(res.message);
    e.target.reset();
    loadAdminDashboard();
  } catch (err) {
    alert("Gagal menyimpan akun: " + err.message);
  } finally {
    showLoader(false);
  }
});

// EDIT TAMPILAN (SUPER ADMIN) + KOMPRESI GAMBAR OTOMATIS
function isiFormPengaturan(s) {
  document.getElementById("set-judul").value = s.judul_aplikasi || "";
  document.getElementById("set-subjudul").value = s.subjudul || "";
  document.getElementById("set-tema").value = s.warna_tema || "#0f766e";
  document.getElementById("set-wa").value = s.kontak_wa || "";
  document.getElementById("set-bg-type").value = s.bg_type || "color";
  document.getElementById("set-bg-color").value = (s.bg_type === "color" && s.bg_value) ? s.bg_value : "#f1f5f9";
  document.getElementById("set-pgm-aktif").value = s.pengumuman_aktif || "true";
  document.getElementById("set-pgm-judul").value = s.pengumuman_judul || "";
  document.getElementById("set-pgm-isi").value = s.pengumuman_isi || "";
  document.getElementById("set-pgm2-aktif").value = s.pengumuman2_aktif || "true";
  document.getElementById("set-pgm2-isi").value = s.pengumuman2_isi || "";
  toggleBgInputs();
}

function toggleBgInputs() {
  const isColor = document.getElementById("set-bg-type").value === "color";
  document.getElementById("wrap-bg-color").classList.toggle("hidden", !isColor);
  document.getElementById("wrap-bg-image").classList.toggle("hidden", isColor);
}
document.getElementById("set-bg-type").addEventListener("change", toggleBgInputs);

function compressImageToBase64(file, maxDim = 1440, quality = 0.84, asPng = false) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(asPng ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      img.src = ev.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

document.getElementById("form-tampilan").addEventListener("submit", async (e) => {
  e.preventDefault();
  showLoader(true, "Mengompresi & menyimpan tampilan...");
  try {
    const landingBgFile = document.getElementById("set-landing-bg-file").files[0];
    const logoTopFile = document.getElementById("set-logo-top-file").files[0];
    const logoFile = document.getElementById("set-logo-file").files[0];
    const bgFile = document.getElementById("set-bg-file").files[0];
    const bgType = document.getElementById("set-bg-type").value;

    const payload = {
      action: "savePengaturan",
      sessionToken: adminSessionToken,
      pengaturan: {
        judul_aplikasi: document.getElementById("set-judul").value.trim(),
        subjudul: document.getElementById("set-subjudul").value.trim(),
        warna_tema: document.getElementById("set-tema").value,
        kontak_wa: document.getElementById("set-wa").value.trim(),
        bg_type: bgType,
        pengumuman_aktif: document.getElementById("set-pgm-aktif").value,
        pengumuman_judul: document.getElementById("set-pgm-judul").value.trim(),
        pengumuman_isi: document.getElementById("set-pgm-isi").value.trim(),
        pengumuman2_aktif: document.getElementById("set-pgm2-aktif").value,
        pengumuman2_isi: document.getElementById("set-pgm2-isi").value.trim()
      }
    };

    if (bgType === "color") {
      payload.pengaturan.bg_value = document.getElementById("set-bg-color").value;
    }
    if (landingBgFile) payload.landingBgBase64 = await compressImageToBase64(landingBgFile, 1440, 0.84, false);
    if (logoTopFile) payload.logoTopBase64 = await compressImageToBase64(logoTopFile, 600, 0.9, true);
    if (logoFile) payload.fotoProfilBase64 = await compressImageToBase64(logoFile, 400, 0.88, false);
    if (bgFile && bgType === "image") payload.bgImageBase64 = await compressImageToBase64(bgFile, 1440, 0.84, false);

    const res = await callApi(payload);
    alert(res.message);
    if (res.status === "ok") {
      applyAppearance(res.pengaturan);
      document.getElementById("set-landing-bg-file").value = "";
      document.getElementById("set-logo-top-file").value = "";
      document.getElementById("set-logo-file").value = "";
      document.getElementById("set-bg-file").value = "";
    }
  } catch (err) {
    alert("Gagal menyimpan tampilan: " + err.message);
  } finally {
    showLoader(false);
  }
});
