const API_KEY = '6623f407ecabacf30d80680d26412bee';
const LIBRARY_API = 'https://api.calil.jp/library';

let map = null;
let markers = [];
let libraries = [];
let activeCard = null;
let userMarker = null;

function initMap() {
  map = L.map('map').setView([35.6895, 139.6917], 13);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 18,
  }).addTo(map);
}

function setStatus(message, type = '') {
  const bar = document.getElementById('status-bar');
  bar.className = type;
  document.getElementById('status-message').textContent = message;
}

function setLoading(loading) {
  const locBtn = document.getElementById('locate-btn');
  const cityBtn = document.getElementById('city-btn');
  locBtn.disabled = loading;
  cityBtn.disabled = loading;
  if (loading) {
    locBtn.innerHTML = '<span class="spinner"></span> 検索中...';
  } else {
    locBtn.innerHTML = '<span class="icon">📍</span> 現在地から検索';
  }
}

function jsonp(url) {
  return new Promise((resolve, reject) => {
    const callbackName = 'calil_cb_' + Date.now();
    const script = document.createElement('script');
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error('タイムアウト'));
    }, 10000);

    window[callbackName] = function(data) {
      cleanup();
      resolve(data);
    };

    function cleanup() {
      clearTimeout(timeout);
      if (script.parentNode) script.parentNode.removeChild(script);
      delete window[callbackName];
    }

    script.onerror = () => { cleanup(); reject(new Error('ネットワークエラー')); };
    script.src = url + '&callback=' + callbackName;
    document.head.appendChild(script);
  });
}

async function searchLibraries(params) {
  const query = new URLSearchParams({ appkey: API_KEY, format: 'json', ...params });
  const url = `${LIBRARY_API}?${query}`;
  return jsonp(url);
}

function clearMarkers() {
  markers.forEach(m => map.removeLayer(m));
  markers = [];
}

function createLibraryIcon(index) {
  return L.divIcon({
    className: '',
    html: `<div style="
      background:#2563eb;
      color:white;
      border-radius:50%;
      width:28px;
      height:28px;
      display:flex;
      align-items:center;
      justify-content:center;
      font-size:11px;
      font-weight:700;
      border:2px solid white;
      box-shadow:0 2px 6px rgba(0,0,0,0.3);
    ">${index + 1}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -16],
  });
}

function parseGeocode(geocode) {
  if (!geocode) return null;
  const parts = geocode.split(',');
  if (parts.length < 2) return null;
  const lng = parseFloat(parts[0]);
  const lat = parseFloat(parts[1]);
  if (isNaN(lat) || isNaN(lng)) return null;
  return { lat, lng };
}

function showModal(lib) {
  const geo = parseGeocode(lib.geocode);
  const mapLink = geo
    ? `https://www.google.com/maps?q=${geo.lat},${geo.lng}`
    : `https://www.google.com/maps/search/${encodeURIComponent(lib.address || lib.libname)}`;

  document.getElementById('modal-content').innerHTML = `
    <div class="modal-library-name">📚 ${lib.libname || '名称不明'}</div>
    <div class="modal-system-name">${lib.systemname || ''}</div>
    <div class="modal-info-grid">
      ${lib.address ? `<div class="modal-info-row"><span class="modal-label">住所</span><span class="modal-value">${lib.address}</span></div>` : ''}
      ${lib.tel ? `<div class="modal-info-row"><span class="modal-label">電話</span><span class="modal-value"><a href="tel:${lib.tel}">${lib.tel}</a></span></div>` : ''}
      ${lib.url ? `<div class="modal-info-row"><span class="modal-label">URL</span><span class="modal-value"><a href="${lib.url}" target="_blank" rel="noopener">${lib.url}</a></span></div>` : ''}
      ${lib.pref || lib.city ? `<div class="modal-info-row"><span class="modal-label">地域</span><span class="modal-value">${[lib.pref, lib.city].filter(Boolean).join(' ')}</span></div>` : ''}
    </div>
    <div class="modal-actions">
      <a href="${mapLink}" target="_blank" rel="noopener" class="modal-btn modal-btn-primary">🗺️ Googleマップで開く</a>
      ${lib.url ? `<a href="${lib.url}" target="_blank" rel="noopener" class="modal-btn modal-btn-outline">🌐 公式サイト</a>` : ''}
    </div>
  `;
  document.getElementById('modal-overlay').classList.remove('hidden');
}

function renderLibraries(libs) {
  libraries = libs;
  clearMarkers();

  const listEl = document.getElementById('library-list');
  const countBadge = document.getElementById('count-badge');

  if (!libs || libs.length === 0) {
    listEl.innerHTML = '<div class="empty-state"><p>この地域の図書館情報が見つかりませんでした。</p></div>';
    countBadge.textContent = '';
    return;
  }

  countBadge.textContent = libs.length + '件';
  listEl.innerHTML = '';

  const validLibs = [];
  libs.forEach((lib, i) => {
    const geo = parseGeocode(lib.geocode);

    if (geo) {
      const marker = L.marker([geo.lat, geo.lng], { icon: createLibraryIcon(i) })
        .addTo(map)
        .bindPopup(`
          <div class="popup-name">${lib.libname || '名称不明'}</div>
          <div class="popup-address">${lib.address || ''}</div>
          <span class="popup-link" onclick="window._showModal(${i})">詳細を見る →</span>
        `);
      marker.on('click', () => highlightCard(i));
      markers.push(marker);
      validLibs.push({ lib, index: i, marker });
    } else {
      markers.push(null);
    }

    const card = document.createElement('div');
    card.className = 'library-card';
    card.id = `card-${i}`;
    card.innerHTML = `
      <div class="card-header">
        <div class="card-number">${i + 1}</div>
        <div class="card-title">${lib.libname || '名称不明'}</div>
      </div>
      <div class="card-system">${lib.systemname || ''}</div>
      <div class="card-address">${lib.address || '住所不明'}</div>
      <div class="card-actions">
        <button class="card-btn" onclick="window._showModal(${i})">📋 詳細</button>
        ${geo ? `<button class="card-btn" onclick="window._flyTo(${i})">🗺️ 地図</button>` : ''}
      </div>
    `;
    card.addEventListener('click', (e) => {
      if (e.target.classList.contains('card-btn')) return;
      highlightCard(i);
      if (geo) window._flyTo(i);
    });
    listEl.appendChild(card);
  });

  if (validLibs.length > 0) {
    const group = L.featureGroup(validLibs.map(v => v.marker));
    map.fitBounds(group.getBounds().pad(0.1));
  }
}

function highlightCard(index) {
  if (activeCard !== null) {
    const prev = document.getElementById(`card-${activeCard}`);
    if (prev) prev.classList.remove('active');
    if (markers[activeCard]) markers[activeCard].closePopup();
  }
  activeCard = index;
  const card = document.getElementById(`card-${index}`);
  if (card) {
    card.classList.add('active');
    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  if (markers[index]) markers[index].openPopup();
}

window._flyTo = function(index) {
  const lib = libraries[index];
  const geo = parseGeocode(lib.geocode);
  if (!geo) return;
  map.flyTo([geo.lat, geo.lng], 16, { duration: 0.8 });
  highlightCard(index);
};

window._showModal = function(index) {
  showModal(libraries[index]);
};

async function searchByGeocode(lat, lng) {
  const limit = document.getElementById('limit-select').value;
  setLoading(true);
  setStatus('図書館を検索中...', 'loading');

  if (userMarker) map.removeLayer(userMarker);
  userMarker = L.circleMarker([lat, lng], {
    radius: 8,
    fillColor: '#ef4444',
    color: 'white',
    weight: 2,
    fillOpacity: 0.9,
  }).addTo(map).bindPopup('現在地');
  map.setView([lat, lng], 13);

  try {
    const geocode = `${lng},${lat}`;
    const data = await searchLibraries({ geocode, limit });
    const libs = Array.isArray(data) ? data : [];
    renderLibraries(libs);
    setStatus(`${libs.length}件の図書館が見つかりました。`, 'success');
  } catch (e) {
    setStatus('取得に失敗しました: ' + e.message, 'error');
  } finally {
    setLoading(false);
  }
}

async function searchByCity(city) {
  if (!city.trim()) return;
  const limit = document.getElementById('limit-select').value;
  setLoading(true);
  setStatus(`「${city}」の図書館を検索中...`, 'loading');

  try {
    const data = await searchLibraries({ city: city.trim(), limit });
    const libs = Array.isArray(data) ? data : [];
    renderLibraries(libs);
    if (libs.length > 0) {
      setStatus(`「${city}」で${libs.length}件の図書館が見つかりました。`, 'success');
    } else {
      setStatus(`「${city}」の図書館が見つかりませんでした。市区町村名を確認してください。`, 'error');
    }
  } catch (e) {
    setStatus('取得に失敗しました: ' + e.message, 'error');
  } finally {
    setLoading(false);
  }
}

function locateUser() {
  if (!navigator.geolocation) {
    setStatus('お使いのブラウザは位置情報をサポートしていません。', 'error');
    return;
  }
  setLoading(true);
  setStatus('位置情報を取得中...', 'loading');
  navigator.geolocation.getCurrentPosition(
    (pos) => searchByGeocode(pos.coords.latitude, pos.coords.longitude),
    (err) => {
      setLoading(false);
      const messages = {
        1: '位置情報の使用が許可されていません。市区町村名で検索してください。',
        2: '位置情報を取得できませんでした。',
        3: '位置情報の取得がタイムアウトしました。',
      };
      setStatus(messages[err.code] || '位置情報の取得に失敗しました。', 'error');
    },
    { timeout: 10000, maximumAge: 60000 }
  );
}

document.addEventListener('DOMContentLoaded', () => {
  initMap();

  document.getElementById('locate-btn').addEventListener('click', locateUser);

  document.getElementById('city-btn').addEventListener('click', () => {
    searchByCity(document.getElementById('city-input').value);
  });

  document.getElementById('city-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') searchByCity(e.target.value);
  });

  document.getElementById('modal-close').addEventListener('click', () => {
    document.getElementById('modal-overlay').classList.add('hidden');
  });

  document.getElementById('modal-overlay').addEventListener('click', (e) => {
    if (e.target === document.getElementById('modal-overlay')) {
      document.getElementById('modal-overlay').classList.add('hidden');
    }
  });
});
