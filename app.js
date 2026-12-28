// =========================================================================
// PENTING: GANTI URL DI BAWAH DENGAN URL WEB APP GOOGLE SCRIPT ANDA!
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
  const wrap = document.getElementById("pwa-install-wrap");
  if (wrap) wrap.classList.remove("hidden");
});
const btnInstall = document.getElementById("btn-install-pwa");
if (btnInstall) {
  btnInstall.addEventListener("click", async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    document.getElementById("pwa-install-wrap").classList.add("hidden");
  });
}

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

function showView(viewId, isWide = false) {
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

  const wrapper = document.getElementById("main-wrapper");
  if (wrapper) wrapper.classList.toggle("narrow", !isWide);

  const isAnggotaLogin = viewId === "view-peserta-login";
  const pgmBox = document.getElementById("pengumuman-box");
  if (pgmBox) {
    if (!isAnggotaLogin) {
      pgmBox.classList.add("hidden");
    } else if (appSettings.pengumuman_aktif === "true") {
      pgmBox.classList.remove("hidden");
    }
  }

  const isAdminView = viewId === "view-admin-dashboard" || viewId === "view-admin-login";
  const pgm2Box = document.getElementById("pengumuman-2-box");
  if (pgm2Box) {
    if (isAdminView) {
      pgm2Box.classList.add("hidden");
    } else if (appSettings.pengumuman2_aktif === "true" && appSettings.pengumuman2_isi) {
      pgm2Box.classList.remove("hidden");
    }
  }
}

function applyAppearance(settings) {
  appSettings = settings || {};
  const titleEl = document.getElementById("app-title");
  const subEl = document.getElementById("app-subtitle");
  if (titleEl) titleEl.textContent = settings.judul_aplikasi || "Pendaftaran Peserta RAT 2026";
  if (subEl) subEl.textContent = settings.subjudul || "KSP KPRI Handayani Tanjung";

  if (settings.warna_tema) {
    document.documentElement.style.setProperty("--primary", settings.warna_tema);
  }

  const logoTopEl = document.getElementById("app-logo-top");
  if (logoTopEl) {
    if (settings.logo_url) {
      logoTopEl.src = settings.logo_url;
      logoTopEl.classList.remove("hidden");
    } else {
      logoTopEl.classList.add("hidden");
    }
  }

  const logoEl = document.getElementById("app-logo");
  if (logoEl) {
    if (settings.foto_profil) {
      logoEl.src = settings.foto_profil;
      logoEl.classList.remove("hidden");
    } else {
      logoEl.classList.add("hidden");
    }
  }

  if (settings.bg_type === "image" && settings.bg_value) {
    document.body.style.backgroundImage = `url('${settings.bg_value}')`;
  } else {
    document.body.style.backgroundImage = "none";
    document.body.style.backgroundColor = settings.bg_value || "#f1f5f9";
  }

  const pgmJudul = document.getElementById("pengumuman-judul");
  const pgmIsi = document.getElementById("pengumuman-isi");
  const pgmBox = document.getElementById("pengumuman-box");
  if (pgmJudul) pgmJudul.textContent = settings.pengumuman_judul || "Pengumuman";
  if (pgmIsi) pgmIsi.textContent = settings.pengumuman_isi || "";
  if (pgmBox) {
    const loginView = document.getElementById("view-peserta-login");
    const isAnggotaVisible = loginView && !loginView.classList.contains("hidden");
    pgmBox.classList.toggle("hidden", !(isAnggotaVisible && settings.pengumuman_aktif === "true"));
  }

  const pgm2TextEl = document.getElementById("pengumuman-2-text");
  const pgm2BoxEl = document.getElementById("pengumuman-2-box");
  if (pgm2TextEl && pgm2BoxEl) {
    pgm2TextEl.textContent = settings.pengumuman2_isi || "";
    const admDash = document.getElementById("view-admin-dashboard");
    const admLogin = document.getElementById("view-admin-login");
    const isAdminNow = (admDash && !admDash.classList.contains("hidden")) ||
                       (admLogin && !admLogin.classList.contains("hidden"));
    pgm2BoxEl.classList.toggle("hidden", !(!isAdminNow && settings.pengumuman2_aktif === "true" && settings.pengumuman2_isi));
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
    const alertEl = document.getElementById("login-peserta-alert");
    if (alertEl) {
      alertEl.textContent = "Gagal terhubung ke server: " + err.message;
      alertEl.classList.remove("hidden");
    }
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
    showView("view-peserta-login");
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
document.getElementById("link-back-peserta").addEventListener("click", () => showView("view-peserta-login"));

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
  showView("view-peserta-login");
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
  document.getElementById("modal-foto").src = foto;
  document.getElementById("modal-ttd").src = ttd;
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
};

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

// EDIT TAMPILAN (SUPER ADMIN)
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

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

document.getElementById("form-tampilan").addEventListener("submit", async (e) => {
  e.preventDefault();
  showLoader(true, "Menyimpan pengaturan tampilan...");
  try {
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
    if (logoTopFile) payload.logoTopBase64 = await fileToBase64(logoTopFile);
    if (logoFile) payload.fotoProfilBase64 = await fileToBase64(logoFile);
    if (bgFile && bgType === "image") payload.bgImageBase64 = await fileToBase64(bgFile);

    const res = await callApi(payload);
    alert(res.message);
    if (res.status === "ok") {
      applyAppearance(res.pengaturan);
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
