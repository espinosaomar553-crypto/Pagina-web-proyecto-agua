/* ============================================================
   AquaReport Chitré — script.js
   Funcionalidades: Auth, Reportes, Mapas, Admin, Estadísticas
   ============================================================ */

'use strict';

// ============================================================
// CONFIGURACIÓN DE LA API
// ============================================================
const API_URL = 'http://localhost:4000/api';

// ============================================================
// ESTADO GLOBAL
// ============================================================
const APP = {
  currentUser: null,
  reports: [],
  tipos: [],         // Catálogo de tipos de incidencia (desde la API)
  mapPicker: null,   // Leaflet mapa en formulario
  mainMap: null,     // Leaflet mapa principal
  markers: [],       // Marcadores del mapa principal
  pickerMarker: null,
  chartType: null,
  chartStatus: null,
  photoBase64: null,
};

// ============================================================
// CLIENTE API — helper central para todas las llamadas fetch
// ============================================================
async function apiFetch(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = localStorage.getItem('aq_token');
  if (auth && token) headers['Authorization'] = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    showToast('No se pudo conectar con el servidor. Verifica tu conexión.', 'error');
    throw err;
  }

  let data;
  try {
    data = await res.json();
  } catch {
    data = { ok: false, mensaje: 'Respuesta inválida del servidor.' };
  }

  if (!res.ok || data.ok === false) {
    const err = new Error(data.mensaje || 'Ocurrió un error inesperado.');
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

// Chitré, Herrera, Panamá
const CHITRE_LAT = 7.9637;
const CHITRE_LNG = -80.4275;

// ============================================================
// INICIALIZACIÓN
// ============================================================
document.addEventListener('DOMContentLoaded', async () => {
  initNavbar();
  initHeroParticles();
  initMaps();
  initForms();
  initDateDefault();
  await cargarTiposIncidencia();
  await loadSession();
  initAdminSearch();
});

// ============================================================
// API: TIPOS DE INCIDENCIA
// ============================================================
async function cargarTiposIncidencia() {
  try {
    const data = await apiFetch('/tipos-incidencia', { auth: false });
    APP.tipos = data.tipos; // [{id, nombre}, ...]
  } catch (err) {
    console.error('Error cargando tipos de incidencia:', err);
    showToast('No se pudieron cargar los tipos de incidencia.', 'error');
  }
}

// ============================================================
// NAVBAR
// ============================================================
function initNavbar() {
  const navbar    = document.getElementById('navbar');
  const hamburger = document.getElementById('hamburger');
  const navLinks  = document.getElementById('navLinks');

  // Scroll → sombra
  window.addEventListener('scroll', () => {
    navbar.classList.toggle('scrolled', window.scrollY > 20);
    highlightActiveLink();
  });

  // Hamburger
  hamburger.addEventListener('click', () => {
    const open = navLinks.classList.toggle('open');
    hamburger.classList.toggle('open', open);
    hamburger.setAttribute('aria-expanded', open);
  });

  // Cerrar menú al hacer clic en un link (móvil)
  navLinks.querySelectorAll('.nav-link').forEach(link => {
    link.addEventListener('click', () => {
      navLinks.classList.remove('open');
      hamburger.classList.remove('open');
      hamburger.setAttribute('aria-expanded', 'false');
    });
  });

  // Avatar dropdown
  const avatar   = document.getElementById('userAvatar');
  const dropdown = document.getElementById('userDropdown');
  if (avatar) {
    avatar.addEventListener('click', () => dropdown.classList.toggle('open'));
    avatar.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') dropdown.classList.toggle('open'); });
    document.addEventListener('click', e => {
      if (!avatar.contains(e.target) && !dropdown.contains(e.target)) dropdown.classList.remove('open');
    });
  }
}

function highlightActiveLink() {
  const sections = ['inicio','reportar','mapa','mis-reportes','acerca','contacto'];
  const offset = 90;
  let current = 'inicio';
  sections.forEach(id => {
    const el = document.getElementById(id);
    if (el && window.scrollY >= el.offsetTop - offset) current = id;
  });
  document.querySelectorAll('.nav-link').forEach(link => {
    link.classList.toggle('active', link.dataset.section === current);
  });
}

// ============================================================
// PARTÍCULAS HERO
// ============================================================
function initHeroParticles() {
  const container = document.getElementById('heroParticles');
  if (!container) return;
  for (let i = 0; i < 18; i++) {
    const p = document.createElement('div');
    p.className = 'hero-particle';
    const size = Math.random() * 60 + 20;
    p.style.cssText = `
      width:${size}px; height:${size}px;
      left:${Math.random() * 100}%;
      top:${Math.random() * 100}%;
      animation-duration:${Math.random() * 12 + 8}s;
      animation-delay:-${Math.random() * 12}s;
      opacity:${Math.random() * .25 + .05};
    `;
    container.appendChild(p);
  }
}

// ============================================================
// MAPAS LEAFLET
// ============================================================
function initMaps() {
  // ----- Mapa selector del formulario -----
  APP.mapPicker = L.map('reportMapPicker').setView([CHITRE_LAT, CHITRE_LNG], 14);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© <a href="https://www.openstreetmap.org/">OpenStreetMap</a>',
    maxZoom: 19,
  }).addTo(APP.mapPicker);

  APP.mapPicker.on('click', (e) => {
    const { lat, lng } = e.latlng;
    document.getElementById('reportLat').value = lat.toFixed(6);
    document.getElementById('reportLng').value = lng.toFixed(6);
    if (APP.pickerMarker) APP.pickerMarker.remove();
    APP.pickerMarker = L.marker([lat, lng], { icon: createIcon('blue') }).addTo(APP.mapPicker);
    showToast('Ubicación seleccionada correctamente', 'success');
  });

  // ----- Mapa principal -----
  APP.mainMap = L.map('mainMap').setView([CHITRE_LAT, CHITRE_LNG], 13);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© <a href="https://www.openstreetmap.org/">OpenStreetMap</a>',
    maxZoom: 19,
  }).addTo(APP.mainMap);

  // Marcador de referencia: centro de Chitré
  L.marker([CHITRE_LAT, CHITRE_LNG], { icon: createIcon('blue') })
    .addTo(APP.mainMap)
    .bindPopup('<div class="popup-inner"><div class="popup-type">📍 Centro de Chitré</div><div class="popup-date">Herrera, Panamá</div></div>');

  renderMapMarkers();
}

/**
 * Colores de marcadores según especificación:
 *  verde  → incidencia registrada (nueva)
 *  rojo   → pendiente / en revisión
 *  azul   → resuelto
 */
function markerColor(status) {
  if (status === 'Resuelto')    return 'blue';
  if (status === 'Pendiente')   return 'red';
  if (status === 'En revisión') return 'red';
  return 'green'; // recién creado
}

function createIcon(color) {
  const colors = { green: '#22C55E', red: '#EF4444', blue: '#3B82F6' };
  const hex = colors[color] || colors.green;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="40" viewBox="0 0 28 40">
    <path d="M14 0C6.27 0 0 6.27 0 14c0 10.5 14 26 14 26S28 24.5 28 14C28 6.27 21.73 0 14 0z" fill="${hex}" stroke="white" stroke-width="2"/>
    <circle cx="14" cy="14" r="6" fill="white" opacity=".9"/>
  </svg>`;
  return L.divIcon({
    html: svg,
    className: '',
    iconSize: [28, 40],
    iconAnchor: [14, 40],
    popupAnchor: [0, -40],
  });
}

async function fetchReportesParaMapa() {
  // El mapa principal requiere sesión (la API protege /reportes).
  // Si no hay usuario logueado, simplemente no se cargan marcadores aún.
  if (!APP.currentUser) { APP.reports = []; renderMapMarkers(); return; }
  try {
    const data = await apiFetch('/reportes');
    APP.reports = data.reportes;
    renderMapMarkers();
  } catch (err) {
    console.error('Error cargando reportes para el mapa:', err);
  }
}

function renderMapMarkers() {
  if (!APP.mainMap) return;
  // Limpiar marcadores anteriores (excepto el primero del centro)
  APP.markers.forEach(m => m.remove());
  APP.markers = [];

  APP.reports.forEach(rep => {
    if (!rep.latitud || !rep.longitud) return;
    const color = markerColor(rep.estado);
    const marker = L.marker([parseFloat(rep.latitud), parseFloat(rep.longitud)], { icon: createIcon(color) })
      .addTo(APP.mainMap);

    const tipoNombre = rep.tipo ? rep.tipo.nombre : '';
    let popupHtml = '<div class="popup-inner">';
    if (rep.foto) popupHtml += `<img class="popup-img" src="${rep.foto}" alt="Foto de incidencia ${rep.codigo}" />`;
    popupHtml += `
      <div style="padding:${rep.foto ? '12px' : '0'}">
        <div class="popup-code">${rep.codigo}</div>
        <div class="popup-type">${tipoNombre}</div>
        <div class="popup-date"><i class="fas fa-calendar-alt"></i> ${formatDate(rep.fecha_incidencia)}</div>
        <span class="popup-status status-${rep.estado}">${rep.estado}</span>
      </div>
    </div>`;
    marker.bindPopup(popupHtml);
    APP.markers.push(marker);
  });
}

// ============================================================
// SESIÓN / AUTENTICACIÓN
// ============================================================
async function loadSession() {
  const token = localStorage.getItem('aq_token');
  const savedUser = localStorage.getItem('aq_user');

  if (token && savedUser) {
    try {
      const user = JSON.parse(savedUser);
      // Verifica que el token siga siendo válido contra el backend
      await apiFetch('/auth/perfil');
      await loginSuccess(user, false);
      return;
    } catch {
      localStorage.removeItem('aq_token');
      localStorage.removeItem('aq_user');
    }
  }
  await updateMyReports();
  await fetchReportesParaMapa();
}

async function loginSuccess(user, showWelcome = true) {
  APP.currentUser = user;
  localStorage.setItem('aq_user', JSON.stringify(user));

  // UI
  document.getElementById('guestActions').style.display = 'none';
  document.getElementById('userActions').style.display  = 'flex';
  document.getElementById('welcomeMsg').textContent = `👋 ${user.nombre}`;
  document.getElementById('reporterName').value = user.nombre;

  // Admin panel
  if (user.rol === 'admin') {
    document.getElementById('admin').style.display = 'block';
    await renderAdminTable();
    await updateAdminStats();
    await renderCharts();
  }

  if (showWelcome) showToast(`¡Bienvenido, ${user.nombre}!`, 'success');
  await updateMyReports();
  await fetchReportesParaMapa();
}

function logout() {
  APP.currentUser = null;
  localStorage.removeItem('aq_token');
  localStorage.removeItem('aq_user');
  document.getElementById('guestActions').style.display = 'block';
  document.getElementById('userActions').style.display  = 'none';
  document.getElementById('reporterName').value = '';
  document.getElementById('admin').style.display = 'none';
  closeDropdown();
  APP.reports = [];
  renderMapMarkers();
  updateMyReports();
  showToast('Sesión cerrada correctamente', 'info');
}

function closeDropdown() {
  document.getElementById('userDropdown').classList.remove('open');
}

function requireLogin(section) {
  if (!APP.currentUser) {
    openModal('loginModal');
    showToast('Debes iniciar sesión para reportar', 'info');
    return;
  }
  scrollTo(section);
}

// ============================================================
// FORMULARIOS MODALES
// ============================================================
function initForms() {
  // LOGIN
  document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value.trim();
    const pass  = document.getElementById('loginPassword').value;
    const errEl = document.getElementById('loginError');

    try {
      const data = await apiFetch('/auth/login', {
        method: 'POST',
        auth: false,
        body: { email, password: pass },
      });
      clearError(errEl);
      localStorage.setItem('aq_token', data.token);
      closeModal('loginModal');
      document.getElementById('loginForm').reset();
      await loginSuccess(data.usuario);
    } catch (err) {
      showError(errEl, err.message || 'Correo o contraseña incorrectos.');
    }
  });

  // REGISTRO
  document.getElementById('registerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name    = document.getElementById('regName').value.trim();
    const email   = document.getElementById('regEmail').value.trim();
    const pass    = document.getElementById('regPassword').value;
    const confirm = document.getElementById('regConfirm').value;
    const errEl   = document.getElementById('registerError');

    if (!name)                         { showError(errEl, 'El nombre es obligatorio.'); return; }
    if (!validateEmail(email))         { showError(errEl, 'Ingresa un correo válido.'); return; }
    if (pass.length < 8)               { showError(errEl, 'La contraseña debe tener al menos 8 caracteres.'); return; }
    if (pass !== confirm)              { showError(errEl, 'Las contraseñas no coinciden.'); return; }

    try {
      const data = await apiFetch('/auth/register', {
        method: 'POST',
        auth: false,
        body: { nombre: name, email, password: pass },
      });
      clearError(errEl);
      localStorage.setItem('aq_token', data.token);
      closeModal('registerModal');
      document.getElementById('registerForm').reset();
      await loginSuccess(data.usuario);
      showToast('¡Cuenta creada exitosamente!', 'success');
    } catch (err) {
      showError(errEl, err.message || 'Este correo ya está registrado.');
    }
  });

  // Password strength
  document.getElementById('regPassword').addEventListener('input', (e) => {
    updateStrengthBar(e.target.value);
  });

  // FORMULARIO DE REPORTE
  document.getElementById('reportForm').addEventListener('submit', handleReportSubmit);

  // Descripción — contador de caracteres
  const desc = document.getElementById('reportDescription');
  desc.addEventListener('input', () => {
    const n = Math.min(desc.value.length, 500);
    document.getElementById('descCharCount').textContent = `${n} / 500`;
    if (desc.value.length > 500) desc.value = desc.value.substring(0, 500);
  });

  // Upload de foto
  const photoInput  = document.getElementById('reportPhoto');
  const uploadArea  = document.getElementById('uploadArea');
  photoInput.addEventListener('change', handlePhotoChange);
  uploadArea.addEventListener('dragover',  (e) => { e.preventDefault(); uploadArea.classList.add('drag-over'); });
  uploadArea.addEventListener('dragleave', ()  => uploadArea.classList.remove('drag-over'));
  uploadArea.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadArea.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file) processPhoto(file);
  });
  uploadArea.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') photoInput.click();
  });

  // Formulario de contacto
  document.getElementById('contactForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nombre  = document.getElementById('contactName').value.trim();
    const email   = document.getElementById('contactEmail').value.trim();
    const mensaje = document.getElementById('contactMessage').value.trim();
    try {
      await apiFetch('/contacto', { method: 'POST', auth: false, body: { nombre, email, mensaje } });
      showToast('Mensaje enviado correctamente. Te contactaremos pronto.', 'success');
      e.target.reset();
    } catch (err) {
      showToast(err.message || 'No se pudo enviar el mensaje.', 'error');
    }
  });
}

function initDateDefault() {
  const today = new Date().toISOString().split('T')[0];
  document.getElementById('reportDate').value = today;
  document.getElementById('reportDate').max   = today;
}

// ============================================================
// REPORTE
// ============================================================
async function handleReportSubmit(e) {
  e.preventDefault();
  if (!APP.currentUser) { openModal('loginModal'); return; }

  const type  = document.getElementById('incidentType').value;
  const desc  = document.getElementById('reportDescription').value.trim();
  const date  = document.getElementById('reportDate').value;
  const loc   = document.getElementById('reportLocation').value.trim();
  const lat   = document.getElementById('reportLat').value;
  const lng   = document.getElementById('reportLng').value;

  if (!type)  { showToast('Selecciona el tipo de incidencia', 'error'); return; }
  if (!desc)  { showToast('Escribe una descripción detallada', 'error'); return; }
  if (!date)  { showToast('Indica la fecha de la incidencia', 'error'); return; }

  const submitBtn = document.getElementById('submitBtn');
  submitBtn.disabled = true;

  try {
    const data = await apiFetch('/reportes', {
      method: 'POST',
      body: {
        tipo: type,
        descripcion: desc,
        fecha: date,
        ubicacion: loc,
        lat: lat || null,
        lng: lng || null,
        foto: APP.photoBase64 || null,
      },
    });

    // Reset formulario
    clearForm();
    APP.photoBase64 = null;

    // Actualizar mapa y vistas
    await fetchReportesParaMapa();
    await updateMyReports();
    if (APP.currentUser.rol === 'admin') {
      await renderAdminTable();
      await updateAdminStats();
      await renderCharts();
    }

    // Mostrar modal de éxito
    document.getElementById('reportCodeDisplay').textContent = data.codigo;
    openModal('successModal');
  } catch (err) {
    showToast(err.message || 'No se pudo enviar el reporte.', 'error');
  } finally {
    submitBtn.disabled = false;
  }
}

// ============================================================
// FOTO
// ============================================================
function clearForm() {
  document.getElementById('reportForm').reset();
  initDateDefault();
  document.getElementById('reporterName').value = APP.currentUser ? APP.currentUser.nombre : '';
  document.getElementById('descCharCount').textContent = '0 / 500';
  removePhoto();
  if (APP.pickerMarker) { APP.pickerMarker.remove(); APP.pickerMarker = null; }
}

function handlePhotoChange(e) {
  const file = e.target.files[0];
  if (file) processPhoto(file);
}

function processPhoto(file) {
  const allowed = ['image/jpeg', 'image/jpg', 'image/png'];
  if (!allowed.includes(file.type)) { showToast('Solo se permiten imágenes JPG, JPEG o PNG', 'error'); return; }
  if (file.size > 5 * 1024 * 1024) { showToast('La imagen no puede superar 5MB', 'error'); return; }

  const reader = new FileReader();
  reader.onload = (ev) => {
    APP.photoBase64 = ev.target.result;
    document.getElementById('previewImg').src = APP.photoBase64;
    document.getElementById('uploadPlaceholder').style.display = 'none';
    document.getElementById('uploadPreview').style.display     = 'block';
  };
  reader.readAsDataURL(file);
}

function removePhoto() {
  APP.photoBase64 = null;
  document.getElementById('reportPhoto').value = '';
  document.getElementById('previewImg').src = '';
  document.getElementById('uploadPlaceholder').style.display = 'block';
  document.getElementById('uploadPreview').style.display     = 'none';
}

// ============================================================
// MIS REPORTES
// ============================================================
async function updateMyReports() {
  const authDiv    = document.getElementById('myReportsAuth');
  const contentDiv = document.getElementById('myReportsContent');

  if (!APP.currentUser) {
    authDiv.style.display    = 'block';
    contentDiv.style.display = 'none';
    return;
  }
  authDiv.style.display    = 'none';
  contentDiv.style.display = 'block';

  try {
    const data = await apiFetch('/reportes/mis-reportes');
    APP.myReports = data.reportes;
    renderMyReportsTable(APP.myReports);
    updateHeroStatsDesde(APP.myReports);
  } catch (err) {
    console.error('Error cargando mis reportes:', err);
  }
}

function renderMyReportsTable(reports) {
  const tbody   = document.getElementById('reportsTableBody');
  const noDiv   = document.getElementById('noReports');

  if (reports.length === 0) {
    tbody.innerHTML = '';
    noDiv.style.display = 'flex';
    return;
  }
  noDiv.style.display = 'none';
  tbody.innerHTML = reports.map(r => `
    <tr>
      <td><strong>${r.codigo}</strong></td>
      <td>${r.tipo ? r.tipo.nombre : ''}</td>
      <td>${formatDate(r.fecha_incidencia)}</td>
      <td><span class="badge ${badgeClass(r.estado)}">${r.estado}</span></td>
      <td>
        <button class="btn-sm btn-sm-view" onclick="viewReport('${r.id}')" aria-label="Ver detalle de reporte ${r.codigo}">
          <i class="fas fa-eye" aria-hidden="true"></i> Ver
        </button>
      </td>
    </tr>
  `).join('');
}

// Filtros de mis reportes
document.addEventListener('DOMContentLoaded', () => {
  const search = document.getElementById('searchReports');
  const filter = document.getElementById('filterStatus');
  if (search) search.addEventListener('input',  filterMyReports);
  if (filter) filter.addEventListener('change', filterMyReports);
});

async function filterMyReports() {
  if (!APP.currentUser) return;
  const query  = (document.getElementById('searchReports').value || '').toLowerCase();
  const status = document.getElementById('filterStatus').value;
  try {
    const data = await apiFetch(`/reportes/mis-reportes?q=${encodeURIComponent(query)}&estado=${encodeURIComponent(status)}`);
    renderMyReportsTable(data.reportes);
  } catch (err) {
    console.error('Error filtrando reportes:', err);
  }
}

// ============================================================
// PANEL ADMIN
// ============================================================
async function renderAdminTable(filter = '') {
  const tbody = document.getElementById('adminTableBody');
  let reports;
  try {
    const data = await apiFetch(`/reportes${filter ? `?q=${encodeURIComponent(filter)}` : ''}`);
    reports = data.reportes;
    APP.reports = reports;
  } catch (err) {
    console.error('Error cargando tabla admin:', err);
    return;
  }

  tbody.innerHTML = reports.length === 0
    ? '<tr><td colspan="6" style="text-align:center;padding:40px;color:#6B7280;">No hay reportes que mostrar</td></tr>'
    : reports.map(r => `
      <tr>
        <td><strong>${r.codigo}</strong></td>
        <td>${r.usuario_nombre}</td>
        <td>${r.tipo ? r.tipo.nombre : ''}</td>
        <td>${formatDate(r.fecha_incidencia)}</td>
        <td><span class="badge ${badgeClass(r.estado)}">${r.estado}</span></td>
        <td style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn-sm btn-sm-view"   onclick="viewReport('${r.id}')"            aria-label="Ver reporte ${r.codigo}"><i class="fas fa-eye" aria-hidden="true"></i></button>
          <button class="btn-sm btn-sm-status" onclick="changeStatus('${r.id}')"          aria-label="Cambiar estado de ${r.codigo}"><i class="fas fa-sync" aria-hidden="true"></i></button>
          <button class="btn-sm btn-sm-delete" onclick="deleteReport('${r.id}')"          aria-label="Eliminar reporte ${r.codigo}"><i class="fas fa-trash" aria-hidden="true"></i></button>
        </td>
      </tr>
    `).join('');
}

function initAdminSearch() {
  const el = document.getElementById('adminSearch');
  if (el) el.addEventListener('input', (e) => renderAdminTable(e.target.value.toLowerCase().trim()));
}

async function updateAdminStats() {
  try {
    const data = await apiFetch('/reportes/estadisticas');
    const e = data.estadisticas;
    document.getElementById('adminTotal').textContent        = e.total;
    document.getElementById('adminContamination').textContent = (e.porTipo.find(t => t.tipo === 'Contaminación del agua') || {}).total || 0;
    document.getElementById('adminLeaks').textContent        = (e.porTipo.find(t => t.tipo === 'Fuga de agua') || {}).total || 0;
    document.getElementById('adminPending').textContent      = e.pendientes;
    document.getElementById('adminResolved').textContent     = e.resueltos;
  } catch (err) {
    console.error('Error cargando estadísticas:', err);
  }
}

async function changeStatus(id) {
  try {
    const data = await apiFetch(`/reportes/${id}/estado`, { method: 'PATCH' });
    await renderAdminTable();
    await updateAdminStats();
    await renderCharts();
    await fetchReportesParaMapa();
    await updateMyReports();
    showToast(data.mensaje || 'Estado actualizado', 'success');
  } catch (err) {
    showToast(err.message || 'No se pudo actualizar el estado.', 'error');
  }
}

async function deleteReport(id) {
  if (!confirm('¿Estás seguro de eliminar este reporte? Esta acción no se puede deshacer.')) return;
  try {
    await apiFetch(`/reportes/${id}`, { method: 'DELETE' });
    await renderAdminTable();
    await updateAdminStats();
    await renderCharts();
    await fetchReportesParaMapa();
    await updateMyReports();
    showToast('Reporte eliminado', 'info');
  } catch (err) {
    showToast(err.message || 'No se pudo eliminar el reporte.', 'error');
  }
}

// ============================================================
// VER DETALLE DE REPORTE
// ============================================================
function viewReport(id) {
  const r = (APP.reports.find(x => x.id === id)) ||
            (APP.myReports && APP.myReports.find(x => x.id === id));
  if (!r) return;

  const tipoNombre = r.tipo ? r.tipo.nombre : '';

  const html = `
    <div class="detail-grid">
      <div class="detail-item">
        <label>Código</label><span>${r.codigo}</span>
      </div>
      <div class="detail-item">
        <label>Estado</label>
        <span class="badge ${badgeClass(r.estado)}">${r.estado}</span>
      </div>
      <div class="detail-item">
        <label>Tipo de Incidencia</label><span>${tipoNombre}</span>
      </div>
      <div class="detail-item">
        <label>Fecha</label><span>${formatDate(r.fecha_incidencia)}</span>
      </div>
      <div class="detail-item" style="grid-column:1/-1;">
        <label>Descripción</label><span>${escapeHtml(r.descripcion)}</span>
      </div>
      <div class="detail-item">
        <label>Ubicación</label><span>${r.ubicacion || 'No especificada'}</span>
      </div>
      <div class="detail-item">
        <label>Coordenadas</label>
        <span>${r.latitud && r.longitud ? `${r.latitud}, ${r.longitud}` : 'No registradas'}</span>
      </div>
      <div class="detail-item">
        <label>Reportado por</label><span>${r.usuario_nombre}</span>
      </div>
      <div class="detail-item">
        <label>Registrado el</label><span>${formatDateTime(r.creado_en)}</span>
      </div>
    </div>
    ${r.foto ? `<div class="detail-img"><img src="${r.foto}" alt="Fotografía del reporte ${r.codigo}" /></div>` : ''}
  `;
  document.getElementById('detailContent').innerHTML = html;
  openModal('detailModal');
}

// ============================================================
// ESTADÍSTICAS — Chart.js
// ============================================================
async function renderCharts() {
  let typeData = {};
  let statusData = { Pendiente: 0, 'En revisión': 0, Resuelto: 0 };

  try {
    const data = await apiFetch('/reportes/estadisticas');
    const e = data.estadisticas;
    e.porTipo.forEach(t => { typeData[t.tipo] = parseInt(t.total, 10); });
    statusData.Pendiente    = e.pendientes;
    statusData['En revisión'] = e.enRevision;
    statusData.Resuelto     = e.resueltos;
  } catch (err) {
    console.error('Error cargando datos para gráficos:', err);
    return;
  }

  const palette = ['#0077B6','#00B4D8','#90E0EF','#7C3AED','#10B981','#F59E0B','#EF4444','#6B7280'];

  // Gráfico por tipo
  const ctxType = document.getElementById('chartType');
  if (ctxType) {
    if (APP.chartType) APP.chartType.destroy();
    APP.chartType = new Chart(ctxType, {
      type: 'doughnut',
      data: {
        labels: Object.keys(typeData),
        datasets: [{ data: Object.values(typeData), backgroundColor: palette, borderWidth: 2, borderColor: '#fff' }],
      },
      options: {
        responsive: true,
        plugins: {
          legend: { position: 'bottom', labels: { font: { size: 12 }, padding: 16 } },
        },
      },
    });
  }

  // Gráfico por estado
  const ctxStatus = document.getElementById('chartStatus');
  if (ctxStatus) {
    if (APP.chartStatus) APP.chartStatus.destroy();
    APP.chartStatus = new Chart(ctxStatus, {
      type: 'bar',
      data: {
        labels: Object.keys(statusData),
        datasets: [{
          label: 'Reportes',
          data: Object.values(statusData),
          backgroundColor: ['#F59E0B', '#3B82F6', '#10B981'],
          borderRadius: 8,
          borderSkipped: false,
        }],
      },
      options: {
        responsive: true,
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: true, ticks: { stepSize: 1 } },
          x: { grid: { display: false } },
        },
      },
    });
  }
}

// ============================================================
// HERO STATS
// ============================================================
function updateHeroStatsDesde(reports) {
  animateCount('statTotal',    reports.length);
  animateCount('statPending',  reports.filter(r => r.estado === 'Pendiente').length);
  animateCount('statResolved', reports.filter(r => r.estado === 'Resuelto').length);
}

function animateCount(id, target) {
  const el = document.getElementById(id);
  if (!el) return;
  const start    = parseInt(el.textContent, 10) || 0;
  const duration = 600;
  const step     = (timestamp, startTime) => {
    const progress = Math.min((timestamp - startTime) / duration, 1);
    el.textContent = Math.round(start + (target - start) * progress);
    if (progress < 1) requestAnimationFrame(ts => step(ts, startTime));
  };
  requestAnimationFrame(ts => step(ts, ts));
}

// ============================================================
// MODALES
// ============================================================
function openModal(id) {
  const modal = document.getElementById(id);
  if (!modal) return;
  modal.classList.add('open');
  document.body.style.overflow = 'hidden';
  const firstInput = modal.querySelector('input, button');
  if (firstInput) setTimeout(() => firstInput.focus(), 100);
}

function closeModal(id) {
  const modal = document.getElementById(id);
  if (!modal) return;
  modal.classList.remove('open');
  document.body.style.overflow = '';
}

function switchModal(from, to) {
  closeModal(from);
  setTimeout(() => openModal(to), 180);
}

// Cerrar modal al hacer clic fuera
document.addEventListener('click', (e) => {
  if (e.target.classList.contains('modal-overlay')) {
    e.target.classList.remove('open');
    document.body.style.overflow = '';
  }
});

// Cerrar con ESC
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal-overlay.open').forEach(m => {
      m.classList.remove('open');
      document.body.style.overflow = '';
    });
  }
});

// ============================================================
// UTILIDADES UI
// ============================================================
function showError(el, msg) {
  el.textContent = msg;
  el.classList.add('visible');
  el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function clearError(el) {
  el.textContent = '';
  el.classList.remove('visible');
}

let toastTimer = null;
function showToast(msg, type = 'info') {
  const toast = document.getElementById('toast');
  if (!toast) return;
  const icons = { success: 'fas fa-check-circle', error: 'fas fa-times-circle', info: 'fas fa-info-circle' };
  toast.innerHTML = `<i class="${icons[type] || icons.info}" aria-hidden="true"></i> ${escapeHtml(msg)}`;
  toast.className = `toast show ${type}`;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3500);
}

function togglePassword(id) {
  const input = document.getElementById(id);
  const btn   = input?.nextElementSibling;
  if (!input) return;
  if (input.type === 'password') {
    input.type = 'text';
    if (btn) btn.innerHTML = '<i class="fas fa-eye-slash" aria-hidden="true"></i>';
  } else {
    input.type = 'password';
    if (btn) btn.innerHTML = '<i class="fas fa-eye" aria-hidden="true"></i>';
  }
}

function updateStrengthBar(pw) {
  let score = 0;
  if (pw.length >= 8)        score++;
  if (/[A-Z]/.test(pw))      score++;
  if (/[0-9]/.test(pw))      score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;

  const fill   = document.getElementById('strengthFill');
  const label  = document.getElementById('strengthLabel');
  const colors = ['', '#EF4444', '#F59E0B', '#00B4D8', '#10B981'];
  const labels = ['', 'Débil', 'Regular', 'Buena', 'Fuerte'];
  if (fill)  { fill.style.width = `${score * 25}%`; fill.style.background = colors[score] || ''; }
  if (label) { label.textContent = labels[score] || ''; label.style.color = colors[score] || ''; }
}

function scrollTo(id) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function badgeClass(status) {
  if (status === 'Resuelto')    return 'badge-resuelto';
  if (status === 'En revisión') return 'badge-revision';
  return 'badge-pendiente';
}

function formatDate(dateStr) {
  if (!dateStr) return '—';
  const soloFecha = String(dateStr).split('T')[0]; // por si llega como ISO datetime
  const [y, m, d] = soloFecha.split('-');
  const months = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
  return `${parseInt(d, 10)} ${months[parseInt(m, 10) - 1]} ${y}`;
}

function formatDateTime(isoStr) {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  return d.toLocaleDateString('es-PA', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' });
}

function escapeHtml(str) {
  const map = { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;' };
  return String(str).replace(/[&<>"']/g, c => map[c]);
}
