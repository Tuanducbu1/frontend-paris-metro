// ===== CONFIG =====
const API = 'http://127.0.0.1:8000';
const LINES_META = {
  '1': '#ffbe00', '2': '#0055c8', '3': '#6e6e00', '3bis': '#6ec4e8',
  '4': '#a0006e', '5': '#ff7e2e', '6': '#6eca97', '7': '#f49fb3',
  '7bis': '#6eca97', '8': '#d282be', '9': '#b6bd00', '10': '#c9910d',
  '11': '#704b1c', '12': '#007852', '13': '#6ec4e8', '14': '#62259d'
};

// ===== STATE =====
let map, nodesData = [], edgesData = [], nodeMap = {};
let nodeLayers = L.layerGroup(), edgeLayers = L.layerGroup(), pathLayer = L.layerGroup();
let startPoint = null, endPoint = null, selectingMode = null;
let startMarker = null, endMarker = null;

// ===== API HELPERS =====
async function api(url, opts = {}) {
  const res = await fetch(API + url, opts);
  return res.json();
}
const getNodes = (active) => api('/nodes/' + (active !== undefined ? `?active=${active}` : ''));
const getEdges = (active) => api('/edges/' + (active !== undefined ? `?active=${active}` : ''));
const getLine = (line) => api(`/lines/${line}`);
const patchNode = (id, active) => api(`/nodes/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(active) });
const patchEdge = (id, active) => api(`/edges/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(active) });
const patchLine = (line, active) => api(`/lines/${line}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(active) });
const findPath = (lon1, lat1, lon2, lat2, penalty) => api(`/path/?lon1=${lon1}&lat1=${lat1}&lon2=${lon2}&lat2=${lat2}&penalty=${penalty}`);

// ===== TOAST =====
function showToast(msg, type = 'success') {
  const el = document.getElementById('appToast');
  el.className = `toast align-items-center border-0 text-bg-${type}`;
  document.getElementById('toastBody').textContent = msg;
  bootstrap.Toast.getOrCreateInstance(el).show();
}

// ===== MAP INIT =====
function initMap() {
  map = L.map('map', { zoomControl: false }).setView([48.8566, 2.3522], 12);
  L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; <a href="https://carto.com/">CARTO</a> &copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>',
    subdomains: 'abcd', maxZoom: 19
  }).addTo(map);
  L.control.zoom({ position: 'topright' }).addTo(map);
  edgeLayers.addTo(map);
  nodeLayers.addTo(map);
  pathLayer.addTo(map);

  // Click on map to select start/end
  map.on('click', (e) => {
    if (!selectingMode) return;
    const { lat, lng } = e.latlng;
    if (selectingMode === 'start') {
      startPoint = { lat, lon: lng };
      document.getElementById('inputStart').value = `📍 ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      if (startMarker) map.removeLayer(startMarker);
      startMarker = L.marker([lat, lng], { icon: makeIcon('green') }).addTo(map);
    } else {
      endPoint = { lat, lon: lng };
      document.getElementById('inputEnd').value = `📍 ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      if (endMarker) map.removeLayer(endMarker);
      endMarker = L.marker([lat, lng], { icon: makeIcon('red') }).addTo(map);
    }
    selectingMode = null;
    map.getContainer().style.cursor = '';
    updateFindBtn();
  });
}

function makeIcon(color) {
  const colors = { green: '#198754', red: '#dc3545', blue: '#4361ee' };
  return L.divIcon({
    className: '',
    html: `<div style="width:14px;height:14px;background:${colors[color]||color};border:3px solid white;border-radius:50%;box-shadow:0 2px 6px rgba(0,0,0,0.3);"></div>`,
    iconSize: [14, 14], iconAnchor: [7, 7]
  });
}

// ===== RENDER MAP DATA =====
function renderEdges(edges) {
  edgeLayers.clearLayers();
  edges.forEach(f => {
    const coords = f.geometry.coordinates.map(c => [c[1], c[0]]);
    const color = f.properties.color;
    const opacity = f.properties.active ? 0.8 : 0.15;
    const line = L.polyline(coords, { color, weight: 3.5, opacity, lineJoin: 'round' });
    line.bindPopup(`<b>Edge #${f.properties.id}</b><br>Tuyến: <span style="color:${color};font-weight:700">${f.properties.line}</span><br>Dài: ${(f.properties.length).toFixed(0)}m<br>Trạng thái: ${f.properties.active ? '✅ Active' : '❌ Inactive'}`);
    edgeLayers.addLayer(line);
  });
}

function renderNodes(nodes) {
  nodeLayers.clearLayers();
  nodeMap = {};
  nodes.forEach(f => {
    const [lon, lat] = f.geometry.coordinates;
    nodeMap[f.properties.id] = f;
    const opacity = f.properties.active ? 1 : 0.25;
    const marker = L.circleMarker([lat, lon], {
      radius: 4, fillColor: '#4361ee', color: '#ffffff', weight: 1.5,
      fillOpacity: opacity, opacity
    });
    marker.bindPopup(`<b>${f.properties.name}</b><br>ID: ${f.properties.id}<br>Trạng thái: ${f.properties.active ? '✅ Active' : '❌ Inactive'}`);
    nodeLayers.addLayer(marker);
  });
}

// ===== RENDER PATH =====
function renderPath(data) {
  pathLayer.clearLayers();
  if (data.message) { showToast(data.message, 'warning'); return; }
  const edges = data.features.filter(f => f.geometry.type === 'LineString');
  const nodes = data.features.filter(f => f.geometry.type === 'Point');

  edges.forEach(f => {
    const coords = f.geometry.coordinates.map(c => [c[1], c[0]]);
    // White outline
    pathLayer.addLayer(L.polyline(coords, { color: '#fff', weight: 8, opacity: 0.9 }));
    // Colored path
    pathLayer.addLayer(L.polyline(coords, { color: f.properties.color, weight: 5, opacity: 1 }));
  });

  nodes.forEach(f => {
    const [lon, lat] = f.geometry.coordinates;
    const m = L.circleMarker([lat, lon], {
      radius: 6, fillColor: '#4361ee', color: '#fff', weight: 2.5, fillOpacity: 1
    });
    m.bindPopup(`<b>${f.properties.name}</b>`);
    pathLayer.addLayer(m);
  });

  // Fit bounds
  const allCoords = [];
  edges.forEach(f => f.geometry.coordinates.forEach(c => allCoords.push([c[1], c[0]])));
  if (allCoords.length) map.fitBounds(L.latLngBounds(allCoords).pad(0.1));

  // Show result
  document.getElementById('pathResult').classList.remove('d-none');
  const dist = data.properties.length;
  document.getElementById('resultDistance').textContent = dist >= 1000 ? (dist / 1000).toFixed(2) + ' km' : dist.toFixed(0) + ' m';
  document.getElementById('resultTransfers').textContent = data.properties.total_transfers + ' lần';

  // Build route steps
  buildRouteSteps(nodes, edges);
}

function buildRouteSteps(nodes, edges) {
  const container = document.getElementById('resultSteps');
  if (!edges.length) { container.innerHTML = ''; return; }

  let html = '<div class="mt-2 border-top pt-2">';
  // Group edges by line
  let segments = [], currentLine = null;
  edges.forEach((e, i) => {
    if (e.properties.line !== currentLine) {
      currentLine = e.properties.line;
      segments.push({ line: currentLine, color: e.properties.color, count: 1 });
    } else {
      segments[segments.length - 1].count++;
    }
  });
  segments.forEach((seg, i) => {
    html += `<div class="d-flex align-items-center gap-2 mb-1">
      <span class="line-chip" style="background:${seg.color};width:22px;height:22px;font-size:0.55rem">${seg.line}</span>
      <small>${seg.count} ga</small>
      ${i < segments.length - 1 ? '<i class="bi bi-arrow-right text-muted"></i> <small class="text-muted">đổi tuyến</small>' : ''}
    </div>`;
  });
  html += '</div>';
  container.innerHTML = html;
}

// ===== SIDEBAR: LINES =====
function isLineActive(lineName) {
  const lineEdges = edgesData.filter(e => e.properties.line === lineName);
  return lineEdges.length > 0 && lineEdges.some(e => e.properties.active);
}

function renderLinesList() {
  const container = document.getElementById('linesList');
  const sortedLines = Object.keys(LINES_META).sort((a, b) => {
    const na = parseFloat(a), nb = parseFloat(b);
    if (!isNaN(na) && !isNaN(nb)) return na - nb;
    return a.localeCompare(b);
  });

  container.innerHTML = sortedLines.map(line => {
    const active = isLineActive(line);
    return `
    <div class="list-group-item d-flex align-items-center gap-2 py-2 px-3 ${active ? '' : 'inactive-item'}" id="line-item-${line}">
      <span class="line-chip" style="background:${LINES_META[line]}">${line}</span>
      <span class="flex-grow-1 small fw-medium">Tuyến ${line}</span>
      <button class="btn btn-sm btn-outline-primary py-0 px-2 me-1" onclick="highlightLine('${line}')" title="Xem trên bản đồ">
        <i class="bi bi-eye-fill small"></i>
      </button>
      <div class="form-check form-switch form-switch-lg mb-0">
        <input class="form-check-input" type="checkbox" id="lineToggle-${line}" ${active ? 'checked' : ''} onchange="toggleLine('${line}', this.checked)">
      </div>
    </div>`;
  }).join('');
  document.getElementById('linesCount').textContent = sortedLines.length;
}

async function highlightLine(line) {
  try {
    const data = await getLine(line);
    edgeLayers.clearLayers();
    // Render all edges dimmed
    edgesData.forEach(f => {
      const coords = f.geometry.coordinates.map(c => [c[1], c[0]]);
      edgeLayers.addLayer(L.polyline(coords, { color: '#ccc', weight: 2, opacity: 0.3 }));
    });
    // Highlight selected line
    const allCoords = [];
    data.features.forEach(f => {
      const coords = f.geometry.coordinates.map(c => [c[1], c[0]]);
      allCoords.push(...coords);
      edgeLayers.addLayer(L.polyline(coords, { color: f.properties.color, weight: 5, opacity: 1 }));
    });
    if (allCoords.length) map.fitBounds(L.latLngBounds(allCoords).pad(0.15));
    showToast(`Đang hiển thị tuyến ${line}`, 'info');
  } catch (e) { showToast('Lỗi tải tuyến', 'danger'); }
}

async function toggleLine(line, active) {
  try {
    await patchLine(line, active);
    // Update local data immediately
    edgesData.forEach(e => {
      if (e.properties.line === line) e.properties.active = active;
    });
    renderEdges(edgesData);
    renderLinesList();
    renderEdgesList(document.getElementById('edgeLineFilter').value, document.getElementById('edgeSearch').value);
    showToast(`Tuyến ${line} đã ${active ? 'bật' : 'tắt'}`, active ? 'success' : 'warning');
  } catch (e) { showToast('Lỗi cập nhật tuyến', 'danger'); }
}

// ===== SIDEBAR: STATIONS =====
function renderStationsList(filter = 'all', search = '') {
  const container = document.getElementById('stationsList');
  let filtered = [...nodesData];
  if (filter === 'active') filtered = filtered.filter(n => n.properties.active);
  if (filter === 'inactive') filtered = filtered.filter(n => !n.properties.active);
  if (search) filtered = filtered.filter(n => n.properties.name.toLowerCase().includes(search.toLowerCase()));
  filtered.sort((a, b) => a.properties.name.localeCompare(b.properties.name));

  const display = filtered.slice(0, 100); // Limit for performance
  container.innerHTML = display.map(n => `
    <div class="list-group-item d-flex align-items-center gap-2 ${n.properties.active ? '' : 'inactive-item'}">
      <i class="bi bi-geo-alt-fill small ${n.properties.active ? 'text-primary' : 'text-muted'}"></i>
      <span class="flex-grow-1 text-truncate" title="${n.properties.name}">${n.properties.name}</span>
      <small class="text-muted">#${n.properties.id}</small>
      <div class="form-check form-switch mb-0">
        <input class="form-check-input" type="checkbox" ${n.properties.active ? 'checked' : ''} 
          onchange="toggleNode(${n.properties.id}, this.checked)">
      </div>
    </div>
  `).join('');
  if (filtered.length > 100) {
    container.innerHTML += `<div class="text-center small text-muted py-2">...và ${filtered.length - 100} stations khác</div>`;
  }
  document.getElementById('stationsCount').textContent = nodesData.length;
}

async function toggleNode(id, active) {
  try {
    await patchNode(id, active);
    const node = nodesData.find(n => n.properties.id === id);
    if (node) node.properties.active = active;
    renderNodes(nodesData);
    renderStationsList(getStationFilter(), document.getElementById('stationSearch').value);
    showToast(`Station #${id} đã ${active ? 'bật' : 'tắt'}`, active ? 'success' : 'warning');
  } catch (e) { showToast('Lỗi cập nhật station', 'danger'); }
}

function getStationFilter() {
  return document.querySelector('input[name="stationFilter"]:checked')?.value || 'all';
}

// ===== SIDEBAR: EDGES =====
function renderEdgesList(lineFilter = '', search = '') {
  const container = document.getElementById('edgesList');
  let filtered = [...edgesData];
  if (lineFilter) filtered = filtered.filter(e => e.properties.line === lineFilter);
  if (search) filtered = filtered.filter(e => String(e.properties.id).includes(search));
  filtered.sort((a, b) => a.properties.id - b.properties.id);

  const display = filtered.slice(0, 80);
  container.innerHTML = display.map(e => {
    const startName = nodeMap[e.properties.start]?.properties?.name || `#${e.properties.start}`;
    const endName = nodeMap[e.properties.end]?.properties?.name || `#${e.properties.end}`;
    return `
    <div class="list-group-item d-flex align-items-center gap-2 ${e.properties.active ? '' : 'inactive-item'}">
      <span class="line-chip" style="background:${e.properties.color};width:20px;height:20px;font-size:0.5rem">${e.properties.line}</span>
      <div class="flex-grow-1 text-truncate">
        <small class="d-block text-truncate" title="${startName} → ${endName}">${startName} → ${endName}</small>
        <small class="text-muted">${e.properties.length.toFixed(0)}m</small>
      </div>
      <div class="form-check form-switch mb-0">
        <input class="form-check-input" type="checkbox" ${e.properties.active ? 'checked' : ''} 
          onchange="toggleEdge(${e.properties.id}, this.checked)">
      </div>
    </div>`;
  }).join('');
  if (filtered.length > 80) {
    container.innerHTML += `<div class="text-center small text-muted py-2">...và ${filtered.length - 80} edges khác</div>`;
  }
  document.getElementById('edgesCount').textContent = edgesData.length;
}

async function toggleEdge(id, active) {
  try {
    await patchEdge(id, active);
    const edge = edgesData.find(e => e.properties.id === id);
    if (edge) edge.properties.active = active;
    renderEdges(edgesData);
    renderEdgesList(document.getElementById('edgeLineFilter').value, document.getElementById('edgeSearch').value);
    showToast(`Edge #${id} đã ${active ? 'bật' : 'tắt'}`, active ? 'success' : 'warning');
  } catch (e) { showToast('Lỗi cập nhật edge', 'danger'); }
}

// ===== AUTOCOMPLETE =====
function setupAutocomplete(inputId, listId, onSelect) {
  const input = document.getElementById(inputId);
  const list = document.getElementById(listId);

  input.addEventListener('input', () => {
    const val = input.value.toLowerCase().trim();
    if (val.length < 1) { list.classList.add('d-none'); return; }
    const matches = nodesData
      .filter(n => n.properties.active && n.properties.name.toLowerCase().includes(val))
      .slice(0, 8);
    if (!matches.length) { list.classList.add('d-none'); return; }
    list.innerHTML = matches.map(n => 
      `<button type="button" class="list-group-item list-group-item-action" data-id="${n.properties.id}">${n.properties.name}</button>`
    ).join('');
    list.classList.remove('d-none');
    list.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => {
        const node = nodesData.find(n => n.properties.id === parseInt(btn.dataset.id));
        if (node) {
          input.value = node.properties.name;
          onSelect(node);
          list.classList.add('d-none');
        }
      });
    });
  });

  input.addEventListener('focus', () => {
    if (inputId === 'inputStart') selectingMode = 'start';
    else selectingMode = 'end';
    map.getContainer().style.cursor = 'crosshair';
  });

  document.addEventListener('click', (e) => {
    if (!list.contains(e.target) && e.target !== input) list.classList.add('d-none');
  });
}

// ===== RELOAD MAP =====
async function reloadMapData() {
  const [nodesRes, edgesRes] = await Promise.all([getNodes(), getEdges()]);
  nodesData = nodesRes.features;
  edgesData = edgesRes.features;
  renderNodes(nodesData);
  renderEdges(edgesData);
  renderLinesList();
  renderStationsList(getStationFilter(), document.getElementById('stationSearch').value);
  renderEdgesList(document.getElementById('edgeLineFilter').value, document.getElementById('edgeSearch').value);
}

// ===== INIT =====
async function init() {
  initMap();

  try {
    const [nodesRes, edgesRes] = await Promise.all([getNodes(), getEdges()]);
    nodesData = nodesRes.features;
    edgesData = edgesRes.features;

    renderNodes(nodesData);
    renderEdges(edgesData);
    renderLinesList();
    renderStationsList();
    renderEdgesList();

    // Populate edge line filter
    const select = document.getElementById('edgeLineFilter');
    Object.keys(LINES_META).sort((a, b) => {
      const na = parseFloat(a), nb = parseFloat(b);
      if (!isNaN(na) && !isNaN(nb)) return na - nb;
      return a.localeCompare(b);
    }).forEach(l => {
      const opt = document.createElement('option');
      opt.value = l; opt.textContent = `Tuyến ${l}`;
      select.appendChild(opt);
    });
  } catch (e) {
    showToast('Không thể kết nối tới API server!', 'danger');
  }

  // Hide loading
  const overlay = document.getElementById('loadingOverlay');
  overlay.classList.add('fade-out');
  setTimeout(() => overlay.remove(), 600);

  // === EVENT LISTENERS ===

  // Sidebar toggle
  document.getElementById('sidebarToggle').addEventListener('click', () => {
    const sidebar = document.getElementById('sidebar');
    const toggle = document.getElementById('sidebarToggle');
    const mapEl = document.getElementById('map');
    sidebar.classList.toggle('collapsed');
    toggle.classList.toggle('shifted');
    mapEl.classList.toggle('expanded');
    const icon = toggle.querySelector('i');
    icon.classList.toggle('bi-chevron-left');
    icon.classList.toggle('bi-chevron-right');
    setTimeout(() => map.invalidateSize(), 350);
  });

  // Penalty slider
  const slider = document.getElementById('penaltySlider');
  slider.addEventListener('input', () => {
    document.getElementById('penaltyValue').textContent = slider.value + 'm';
  });

  // Autocomplete
  setupAutocomplete('inputStart', 'autocompleteStart', (node) => {
    const [lon, lat] = node.geometry.coordinates;
    startPoint = { lat, lon };
    if (startMarker) map.removeLayer(startMarker);
    startMarker = L.marker([lat, lon], { icon: makeIcon('green') }).addTo(map);
    map.setView([lat, lon], 14);
    selectingMode = null;
    map.getContainer().style.cursor = '';
    updateFindBtn();
  });

  setupAutocomplete('inputEnd', 'autocompleteEnd', (node) => {
    const [lon, lat] = node.geometry.coordinates;
    endPoint = { lat, lon };
    if (endMarker) map.removeLayer(endMarker);
    endMarker = L.marker([lat, lon], { icon: makeIcon('red') }).addTo(map);
    map.setView([lat, lon], 14);
    selectingMode = null;
    map.getContainer().style.cursor = '';
    updateFindBtn();
  });

  // Find path
  document.getElementById('btnFindPath').addEventListener('click', async () => {
    if (!startPoint || !endPoint) return;
    const btn = document.getElementById('btnFindPath');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Đang tìm...';
    try {
      const penalty = parseInt(document.getElementById('penaltySlider').value);
      const data = await findPath(startPoint.lon, startPoint.lat, endPoint.lon, endPoint.lat, penalty);
      renderPath(data);
    } catch (e) {
      showToast('Lỗi tìm đường!', 'danger');
    }
    btn.disabled = false;
    btn.innerHTML = '<i class="bi bi-search me-1"></i>Tìm đường';
  });

  // Clear path
  document.getElementById('btnClearPath').addEventListener('click', () => {
    pathLayer.clearLayers();
    if (startMarker) { map.removeLayer(startMarker); startMarker = null; }
    if (endMarker) { map.removeLayer(endMarker); endMarker = null; }
    startPoint = null; endPoint = null;
    document.getElementById('inputStart').value = '';
    document.getElementById('inputEnd').value = '';
    document.getElementById('pathResult').classList.add('d-none');
    updateFindBtn();
    renderEdges(edgesData); // Reset edge display
  });

  // Station filters
  document.querySelectorAll('input[name="stationFilter"]').forEach(radio => {
    radio.addEventListener('change', () => {
      renderStationsList(getStationFilter(), document.getElementById('stationSearch').value);
    });
  });
  document.getElementById('stationSearch').addEventListener('input', (e) => {
    renderStationsList(getStationFilter(), e.target.value);
  });

  // Edge filters
  document.getElementById('edgeLineFilter').addEventListener('change', (e) => {
    renderEdgesList(e.target.value, document.getElementById('edgeSearch').value);
  });
  document.getElementById('edgeSearch').addEventListener('input', (e) => {
    renderEdgesList(document.getElementById('edgeLineFilter').value, e.target.value);
  });
}

function updateFindBtn() {
  document.getElementById('btnFindPath').disabled = !(startPoint && endPoint);
}

// Start
document.addEventListener('DOMContentLoaded', init);
