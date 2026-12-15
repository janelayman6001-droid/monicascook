const AU_COUNTRIES_PLUS_OTHER = [
  "Algeria", "Angola", "Benin", "Botswana", "Burkina Faso", "Burundi",
  "Cabo Verde", "Cameroon", "Central African Republic", "Chad", "Comoros",
  "Congo (Republic of the)", "Congo (Democratic Republic of the)", "Côte d'Ivoire",
  "Djibouti", "Egypt", "Equatorial Guinea", "Eritrea", "Eswatini", "Ethiopia",
  "Gabon", "Gambia", "Ghana", "Guinea", "Guinea-Bissau", "Kenya", "Lesotho",
  "Liberia", "Libya", "Madagascar", "Malawi", "Mali", "Mauritania", "Mauritius",
  "Morocco", "Mozambique", "Namibia", "Niger", "Nigeria", "Rwanda",
  "São Tomé and Príncipe", "Senegal", "Seychelles", "Sierra Leone", "Somalia",
  "South Africa", "South Sudan", "Sudan", "Tanzania", "Togo", "Tunisia",
  "Uganda", "Zambia", "Zimbabwe", "Other (outside Africa)"
];

const DAYS_OF_WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const state = {
  token: localStorage.getItem('mc_token') || '',
  cachedUser: (() => { try { return JSON.parse(localStorage.getItem('mc_cached_user') || 'null'); } catch (_e) { return null; } })(),
  cachedProfiles: (() => { try { return JSON.parse(localStorage.getItem('mc_cached_profiles') || 'null'); } catch (_e) { return null; } })(),
  user: null,
  profiles: { chef: null, client: null, restaurant: null },
  view: 'browse',
  browseTab: 'chefs',
  geo: { lat: null, lng: null, detected: false },
  filters: {
    country: '',
    radiusKm: '',
    cuisine: '',
    maxPrice: '',
    minRating: ''
  },
  chefs: [],
  restaurants: [],
  selectedChefId: null,
  selectedRestaurantId: null,
  bookings: [],
  testimonials: [],
  supportMessages: [],
  pendingVerifyEmail: ''
};

async function api(action, payload = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (state.token) {
    headers['Authorization'] = `Bearer ${state.token}`;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch('/.netlify/functions/api', {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({ action, ...payload })
    });
    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch (_e) {
      throw new Error(`Invalid response from server (${res.status})`);
    }
    if (!res.ok || !data.ok) {
      if (data.locked) {
        state.token=''; state.user=null; localStorage.removeItem('mc_token');
        const app=document.getElementById('app');
        if(app) app.innerHTML=`<section style="max-width:560px;margin:32px auto;padding:28px;border:2px solid #b91c1c;border-radius:20px;background:#fff7f7;color:#241414;text-align:center"><div style="font-size:48px">🔒</div><h2>Account Locked</h2><p>${esc(data.error||'Your account has been locked.')}</p><p>Support ID: <strong>${esc(data.supportId||'Not available')}</strong></p><button class="mc-neon-btn" onclick="openGuestSupportModal()">Contact Customer Support</button></section>`;
      }
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status; err.locked=Boolean(data.locked);
      throw err;
    }
    return data;
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new Error('Connection timed out. Please check your network and try again.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

let toastTimer = null;

// --- Hubtel-Style Convenience Hub & Favorites Helpers (v43 from v27) ---
state.favorites = state.favorites || (function () {
  try {
    var raw = JSON.parse(localStorage.getItem('mc_favorites') || '{"chefs":[],"restaurants":[]}');
    return {
      chefs: Array.isArray(raw.chefs) ? raw.chefs : [],
      restaurants: Array.isArray(raw.restaurants) ? raw.restaurants : []
    };
  } catch (e) {
    return { chefs: [], restaurants: [] };
  }
})();

var mcActiveBannerSlide = 0;
var mcBannerAutoTimer = null;
var mcUserTookControl = false;

function getBannerArtworkSvg(kind) {
  if (kind === 'pizza') {
    return '' +
      '<svg class="mc-art-svg" viewBox="0 0 180 150" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
        '<ellipse cx="96" cy="126" rx="68" ry="14" fill="rgba(15,23,42,0.16)"/>' +
        '<polygon points="34,116 146,56 164,124" fill="#EAB308" stroke="#78350F" stroke-width="3" stroke-linejoin="round"/>' +
        '<path d="M30,115 Q92,134 166,123" fill="none" stroke="#B45309" stroke-width="11" stroke-linecap="round"/>' +
        '<path d="M54,108 Q106,102 146,74" fill="none" stroke="#DC2626" stroke-width="5" stroke-linecap="round"/>' +
        '<circle cx="92" cy="96" r="10" fill="#DC2626" stroke="#7F1D1D" stroke-width="2"/>' +
        '<circle cx="122" cy="84" r="9" fill="#DC2626" stroke="#7F1D1D" stroke-width="2"/>' +
        '<circle cx="106" cy="112" r="8" fill="#16A34A" stroke="#14532D" stroke-width="2"/>' +
        '<circle cx="134" cy="103" r="7" fill="#16A34A" stroke="#14532D" stroke-width="2"/>' +
        '<path d="M76,58 Q70,42 78,30" fill="none" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" opacity="0.85"/>' +
        '<path d="M108,48 Q102,32 110,20" fill="none" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" opacity="0.85"/>' +
        '<circle cx="144" cy="36" r="18" fill="#DC2626" stroke="#FFFFFF" stroke-width="3"/>' +
        '<text x="144" y="34" text-anchor="middle" fill="#FDE047" font-size="8.5" font-weight="900">HOT</text>' +
        '<text x="144" y="45" text-anchor="middle" fill="#FFFFFF" font-size="7.5" font-weight="800">PIZZA</text>' +
      '</svg>';
  }
  if (kind === 'jollof') {
    return '' +
      '<svg class="mc-art-svg" viewBox="0 0 180 150" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
        '<ellipse cx="94" cy="126" rx="68" ry="14" fill="rgba(15,23,42,0.16)"/>' +
        '<path d="M36,76 H152 L140,122 H48 Z" fill="#EA580C" stroke="#7C2D12" stroke-width="3" stroke-linejoin="round"/>' +
        '<ellipse cx="94" cy="76" rx="58" ry="14" fill="#F97316" stroke="#7C2D12" stroke-width="3"/>' +
        '<path d="M52,74 Q94,40 136,74 Z" fill="#EF4444" stroke="#7F1D1D" stroke-width="2.5"/>' +
        '<ellipse cx="68" cy="64" rx="14" ry="8" fill="#B45309" stroke="#451A03" stroke-width="2"/>' +
        '<ellipse cx="118" cy="64" rx="14" ry="8" fill="#B45309" stroke="#451A03" stroke-width="2"/>' +
        '<ellipse cx="94" cy="56" rx="11" ry="6" fill="#FACC15" stroke="#854D0E" stroke-width="2"/>' +
        '<path d="M74,36 Q68,22 76,12" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" opacity="0.85"/>' +
        '<path d="M106,34 Q100,20 108,10" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" opacity="0.85"/>' +
      '</svg>';
  }
  if (kind === 'chef') {
    return '' +
      '<svg class="mc-art-svg" viewBox="0 0 180 150" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
        '<ellipse cx="94" cy="128" rx="64" ry="12" fill="rgba(15,23,42,0.16)"/>' +
        '<path d="M58,82 H130 L138,122 H50 Z" fill="#FFFFFF" stroke="#1E293B" stroke-width="3" stroke-linejoin="round"/>' +
        '<path d="M54,82 C36,80 34,52 54,48 C58,28 82,24 94,38 C106,24 130,28 134,48 C154,52 152,80 134,82 Z" fill="#FFFFFF" stroke="#1E293B" stroke-width="3" stroke-linejoin="round"/>' +
        '<rect x="62" y="76" width="64" height="10" rx="3" fill="#F59E0B" stroke="#78350F" stroke-width="2.5"/>' +
        '<circle cx="94" cy="98" r="3" fill="#DC2626"/>' +
        '<circle cx="94" cy="110" r="3" fill="#DC2626"/>' +
      '</svg>';
  }
  return '' +
    '<svg class="mc-art-svg" viewBox="0 0 180 150" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<ellipse cx="94" cy="126" rx="68" ry="14" fill="rgba(15,23,42,0.16)"/>' +
      '<circle cx="94" cy="84" r="40" fill="#FFFFFF" stroke="#334155" stroke-width="3"/>' +
      '<circle cx="94" cy="84" r="28" fill="#FEF3C7" stroke="#D97706" stroke-width="2.5"/>' +
      '<path d="M74,80 L114,80 L108,100 H80 Z" fill="#EA580C" stroke="#7C2D12" stroke-width="2"/>' +
      '<circle cx="84" cy="70" r="7" fill="#16A34A"/>' +
      '<circle cx="104" cy="70" r="7" fill="#DC2626"/>' +
      '<line x1="40" y1="56" x2="40" y2="112" stroke="#1E293B" stroke-width="3.5" stroke-linecap="round"/>' +
      '<line x1="148" y1="56" x2="148" y2="112" stroke="#1E293B" stroke-width="3.5" stroke-linecap="round"/>' +
    '</svg>';
}

function renderHubtelBannerHtml() {
  try {
    var favCount = (state.favorites && state.favorites.chefs ? state.favorites.chefs.length : 0) +
                   (state.favorites && state.favorites.restaurants ? state.favorites.restaurants.length : 0);

    var slides = [
      {
        theme: 'mc-poster-red',
        badge: 'HOT PIZZA & LOCAL MENU',
        headline: 'Fresh Pizza & Local Favorites',
        sub: 'Order hot pizza, crispy bites &amp; local dishes nearby.',
        cta: 'Order Pizza',
        action: 'restaurants',
        img: '/banners/banner-pizza.jpg'
      },
      {
        theme: 'mc-poster-crimson',
        badge: 'JOLLOF RICE & FEASTS',
        headline: 'Party Jollof &amp; Private Chefs',
        sub: 'Book vetted home chefs or order jollof rice &amp; grill.',
        cta: 'Explore Jollof',
        action: 'jollof',
        img: '/banners/banner-jollof.jpg'
      },
      {
        theme: 'mc-poster-amber',
        badge: 'EVENTS & CELEBRATIONS',
        headline: 'Event Catering &amp; Chef Menus',
        sub: 'Hire event chefs for birthdays, weddings &amp; group dining.',
        cta: 'Hire a Chef',
        action: 'catering',
        img: '/banners/banner-catering.jpg'
      },
      {
        theme: 'mc-poster-emerald',
        badge: '4.5+ STAR KITCHENS',
        headline: 'Top Rated Chefs &amp; Eats',
        sub: 'Discover highest-rated chefs &amp; fast local kitchens.',
        cta: 'Top Rated',
        action: 'top',
        img: '/banners/banner-toprated.jpg'
      }
    ];

    var trackHtml = '';
    var dotsHtml = '';
    for (var i = 0; i < slides.length; i++) {
      var s = slides[i];
      trackHtml += '' +
        '<div class="mc-poster-card mc-poster-photo ' + s.theme + '" style="background-image:url(\'' + s.img + '\');">' +
          '<div class="mc-poster-left mc-poster-overlay">' +
            '<span class="mc-poster-tag">' + s.badge + '</span>' +
            '<div class="mc-poster-title">' + s.headline + '</div>' +
            '<div class="mc-poster-sub">' + s.sub + '</div>' +
            '<button type="button" class="mc-poster-cta" data-hub-tile="' + s.action + '">' +
              '<span class="mc-poster-arrow">&rsaquo;</span>' +
              '<span>' + s.cta + '</span>' +
            '</button>' +
          '</div>' +
        '</div>';

      dotsHtml += '<button type="button" class="mc-swipe-dot' + (i === 0 ? ' is-active' : '') + '" data-mc-dot="' + i + '" aria-label="Slide ' + (i + 1) + '"></button>';
    }

    return '' +
      '<div class="mc-swipe-wrap">' +
        '<div class="mc-swipe-track" id="mcSwipeTrack">' + trackHtml + '</div>' +
        '<div class="mc-swipe-controls">' +
          '<div class="mc-swipe-dots" id="mcSwipeDots">' + dotsHtml + '</div>' +
          '<div class="mc-quick-strip">' +
            '<button type="button" class="mc-qchip" data-hub-tile="restaurants">🍕 Pizza &amp; Food</button>' +
            '<button type="button" class="mc-qchip" data-hub-tile="jollof">🍲 Jollof</button>' +
            '<button type="button" class="mc-qchip" data-hub-tile="catering">🎉 Catering</button>' +
            '<button type="button" class="mc-qchip" data-hub-tile="top">⭐️ 4.5+</button>' +
            '<button type="button" class="mc-qchip" data-hub-tile="favorites">❤️ Saved (' + favCount + ')</button>' +
          '</div>' +
        '</div>' +
      '</div>';
  } catch (_e) {
    return '';
  }
}

function stopBannerAutoSwipe() {
  mcUserTookControl = true;
  if (mcBannerAutoTimer) {
    clearInterval(mcBannerAutoTimer);
    mcBannerAutoTimer = null;
  }
}

function wireSwipeBanner() {
  try {
    if (mcBannerAutoTimer) {
      clearInterval(mcBannerAutoTimer);
      mcBannerAutoTimer = null;
    }
    var track = document.getElementById('mcSwipeTrack');
    if (!track) return;
    var cards = track.querySelectorAll('.mc-poster-card');
    var dots = document.querySelectorAll('#mcSwipeDots .mc-swipe-dot');
    if (!cards.length) return;

    function goToSlide(idx, byUser) {
      if (byUser) {
        stopBannerAutoSwipe();
      }
      var safeIdx = ((idx % cards.length) + cards.length) % cards.length;
      mcActiveBannerSlide = safeIdx;
      track.scrollLeft = cards[safeIdx].offsetLeft - track.offsetLeft;
      for (var i = 0; i < dots.length; i++) {
        if (i === safeIdx) dots[i].classList.add('is-active');
        else dots[i].classList.remove('is-active');
      }
    }

    for (var d = 0; d < dots.length; d++) {
      dots[d].onclick = function () {
        var idx = parseInt(this.getAttribute('data-mc-dot') || '0', 10);
        goToSlide(idx, true);
      };
    }

    track.addEventListener('touchstart', function () {
      stopBannerAutoSwipe();
    }, { passive: true });

    track.addEventListener('pointerdown', function () {
      stopBannerAutoSwipe();
    }, { passive: true });

    track.onscroll = function () {
      var sl = track.scrollLeft;
      var best = 0;
      var bestDiff = 999999;
      for (var i = 0; i < cards.length; i++) {
        var diff = Math.abs((cards[i].offsetLeft - track.offsetLeft) - sl);
        if (diff < bestDiff) {
          bestDiff = diff;
          best = i;
        }
      }
      mcActiveBannerSlide = best;
      for (var j = 0; j < dots.length; j++) {
        if (j === best) dots[j].classList.add('is-active');
        else dots[j].classList.remove('is-active');
      }
    };

    if (!mcUserTookControl) {
      mcBannerAutoTimer = setInterval(function () {
        if (mcUserTookControl || !document.getElementById('mcSwipeTrack')) {
          if (mcBannerAutoTimer) clearInterval(mcBannerAutoTimer);
          return;
        }
        goToSlide(mcActiveBannerSlide + 1, false);
      }, 3200);
    }
  } catch (_e) {}
}

function renderServeCardHtml() {
  return '' +
    '<div class="card mc-serve-banner" style="margin-top:14px;">' +
      '<h3 style="margin-top:0;">Serve With Monica&#39;sCook</h3>' +
      '<p class="muted" style="margin-bottom:10px;">Are you a private chef or local restaurant? Set up your profile, list dishes or menus, and receive bookings &amp; orders.</p>' +
      '<button type="button" class="btn btn-primary btn-sm" id="btnServeOnboard">Open Kitchen &amp; Menu Setup</button>' +
    '</div>';
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 3200);
}

function esc(str) {
  return String(str !== undefined && str !== null ? str : '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function makeSocialVerifiedBadge(fillColor, label, titleText) {
  return `<span class="badge-check mc-social-badge" title="${titleText}">
    <svg width="17" height="17" viewBox="0 0 24 24" aria-label="${label}" role="img">
      <path fill="${fillColor}" d="M22.25 12c0-1.43-.7-2.67-1.8-3.44.14-1.32-.33-2.68-1.34-3.6-1.01-.92-2.41-1.26-3.72-.94C14.57 3 13.34 2.35 12 2.35S9.43 3 8.61 4.02c-1.31-.32-2.71.02-3.72.94-1.01.92-1.48 2.28-1.34 3.6C2.45 9.33 1.75 10.57 1.75 12s.7 2.67 1.8 3.44c-.14 1.32.33 2.68 1.34 3.6 1.01.92 2.41 1.26 3.72.94.82 1.02 2.05 1.67 3.39 1.67s2.57-.65 3.39-1.67c1.31.32 2.71-.02 3.72-.94 1.01-.92 1.48-2.28 1.34-3.6 1.1-.77 1.8-2.01 1.8-3.44z"/>
      <path fill="#FFFFFF" d="M10.45 15.65l-3.1-3.1 1.4-1.4 1.7 1.7 4.55-4.55 1.4 1.4-5.95 5.95z"/>
    </svg>
  </span>`;
}

function renderCheckmarks(chef) {
  let html = '';
  if (chef.verified) {
    const isGold = chef.verification?.tier === 'gold';
    html += makeSocialVerifiedBadge(isGold ? '#d4a017' : 'var(--verified-blue)', isGold ? 'Gold Verified' : 'Verified', isGold ? 'Gold Verified Member' : 'Blue Verified Member');
  }
  if (chef.elite) {
    html += makeSocialVerifiedBadge('var(--elite-gold)', 'Elite', 'Elite Chef');
  }
  return html;
}

let lightboxZoom = 1;

function setLightboxZoom(level) {
  lightboxZoom = level;
  const img = document.getElementById('lightboxImg');
  const btn = document.getElementById('lightboxZoom');
  if (img) {
    img.style.transform = `scale(${lightboxZoom})`;
    img.classList.toggle('zoomed', lightboxZoom > 1);
  }
  if (btn) {
    btn.textContent = `Zoom: ${lightboxZoom}x`;
  }
}

function openLightbox(src) {
  if (!src) return;
  const lb = document.getElementById('lightbox');
  const img = document.getElementById('lightboxImg');
  setLightboxZoom(1);
  img.src = src;
  lb.classList.remove('hidden');
}

function closeLightbox() {
  setLightboxZoom(1);
  document.getElementById('lightbox').classList.add('hidden');
  document.getElementById('lightboxImg').src = '';
}

function compressImageFile(file, maxDim = 900, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function countryOptionsHtml(selected, includeAllOption = false) {
  let html = includeAllOption ? `<option value="">All Countries</option>` : '';
  for (var _ci = 0; _ci < AU_COUNTRIES_PLUS_OTHER.length; _ci++) { var c = AU_COUNTRIES_PLUS_OTHER[_ci];
    html += `<option value="${esc(c)}" ${selected === c ? 'selected' : ''}>${esc(c)}</option>`;
  }
  return html;
}

function sanitizePhoneDigits(phone) {
  return String(phone || '').replace(/[^\d]/g, '');
}

function initTheme() {
  const saved = localStorage.getItem('mc_theme') || 'light';
  document.documentElement.setAttribute('data-theme', saved);
  document.getElementById('themeToggle').textContent = saved === 'dark' ? '☀️' : '🌙';
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme');
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('mc_theme', next);
  document.getElementById('themeToggle').textContent = next === 'dark' ? '☀️' : '🌙';
}

function detectBrowserLocation(silent = true) {
  if (!('geolocation' in navigator)) return;
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      state.geo.lat = pos.coords.latitude;
      state.geo.lng = pos.coords.longitude;
      state.geo.detected = true;
      if (state.view === 'browse') loadBrowseData();
      if (!silent) showToast('Location updated.');
    },
    () => {
      if (!silent) showToast('Could not access browser location.');
    },
    { timeout: 8000 }
  );
}

let mcNotifCache = [];
let mcNotifProfile = {};
function ensureMcNotificationCenter() {
  if (document.getElementById('mcNotifBell')) return;
  const bell=document.createElement('button'); bell.id='mcNotifBell'; bell.type='button'; bell.className='icon-btn topbar-icon-btn mc-notif-bell';
  bell.innerHTML='📬<span id="mcNotifCount" class="mc-notif-count" hidden>0</span>';
  bell.setAttribute('aria-label','Open notifications'); bell.title='Notifications';
  const panel=document.createElement('section'); panel.id='mcNotifPanel'; panel.className='mc-notif-panel'; panel.style.display='none';
  panel.setAttribute('role','dialog'); panel.setAttribute('aria-label','Notifications');
  panel.innerHTML='<div class="mc-notif-head"><strong>Notifications</strong><div class="mc-notif-head-actions"><button id="mcNotifReadAll" type="button" class="mc-notif-link">Mark all read</button><button id="mcNotifClose" type="button" class="mc-notif-close" aria-label="Close notifications">✕</button></div></div><div id="mcNotifItems" class="mc-notif-items">Loading…</div>';
  const actions=document.querySelector('.topbar-actions');
  if (actions) actions.insertBefore(bell, actions.firstChild); else document.body.append(bell);
  document.body.append(panel);
  const placePanel=()=>{const r=bell.getBoundingClientRect();panel.style.top=Math.round(r.bottom+8)+'px';};
  bell.addEventListener('click',async()=>{const open=panel.style.display!=='block';panel.style.display=open?'block':'none';if(open){placePanel();await loadMcNotifications();}});
  panel.querySelector('#mcNotifClose').addEventListener('click',()=>panel.style.display='none');
  panel.querySelector('#mcNotifReadAll').addEventListener('click',async()=>{
    try{const res=await api('mark_notifications_read');mcNotifCache.forEach(n=>n.read=true);setMcNotifCount(res.unread||0);renderMcNotifList();}catch(e){showToast(e.message);}
  });
  document.addEventListener('click',(e)=>{if(panel.style.display==='block'&&!panel.contains(e.target)&&!bell.contains(e.target))panel.style.display='none';});
  window.addEventListener('resize',()=>{if(panel.style.display==='block')placePanel();});
}
function setMcNotifCount(n){
  const count=document.getElementById('mcNotifCount'); if(!count)return;
  const v=Number(n)||0; count.textContent=v>99?'99+':String(v); count.hidden=v<=0;
  const bell=document.getElementById('mcNotifBell'); if(bell) bell.setAttribute('aria-label', v ? `Open notifications (${v} unread)` : 'Open notifications');
}
async function refreshMcNotifCount(){
  if(!state.token||!state.user)return;
  try{const res=await api('get_user_notifications');setMcNotifCount(res.unread);mcNotifCache=res.notifications||[];mcNotifProfile=res.profile||{};}catch(_e){}
}
function mcNotifAvatar(n, size){
  const photo=n.senderPhoto||(n.type==='admin'||n.type==='emergency'||n.type==='good_news'||!n.type||String(n.type).startsWith('welcome')||String(n.type).startsWith('verification')?mcNotifProfile.photo:'');
  const name=n.senderName||mcNotifProfile.name||'Monica’sCook';
  if(photo&&/^(https:|data:image\/)/i.test(String(photo))) return `<img class="mc-notif-avatar" src="${esc(photo)}" alt="${esc(name)}" style="width:${size}px;height:${size}px">`;
  return `<span class="mc-notif-avatar mc-notif-avatar-fallback" style="width:${size}px;height:${size}px;font-size:${Math.round(size*.42)}px">${esc((name.trim()[0]||'M').toUpperCase())}</span>`;
}
function mcTimeAgo(ts){
  if(!ts)return ''; const d=(Date.now()-Number(ts))/1000;
  if(d<60)return 'Just now'; if(d<3600)return `${Math.floor(d/60)} min ago`; if(d<86400)return `${Math.floor(d/3600)} h ago`; if(d<604800)return `${Math.floor(d/86400)} d ago`;
  return new Date(Number(ts)).toLocaleDateString();
}
function renderMcNotifList(){
  const host=document.getElementById('mcNotifItems'); if(!host)return;
  const readAll=document.getElementById('mcNotifReadAll'); if(readAll) readAll.style.visibility=mcNotifCache.some(n=>!n.read)?'visible':'hidden';
  if(!mcNotifCache.length){host.innerHTML='<p class="mc-notif-empty">You have no notifications yet.</p>';return;}
  host.innerHTML=mcNotifCache.map(n=>`<button type="button" class="mc-notif-item ${n.read?'':'is-unread'}" data-notif-id="${esc(n.id)}">${mcNotifAvatar(n,42)}<span class="mc-notif-text"><span class="mc-notif-sender">${esc(n.senderName||mcNotifProfile.name||'Monica’sCook')}</span><span class="mc-notif-title">${esc(n.title||'Update')}</span><span class="mc-notif-preview">${esc(String(n.body||'').slice(0,110))}</span><small>${esc(mcTimeAgo(n.createdAt))}</small></span>${n.read?'':'<span class="mc-notif-dot" aria-label="Unread"></span>'}</button>`).join('');
  host.querySelectorAll('[data-notif-id]').forEach(b=>b.addEventListener('click',(e)=>{e.stopPropagation();openMcNotification(b.getAttribute('data-notif-id'));}));
}
async function openMcNotification(id){
  const n=mcNotifCache.find(x=>x.id===id); const host=document.getElementById('mcNotifItems'); if(!n||!host)return;
  const readAll=document.getElementById('mcNotifReadAll'); if(readAll) readAll.style.visibility='hidden';
  const link=n.view==='bookings'?`<button type="button" class="btn btn-sm btn-primary" id="mcNotifGo">Open Bookings &amp; Orders</button>`:n.view==='support'?`<button type="button" class="btn btn-sm btn-primary" id="mcNotifGo">Open Support</button>`:'';
  host.innerHTML=`<div class="mc-notif-detail"><button type="button" class="mc-notif-link" id="mcNotifBack">← All notifications</button><div class="mc-notif-detail-head">${mcNotifAvatar(n,56)}<div><div class="mc-notif-sender">${esc(n.senderName||mcNotifProfile.name||'Monica’sCook')}</div><small>${n.createdAt?esc(new Date(n.createdAt).toLocaleString()):''}</small></div></div><h3 class="mc-notif-detail-title">${esc(n.title||'Update')}</h3><div class="mc-notif-detail-body">${esc(n.body||'')}</div>${link}</div>`;
  host.querySelector('#mcNotifBack').addEventListener('click',(e)=>{e.stopPropagation();renderMcNotifList();});
  const go=host.querySelector('#mcNotifGo'); if(go) go.addEventListener('click',()=>{document.getElementById('mcNotifPanel').style.display='none';navigate(n.view);});
  if(!n.read){
    n.read=true; setMcNotifCount(mcNotifCache.filter(x=>!x.read).length);
    try{const res=await api('mark_notifications_read',{ids:[n.id]});setMcNotifCount(res.unread);}catch(_e){}
  }
}
async function loadMcNotifications(){
  const host=document.getElementById('mcNotifItems'); if(!host||!state.token)return;
  if(!mcNotifCache.length) host.innerHTML='<p class="mc-notif-empty">Loading…</p>'; else renderMcNotifList();
  try{
    const res=await api('get_user_notifications'); setMcNotifCount(res.unread);
    mcNotifCache=res.notifications||[]; mcNotifProfile=res.profile||{};
    if(!host.querySelector('.mc-notif-detail')) renderMcNotifList();
  }catch(e){host.textContent=e.message||'Could not load notifications.';}
}

function updateHeaderUI() {
  ensureMcNotificationCenter();
  const bell = document.getElementById('mcNotifBell'); if (bell) bell.style.display = state.user ? '' : 'none';
  if (!state.user) { setMcNotifCount(0); const p=document.getElementById('mcNotifPanel'); if (p) p.style.display='none'; }
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    const target = btn.getAttribute('data-nav');
    const isCurrent =
      target === state.view ||
      (target === 'browse' && (state.view === 'chef_detail' || state.view === 'restaurant_detail'));
    btn.classList.toggle('active', isCurrent);
  });

  const authBtn = document.getElementById('authHeaderBtn');
  if (state.user) {
    authBtn.textContent = `${state.user.activeRole.toUpperCase()}`;
    authBtn.setAttribute('data-nav', 'account');
  } else {
    authBtn.textContent = 'Sign In';
    authBtn.setAttribute('data-nav', 'auth');
  }
}

async function navigate(view, params = {}) {
  state.view = view;
  if (params.chefId) state.selectedChefId = params.chefId;
  if (params.restaurantId) state.selectedRestaurantId = params.restaurantId;
  updateHeaderUI();

  const app = document.getElementById('app');
  app.innerHTML = `<div class="card muted">Loading...</div>`;

  try {
    if (view === 'browse') {
      await renderBrowse();
    } else if (view === 'chef_detail') {
      await renderChefDetail(state.selectedChefId);
    } else if (view === 'restaurant_detail') {
      await renderRestaurantDetail(state.selectedRestaurantId);
    } else if (view === 'bookings') {
      if (!state.user) return navigate('auth');
      await renderBookings();
    } else if (view === 'testimonials') {
      await renderTestimonials();
    } else if (view === 'support') {
      if (!state.user) return navigate('auth');
      await renderSupport();
    } else if (view === 'account') {
      if (!state.user) return navigate('auth');
      await renderAccount();
    } else if (view === 'auth') {
      renderAuth();
    }
  } catch (err) {
    app.innerHTML = `<div class="card"><p>${esc(err.message)}</p></div>`;
  }
}

async function loadBrowseData() {
  if (state.browseTab === 'chefs') {
    const res = await api('browse_chefs', {
      lat: state.geo.lat,
      lng: state.geo.lng,
      country: state.filters.country,
      radiusKm: state.filters.radiusKm,
      cuisine: state.filters.cuisine,
      maxPrice: state.filters.maxPrice,
      minRating: state.filters.minRating
    });
    state.chefs = res.chefs || [];
  } else {
    const res = await api('browse_restaurants', {
      lat: state.geo.lat,
      lng: state.geo.lng,
      country: state.filters.country,
      radiusKm: state.filters.radiusKm
    });
    state.restaurants = res.restaurants || [];
  }
  renderBrowseListOnly();
}

async function renderBrowse() {
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="segmented">
      <button type="button" id="tabChefs" class="${state.browseTab === 'chefs' ? 'active' : ''}">Private Chefs</button>
      <button type="button" id="tabRestaurants" class="${state.browseTab === 'restaurants' ? 'active' : ''}">Restaurants</button>
    </div>

    <div class="card">
      <div class="filter-grid">
        <select id="fCountry" class="select" aria-label="Filter by country">
          ${countryOptionsHtml(state.filters.country, true)}
        </select>

        <select id="fRadius" class="select" aria-label="Filter by distance">
          <option value="">Any Distance</option>
          <option value="5" ${state.filters.radiusKm === '5' ? 'selected' : ''}>Within 5 km</option>
          <option value="15" ${state.filters.radiusKm === '15' ? 'selected' : ''}>Within 15 km</option>
          <option value="30" ${state.filters.radiusKm === '30' ? 'selected' : ''}>Within 30 km</option>
          <option value="100" ${state.filters.radiusKm === '100' ? 'selected' : ''}>Within 100 km</option>
        </select>

        ${
          state.browseTab === 'chefs'
            ? `
          <input id="fCuisine" class="input" type="text" placeholder="Cuisine (e.g. Jollof, Waakye)" value="${esc(state.filters.cuisine)}" />
          <input id="fMaxPrice" class="input" type="number" placeholder="Max starting price" value="${esc(state.filters.maxPrice)}" />
          <select id="fMinRating" class="select" aria-label="Minimum rating">
            <option value="">Any Rating</option>
            <option value="4.5" ${state.filters.minRating === '4.5' ? 'selected' : ''}>4.5★ &amp; up</option>
            <option value="4" ${state.filters.minRating === '4' ? 'selected' : ''}>4.0★ &amp; up</option>
            <option value="3" ${state.filters.minRating === '3' ? 'selected' : ''}>3.0★ &amp; up</option>
          </select>
        `
            : ''
        }
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
        <span class="muted">${state.geo.detected ? '📍 Sorted by nearest to you' : '📍 Enable location to sort nearby first'}</span>
        <button type="button" id="btnUseGeo" class="btn btn-sm btn-ghost">Use My Location</button>
      </div>
    </div>

    <div id="browseResults"><div class="card muted">Finding listings...</div></div>
  `;

  document.getElementById('tabChefs').onclick = () => {
    state.browseTab = 'chefs';
    renderBrowse();
  };
  document.getElementById('tabRestaurants').onclick = () => {
    state.browseTab = 'restaurants';
    renderBrowse();
  };
  document.getElementById('btnUseGeo').onclick = () => detectBrowserLocation(false);

  const syncFilters = () => {
    state.filters.country = document.getElementById('fCountry').value;
    state.filters.radiusKm = document.getElementById('fRadius').value;
    if (state.browseTab === 'chefs') {
      state.filters.cuisine = document.getElementById('fCuisine').value;
      state.filters.maxPrice = document.getElementById('fMaxPrice').value;
      state.filters.minRating = document.getElementById('fMinRating').value;
    }
    loadBrowseData();
  };

  document.getElementById('fCountry').onchange = syncFilters;
  document.getElementById('fRadius').onchange = syncFilters;
  if (state.browseTab === 'chefs') {
    document.getElementById('fCuisine').oninput = syncFilters;
    document.getElementById('fMaxPrice').oninput = syncFilters;
    document.getElementById('fMinRating').onchange = syncFilters;
  }

  var hubAnchor = document.getElementById('mcHubBannerSlot');
  if (!hubAnchor) {
    hubAnchor = document.createElement('div');
    hubAnchor.id = 'mcHubBannerSlot';
    app.insertBefore(hubAnchor, app.firstChild);
  }
  hubAnchor.innerHTML = renderHubtelBannerHtml();

  var serveAnchor = document.getElementById('mcServeSlot');
  if (!serveAnchor) {
    serveAnchor = document.createElement('div');
    serveAnchor.id = 'mcServeSlot';
    app.appendChild(serveAnchor);
  }
  serveAnchor.innerHTML = renderServeCardHtml();

  var serveBtn = document.getElementById('btnServeOnboard');
  if (serveBtn) {
    serveBtn.onclick = function () {
      if (!state.user) return navigate('auth');
      navigate('account');
    };
  }

  var tiles = app.querySelectorAll('[data-hub-tile]');
  for (var t = 0; t < tiles.length; t++) {
    tiles[t].onclick = function () {
      var mode = this.getAttribute('data-hub-tile');
      if (mode === 'jollof') {
        state.browseTab = 'chefs';
        state.filters.cuisine = 'Jollof';
        renderBrowse();
      } else if (mode === 'catering') {
        state.browseTab = 'chefs';
        state.filters.cuisine = 'Catering';
        renderBrowse();
      } else if (mode === 'top') {
        state.browseTab = 'chefs';
        state.filters.minRating = '4.5';
        renderBrowse();
      } else if (mode === 'restaurants') {
        state.browseTab = 'restaurants';
        renderBrowse();
      } else if (mode === 'favorites') {
        showToast('Saved chefs: ' + (state.favorites.chefs ? state.favorites.chefs.length : 0) + ' • Saved restaurants: ' + (state.favorites.restaurants ? state.favorites.restaurants.length : 0));
      }
    };
  }

  try {
    await loadBrowseData();
  } catch (_loadErr) {
    var br = document.getElementById('browseResults');
    if (br) br.innerHTML = '<div class="card muted">Unable to load listings right now. Pull to refresh or try again.</div>';
  }
}

function renderBrowseListOnly() {
  const container = document.getElementById('browseResults');
  if (!container) return;

  if (state.browseTab === 'chefs') {
    if (!state.chefs.length) {
      container.innerHTML = `<div class="card"><p class="muted">No chefs match your filters yet. Try clearing a filter or switching countries.</p></div>`;
      return;
    }
    container.innerHTML = state.chefs
      .map((c) => {
        const initials = (c.name || 'C').slice(0, 2).toUpperCase();
        const avgNum = Number(c.averageRating || 0);
        const filledCount = c.reviewCount > 0 ? Math.max(1, Math.min(5, Math.round(avgNum))) : 0;
        const starsHtml =
          c.reviewCount > 0
            ? `<span class="mc-star-rating" aria-label="${avgNum} out of 5 stars">${'⭐️'.repeat(filledCount)}${'<span class="mc-star-empty">⭐️</span>'.repeat(5 - filledCount)}</span> <span class="muted">(${c.reviewCount})</span>`
            : `<span class="mc-star-rating" aria-label="0 out of 5 stars">${'<span class="mc-star-empty">⭐️</span>'.repeat(5)}</span> <span class="muted">(New)</span>`;
        const distText = c.distanceKm !== null ? ` • ${c.distanceKm} km away` : '';
        const priceText =
          c.priceMin || c.priceMax ? `${c.priceMin || 0} – ${c.priceMax || c.priceMin}` : 'Quote on request';

        return `
          <article class="listing-card" data-open-chef="${esc(c.userId)}" data-country="${esc(c.country || 'Ghana')}">
            <div class="avatar-wrap">
              ${
                c.profilePic
                  ? `<img class="avatar-img" src="${esc(c.profilePic)}" alt="${esc(c.name)}" />`
                  : `<div class="avatar-fallback">${esc(initials)}</div>`
              }
              ${c.online ? `<span class="online-dot" title="Online now"></span>` : ''}
            </div>
            <div class="listing-body">
              <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                <div class="name-line">
                  <span class="name-text">${esc(c.name)}</span>
                  ${renderCheckmarks(c)}
                </div>
                <span class="status-tag ${c.available ? 'status-available' : 'status-busy'}">
                  ${c.available ? 'Available' : 'Busy'}
                </span>
              </div>
              <div class="mc-rating-row" style="margin-top:3px;">
                ${starsHtml}
                <span class="muted">• ${esc(c.location || c.country)}${distText}</span>
              </div>
              <div class="muted" style="margin-top:2px;">Rate: ${esc(priceText)} • ${c.experienceYears || 0} yrs exp</div>
              <div class="tag-row">
                ${(c.cuisines || [])
                  .slice(0, 4)
                  .map((cu) => `<span class="cuisine-tag">${esc(cu)}</span>`)
                  .join('')}
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    container.querySelectorAll('[data-open-chef]').forEach((el) => {
      el.onclick = () => navigate('chef_detail', { chefId: el.getAttribute('data-open-chef') });
    });
  } else {
    if (!state.restaurants.length) {
      container.innerHTML = `<div class="card"><p class="muted">No restaurants listed for these filters yet.</p></div>`;
      return;
    }
    container.innerHTML = state.restaurants
      .map((r) => {
        const initials = (r.name || 'R').slice(0, 2).toUpperCase();
        const distText = r.distanceKm !== null ? ` • ${r.distanceKm} km away` : '';
        return `
          <article class="listing-card" data-open-rest="${esc(r.userId)}" data-country="${esc(r.country || 'Ghana')}">
            <div class="avatar-wrap">
              ${
                r.profilePic
                  ? `<img class="avatar-img" src="${esc(r.profilePic)}" alt="${esc(r.name)}" />`
                  : `<div class="avatar-fallback">${esc(initials)}</div>`
              }
              ${r.online ? `<span class="online-dot" title="Online now"></span>` : ''}
            </div>
            <div class="listing-body">
              <div class="name-line">
                <span class="name-text">${esc(r.name)}</span> ${renderCheckmarks(r)}
                <span class="mc-restaurant-open-pill ${r.isOpen === false ? 'closed' : 'open'}">${r.isOpen === false ? 'CLOSED' : 'OPEN'}</span>
              </div>
              <div class="muted" style="margin-top:3px;">
                ${esc(r.location || r.country)}${distText}
              </div>
              <div class="muted" style="margin-top:2px;">
                ${r.deliveryHours ? `Hours: ${esc(r.deliveryHours)}` : 'Contact for delivery hours'}
              </div>
              <div class="tag-row">
                ${(r.workingDays || []).map((d) => `<span class="cuisine-tag">${esc(d)}</span>`).join('')}
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    container.querySelectorAll('[data-open-rest]').forEach((el) => {
      el.onclick = () =>
        navigate('restaurant_detail', { restaurantId: el.getAttribute('data-open-rest') });
    });
  }
}

function renderProfileAvatar(name, profilePic, size = 40, extraClass = '') {
  const safeName = String(name || 'Member').trim();
  const initial = esc((safeName[0] || 'M').toUpperCase());
  const px = Number(size) || 40;
  if (profilePic) {
    return `<img src="${esc(profilePic)}" alt="${esc(safeName)}" class="mc-avatar ${extraClass}" style="width:${px}px;height:${px}px;" />`;
  }
  return `<span class="mc-avatar mc-avatar-fallback ${extraClass}" style="width:${px}px;height:${px}px;font-size:${Math.round(px * 0.42)}px;" aria-hidden="true">${initial}</span>`;
}

async function renderChefDetail(chefId) {
  const res = await api('get_chef_detail', { chefId });
  const c = res.chef;
  const reviews = res.reviews || [];
  const initials = (c.name || 'C').slice(0, 2).toUpperCase();
  const filledProfileStars = c.reviewCount > 0 ? Math.max(1, Math.min(5, Math.round(Number(c.averageRating || 0)))) : 0;
  const ratingDisplay =
    c.reviewCount > 0
      ? `<span class="mc-star-rating">${'⭐️'.repeat(filledProfileStars)}${'<span class="mc-star-empty">⭐️</span>'.repeat(5 - filledProfileStars)}</span> <strong>${esc(c.averageRating)}</strong> (${c.reviewCount} reviews)`
      : `<span class="mc-star-rating">${'<span class="mc-star-empty">⭐️</span>'.repeat(5)}</span> No reviews yet`;

  const app = document.getElementById('app');
  const chefCoverStyle = c.coverPic ? `style="background-image:url('${esc(c.coverPic)}')"` : '';
  app.innerHTML = `
    <div class="profile-hero ${c.coverPic ? 'has-cover' : ''}" data-mc-entity-type="chef" data-mc-entity-id="${esc(c.userId)}" ${chefCoverStyle}>
      <div class="hero-top-actions">
        <button type="button" class="hero-back-btn" id="btnBackBrowse">&larr; Back</button>
        <span class="status-tag ${c.available ? 'status-available' : 'status-busy'}">
          ${c.available ? 'Available' : 'Busy'}
        </span>
      </div>

      <div class="hero-avatar-wrap">
        ${
          c.profilePic
            ? `<img class="hero-avatar" data-lightbox="${esc(c.profilePic)}" src="${esc(c.profilePic)}" alt="${esc(c.name)}" />`
            : `<div class="hero-avatar-fallback">${esc(initials)}</div>`
        }
        ${c.online ? `<span class="hero-online-dot" title="Online now"></span>` : ''}
      </div>

      <h1 class="hero-name">
        <span>${esc(c.name)}</span>
        ${renderCheckmarks(c)}
      </h1>
      <p class="hero-sub">${ratingDisplay} • ${esc(c.country)}</p>
    </div>

    <div class="trust-notice">
      Confirm details before paying. Pay on or after the day of service.
    </div>

    <div class="detail-rows">
      <div class="detail-row">
        <div class="detail-icon">📍</div>
        <div class="detail-content">
          <div class="detail-label">Location</div>
          <div class="detail-value">${esc(c.location || c.country)}</div>
        </div>
      </div>

      <div class="detail-row">
        <div class="detail-icon">🍲</div>
        <div class="detail-content">
          <div class="detail-label">Cuisines</div>
          <div class="detail-value">${(c.cuisines || []).length ? esc(c.cuisines.join(', ')) : 'Not specified'}</div>
        </div>
      </div>

      <div class="detail-row">
        <div class="detail-icon">💰</div>
        <div class="detail-content">
          <div class="detail-label">Price Range &amp; Experience</div>
          <div class="detail-value">${c.priceMin || 0} – ${c.priceMax || 0} • ${c.experienceYears || 0} years experience</div>
        </div>
      </div>

      ${
        c.gender
          ? `<div class="detail-row">
              <div class="detail-icon">👤</div>
              <div class="detail-content">
                <div class="detail-label">Gender</div>
                <div class="detail-value">${esc(c.gender)}</div>
              </div>
            </div>`
          : ''
      }

      ${
        c.policies
          ? `<div class="detail-row">
              <div class="detail-icon">📋</div>
              <div class="detail-content">
                <div class="detail-label">Chef Policies</div>
                <div class="detail-value">${esc(c.policies)}</div>
              </div>
            </div>`
          : ''
      }

      ${
        c.hygieneCertPic
          ? `<div class="detail-row">
              <div class="detail-icon">🛡️</div>
              <div class="detail-content">
                <div class="detail-label">Food-Safety / Hygiene Certificate ${c.hygieneVerified ? '(Verified)' : '(Uploaded)'}</div>
                <div class="detail-value" style="margin-top:6px;">
                  <img class="photo-thumb" style="max-width:160px;" data-lightbox="${esc(c.hygieneCertPic)}" src="${esc(c.hygieneCertPic)}" alt="Hygiene Certificate" />
                </div>
              </div>
            </div>`
          : ''
      }

      ${
        (c.foodPhotos || []).length
          ? `<div class="detail-row">
              <div class="detail-icon">📸</div>
              <div class="detail-content">
                <div class="detail-label">Signature Dishes &amp; Work</div>
                <div class="photo-grid">
                  ${c.foodPhotos
                    .map(
                      (p) =>
                        `<img class="photo-thumb" data-lightbox="${esc(p)}" src="${esc(p)}" alt="Chef dish" />`
                    )
                    .join('')}
                </div>
              </div>
            </div>`
          : ''
      }

      ${
        c.whatsapp
          ? `<div class="detail-row">
              <div class="detail-icon">💬</div>
              <div class="detail-content">
                <div class="detail-label">Direct WhatsApp (Unlocked via Accepted Booking)</div>
                <div class="detail-value">
                  <a class="btn btn-sm btn-success" href="https://wa.me/${sanitizePhoneDigits(c.whatsapp)}" target="_blank" rel="noopener">
                    Chat on WhatsApp (${esc(c.whatsapp)})
                  </a>
                </div>
              </div>
            </div>`
          : ''
      }
    </div>

    ${
      !state.user || state.user.id !== c.userId
        ? `
      <div class="card">
        <h3 class="section-title">Request a Booking</h3>
        ${
          !c.available
            ? `<p class="muted">This chef is currently busy with another booking and cannot accept new requests right now.</p>`
            : !state.user
            ? `<button type="button" class="btn btn-primary" id="btnSignInToBook">Sign In to Book This Chef</button>`
            : `
              <form id="bookingForm">
                <div class="row-2">
                  <div class="form-group">
                    <label class="form-label">Event Date</label>
                    <input class="input" type="date" id="bkDate" required />
                  </div>
                  <div class="form-group">
                    <label class="form-label">Time Slot</label>
                    <select class="select" id="bkSlot">
                      <option value="Morning (9:00 AM - 12:00 PM)">Morning (9:00 AM - 12:00 PM)</option>
                      <option value="Afternoon (12:30 PM - 4:00 PM)">Afternoon (12:30 PM - 4:00 PM)</option>
                      <option value="Evening (5:00 PM - 9:00 PM)" selected>Evening (5:00 PM - 9:00 PM)</option>
                    </select>
                  </div>
                </div>
                <div class="form-group">
                  <label class="form-label">Number of Guests</label>
                  <input class="input" type="number" id="bkGuests" min="1" value="2" required />
                </div>
                <div class="form-group">
                  <label class="form-label">Menu Ideas / Event Notes</label>
                  <textarea class="textarea" id="bkNotes" placeholder="Tell the chef what dishes or occasion you have in mind..."></textarea>
                </div>
                <button type="submit" class="btn btn-primary">Send Booking Request</button>
              </form>
            `
        }
      </div>
    `
        : ''
    }

    <div class="card">
      <h3 class="section-title">Client Reviews (${reviews.length})</h3>
      ${
        !reviews.length
          ? `<p class="muted">No reviews yet.</p>`
          : reviews
              .map(
                (r) => `
              <div class="mc-review-item">
                <div class="mc-reviewer-row">
                  ${renderProfileAvatar(r.clientName, r.clientProfilePic, 40)}
                  <div style="min-width:0; flex:1;">
                    <div class="mc-reviewer-name">${esc(r.clientName || 'Client')}</div>
                    <div class="mc-star-rating" style="margin-top:2px;">${'⭐️'.repeat(r.rating)}${'<span class="mc-star-empty">⭐️</span>'.repeat(5 - r.rating)}</div>
                  </div>
                </div>
                <div class="mc-review-body">${esc(r.comment)}</div>
              </div>
            `
              )
              .join('')
      }
    </div>

    ${
      state.user && state.user.id !== c.userId
        ? `
      <div class="card">
        <details>
          <summary style="cursor:pointer; font-weight:600; color:var(--ink-muted);">Report this profile</summary>
          <form id="reportForm" style="margin-top:10px;">
            <div class="form-group">
              <label class="form-label">What happened?</label>
              <textarea class="textarea" id="repReason" placeholder="Describe the issue..." required></textarea>
            </div>
            <button type="submit" class="btn btn-sm btn-danger">Submit Report</button>
          </form>
        </details>
      </div>
    `
        : ''
    }
  `;

  document.getElementById('btnBackBrowse').onclick = () => navigate('browse');
  const signInBtn = document.getElementById('btnSignInToBook');
  if (signInBtn) signInBtn.onclick = () => navigate('auth');

  const bookingForm = document.getElementById('bookingForm');
  if (bookingForm) {
    bookingForm.onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api('create_booking', {
          chefId: c.userId,
          eventDate: document.getElementById('bkDate').value,
          timeSlot: document.getElementById('bkSlot') ? document.getElementById('bkSlot').value : '',
          guests: document.getElementById('bkGuests').value,
          notes: document.getElementById('bkNotes').value
        });
        showToast('Booking request sent!');
        navigate('bookings');
      } catch (err) {
        showToast(err.message);
      }
    };
  }

  const reportForm = document.getElementById('reportForm');
  if (reportForm) {
    reportForm.onsubmit = async (e) => {
      e.preventDefault();
      try {
        const out = await api('report_chef', {
          chefId: c.userId,
          reason: document.getElementById('repReason').value
        });
        document.getElementById('repReason').value = '';
        showToast(out.message);
      } catch (err) {
        showToast(err.message);
      }
    };
  }
}

async function renderRestaurantDetail(restaurantId) {
  const res = await api('get_restaurant_detail', { restaurantId });
  const r = res.restaurant;
  const initials = (r.name || 'R').slice(0, 2).toUpperCase();
  const phoneDigits = sanitizePhoneDigits(r.phone);

  const app = document.getElementById('app');
  const restCoverStyle = r.coverPic ? `style="background-image:url('${esc(r.coverPic)}')"` : '';
  app.innerHTML = `
    <div class="profile-hero ${r.coverPic ? 'has-cover' : ''}" data-mc-entity-type="restaurant" data-mc-entity-id="${esc(r.userId)}" ${restCoverStyle}>
      <div class="hero-top-actions">
        <button type="button" class="hero-back-btn" id="btnBackRest">&larr; Back</button>
        <span class="muted" style="color:var(--hero-muted);">Restaurant</span>
      </div>

      <div class="hero-avatar-wrap">
        ${
          r.profilePic
            ? `<img class="hero-avatar" data-lightbox="${esc(r.profilePic)}" src="${esc(r.profilePic)}" alt="${esc(r.name)}" />`
            : `<div class="hero-avatar-fallback">${esc(initials)}</div>`
        }
        ${r.online ? `<span class="hero-online-dot" title="Online now"></span>` : ''}
      </div>

      <h1 class="hero-name">${esc(r.name)} ${renderCheckmarks(r)}</h1>
      <p class="hero-sub">${r.isOpen === false ? '<strong style="color:#b91c1c">CLOSED</strong> · ' : '<strong style="color:#15803d">OPEN</strong> · '}${esc(r.country)} · ${Number(r.reviewCount||0)>0?`⭐ ${esc(r.averageRating)} (${Number(r.reviewCount)} reviews)`:`No reviews yet`}</p>
    </div>

    ${
      r.phone
        ? `<div style="display:flex; gap:10px; flex-wrap:wrap; margin-bottom:18px;">
            <a class="btn btn-primary" style="flex:1; min-width:0;" href="tel:${esc(r.phone)}">📞 Call ${esc(r.phone)}</a>
            <a class="btn btn-success" style="flex:1; min-width:0;" href="https://wa.me/${phoneDigits}" target="_blank" rel="noopener">💬 WhatsApp Order</a>
          </div>`
        : ''
    }

    <div class="detail-rows">
      <div class="detail-row">
        <div class="detail-icon">📍</div>
        <div class="detail-content">
          <div class="detail-label">Location</div>
          <div class="detail-value">${esc(r.location || r.country)}</div>
        </div>
      </div>

      <div class="detail-row">
        <div class="detail-icon">🕒</div>
        <div class="detail-content">
          <div class="detail-label">Delivery Hours</div>
          <div class="detail-value">${esc(r.deliveryHours || 'Not listed')}</div>
        </div>
      </div>

      <div class="detail-row">
        <div class="detail-icon">📅</div>
        <div class="detail-content">
          <div class="detail-label">Working Days</div>
          <div class="detail-value">${(r.workingDays || []).length ? esc(r.workingDays.join(', ')) : 'Not listed'}</div>
        </div>
      </div>

      <div class="detail-row">
        <div class="detail-icon">🍽️</div>
        <div class="detail-content">
          <div class="detail-label">About &amp; Menu Highlights</div>
          <div class="detail-value">${esc(r.description || 'No description provided.')}</div>
        </div>
      </div>

      ${
        (r.photos || []).length
          ? `<div class="detail-row">
              <div class="detail-icon">📸</div>
              <div class="detail-content">
                <div class="detail-label">Photos</div>
                <div class="photo-grid">
                  ${r.photos
                    .map(
                      (p) =>
                        `<img class="photo-thumb" data-lightbox="${esc(p)}" src="${esc(p)}" alt="Restaurant photo" />`
                    )
                    .join('')}
                </div>
              </div>
            </div>`
          : ''
      }
    </div>
    <section class="card" style="margin-top:16px;">
      <h3 class="section-title">Customer Reviews (${(res.reviews||[]).length})</h3>
      ${(res.reviews||[]).length ? (res.reviews||[]).map(review=>`<article class="mc-review-item"><div class="mc-reviewer-row"><div><div class="mc-reviewer-name">${esc(review.clientName||'Customer')}</div><div class="mc-star-rating">${'⭐'.repeat(Number(review.rating||0))}${'<span class="mc-star-empty">⭐</span>'.repeat(5-Number(review.rating||0))}</div></div><small class="muted">${review.createdAt?new Date(review.createdAt).toLocaleDateString():''}</small></div><div class="mc-review-body">${esc(review.comment||'')}</div></article>`).join('') : '<p class="muted">No customer reviews yet. Completed-order reviews will appear here.</p>'}
    </section>
  `;

  document.getElementById('btnBackRest').onclick = () => navigate('browse');
}

async function renderBookings() {
  const res = await api('get_my_bookings');
  state.bookings = res.bookings || [];

  const app = document.getElementById('app');
  if (!state.bookings.length) {
    app.innerHTML = `
      <div class="card">
        <h2 class="section-title">Your Bookings</h2>
        <p class="muted">You have no bookings yet. Browse private chefs to send a booking request.</p>
        <button type="button" class="btn btn-primary" id="btnGoBrowse">Browse Chefs</button>
      </div>
    `;
    document.getElementById('btnGoBrowse').onclick = () => navigate('browse');
    return;
  }

  app.innerHTML = `
    <h2 class="section-title">Your Bookings</h2>
    <div class="trust-notice">Confirm details before paying. Pay on or after the day of service.</div>
    ${state.bookings
      .map((b) => {
        const isChef = b.viewerRole === 'chef';
        const waDigits = sanitizePhoneDigits(b.chefWhatsapp);
        const clientPlace = [b.clientLocation, b.clientCountry].filter(Boolean).join(', ');

        return `
          <div class="card">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
              <span class="muted" style="font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:0.04em;">
                ${isChef ? 'Incoming Client Request' : 'Chef Booking'}
              </span>
              <span class="status-tag ${b.status === 'accepted' || b.status === 'completed' ? 'status-available' : 'status-busy'}">
                ${esc(b.status.toUpperCase())}
              </span>
            </div>

            ${
              isChef
                ? `
              <div class="mc-peer-card">
                ${renderProfileAvatar(b.clientName, b.clientProfilePic, 48)}
                <div class="mc-peer-meta">
                  <div class="mc-peer-name">${esc(b.clientName || 'Client')}</div>
                  <div class="muted" style="font-size:13px;">${esc(clientPlace || 'Client Profile')}</div>
                  ${
                    b.clientDietary
                      ? `<div style="margin-top:3px; color:var(--accent); font-weight:600; font-size:12.5px;">Dietary / Allergies: ${esc(b.clientDietary)}</div>`
                      : ''
                  }
                </div>
                <button type="button" class="btn btn-sm btn-ghost" data-view-client-bk="${esc(b.id)}">View Profile</button>
              </div>
            `
                : `
              <div class="mc-peer-card">
                ${renderProfileAvatar(b.chefName, b.chefProfilePic, 46)}
                <div class="mc-peer-meta">
                  <div class="mc-peer-name">Chef ${esc(b.chefName)}</div>
                  <div class="muted" style="font-size:13px;">Private Chef</div>
                </div>
              </div>
            `
            }

            <div class="muted" style="margin-top:8px;">
              Date: ${esc(b.eventDate)}${b.timeSlot ? ` • Slot: ${esc(b.timeSlot)}` : ''} • Guests: ${b.guests}
            </div>
            ${b.notes ? `<div style="margin-top:6px;">Notes: ${esc(b.notes)}</div>` : ''}

            ${
              ['accepted', 'preparing', 'on_the_way', 'ready', 'completed'].includes(b.status)
                ? `
              <div class="mc-tracking-box">
                <div class="mc-tracking-title">Order &amp; Service Tracking: ${esc((b.trackingStage || b.status).replace(/_/g, ' ').toUpperCase())}</div>
                <div class="mc-tracking-steps">
                  ${['accepted', 'preparing', 'on_the_way', 'ready', 'completed']
                    .map((stKey, idx) => {
                      const order = ['pending', 'accepted', 'preparing', 'on_the_way', 'ready', 'completed'];
                      const curIdx = order.indexOf(b.status);
                      const stepIdx = order.indexOf(stKey);
                      const done = curIdx >= stepIdx && curIdx > 0;
                      const labels = {
                        accepted: 'Accepted',
                        preparing: 'Preparing',
                        on_the_way: 'On the Way',
                        ready: 'Ready',
                        completed: 'Completed'
                      };
                      return `<span class="mc-step-pill ${done ? 'is-done' : ''}">${idx + 1}. ${labels[stKey]}</span>`;
                    })
                    .join('')}
                </div>
                ${
                  b.status === 'completed'
                    ? `<div class="mc-handover-row"><span>✓ ${isChef ? 'Customer confirmed received' : 'You confirmed you received this booking'}</span></div>`
                    : isChef
                      ? `<div class="mc-handover-row"><span>Waiting for the customer to tap <strong>Received</strong> when the service/delivery is done.</span></div>`
                      : ''
                }
              </div>
            `
                : ''
            }

            ${
              !isChef && b.chefWhatsapp
                ? `<div style="margin-top:10px;">
                    <a class="btn btn-sm btn-success" href="https://wa.me/${waDigits}" target="_blank" rel="noopener">
                      💬 Chef WhatsApp: ${esc(b.chefWhatsapp)}
                    </a>
                  </div>`
                : ''
            }

            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:12px;">
              ${
                isChef && b.status === 'pending'
                  ? `
                <button type="button" class="btn btn-sm btn-success" data-bk-act="accepted" data-bk-id="${esc(b.id)}">Accept</button>
                <button type="button" class="btn btn-sm btn-danger" data-bk-act="declined" data-bk-id="${esc(b.id)}">Decline</button>
              `
                  : ''
              }
              ${
                isChef && ['accepted', 'preparing', 'on_the_way', 'ready'].includes(b.status)
                  ? `
                <button type="button" class="btn btn-sm btn-ghost" data-bk-act="preparing" data-bk-id="${esc(b.id)}">Preparing</button>
                <button type="button" class="btn btn-sm btn-ghost" data-bk-act="on_the_way" data-bk-id="${esc(b.id)}">On the Way</button>
                <button type="button" class="btn btn-sm btn-ghost" data-bk-act="ready" data-bk-id="${esc(b.id)}">Ready</button>
              `
                  : ''
              }
              ${
                !isChef && ['accepted', 'preparing', 'on_the_way', 'ready'].includes(b.status)
                  ? `<button type="button" class="btn btn-sm btn-success" data-bk-act="completed" data-bk-id="${esc(b.id)}">✓ Received</button>`
                  : ''
              }
              ${
                ['pending', 'accepted', 'preparing', 'on_the_way', 'ready'].includes(b.status)
                  ? `<button type="button" class="btn btn-sm btn-ghost" data-bk-act="cancelled" data-bk-id="${esc(b.id)}">Cancel</button>`
                  : ''
              }
            </div>

            ${
              ['accepted', 'preparing', 'on_the_way', 'ready', 'completed'].includes(b.status)
                ? `
              <div style="margin-top:14px;">
                <div class="detail-label">Booking Chat</div>
                <div class="chat-box">
                  ${
                    !(b.messages || []).length
                      ? `<div class="muted">No messages yet. Say hello to confirm menu details!</div>`
                      : b.messages
                          .map(
                            (m) => `
                          <div class="chat-bubble ${m.senderId === state.user.id ? 'chat-mine' : 'chat-theirs'}">
                            <div>${esc(m.text)}</div>
                            <div class="chat-meta">${esc(m.senderRole)}</div>
                          </div>
                        `
                          )
                          .join('')
                  }
                </div>
                <form class="chat-compose" data-chat-bk="${esc(b.id)}">
                  <input class="input" type="text" placeholder="Write a message..." required />
                  <button type="submit" class="btn btn-primary">Send</button>
                </form>
              </div>
            `
                : ''
            }

            ${
              !isChef && b.status === 'completed' && !b.reviewed
                ? `
              <form style="margin-top:14px; padding-top:12px; border-top:1px solid var(--border);" data-review-bk="${esc(b.id)}">
                <div class="form-label">Leave a Review for ${esc(b.chefName)}</div>
                <div class="row-2">
                  <select class="select" name="rating">
                    <option value="5">5 ⭐️ — Outstanding</option>
                    <option value="4">4 ⭐️ — Great</option>
                    <option value="3">3 ⭐️ — Good</option>
                    <option value="2">2 ⭐️ — Fair</option>
                    <option value="1">1 ⭐️ — Poor</option>
                  </select>
                  <input class="input" type="text" name="comment" placeholder="How was the food and service?" required />
                </div>
                <button type="submit" class="btn btn-sm btn-primary" style="margin-top:8px;">Post Review</button>
              </form>
            `
                : ''
            }
          </div>
        `;
      })
      .join('')}
  `;

  app.querySelectorAll('[data-view-client-bk]').forEach((btn) => {
    btn.onclick = () => {
      const bkId = btn.getAttribute('data-view-client-bk');
      const bk = state.bookings.find((item) => item.id === bkId);
      if (!bk) return;
      openClientProfileModal(bk);
    };
  });

  app.querySelectorAll('[data-bk-act]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        const bkId = btn.getAttribute('data-bk-id');
        const act = btn.getAttribute('data-bk-act');
        if (act === 'completed' && !confirm('Confirm you have received this booking/delivery?')) return;
        btn.disabled = true;
        await api('update_booking_status', { bookingId: bkId, status: act });
        showToast(act === 'completed' ? 'Thank you! Marked as received.' : 'Booking updated.');
        renderBookings();
      } catch (err) {
        btn.disabled = false;
        showToast(err.message);
      }
    };
  });

  app.querySelectorAll('[data-chat-bk]').forEach((form) => {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const input = form.querySelector('input');
      try {
        await api('send_booking_message', {
          bookingId: form.getAttribute('data-chat-bk'),
          text: input.value
        });
        renderBookings();
      } catch (err) {
        showToast(err.message);
      }
    };
  });

  app.querySelectorAll('[data-review-bk]').forEach((form) => {
    form.onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api('submit_review', {
          bookingId: form.getAttribute('data-review-bk'),
          rating: form.rating.value,
          comment: form.comment.value
        });
        showToast('Thank you for your review!');
        renderBookings();
      } catch (err) {
        showToast(err.message);
      }
    };
  });
}

function openClientProfileModal(bk) {
  const existing = document.getElementById('mcClientProfileModal');
  if (existing) existing.remove();

  const place = [bk.clientLocation, bk.clientCountry].filter(Boolean).join(', ');
  const photos = Array.isArray(bk.clientPhotos) ? bk.clientPhotos.filter(Boolean) : [];

  const overlay = document.createElement('div');
  overlay.id = 'mcClientProfileModal';
  overlay.className = 'lightbox';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Client Profile');
  overlay.innerHTML = `
    <div class="card" style="max-width:440px;width:92%;margin:auto;position:relative;text-align:left;max-height:86vh;overflow-y:auto;">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px;">
        ${renderProfileAvatar(bk.clientName, bk.clientProfilePic, 60)}
        <div style="min-width:0;flex:1;">
          <h3 style="margin:0;word-break:break-word;">${esc(bk.clientName || 'Client')}</h3>
          <p class="muted" style="margin:2px 0 0;font-size:13px;">${esc(place || 'Verified Member')}</p>
        </div>
        <button type="button" id="mcCloseClientModal" class="btn btn-sm btn-ghost" aria-label="Close">✕</button>
      </div>

      <div class="detail-row">
        <div class="detail-icon">📍</div>
        <div class="detail-content">
          <div class="detail-label">Location</div>
          <div class="detail-value">${esc(place || 'Not specified by client')}</div>
        </div>
      </div>

      <div class="detail-row">
        <div class="detail-icon">🥗</div>
        <div class="detail-content">
          <div class="detail-label">Dietary Preferences / Allergies</div>
          <div class="detail-value">${esc(bk.clientDietary || 'None specified')}</div>
        </div>
      </div>

      <div class="detail-row">
        <div class="detail-icon">📅</div>
        <div class="detail-content">
          <div class="detail-label">Booking Request Details</div>
          <div class="detail-value">Date: ${esc(bk.eventDate)} • Guests: ${bk.guests}${bk.notes ? `<br/>Notes: ${esc(bk.notes)}` : ''}</div>
        </div>
      </div>

      ${
        photos.length
          ? `<div class="detail-row">
              <div class="detail-icon">📸</div>
              <div class="detail-content">
                <div class="detail-label">Client Photos</div>
                <div class="photo-grid">
                  ${photos
                    .map(
                      (p) =>
                        `<img class="photo-thumb" data-lightbox="${esc(p)}" src="${esc(p)}" alt="Client photo" />`
                    )
                    .join('')}
                </div>
              </div>
            </div>`
          : ''
      }
    </div>
  `;

  document.body.appendChild(overlay);
  const closeFn = () => overlay.remove();
  document.getElementById('mcCloseClientModal').onclick = closeFn;
  overlay.onclick = (e) => {
    if (e.target === overlay) closeFn();
  };
}

async function renderTestimonials() {
  const res = await api('get_testimonials');
  state.testimonials = res.testimonials || [];

  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="card">
      <h2 class="section-title">What People Are Saying About Monica'sCook</h2>
      <p class="muted">Real experiences from diners, private chefs, and local restaurants using Monica'sCook.</p>

      ${
        state.user
          ? `
        <form id="testimonialForm" style="margin-top:12px;">
          <div class="row-2">
            <div class="form-group">
              <label class="form-label">Your Rating of Monica'sCook</label>
              <select id="tmRating" class="select">
                <option value="5">5 ⭐️ — Love it</option>
                <option value="4">4 ⭐️ — Very helpful</option>
                <option value="3">3 ⭐️ — Good</option>
                <option value="2">2 ⭐️ — Needs work</option>
                <option value="1">1 ⭐️ — Poor</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">Your Experience</label>
              <input id="tmText" class="input" type="text" placeholder="Share a quick review of the platform..." required />
            </div>
          </div>
          <button type="submit" class="btn btn-primary">Post Platform Review</button>
        </form>
      `
          : `<p class="muted" style="margin-top:10px;">Sign in to share your experience with Monica'sCook.</p>`
      }
    </div>

    ${
      !state.testimonials.length
        ? `<div class="card"><p class="muted">No platform reviews yet. Be the first to share one!</p></div>`
        : state.testimonials
            .map(
              (t) => `
            <div class="card">
              <div class="mc-reviewer-row">
                ${renderProfileAvatar(t.name, t.profilePic, 44)}
                <div style="min-width:0; flex:1;">
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                    <strong class="mc-reviewer-name">${esc(t.name)}</strong>
                    <span class="mc-star-rating">${'⭐️'.repeat(t.rating)}${'<span class="mc-star-empty">⭐️</span>'.repeat(5 - t.rating)}</span>
                  </div>
                  ${t.role ? `<span class="mc-role-pill">${esc(t.role)}</span>` : ''}
                </div>
              </div>
              <p class="mc-review-body">${esc(t.text)}</p>
            </div>
          `
            )
            .join('')
    }
  `;

  const form = document.getElementById('testimonialForm');
  if (form) {
    form.onsubmit = async (e) => {
      e.preventDefault();
      try {
        await api('add_testimonial', {
          rating: document.getElementById('tmRating').value,
          text: document.getElementById('tmText').value
        });
        showToast('Review posted!');
        renderTestimonials();
      } catch (err) {
        showToast(err.message);
      }
    };
  }
}

async function renderSupport() {
  const res = await api('get_support_thread');
  state.supportMessages = res.messages || [];

  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="card">
      <h2 class="section-title">Monica'sCook Support</h2>
      <p class="muted">Your Support ID: <strong>${esc(res.supportId)}</strong>. Message our team directly below.</p>

      <div class="chat-box">
        ${
          !state.supportMessages.length
            ? `<div class="muted">How can we help you today? Send a message below.</div>`
            : state.supportMessages
                .map(
                  (m) => `
                <div class="chat-bubble ${m.sender === 'user' ? 'chat-mine' : 'chat-theirs'}">
                  <div>${esc(m.text)}</div>
                  <div class="chat-meta">${m.sender === 'user' ? 'You' : "Monica'sCook Team"}</div>
                </div>
              `
                )
                .join('')
        }
      </div>

      <form id="supportForm" class="chat-compose">
        <input id="supportInput" class="input" type="text" placeholder="Type your message to support..." required />
        <button type="submit" class="btn btn-primary">Send</button>
      </form>
    </div>
  `;

  document.getElementById('supportForm').onsubmit = async (e) => {
    e.preventDefault();
    const input = document.getElementById('supportInput');
    try {
      await api('send_support_message', { text: input.value });
      renderSupport();
    } catch (err) {
      showToast(err.message);
    }
  };
}

async function renderAccount(skipBgRefresh = false) {
  if (!skipBgRefresh) {
    api('get_me')
      .then((me) => {
        state.user = me.user;
        state.profiles = me.profiles;
        localStorage.setItem('mc_cached_user', JSON.stringify(me.user));
        localStorage.setItem('mc_cached_profiles', JSON.stringify(me.profiles));
        updateHeaderUI();
        if (state.view === 'account') renderAccount(true);
      })
      .catch(() => {});
  }
  updateHeaderUI();

  const active = state.user.activeRole;
  const activeProfile = state.profiles[active] || {};
  const initials = (activeProfile.name || state.user.email || 'U').slice(0, 2).toUpperCase();

  const acctCoverStyle = activeProfile.coverPic ? `style="background-image:url('${esc(activeProfile.coverPic)}')"` : '';
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="profile-hero ${activeProfile.coverPic ? 'has-cover' : ''}" ${acctCoverStyle}>
      <div class="hero-top-actions">
        <span class="muted" style="color:var(--hero-muted);">Account</span>
        <button type="button" class="hero-back-btn" id="btnLogout">Log Out</button>
      </div>

      <div class="hero-avatar-wrap">
        ${
          activeProfile.profilePic
            ? `<img class="hero-avatar" data-lightbox="${esc(activeProfile.profilePic)}" src="${esc(activeProfile.profilePic)}" alt="Your photo" />`
            : `<div class="hero-avatar-fallback">${esc(initials)}</div>`
        }
        <span class="hero-online-dot" title="Online"></span>
      </div>

      <h1 class="hero-name">
        <span>${esc(activeProfile.name || state.user.email)}</span>
        ${activeProfile.verified ? renderCheckmarks(activeProfile) : ''}
      </h1>
      <p class="hero-sub">${esc(state.user.email)} • Active role: ${esc(active.toUpperCase())}</p>
      ${state.user.verification?.status === 'pending' ? `<div class="mc-verification-pending">⏳ Verification pending · ${esc(String(state.user.verification.tier||'blue').toUpperCase())} · Your request is being processed. Only you can see this notice.</div>` : ''}
      ${
        active === 'chef'
          ? `<div style="margin-top:8px;">
              <span class="status-tag ${activeProfile.available !== false ? 'status-available' : 'status-busy'}">
                ${activeProfile.available !== false ? 'Available for Bookings' : 'BUSY (Accepted Booking Active)'}
              </span>
            </div>`
          : ''
      }
    </div>

    <div class="detail-rows">
      <div class="detail-row">
        <div class="detail-icon">🆔</div>
        <div class="detail-content">
          <div class="detail-label">Support ID</div>
          <div class="detail-value" style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
            <strong style="font-size:1.1rem; letter-spacing:0.06em;">${esc(state.user.supportId)}</strong>
            <button type="button" class="btn btn-sm btn-ghost" id="btnCopySupportId">Copy ID</button>
          </div>
        </div>
      </div>

      <div class="detail-row">
        <div class="detail-icon">🔄</div>
        <div class="detail-content">
          <div class="detail-label">Switch Role (One Account, Multiple Roles)</div>
          <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:6px;">
            <button type="button" class="btn btn-sm ${active === 'client' ? 'btn-primary' : 'btn-ghost'}" data-switch-role="client">Client (Hire a Chef)</button>
            <button type="button" class="btn btn-sm ${active === 'chef' ? 'btn-primary' : 'btn-ghost'}" data-switch-role="chef">Private Chef</button>
            <button type="button" class="btn btn-sm ${active === 'restaurant' ? 'btn-primary' : 'btn-ghost'}" data-switch-role="restaurant">Restaurant</button>
          </div>
        </div>
      </div>
    </div>

    <div id="roleEditorContainer"></div>

    <div class="card">
      <h3 class="section-title">Update Password</h3>
      <div class="form-group">
        <label class="form-label">Current Password</label>
        <input class="input" id="accCurrPass" type="password" />
      </div>
      <div class="form-group">
        <label class="form-label">New Password (min 6 characters)</label>
        <input class="input" id="accNewPass" type="password" />
      </div>
      <button type="button" class="btn btn-primary" onclick="handleAccountPasswordUpdate()">Update Password</button>
    </div>
  `;

  document.getElementById('btnLogout').onclick = () => {
    localStorage.removeItem('mc_token');
    localStorage.removeItem('mc_cached_user');
    localStorage.removeItem('mc_cached_profiles');
    state.token = '';
    state.user = null;
    updateHeaderUI();
    navigate('browse');
  };

  document.getElementById('btnCopySupportId').onclick = async () => {
    try {
      await navigator.clipboard.writeText(state.user.supportId);
      showToast(`Copied ${state.user.supportId}`);
    } catch (_e) {
      showToast(`Support ID: ${state.user.supportId}`);
    }
  };

  app.querySelectorAll('[data-switch-role]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        const res = await api('switch_role', { role: btn.getAttribute('data-switch-role') });
        state.user = res.user;
        state.profiles = res.profiles;
        showToast(`Switched to ${state.user.activeRole} mode`);
        renderAccount();
      } catch (err) {
        showToast(err.message);
      }
    };
  });

  if (active === 'client') {
    renderClientEditor(state.profiles.client || {});
  } else if (active === 'chef') {
    renderChefEditor(state.profiles.chef || {});
  } else if (active === 'restaurant') {
    renderRestaurantEditor(state.profiles.restaurant || {});
  }
}

function renderClientEditor(p) {
  const container = document.getElementById('roleEditorContainer');
  let clientPicData = p.profilePic || '';
  let clientCoverData = p.coverPic || '';
  let clientPhotosData = [...(p.photos || [])];
  if (!clientPhotosData.length && clientPicData) {
    clientPhotosData = [clientPicData];
  }

  container.innerHTML = `
    <div class="card">
      <h3 class="section-title">Client Profile</h3>
      <form id="clientProfileForm">
        <div class="form-group">
          <label class="form-label">Your Name</label>
          <input class="input" id="clName" type="text" value="${esc(p.name || '')}" required />
        </div>
        <div class="form-group">
          <label class="form-label">Cover Photo (Banner behind your profile picture)</label>
          <div style="display:flex;gap:8px;align-items:center;">
            <input class="input" style="flex:1;min-width:0;" type="file" id="clCoverFile" accept="image/*" />
            <button type="button" class="btn btn-sm btn-ghost" id="btnRemoveClCover">Remove</button>
          </div>
          <div class="cover-preview-box" id="clCoverPreview" ${clientCoverData ? `style="background-image:url('${esc(clientCoverData)}')"` : ''}>
            ${clientCoverData ? '' : 'No cover photo yet'}
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Profile Picture (Tap preview to open &amp; zoom)</label>
          <input class="input" type="file" id="clPicFile" accept="image/*" />
          ${clientPicData ? `<img class="photo-thumb" style="width:72px;height:72px;margin-top:8px;" data-lightbox="${esc(clientPicData)}" src="${esc(clientPicData)}" alt="Client profile picture" />` : ''}
        </div>
        <div class="form-group">
          <label class="form-label">Client Photos — Upload at least 2 photos (up to 5; tap any to open &amp; zoom)</label>
          <input class="input" type="file" id="clPhotosFiles" accept="image/*" multiple />
          <div class="photo-grid" id="clPhotosPreview">
            ${clientPhotosData
              .map(
                (src, idx) => `
              <div>
                <img class="photo-thumb" data-lightbox="${esc(src)}" src="${esc(src)}" alt="Client photo ${idx + 1}" />
                <button type="button" class="btn btn-sm btn-ghost" style="width:100%;margin-top:4px;" data-rm-client-photo="${idx}">Remove</button>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
        <div class="row-2">
          <div class="form-group">
            <label class="form-label">Country</label>
            <select class="select" id="clCountry">${countryOptionsHtml(p.country || 'Ghana')}</select>
          </div>
          <div class="form-group">
            <label class="form-label">Gender (Optional — informational only)</label>
            <input class="input" id="clGender" type="text" placeholder="Optional" value="${esc(p.gender || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label">City / Neighborhood</label>
            <input class="input" id="clLocation" type="text" placeholder="e.g. East Legon, Accra" value="${esc(p.location || '')}" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Dietary Preferences &amp; Allergies (Shared only with a chef you book — never public)</label>
          <textarea class="textarea" id="clDietary" placeholder="e.g. Nut allergy, halal only, low spice...">${esc(p.dietary || '')}</textarea>
        </div>
        <button type="submit" class="btn btn-primary">Save Client Profile</button>
      </form>
    </div>
  `;

  document.getElementById('clCoverFile').onchange = async (e) => {
    if (e.target.files[0]) {
      clientCoverData = await compressImageFile(e.target.files[0], 1100, 0.8);
      const box = document.getElementById('clCoverPreview');
      if (box) {
        box.style.backgroundImage = `url('${clientCoverData}')`;
        box.textContent = '';
      }
      showToast('Cover photo ready — click Save Client Profile.');
    }
  };
  document.getElementById('btnRemoveClCover').onclick = () => {
    clientCoverData = '';
    const box = document.getElementById('clCoverPreview');
    if (box) {
      box.style.backgroundImage = '';
      box.textContent = 'No cover photo yet';
    }
  };

  document.getElementById('clPicFile').onchange = async (e) => {
    if (e.target.files[0]) {
      clientPicData = await compressImageFile(e.target.files[0], 600, 0.8);
      if (!clientPhotosData.length) {
        clientPhotosData = [clientPicData];
      }
      showToast('Profile picture ready — click Save Client Profile.');
    }
  };

  document.getElementById('clPhotosFiles').onchange = async (e) => {
    const files = Array.from(e.target.files || []).slice(0, 5);
    const compressed = [];
    for (var _fi = 0; _fi < files.length; _fi++) { var f = files[_fi];
      compressed.push(await compressImageFile(f, 900, 0.78));
    }
    clientPhotosData = compressed;
    if (!clientPicData && clientPhotosData[0]) {
      clientPicData = clientPhotosData[0];
    }
    showToast(`${compressed.length} client photo(s) ready — click Save Client Profile.`);
  };

  container.querySelectorAll('[data-rm-client-photo]').forEach((btn) => {
    btn.onclick = () => {
      const idx = Number(btn.getAttribute('data-rm-client-photo'));
      clientPhotosData.splice(idx, 1);
      btn.parentElement.remove();
    };
  });

  document.getElementById('clientProfileForm').onsubmit = async (e) => {
    e.preventDefault();
    if (clientPhotosData.length < 2) {
      return showToast('Please upload at least 2 photos for your client profile.');
    }
    try {
      await api('save_client_profile', {
        name: document.getElementById('clName').value,
        profilePic: clientPicData || clientPhotosData[0] || '',
        coverPic: clientCoverData,
        photos: clientPhotosData,
        country: document.getElementById('clCountry').value,
        gender: document.getElementById('clGender').value,
        location: document.getElementById('clLocation').value,
        dietary: document.getElementById('clDietary').value
      });
      showToast('Client profile saved.');
      renderAccount();
    } catch (err) {
      showToast(err.message);
    }
  };
}

function renderChefEditor(p) {
  let profilePicData = p.profilePic || '';
  let chefCoverData = p.coverPic || '';
  let hygieneCertData = p.hygieneCertPic || '';
  let foodPhotosData = [...(p.foodPhotos || [])];
  let latVal = (p.lat !== undefined && p.lat !== null) ? p.lat : '';
  let lngVal = (p.lng !== undefined && p.lng !== null) ? p.lng : '';

  const container = document.getElementById('roleEditorContainer');
  const isChefBusy = p.available === false;
  container.innerHTML = `
    <div class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
        <h3 class="section-title" style="margin:0;">Private Chef Profile</h3>
        <span class="status-tag ${isChefBusy ? 'status-busy' : 'status-available'}">
          ${isChefBusy ? 'Busy (Active Accepted Booking)' : 'Available'}
        </span>
      </div>
      ${
        isChefBusy
          ? `<div class="trust-notice" style="margin-top:0;">Your profile currently shows as <strong>Busy</strong> because you have an accepted booking. Mark it completed or cancelled in Bookings to become Available again.</div>`
          : ''
      }
      <form id="chefProfileForm">
        <div class="form-group">
          <label class="form-label">Cover Photo (Banner behind your profile picture)</label>
          <div style="display:flex;gap:8px;align-items:center;">
            <input class="input" style="flex:1;min-width:0;" type="file" id="chCoverFile" accept="image/*" />
            <button type="button" class="btn btn-sm btn-ghost" id="btnRemoveChCover">Remove</button>
          </div>
          <div class="cover-preview-box" id="chCoverPreview" ${chefCoverData ? `style="background-image:url('${esc(chefCoverData)}')"` : ''}>
            ${chefCoverData ? '' : 'No cover photo yet'}
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">Profile Picture — Upload a real photo of your face (not food)</label>
          <input class="input" type="file" id="chFaceFile" accept="image/*" />
          ${profilePicData ? `<img class="photo-thumb" style="width:72px;height:72px;margin-top:8px;" data-lightbox="${esc(profilePicData)}" src="${esc(profilePicData)}" alt="Face preview" />` : ''}
        </div>

        <div class="row-2">
          <div class="form-group">
            <label class="form-label">Chef / Display Name</label>
            <input class="input" id="chName" type="text" value="${esc(p.name || '')}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Gender (Optional — informational only)</label>
            <input class="input" id="chGender" type="text" placeholder="Optional" value="${esc(p.gender || '')}" />
          </div>
        </div>

        <div class="row-2">
          <div class="form-group">
            <label class="form-label">Country</label>
            <select class="select" id="chCountry">${countryOptionsHtml(p.country || 'Ghana')}</select>
          </div>
          <div class="form-group">
            <label class="form-label">WhatsApp Number (Revealed only after you accept a booking)</label>
            <input class="input" id="chWhatsapp" type="tel" placeholder="+233..." value="${esc(p.whatsapp || '')}" required />
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">Location (Area / City)</label>
          <div style="display:flex; gap:8px;">
            <input class="input" style="flex:1; min-width:0;" id="chLocation" type="text" placeholder="e.g. Osu, Accra" value="${esc(p.location || '')}" required />
            <button type="button" class="btn btn-sm btn-ghost" id="btnPinChefGeo">Pin GPS</button>
          </div>
          <div class="muted" id="chGeoStatus" style="margin-top:4px;">
            ${latVal !== '' && lngVal !== '' ? `GPS pinned (${Number(latVal).toFixed(4)}, ${Number(lngVal).toFixed(4)})` : 'Optional: Pin GPS so nearby diners find you first.'}
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">Cuisines (Comma-separated)</label>
          <input class="input" id="chCuisines" type="text" placeholder="e.g. Ghanaian, Jollof, Continental, Seafood" value="${esc((p.cuisines || []).join(', '))}" />
        </div>

        <div class="row-2">
          <div class="form-group">
            <label class="form-label">Years of Experience</label>
            <input class="input" id="chExp" type="number" min="0" value="${esc((p.experienceYears !== undefined && p.experienceYears !== null ? p.experienceYears : 1))}" />
          </div>
          <div class="form-group">
            <label class="form-label">Price Range (Min – Max)</label>
            <div style="display:flex; gap:8px;">
              <input class="input" style="flex:1; min-width:0;" id="chPriceMin" type="number" min="0" placeholder="Min" value="${esc((p.priceMin !== undefined && p.priceMin !== null ? p.priceMin : ''))}" />
              <input class="input" style="flex:1; min-width:0;" id="chPriceMax" type="number" min="0" placeholder="Max" value="${esc((p.priceMax !== undefined && p.priceMax !== null ? p.priceMax : ''))}" />
            </div>
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">Your Policies (In your own words)</label>
          <textarea class="textarea" id="chPolicies" placeholder="Ingredient shopping, deposit terms, travel radius, cancellation rules...">${esc(p.policies || '')}</textarea>
        </div>

        <div class="form-group">
          <label class="form-label">Food-Safety / Hygiene Certificate Photo (Optional)</label>
          <input class="input" type="file" id="chCertFile" accept="image/*" />
          ${hygieneCertData ? `<img class="photo-thumb" style="width:90px;height:90px;margin-top:8px;" data-lightbox="${esc(hygieneCertData)}" src="${esc(hygieneCertData)}" alt="Certificate" />` : ''}
        </div>

        <div class="form-group">
          <label class="form-label">Photos of Your Food / Work (Up to 3)</label>
          <input class="input" type="file" id="chFoodFiles" accept="image/*" multiple />
          <div class="photo-grid" id="chFoodPreview">
            ${foodPhotosData
              .map(
                (src, idx) => `
              <div>
                <img class="photo-thumb" data-lightbox="${esc(src)}" src="${esc(src)}" alt="Food ${idx + 1}" />
                <button type="button" class="btn btn-sm btn-ghost" style="width:100%;margin-top:4px;" data-rm-food="${idx}">Remove</button>
              </div>
            `
              )
              .join('')}
          </div>
        </div>

        <button type="submit" class="btn btn-primary">Save Chef Profile</button>
      </form>
    </div>
  `;

  document.getElementById('btnPinChefGeo').onclick = () => {
    if (!('geolocation' in navigator)) return showToast('Geolocation not supported.');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        latVal = pos.coords.latitude;
        lngVal = pos.coords.longitude;
        document.getElementById('chGeoStatus').textContent = `GPS pinned (${latVal.toFixed(4)}, ${lngVal.toFixed(4)})`;
        showToast('GPS coordinates pinned.');
      },
      () => showToast('Could not get GPS location.')
    );
  };

  document.getElementById('chCoverFile').onchange = async (e) => {
    if (e.target.files[0]) {
      chefCoverData = await compressImageFile(e.target.files[0], 1100, 0.8);
      const box = document.getElementById('chCoverPreview');
      if (box) {
        box.style.backgroundImage = `url('${chefCoverData}')`;
        box.textContent = '';
      }
      showToast('Cover photo ready — save your chef profile.');
    }
  };
  document.getElementById('btnRemoveChCover').onclick = () => {
    chefCoverData = '';
    const box = document.getElementById('chCoverPreview');
    if (box) {
      box.style.backgroundImage = '';
      box.textContent = 'No cover photo yet';
    }
  };

  document.getElementById('chFaceFile').onchange = async (e) => {
    if (e.target.files[0]) {
      profilePicData = await compressImageFile(e.target.files[0], 600, 0.8);
      showToast('Face photo ready — click Save Chef Profile.');
    }
  };

  document.getElementById('chCertFile').onchange = async (e) => {
    if (e.target.files[0]) {
      hygieneCertData = await compressImageFile(e.target.files[0], 900, 0.8);
      showToast('Certificate image ready — click Save Chef Profile.');
    }
  };

  document.getElementById('chFoodFiles').onchange = async (e) => {
    const files = Array.from(e.target.files || []).slice(0, 3);
    const compressed = [];
    for (var _fi = 0; _fi < files.length; _fi++) { var f = files[_fi];
      compressed.push(await compressImageFile(f, 900, 0.78));
    }
    foodPhotosData = compressed;
    showToast(`${compressed.length} food photo(s) ready — click Save Chef Profile.`);
  };

  container.querySelectorAll('[data-rm-food]').forEach((btn) => {
    btn.onclick = () => {
      const idx = Number(btn.getAttribute('data-rm-food'));
      foodPhotosData.splice(idx, 1);
      btn.parentElement.remove();
    };
  });

  document.getElementById('chefProfileForm').onsubmit = async (e) => {
    e.preventDefault();
    const totalChefPhotos = foodPhotosData.length + (profilePicData ? 1 : 0);
    if (foodPhotosData.length < 2 && totalChefPhotos < 2) {
      return showToast('Please upload at least 2 photos (e.g., food/work photos or profile + food photo).');
    }
    try {
      await api('save_chef_profile', {
        name: document.getElementById('chName').value,
        profilePic: profilePicData,
        coverPic: chefCoverData,
        gender: document.getElementById('chGender').value,
        country: document.getElementById('chCountry').value,
        whatsapp: document.getElementById('chWhatsapp').value,
        location: document.getElementById('chLocation').value,
        lat: latVal,
        lng: lngVal,
        cuisines: document.getElementById('chCuisines').value,
        experienceYears: document.getElementById('chExp').value,
        priceMin: document.getElementById('chPriceMin').value,
        priceMax: document.getElementById('chPriceMax').value,
        policies: document.getElementById('chPolicies').value,
        hygieneCertPic: hygieneCertData,
        foodPhotos: foodPhotosData
      });
      showToast('Chef profile saved!');
      renderAccount();
    } catch (err) {
      showToast(err.message);
    }
  };
}

function renderRestaurantEditor(p) {
  let logoData = p.profilePic || '';
  let restCoverData = p.coverPic || '';
  let photosData = [...(p.photos || [])];
  let latVal = (p.lat !== undefined && p.lat !== null) ? p.lat : '';
  let lngVal = (p.lng !== undefined && p.lng !== null) ? p.lng : '';
  const selectedDays = new Set(p.workingDays || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);

  const container = document.getElementById('roleEditorContainer');
  container.innerHTML = `
    <div class="card">
      <h3 class="section-title">Restaurant Listing</h3>
      <form id="restProfileForm">
        <div class="form-group">
          <label class="form-label">Cover Photo (Banner behind your restaurant logo)</label>
          <div style="display:flex;gap:8px;align-items:center;">
            <input class="input" style="flex:1;min-width:0;" type="file" id="rsCoverFile" accept="image/*" />
            <button type="button" class="btn btn-sm btn-ghost" id="btnRemoveRsCover">Remove</button>
          </div>
          <div class="cover-preview-box" id="rsCoverPreview" ${restCoverData ? `style="background-image:url('${esc(restCoverData)}')"` : ''}>
            ${restCoverData ? '' : 'No cover photo yet'}
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">Restaurant Logo / Storefront Photo</label>
          <input class="input" type="file" id="rsLogoFile" accept="image/*" />
          ${logoData ? `<img class="photo-thumb" style="width:72px;height:72px;margin-top:8px;" data-lightbox="${esc(logoData)}" src="${esc(logoData)}" alt="Logo" />` : ''}
        </div>

        <div class="row-2">
          <div class="form-group">
            <label class="form-label">Restaurant Name</label>
            <input class="input" id="rsName" type="text" value="${esc(p.name || '')}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Country</label>
            <select class="select" id="rsCountry">${countryOptionsHtml(p.country || 'Ghana')}</select>
          </div>
        </div>

        <div class="row-2">
          <div class="form-group">
            <label class="form-label">Public Phone / WhatsApp Number</label>
            <input class="input" id="rsPhone" type="tel" placeholder="+233..." value="${esc(p.phone || '')}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Delivery Hours</label>
            <input class="input" id="rsHours" type="text" placeholder="e.g. 9:00 AM – 10:00 PM" value="${esc(p.deliveryHours || '')}" required />
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">Street / Area Location</label>
          <div style="display:flex; gap:8px;">
            <input class="input" style="flex:1; min-width:0;" id="rsLocation" type="text" placeholder="e.g. Oxford Street, Osu, Accra" value="${esc(p.location || '')}" required />
            <button type="button" class="btn btn-sm btn-ghost" id="btnPinRestGeo">Pin GPS</button>
          </div>
          <div class="muted" id="rsGeoStatus" style="margin-top:4px;">
            ${latVal !== '' && lngVal !== '' ? `GPS pinned (${Number(latVal).toFixed(4)}, ${Number(lngVal).toFixed(4)})` : 'Optional: Pin GPS for distance sorting.'}
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">Working Days</label>
          <div class="checkbox-grid">
            ${DAYS_OF_WEEK.map(
              (day) => `
              <label class="checkbox-pill">
                <input type="checkbox" name="workingDays" value="${day}" ${selectedDays.has(day) ? 'checked' : ''} />
                <span>${day}</span>
              </label>
            `
            ).join('')}
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">Description &amp; Menu Highlights</label>
          <textarea class="textarea" id="rsDescription" placeholder="Tell customers about your dishes, delivery zones, and specialties...">${esc(p.description || '')}</textarea>
        </div>

        <div class="form-group">
          <label class="form-label">Photos of Location / Food (Up to 5)</label>
          <input class="input" type="file" id="rsPhotosFiles" accept="image/*" multiple />
          <div class="photo-grid">
            ${photosData
              .map(
                (src, idx) => `
              <div>
                <img class="photo-thumb" data-lightbox="${esc(src)}" src="${esc(src)}" alt="Restaurant ${idx + 1}" />
                <button type="button" class="btn btn-sm btn-ghost" style="width:100%;margin-top:4px;" data-rm-rest-photo="${idx}">Remove</button>
              </div>
            `
              )
              .join('')}
          </div>
        </div>

        <button type="submit" class="btn btn-primary">Save Restaurant Listing</button>
      </form>
    </div>
  `;

  document.getElementById('btnPinRestGeo').onclick = () => {
    if (!('geolocation' in navigator)) return showToast('Geolocation not supported.');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        latVal = pos.coords.latitude;
        lngVal = pos.coords.longitude;
        document.getElementById('rsGeoStatus').textContent = `GPS pinned (${latVal.toFixed(4)}, ${lngVal.toFixed(4)})`;
        showToast('GPS coordinates pinned.');
      },
      () => showToast('Could not get GPS location.')
    );
  };

  document.getElementById('rsCoverFile').onchange = async (e) => {
    if (e.target.files[0]) {
      restCoverData = await compressImageFile(e.target.files[0], 1100, 0.8);
      const box = document.getElementById('rsCoverPreview');
      if (box) {
        box.style.backgroundImage = `url('${restCoverData}')`;
        box.textContent = '';
      }
      showToast('Cover photo ready — save your restaurant listing.');
    }
  };
  document.getElementById('btnRemoveRsCover').onclick = () => {
    restCoverData = '';
    const box = document.getElementById('rsCoverPreview');
    if (box) {
      box.style.backgroundImage = '';
      box.textContent = 'No cover photo yet';
    }
  };

  document.getElementById('rsLogoFile').onchange = async (e) => {
    if (e.target.files[0]) {
      logoData = await compressImageFile(e.target.files[0], 600, 0.8);
      showToast('Logo ready — click Save Restaurant Listing.');
    }
  };

  document.getElementById('rsPhotosFiles').onchange = async (e) => {
    const files = Array.from(e.target.files || []).slice(0, 5);
    const compressed = [];
    for (var _fi = 0; _fi < files.length; _fi++) { var f = files[_fi];
      compressed.push(await compressImageFile(f, 900, 0.78));
    }
    photosData = compressed;
    showToast(`${compressed.length} photo(s) ready — click Save Restaurant Listing.`);
  };

  container.querySelectorAll('[data-rm-rest-photo]').forEach((btn) => {
    btn.onclick = () => {
      const idx = Number(btn.getAttribute('data-rm-rest-photo'));
      photosData.splice(idx, 1);
      btn.parentElement.remove();
    };
  });

  document.getElementById('restProfileForm').onsubmit = async (e) => {
    e.preventDefault();
    if (photosData.length < 2) {
      return showToast('Please upload at least 2 photos for your restaurant listing.');
    }
    const checkedDays = Array.from(
      container.querySelectorAll('input[name="workingDays"]:checked')
    ).map((cb) => cb.value);

    try {
      await api('save_restaurant_profile', {
        name: document.getElementById('rsName').value,
        profilePic: logoData,
        coverPic: restCoverData,
        country: document.getElementById('rsCountry').value,
        phone: document.getElementById('rsPhone').value,
        location: document.getElementById('rsLocation').value,
        lat: latVal,
        lng: lngVal,
        deliveryHours: document.getElementById('rsHours').value,
        workingDays: checkedDays,
        description: document.getElementById('rsDescription').value,
        photos: photosData
      });
      showToast('Restaurant listing saved!');
      renderAccount();
    } catch (err) {
      showToast(err.message);
    }
  };
}

function syncAnimatedAuthFace(mode = 'login') {
  const card = document.getElementById('mcFlipCard');
  const signupFace = document.getElementById('mcSignupFace');
  const verifyFace = document.getElementById('mcVerifyFace');
  if (!card || !signupFace || !verifyFace) return;

  card.classList.remove('signup-mode', 'verify-mode');
  if (mode === 'signup') {
    signupFace.classList.remove('hidden');
    verifyFace.classList.add('hidden');
    card.classList.add('signup-mode');
  } else if (mode === 'verify' || mode === 'reset') {
    signupFace.classList.add('hidden');
    verifyFace.classList.remove('hidden');
    card.classList.add('verify-mode');
  } else {
    signupFace.classList.remove('hidden');
    verifyFace.classList.add('hidden');
  }
}

function renderAuth() {
  const app = document.getElementById('app');
  const hasPendingVerify = Boolean(state.pendingVerifyEmail);

  app.innerHTML = `
    <div class="mc-auth-stage">
      <div class="mc-scene">
        <div class="mc-neon-ring"></div>
        <div class="mc-neon-ring-2"></div>

        <div id="mcFlipCard" class="mc-flip-card">
          <!-- FRONT: LOGIN -->
          <div class="mc-card-face mc-card-front">
            <h2 class="mc-auth-title">WELCOME</h2>
            <div class="mc-auth-sub">Login to your Monica'sCook account</div>

            <div class="mc-input-box">
              <input id="loginEmail" type="email" placeholder="Email Address" />
            </div>
            <div class="mc-input-box">
              <input id="loginPassword" type="password" placeholder="Password" />
              <button type="button" class="mc-pass-toggle" onclick="togglePassVis('loginPassword')">👁</button>
            </div>

            <div style="width:100%;display:flex;justify-content:space-between;font-size:12px;margin-bottom:14px;color:var(--card-sub);">
              <label style="display:flex;align-items:center;gap:5px;cursor:pointer;">
                <input type="checkbox" checked /> Remember me
              </label>
              <a class="mc-auth-link" onclick="openForgotBox()">Forgot?</a>
            </div>

            <button type="button" class="mc-neon-btn" onclick="handleLoginSubmit()">LOGIN</button>

            <div style="margin-top:14px;font-size:12px;color:var(--card-sub);">
              Don't have an account? <a class="mc-auth-link" onclick="flipAuthCard(true)">Sign Up</a><br><a class="mc-auth-link" onclick="openGuestSupportModal()">Need help? Contact Customer Support</a>
            </div>
          </div>

          <!-- BACK: SIGN UP -->
          <div id="mcSignupFace" class="mc-card-face mc-card-back">
            <h2 class="mc-auth-title">SIGN UP</h2>
            <div class="mc-auth-sub">Create your Monica'sCook account</div>

            <div class="mc-input-box">
              <select id="regRole">
                <option value="client">Client (Looking for a chef)</option>
                <option value="chef">Private Chef</option>
                <option value="restaurant">Restaurant</option>
              </select>
            </div>
            <div class="mc-input-box">
              <select id="regCountry" aria-label="Country">${countryOptionsHtml('Ghana')}</select>
            </div>
            <div class="mc-input-box">
              <input id="regName" type="text" placeholder="Your Name or Business Name" />
            </div>
            <div class="mc-input-box">
              <input id="regEmail" type="email" placeholder="Email Address" />
            </div>
            <div class="mc-input-box">
              <input id="regPassword" type="password" placeholder="Password (min 6 chars)" />
              <button type="button" class="mc-pass-toggle" onclick="togglePassVis('regPassword')">👁</button>
            </div>

            <button type="button" class="mc-neon-btn" onclick="handleRegisterSubmit()">CREATE ACCOUNT</button><div style="margin-top:10px;font-size:12px"><a class="mc-auth-link" onclick="openGuestSupportModal()">Need help? Contact Customer Support</a></div>

            <div style="margin-top:12px;font-size:12px;color:var(--card-sub);">
              Already have an account? <a class="mc-auth-link" onclick="flipAuthCard(false)">Login</a>
            </div>
          </div>

          <!-- BACK: VERIFY / RESET PASSWORD INSIDE ANIMATED CARD -->
          <div id="mcVerifyFace" class="mc-card-face mc-card-back mc-verify-face ${hasPendingVerify ? '' : 'hidden'}">
            <h2 id="vrTitle" class="mc-auth-title">${hasPendingVerify ? 'VERIFY EMAIL' : 'RESET PASSWORD'}</h2>
            <div id="vrSub" class="mc-auth-sub" style="margin-bottom:10px;text-align:center;">
              ${hasPendingVerify ? 'Enter the 6-digit code sent to your email.' : 'Tap Resend Code, then enter code &amp; new password.'}
            </div>

            <div class="mc-input-box">
              <input id="vrEmail" type="email" placeholder="Email Address" value="${esc(state.pendingVerifyEmail || '')}" />
            </div>
            <div class="mc-input-box">
              <input id="vrCode" type="text" inputmode="numeric" maxlength="6" placeholder="6-Digit Code (123456)" />
            </div>
            <div id="vrNewPassWrap" class="mc-input-box hidden">
              <input id="vrNewPass" type="password" placeholder="New Password (min 6 chars)" />
            </div>

            <button type="button" class="mc-neon-btn" onclick="submitVerifyOrReset()">CONFIRM</button>

            <div style="display:flex;gap:14px;justify-content:center;align-items:center;margin-top:10px;font-size:12px;">
              <a class="mc-auth-link" onclick="resendCodeAction()">Resend Code</a>
              <a class="mc-auth-link" onclick="flipAuthCard(false)">Back to Login</a>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  window._vrMode = 'verify';
  if (hasPendingVerify) {
    syncAnimatedAuthFace('verify');
  }
}

window.flipAuthCard = function (toSignup) {
  syncAnimatedAuthFace(toSignup ? 'signup' : 'login');
};

window.togglePassVis = function (inputId) {
  const inp = document.getElementById(inputId);
  if (inp) inp.type = inp.type === 'password' ? 'text' : 'password';
};

window.openGuestSupportModal = function(){
  document.getElementById('mcGuestSupportModal')?.remove();
  const modal=document.createElement('div');modal.id='mcGuestSupportModal';modal.className='lightbox';modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');
  modal.innerHTML=`<form id="mcGuestSupportForm" class="card" style="width:min(460px,94vw);margin:auto;text-align:left"><h2>Contact Customer Support</h2><p class="muted">Tell us what is going wrong. You do not need to log in.</p><label class="form-label">Your name</label><input class="input" name="name" required maxlength="100"><label class="form-label">Your email</label><input class="input" name="email" type="email" required maxlength="180"><label class="form-label">How can we help?</label><textarea class="input" name="message" rows="4" required minlength="5" maxlength="1500"></textarea><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button type="button" class="btn btn-ghost" id="mcGuestSupportClose">Close</button><button type="submit" class="btn btn-primary">Send Message</button></div><p id="mcGuestSupportResult" class="muted small"></p></form>`;
  document.body.appendChild(modal);modal.querySelector('#mcGuestSupportClose').onclick=()=>modal.remove();
  modal.querySelector('form').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,btn=f.querySelector('[type=submit]'),result=f.querySelector('#mcGuestSupportResult');btn.disabled=true;try{const r=await api('guest_support_message',{name:f.elements.name.value,email:f.elements.email.value,message:f.elements.message.value});result.textContent=`${r.message} Ticket: ${r.ticketId}`;f.reset();}catch(err){result.textContent=err.message;}finally{btn.disabled=false;}};
};

window.handleLoginSubmit = async function () {
  try {
    const res = await api('login', {
      email: document.getElementById('loginEmail').value,
      password: document.getElementById('loginPassword').value
    });
    state.token = res.token;
    state.user = res.user;
    localStorage.setItem('mc_token', res.token);
    updateHeaderUI();
    startRealtimeNotificationPolling();
    setTimeout(refreshMcNotifCount, 300);
    showToast('Welcome back!');
    navigate('browse');
  } catch (err) {
    if (err.status === 403 && /account is locked|suspended/i.test(err.message)) {
      const app=document.getElementById('app');
      app.innerHTML=`<section style="max-width:560px;margin:32px auto;padding:28px;border:2px solid #b91c1c;border-radius:20px;background:#fff7f7;color:#241414;text-align:center"><div style="font-size:48px">🔒</div><h2>Account Locked</h2><p>${esc(err.message)}</p><p><strong>Please contact Customer Support to request a review.</strong></p><button class="mc-neon-btn" onclick="navigate('auth')">Back to Login</button></section>`;
    } else showToast(err.message);
  }
};

window.handleRegisterSubmit = async function () {
  try {
    const res = await api('register', {
      name: document.getElementById('regName').value,
      email: document.getElementById('regEmail').value,
      password: document.getElementById('regPassword').value,
      role: document.getElementById('regRole').value,
      country: document.getElementById('regCountry') ? document.getElementById('regCountry').value : 'Ghana'
    });
    if (res.requiresVerification) {
      state.pendingVerifyEmail = res.email;
      window._vrMode = 'verify';
      document.getElementById('vrTitle').textContent = 'VERIFY EMAIL';
      document.getElementById('vrSub').textContent = 'Enter the 6-digit code sent to your email.';
      document.getElementById('vrNewPassWrap').classList.add('hidden');
      document.getElementById('vrEmail').value = res.email;
      syncAnimatedAuthFace('verify');
      var _mcFlip = document.getElementById('mcFlipCard'); if (_mcFlip) _mcFlip.scrollIntoView({ behavior: 'smooth', block: 'center' });
      showToast('Verification code sent to your email.');
      return;
    }
    state.token = res.token;
    state.user = res.user;
    localStorage.setItem('mc_token', res.token);
    updateHeaderUI();
    startRealtimeNotificationPolling();
    showToast('Account created!');
    navigate('account');
  } catch (err) {
    showToast(err.message);
  }
};

window.openForgotBox = function () {
  window._vrMode = 'reset';
  document.getElementById('vrTitle').textContent = 'RESET PASSWORD';
  document.getElementById('vrSub').textContent = 'Tap Resend Code, then enter code & new password.';
  document.getElementById('vrNewPassWrap').classList.remove('hidden');
  document.getElementById('vrEmail').value = (document.getElementById('loginEmail') && document.getElementById('loginEmail').value ? document.getElementById('loginEmail').value.trim() : '');
  syncAnimatedAuthFace('reset');
  var _mcFlip = document.getElementById('mcFlipCard'); if (_mcFlip) _mcFlip.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

window.resendCodeAction = async function () {
  try {
    const email = document.getElementById('vrEmail').value.trim();
    if (!email) return showToast('Enter your email first.');
    const action = window._vrMode === 'reset' ? 'request_password_reset' : 'resend_verification_code';
    const res = await api(action, { email });
    showToast(res.message || 'Code sent to your email.');
  } catch (err) {
    showToast(err.message);
  }
};

window.submitVerifyOrReset = async function () {
  try {
    const email = document.getElementById('vrEmail').value.trim();
    const code = document.getElementById('vrCode').value.trim();
    if (window._vrMode === 'reset') {
      const newPassword = document.getElementById('vrNewPass').value;
      const res = await api('reset_password', { email, code, newPassword });
      showToast(res.message || 'Password updated. Please log in.');
      syncAnimatedAuthFace('login');
      return;
    }
    const res = await api('verify_email', { email, code });
    state.pendingVerifyEmail = '';
    state.token = res.token;
    state.user = res.user;
    localStorage.setItem('mc_token', res.token);
    updateHeaderUI();
    startRealtimeNotificationPolling();
    showToast('Email verified!');
    navigate('account');
  } catch (err) {
    showToast(err.message);
  }
};

window.handleAccountPasswordUpdate = async function () {
  try {
    const currentPassword = document.getElementById('accCurrPass').value;
    const newPassword = document.getElementById('accNewPass').value;
    const res = await api('update_password', { currentPassword, newPassword });
    document.getElementById('accCurrPass').value = '';
    document.getElementById('accNewPass').value = '';
    showToast(res.message || 'Password updated.');
  } catch (err) {
    showToast(err.message);
  }
};

async function startMonicaApp() {
  if (window.__mcAppStarted) return;
  window.__mcAppStarted = true;

  initTheme();
  document.getElementById('themeToggle').onclick = toggleTheme;

  document.querySelectorAll('[data-nav]').forEach((el) => {
    el.onclick = () => navigate(el.getAttribute('data-nav'));
  });

  document.addEventListener('click', (e) => {
    const target = e.target.closest('[data-lightbox]');
    if (target) {
      openLightbox(target.getAttribute('data-lightbox'));
    }
  });
  document.getElementById('lightboxZoom').onclick = (e) => {
    e.stopPropagation();
    const nextZoom = lightboxZoom === 1 ? 2 : lightboxZoom === 2 ? 3 : 1;
    setLightboxZoom(nextZoom);
  };
  document.getElementById('lightboxImg').onclick = (e) => {
    e.stopPropagation();
    setLightboxZoom(lightboxZoom === 1 ? 2 : 1);
  };
  document.getElementById('lightboxClose').onclick = closeLightbox;
  document.getElementById('lightbox').onclick = (e) => {
    if (e.target.id === 'lightbox' || e.target.id === 'lightboxStage') closeLightbox();
  };


  // Add to Home Screen (PWA Install for Android/Chrome & iOS Safari)
  let deferredInstallPrompt = null;
  const installBtn = document.getElementById('installAppBtn');
  const a2hsModal = document.getElementById('a2hsModal');
  const a2hsBody = document.getElementById('a2hsBody');
  const a2hsNativeBtn = document.getElementById('a2hsNativeBtn');
  const a2hsCloseBtn = document.getElementById('a2hsCloseBtn');

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
  });

  if (installBtn && a2hsModal) {
    installBtn.onclick = () => {
      const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
      if (isStandalone) {
        showToast("Monica'sCook is already installed on your Home Screen!");
        return;
      }
      if (deferredInstallPrompt) {
        a2hsBody.innerHTML = `<p>Tap <strong>Install Now</strong> below to add <strong>Monica'sCook</strong> with its app icon directly to your Home Screen.</p>`;
        a2hsNativeBtn.classList.remove('hidden');
      } else {
        a2hsNativeBtn.classList.add('hidden');
        a2hsBody.innerHTML = `
          <p style="margin-top:0;"><strong>On iPhone (Safari):</strong></p>
          <ol style="padding-left:20px;margin:6px 0 12px;">
            <li>Tap the <strong>Share</strong> button (square with an up arrow) at the bottom of Safari.</li>
            <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
            <li>Tap <strong>Add</strong> in the top-right corner.</li>
          </ol>
          <p style="margin:0;"><strong>On Android (Chrome):</strong></p>
          <ol style="padding-left:20px;margin:6px 0 0;">
            <li>Tap the <strong>⋮ menu</strong> in the top-right corner.</li>
            <li>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
          </ol>
        `;
      }
      a2hsModal.classList.remove('hidden');
    };

    a2hsNativeBtn.onclick = async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      a2hsModal.classList.add('hidden');
    };

    a2hsCloseBtn.onclick = () => a2hsModal.classList.add('hidden');
    a2hsModal.onclick = (e) => {
      if (e.target === a2hsModal) a2hsModal.classList.add('hidden');
    };
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data && event.data.type === 'MC_OPEN_VIEW' && event.data.view) {
        navigate(event.data.view);
      }
    });
  }

  document.addEventListener('pointerdown', unlockNotificationAudio, { once: true });
  updateNotifButtonUI();
  const notifBtn = document.getElementById('notifToggleBtn');
  if (notifBtn) {
    notifBtn.onclick = async () => {
      const currentlyMuted = localStorage.getItem('mc_notif_sound') === 'off';
      if (currentlyMuted || (typeof Notification !== 'undefined' && Notification.permission !== 'granted')) {
        await enableRealtimeNotifications(true);
      } else {
        localStorage.setItem('mc_notif_sound', 'off');
        updateNotifButtonUI();
        showToast('Notification sounds muted. Tap 🔔 again to turn on.');
      }
    };
  }

  if (state.token) {
    if (state.cachedUser) {
      state.user = state.cachedUser;
      if (state.cachedProfiles) state.profiles = state.cachedProfiles;
      updateHeaderUI();
    }
    api('get_me')
      .then((me) => {
        state.user = me.user;
        state.profiles = me.profiles;
        localStorage.setItem('mc_cached_user', JSON.stringify(me.user));
        localStorage.setItem('mc_cached_profiles', JSON.stringify(me.profiles));
        updateHeaderUI();
        if (!mcNotifPollTimer) startRealtimeNotificationPolling();
      })
      .catch((err) => {
        const msg = String((err && err.message) || '').toLowerCase();
        const isAuthRejected =
          (err && (err.status === 401 || err.status === 403)) ||
          msg.includes('authentication required') ||
          msg.includes('invalid token') ||
          msg.includes('session expired') ||
          msg.includes('suspended');
        if (isAuthRejected) {
          localStorage.removeItem('mc_token');
          localStorage.removeItem('mc_cached_user');
          localStorage.removeItem('mc_cached_profiles');
          state.token = '';
          state.user = null;
          updateHeaderUI();
        }
      });
  }

  updateHeaderUI();
  if (state.user) {
    startRealtimeNotificationPolling();
  }
  detectBrowserLocation(true);
  navigate('browse');
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', function () {
    startMonicaApp();
  });
} else {
  startMonicaApp();
}

setTimeout(function () {
  var mainEl = document.getElementById('app');
  if (mainEl && (!mainEl.innerHTML || mainEl.innerHTML.trim() === '')) {
    window.__mcAppStarted = false;
    startMonicaApp();
  }
}, 600);


// --- Real-Time Notification Sound & System Banner Alerts ---
let mcAudioCtx = null;
function unlockNotificationAudio() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!mcAudioCtx) mcAudioCtx = new AudioCtx();
    if (mcAudioCtx.state === 'suspended') {
      mcAudioCtx.resume().catch(() => {});
    }
  } catch (_e) {}
}

function playNotificationChime() {
  if (localStorage.getItem('mc_notif_sound') === 'off') return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!mcAudioCtx) mcAudioCtx = new AudioCtx();
    if (mcAudioCtx.state === 'suspended') {
      mcAudioCtx.resume().catch(() => {});
    }
    const now = mcAudioCtx.currentTime;
    const notes = [880, 1174.66];
    notes.forEach((freq, idx) => {
      const osc = mcAudioCtx.createOscillator();
      const gain = mcAudioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.13);
      gain.gain.setValueAtTime(0.001, now + idx * 0.13);
      gain.gain.exponentialRampToValueAtTime(0.22, now + idx * 0.13 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.13 + 0.34);
      osc.connect(gain);
      gain.connect(mcAudioCtx.destination);
      osc.start(now + idx * 0.13);
      osc.stop(now + idx * 0.13 + 0.36);
    });
  } catch (_e) {}
}

function updateNotifButtonUI() {
  const btn = document.getElementById('notifToggleBtn');
  if (!btn) return;
  const muted = localStorage.getItem('mc_notif_sound') === 'off';
  const granted = typeof Notification !== 'undefined' && Notification.permission === 'granted';
  btn.textContent = muted ? '🔇' : '🔊';
  btn.title = muted
    ? 'Notification sounds muted (tap to turn on)'
    : granted
      ? 'Real-time notification sounds ON'
      : 'Tap to enable notification alerts & sound';
}

async function enableRealtimeNotifications(playTest = true) {
  unlockNotificationAudio();
  localStorage.setItem('mc_notif_sound', 'on');
  if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
    try {
      await Notification.requestPermission();
    } catch (_e) {}
  }
  updateNotifButtonUI();
  if (playTest) {
    playNotificationChime();
    showToast('Real-time notification alerts & sound enabled!');
  }
}

async function triggerSystemNotification(title, body, view = 'bookings') {
  playNotificationChime();
  showToast(`${title}: ${body}`);
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      const reg = await (navigator.serviceWorker && navigator.serviceWorker.getRegistration ? navigator.serviceWorker.getRegistration() : Promise.resolve(null));
      if (reg && reg.showNotification) {
        await reg.showNotification(title, {
          body,
          icon: '/icons/icon-192.png',
          badge: '/icons/icon-192.png',
          tag: 'monicascook-live',
          renotify: true,
          silent: false,
          data: { url: view }
        });
      } else {
        new Notification(title, { body, icon: '/icons/icon-192.png' });
      }
    } catch (_e) {}
  }
}

let mcNotifPollTimer = null;
function startRealtimeNotificationPolling() {
  if (mcNotifPollTimer) clearInterval(mcNotifPollTimer);
  const poll = async () => {
    if (!state.token || !state.user) return;
    refreshMcNotifCount();
    try {
      const res = await api('check_notifications');
      const ev = res.latestEvent;
      if (!ev || !ev.key) return;
      const lastSeenKey = localStorage.getItem(`mc_last_notif_${state.user.id}`);
      if (!lastSeenKey) {
        localStorage.setItem(`mc_last_notif_${state.user.id}`, ev.key);
        return;
      }
      if (lastSeenKey !== ev.key) {
        localStorage.setItem(`mc_last_notif_${state.user.id}`, ev.key);
        await triggerSystemNotification(ev.title, ev.body, ev.view || 'bookings');
        if (state.view === 'bookings') {
          await renderBookings();
        } else if (state.view === 'support' && ev.view === 'support') {
          await renderSupport();
        } else if (state.view === 'browse') {
          await loadBrowseData();
        }
      }
    } catch (_e) {}
  };
  poll();
  mcNotifPollTimer = setInterval(poll, 15000);
}


// --- Messenger Chat & Tappable Real-Photo Profile Inspector (v49) ---
function mcFormatYearJoined(ts) {
  if (!ts) return 'Unknown';
  try {
    var d = new Date(Number(ts));
    if (isNaN(d.getTime())) return 'Unknown';
    return String(d.getFullYear());
  } catch (_e) {
    return 'Unknown';
  }
}

function mcFormatDateTime(ts) {
  if (!ts) return 'Not recorded yet';
  try {
    var d = new Date(Number(ts));
    if (isNaN(d.getTime())) return 'Not recorded yet';
    return d.toLocaleString();
  } catch (_e) {
    return 'Not recorded yet';
  }
}

function mcCollectProfilePhotos(userObj, profilesObj, extraPhotos) {
  var list = [];
  function pushUrl(u) {
    var s = String(u || '').trim();
    if (!s) return;
    if (list.indexOf(s) === -1) list.push(s);
  }
  var p = profilesObj || {};
  if (p.chef) {
    pushUrl(p.chef.profilePic);
    pushUrl(p.chef.hygieneCertPic);
    if (Array.isArray(p.chef.foodPhotos)) {
      for (var i = 0; i < p.chef.foodPhotos.length; i++) pushUrl(p.chef.foodPhotos[i]);
    }
  }
  if (p.client) {
    pushUrl(p.client.profilePic);
    if (Array.isArray(p.client.photos)) {
      for (var j = 0; j < p.client.photos.length; j++) pushUrl(p.client.photos[j]);
    }
  }
  if (p.restaurant) {
    pushUrl(p.restaurant.profilePic);
    pushUrl(p.restaurant.coverPic);
    if (Array.isArray(p.restaurant.photos)) {
      for (var k = 0; k < p.restaurant.photos.length; k++) pushUrl(p.restaurant.photos[k]);
    }
  }
  if (Array.isArray(extraPhotos)) {
    for (var m = 0; m < extraPhotos.length; m++) pushUrl(extraPhotos[m]);
  }
  if (userObj && userObj.profilePic) pushUrl(userObj.profilePic);
  return list;
}

function mcGetPrimaryRealPhoto(userObj, profilesObj, fallbackPic) {
  var p = profilesObj || {};
  var candidates = [
    fallbackPic,
    p.client && p.client.profilePic,
    p.chef && p.chef.profilePic,
    p.restaurant && p.restaurant.profilePic,
    userObj && userObj.profilePic,
    p.client && Array.isArray(p.client.photos) ? p.client.photos[0] : '',
    p.chef && Array.isArray(p.chef.foodPhotos) ? p.chef.foodPhotos[0] : '',
    p.restaurant && Array.isArray(p.restaurant.photos) ? p.restaurant.photos[0] : ''
  ];
  for (var i = 0; i < candidates.length; i++) {
    var val = String(candidates[i] || '').trim();
    if (val) return val;
  }
  return '';
}

window.openChatUserProfileModal = function (profileData) {
  try {
    var existing = document.getElementById('mcChatUserProfileModal');
    if (existing) existing.remove();

    var d = profileData || {};
    var u = d.user || {};
    var profiles = d.profiles || {};
    var name = d.name || (profiles.client && profiles.client.name) || (profiles.chef && profiles.chef.name) || (profiles.restaurant && profiles.restaurant.name) || u.name || (u.email ? String(u.email).split('@')[0] : 'User');
    var realPic = mcGetPrimaryRealPhoto(u, profiles, d.profilePic || '');
    var gallery = mcCollectProfilePhotos(u, profiles, d.photos || []);
    var createdAt = d.createdAt || u.createdAt || (profiles.client && profiles.client.createdAt) || (profiles.chef && profiles.chef.createdAt) || null;
    var lastSeenAt = d.lastSeenAt || d.lastLoginAt || u.lastSeenAt || u.lastLoginAt || null;
    var gender = d.gender || (profiles.client && profiles.client.gender) || (profiles.chef && profiles.chef.gender) || (profiles.restaurant && profiles.restaurant.gender) || u.gender || 'Not specified';
    var rolesArr = Array.isArray(d.roles) && d.roles.length ? d.roles : (Array.isArray(u.roles) && u.roles.length ? u.roles : [d.role || u.activeRole || 'client']);
    var supportId = d.supportId || u.supportId || '';
    var email = d.email || u.email || '';
    var placeParts = [
      d.location || (profiles.client && profiles.client.location) || (profiles.chef && profiles.chef.location) || (profiles.restaurant && profiles.restaurant.location) || '',
      d.country || (profiles.client && profiles.client.country) || (profiles.chef && profiles.chef.country) || (profiles.restaurant && profiles.restaurant.country) || ''
    ].filter(Boolean);
    var locationText = placeParts.join(', ') || 'Not specified';

    var historyItems = [];
    historyItems.push('Joined Year: ' + mcFormatYearJoined(createdAt) + ' (' + mcFormatDateTime(createdAt) + ')');
    historyItems.push('Last Login / Active: ' + mcFormatDateTime(lastSeenAt));
    historyItems.push('Gender: ' + gender);
    historyItems.push('Roles: ' + rolesArr.join(', '));
    if (supportId) historyItems.push('Support ID: ' + supportId);
    if (profiles.chef) historyItems.push('Chef Profile: ' + (profiles.chef.name || name) + (profiles.chef.cuisines && profiles.chef.cuisines.length ? ' • ' + profiles.chef.cuisines.join(', ') : ''));
    if (profiles.client) historyItems.push('Client Profile: ' + (profiles.client.name || name) + (profiles.client.dietary ? ' • Dietary: ' + profiles.client.dietary : ''));
    if (profiles.restaurant) historyItems.push('Restaurant Profile: ' + (profiles.restaurant.name || name) + (profiles.restaurant.deliveryHours ? ' • ' + profiles.restaurant.deliveryHours : ''));
    if (d.extraHistory) historyItems.push(String(d.extraHistory));

    var modal = document.createElement('div');
    modal.id = 'mcChatUserProfileModal';
    modal.className = 'lightbox';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');

    var picHtml = realPic
      ? '<img src="' + esc(realPic) + '" alt="' + esc(name) + '" data-lightbox="' + esc(realPic) + '" class="mc-real-profile-pic" />'
      : '<div class="mc-real-profile-empty">No real profile photo uploaded yet</div>';

    var galleryHtml = '';
    if (gallery.length > 0) {
      var thumbs = '';
      for (var g = 0; g < gallery.length; g++) {
        thumbs += '<img src="' + esc(gallery[g]) + '" alt="' + esc(name) + ' photo ' + (g + 1) + '" data-lightbox="' + esc(gallery[g]) + '" class="mc-profile-gallery-img" />';
      }
      galleryHtml = '<div style="margin-top:12px;"><div class="detail-label">Profile &amp; Uploaded Photos (' + gallery.length + ')</div><div class="mc-profile-gallery-row">' + thumbs + '</div></div>';
    }

    var histHtml = '';
    for (var h = 0; h < historyItems.length; h++) {
      histHtml += '<li>' + esc(historyItems[h]) + '</li>';
    }

    modal.innerHTML =
      '<div class="card mc-user-inspector-card">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;">' +
          '<h3 style="margin:0;">' + esc(name) + '</h3>' +
          '<button type="button" class="btn btn-sm btn-ghost" id="mcCloseUserInspector">&times; Close</button>' +
        '</div>' +
        '<div class="mc-real-profile-wrap">' + picHtml + '</div>' +
        '<div class="mc-inspector-meta-grid">' +
          '<div class="mc-inspector-box"><div class="muted">Year Joined</div><strong>' + esc(mcFormatYearJoined(createdAt)) + '</strong></div>' +
          '<div class="mc-inspector-box"><div class="muted">Gender</div><strong>' + esc(gender) + '</strong></div>' +
          '<div class="mc-inspector-box"><div class="muted">Last Login</div><strong>' + esc(mcFormatDateTime(lastSeenAt)) + '</strong></div>' +
          '<div class="mc-inspector-box"><div class="muted">Location</div><strong>' + esc(locationText) + '</strong></div>' +
        '</div>' +
        (email ? '<p class="muted" style="margin:8px 0 0;font-size:13px;">Email: <strong>' + esc(email) + '</strong></p>' : '') +
        galleryHtml +
        '<div style="margin-top:12px;">' +
          '<div class="detail-label">Profile &amp; Account History</div>' +
          '<ul class="mc-profile-history-list">' + histHtml + '</ul>' +
        '</div>' +
      '</div>';

    document.body.appendChild(modal);

    function closeInspector() {
      if (modal && modal.parentNode) modal.parentNode.removeChild(modal);
    }

    var closeBtn = document.getElementById('mcCloseUserInspector');
    if (closeBtn) closeBtn.onclick = closeInspector;
    modal.onclick = function (ev) {
      if (ev.target === modal) closeInspector();
    };
  } catch (_e) {}
};

window.mcRenderAvatarOrInitials = function (opts) {
  var o = opts || {};
  var size = Number(o.size || 40);
  var src = String(o.src || '').trim();
  var label = String(o.label || 'U').trim();
  var initials = label
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(function (part) { return part.charAt(0).toUpperCase(); })
    .join('') || 'U';
  if (src) {
    return '<img class="mc-avatar" src="' + src.replace(/"/g, '&quot;') + '" alt="' + initials + '" style="width:' + size + 'px;height:' + size + 'px;" loading="lazy" />';
  }
  return '<span class="mc-avatar mc-avatar-fallback" style="width:' + size + 'px;height:' + size + 'px;font-size:' + Math.max(11, Math.round(size * 0.38)) + 'px;">' + initials + '</span>';
};
