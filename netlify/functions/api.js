const crypto = require('crypto');
const { connectLambda, getStore } = require('@netlify/blobs');

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Passcode',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Content-Type': 'application/json'
};

function respond(statusCode, payload) {
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(payload)
  };
}

function getSessionSecret() {
  return process.env.SESSION_SECRET || 'dev-fallback-secret-change-in-production';
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, key] = stored.split(':');
  const keyBuffer = Buffer.from(key, 'hex');
  const derivedKey = crypto.scryptSync(password, salt, 64);
  if (keyBuffer.length !== derivedKey.length) return false;
  return crypto.timingSafeEqual(keyBuffer, derivedKey);
}

function signToken(payloadObj) {
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const data = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (data.exp && Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

function verifyAdmin(event, body) {
  const configured = process.env.ADMIN_PASSCODE;
  if (!configured) return false;
  const provided =
    (event.headers && (event.headers['x-admin-passcode'] || event.headers['X-Admin-Passcode'])) ||
    (body && body.adminPasscode) ||
    '';
  const a = Buffer.from(String(provided));
  const b = Buffer.from(String(configured));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function stores() {
  return {
    users: getStore('mc_users'),
    indexes: getStore('mc_indexes'),
    chefs: getStore('mc_chefs'),
    clients: getStore('mc_clients'),
    restaurants: getStore('mc_restaurants'),
    bookings: getStore('mc_bookings'),
    reviews: getStore('mc_reviews'),
    support: getStore('mc_support'),
    testimonials: getStore('mc_testimonials'),
    reports: getStore('mc_reports'),
    menu: getStore('mc_menu_items'),
    orders: getStore('mc_orders'),
    favorites: getStore('mc_favorites'),
    siteState: getStore('mc_site_state'),
    notifications: getStore('mc_notifications'),
    notificationSettings: getStore('mc_notification_settings')
  };
}

function withTimeout(promise, ms = 6000, label = 'Storage operation') {
  let t;
  const timeoutPromise = new Promise((_, reject) => {
    t = setTimeout(() => reject(new Error(`${label} timed out`)), ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(t));
}

async function getJSON(store, key, fallback = null) {
  const data = await withTimeout(store.get(key, { type: 'json' }), 6000, 'Read');
  return data === null || data === undefined ? fallback : data;
}

async function setJSON(store, key, value) {
  await withTimeout(store.setJSON(key, value), 6000, 'Write');
  return value;
}

async function addUserNotification(st, userId, notification) {
  const senderProfile = (await getJSON(st.notificationSettings, 'profile', {})) || {};
  const list = (await getJSON(st.notifications, `user_${userId}`, [])) || [];
  list.unshift({ id: `ntf_${crypto.randomBytes(7).toString('hex')}`, createdAt: Date.now(), read: false, senderName: senderProfile.name || 'Monica’sCook Support', senderPhoto: senderProfile.photo || '', ...notification });
  await setJSON(st.notifications, `user_${userId}`, list.slice(0, 100));
}

// Never let a notification failure break the action that triggered it.
async function safeNotify(st, userId, notification) {
  if (!userId) return;
  try { await addUserNotification(st, userId, notification); } catch (err) { console.error('Notification error:', err && err.message); }
}

function announcementEnabled(x) {
  if (!x || typeof x !== 'object') return false;
  if (x.enabled === false || x.enabled === 'false' || x.active === false) return false;
  return Boolean(x.enabled) || Boolean(String(x.message || x.html || '').trim());
}

function plainTextFromHTML(html) {
  return String(html || '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeAudience(target) {
  const t = String(target || 'all').trim().toLowerCase();
  if (['chef', 'chefs'].includes(t)) return 'chefs';
  if (['client', 'clients', 'customer', 'customers'].includes(t)) return 'clients';
  if (['restaurant', 'restaurants'].includes(t)) return 'restaurants';
  return 'all';
}

// Admin and Command Center posts are stored once in a shared list instead of being
// copied into every member's inbox, so sending is instant regardless of member count.
async function addBroadcastNotification(st, notification) {
  const profile = (await getJSON(st.notificationSettings, 'profile', {})) || {};
  const list = (await getJSON(st.notifications, 'broadcasts', [])) || [];
  const item = {
    id: `bc_${crypto.randomBytes(7).toString('hex')}`,
    createdAt: Date.now(),
    senderName: profile.name || 'Monica’sCook Support',
    senderPhoto: profile.photo || '',
    audience: 'all',
    countryTarget: 'All Countries',
    type: 'admin',
    ...notification
  };
  item.audience = normalizeAudience(item.audience);
  list.unshift(item);
  await setJSON(st.notifications, 'broadcasts', list.slice(0, 200));
  return item;
}

function broadcastMatchesUser(b, user, country) {
  const roles = Array.isArray(user.roles) ? user.roles : ['client'];
  if (b.audience === 'chefs' && !roles.includes('chef')) return false;
  if (b.audience === 'clients' && !roles.includes('client')) return false;
  if (b.audience === 'restaurants' && !roles.includes('restaurant')) return false;
  const target = String(b.countryTarget || 'All Countries');
  if (target && target !== 'All Countries' && country && target.toLowerCase() !== String(country).toLowerCase()) return false;
  // New members see posts from the two weeks before they joined, not the whole history.
  const joined = Number(user.createdAt || 0);
  if (joined && Number(b.createdAt || 0) < joined - 14 * 24 * 60 * 60 * 1000) return false;
  return true;
}

async function loadUserNotifications(st, user) {
  const [personal, broadcasts, readState, profile, client, chef, restaurant] = await Promise.all([
    getJSON(st.notifications, `user_${user.id}`, []),
    getJSON(st.notifications, 'broadcasts', []),
    getJSON(st.notifications, `read_${user.id}`, {}),
    getJSON(st.notificationSettings, 'profile', {}),
    getJSON(st.clients, user.id),
    getJSON(st.chefs, user.id),
    getJSON(st.restaurants, user.id)
  ]);
  const country = (client && client.country) || (chef && chef.country) || (restaurant && restaurant.country) || user.country || '';
  const readIds = new Set(Array.isArray(readState?.ids) ? readState.ids : []);
  const readAllAt = Number(readState?.allAt || 0);
  const shared = (broadcasts || [])
    .filter(b => broadcastMatchesUser(b, user, country))
    .map(b => ({ ...b, read: readIds.has(b.id) || Number(b.createdAt || 0) <= readAllAt }));
  const notifications = [...(personal || []), ...shared]
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
    .slice(0, 150);
  return { notifications, unread: notifications.filter(n => !n.read).length, profile: profile || {} };
}

function currencyCodeForCountry(country) {
  const map = {
    Algeria:'DZD', Angola:'AOA', Benin:'XOF', Botswana:'BWP', 'Burkina Faso':'XOF', Burundi:'BIF', 'Cabo Verde':'CVE', Cameroon:'XAF', 'Central African Republic':'XAF', Chad:'XAF', Comoros:'KMF', 'Congo (Republic of the)':'XAF', 'Congo (Democratic Republic of the)':'CDF', "Côte d'Ivoire":'XOF', Djibouti:'DJF', Egypt:'EGP', 'Equatorial Guinea':'XAF', Eritrea:'ERN', Eswatini:'SZL', Ethiopia:'ETB', Gabon:'XAF', Gambia:'GMD', Ghana:'GHS', Guinea:'GNF', 'Guinea-Bissau':'XOF', Kenya:'KES', Lesotho:'LSL', Liberia:'LRD', Libya:'LYD', Madagascar:'MGA', Malawi:'MWK', Mali:'XOF', Mauritania:'MRU', Mauritius:'MUR', Morocco:'MAD', Mozambique:'MZN', Namibia:'NAD', Niger:'XOF', Nigeria:'NGN', Rwanda:'RWF', 'São Tomé and Príncipe':'STN', Senegal:'XOF', Seychelles:'SCR', 'Sierra Leone':'SLE', Somalia:'SOS', 'South Africa':'ZAR', 'South Sudan':'SSP', Sudan:'SDG', Tanzania:'TZS', Togo:'XOF', Tunisia:'TND', Uganda:'UGX', Zambia:'ZMW', Zimbabwe:'USD', 'United Kingdom':'GBP', 'United States':'USD', Canada:'CAD', Australia:'AUD', 'New Zealand':'NZD', 'Other (outside Africa)':'USD'
  };
  return map[String(country || '').trim()] || 'USD';
}

const SUPPORT_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

function randomSupportId() {
  const l1 = SUPPORT_LETTERS[crypto.randomInt(0, SUPPORT_LETTERS.length)];
  const l2 = SUPPORT_LETTERS[crypto.randomInt(0, SUPPORT_LETTERS.length)];
  const digits = String(crypto.randomInt(0, 100000000)).padStart(8, '0');
  return `${l1}${l2}${digits}`;
}

async function ensureSupportId(st, user) {
  if (user.supportId) return user.supportId;
  for (let attempt = 0; attempt < 25; attempt++) {
    const candidate = randomSupportId();
    const existing = await getJSON(st.indexes, `support_${candidate}`);
    if (!existing) {
      await setJSON(st.indexes, `support_${candidate}`, { userId: user.id });
      user.supportId = candidate;
      await setJSON(st.users, user.id, user);
      return candidate;
    }
  }
  throw new Error('Could not generate unique support ID');
}

function haversineKm(lat1, lon1, lat2, lon2) {
  if (
    typeof lat1 !== 'number' ||
    typeof lon1 !== 'number' ||
    typeof lat2 !== 'number' ||
    typeof lon2 !== 'number' ||
    Number.isNaN(lat1) ||
    Number.isNaN(lon1) ||
    Number.isNaN(lat2) ||
    Number.isNaN(lon2)
  ) {
    return null;
  }
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function isOnline(lastSeenAt) {
  if (!lastSeenAt) return false;
  return Date.now() - Number(lastSeenAt) <= 5 * 60 * 1000;
}

async function recomputeChefStatus(st, chefUserId) {
  const [chef, bookingIdsRaw, reviewsRaw, allReportsRaw] = await Promise.all([
    getJSON(st.chefs, chefUserId),
    getJSON(st.indexes, `chef_bookings_${chefUserId}`, []),
    getJSON(st.reviews, `chef_${chefUserId}`, []),
    getJSON(st.reports, 'all_reports', [])
  ]);
  if (!chef) return null;

  const bookingIds = bookingIdsRaw || [];
  const bookings = await Promise.all(bookingIds.map((bId) => getJSON(st.bookings, bId)));
  const hasAccepted = bookings.some((b) => b && ['accepted', 'preparing', 'on_the_way', 'ready'].includes(b.status));
  const nextAvailable = !hasAccepted;

  const reviews = reviewsRaw || [];
  const count = reviews.length;
  const avg =
    count > 0
      ? Number((reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / count).toFixed(2))
      : 0;

  const allReports = allReportsRaw || [];
  const hasUpheldReport = allReports.some(
    (r) => r.chefId === chefUserId && r.status === 'upheld'
  );

  const nextVerified = count >= 5 && avg >= 4.5 && !hasUpheldReport;
  const nextElite = Boolean(chef.elite);

  const changed =
    chef.available !== nextAvailable ||
    chef.reviewCount !== count ||
    chef.averageRating !== avg ||
    Boolean(chef.verified) !== nextVerified ||
    Boolean(chef.elite) !== nextElite;

  chef.available = nextAvailable;
  chef.reviewCount = count;
  chef.averageRating = avg;
  chef.verified = nextVerified;
  chef.elite = nextElite;

  if (changed) {
    await setJSON(st.chefs, chefUserId, chef);
  }
  return chef;
}

async function sendEmailVerification(email, code) {
  const serviceId = process.env.EMAILJS_SERVICE_ID;
  const templateId = process.env.EMAILJS_TEMPLATE_ID;
  const publicKey = process.env.EMAILJS_PUBLIC_KEY;
  const privateKey = process.env.EMAILJS_PRIVATE_KEY;

  if (!serviceId || !templateId || !publicKey || !privateKey) {
    return { sent: false, skipped: true };
  }

  try {
    const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: serviceId,
        template_id: templateId,
        user_id: publicKey,
        accessToken: privateKey,
        template_params: {
          to_email: email,
          verification_code: code,
          code: code
        }
      })
    });
    return { sent: res.ok, skipped: false };
  } catch (err) {
    console.error('EmailJS error:', err.message);
    return { sent: false, skipped: false };
  }
}

async function notifyTelegramReport(report, chefName) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (!token || !chatId) return;

  const text =
    `🚨 *New Chef Report — Monica'sCook*\n` +
    `• Report ID: \`${report.id}\`\n` +
    `• Chef: ${chefName || report.chefId}\n` +
    `• Reason: ${report.reason}`;

  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [
              { text: '🚩 Flag', callback_data: `rep:flag:${report.id}` },
              { text: '⚠️ Warn', callback_data: `rep:warn:${report.id}` }
            ],
            [
              { text: '⛔ Suspend', callback_data: `rep:suspend:${report.id}` },
              { text: '✅ Dismiss', callback_data: `rep:dismiss:${report.id}` }
            ]
          ]
        }
      })
    });
  } catch (err) {
    console.error('Telegram report error:', err.message);
  }
}

async function notifyTelegramSupport(user, textMsg) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (!token || !chatId) return;

  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: `💬 *Support Message* (${user.supportId} / ${user.email}):\n${textMsg}`,
        parse_mode: 'Markdown'
      })
    });
  } catch (err) {
    console.error('Telegram support error:', err.message);
  }
}

exports.handler = async (event) => {
  connectLambda(event);

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: CORS_HEADERS, body: '' };
  }

  let body = {};
  if (event.body) {
    try {
      body = JSON.parse(event.body);
    } catch {
      return respond(400, { ok: false, error: 'Invalid JSON body' });
    }
  }

  const st = stores();

  if (body && body.callback_query) {
    const cb = body.callback_query;
    const configuredChatId = String(process.env.TELEGRAM_ADMIN_CHAT_ID || '');
    const senderChatId = String(cb.message?.chat?.id || cb.from?.id || '');
    if (!configuredChatId || senderChatId !== configuredChatId) {
      return respond(403, { ok: false, error: 'Unauthorized Telegram sender' });
    }
    const data = cb.data || '';
    if (data.startsWith('rep:')) {
      const [, decision, reportId] = data.split(':');
      const allReports = (await getJSON(st.reports, 'all_reports', [])) || [];
      const rep = allReports.find((r) => r.id === reportId);
      if (rep) {
        rep.status = decision === 'dismiss' ? 'dismissed' : 'upheld';
        rep.adminAction = decision;
        rep.resolvedAt = Date.now();
        await setJSON(st.reports, 'all_reports', allReports);

        if (decision === 'suspend') {
          const chefUser = await getJSON(st.users, rep.chefId);
          if (chefUser) {
            chefUser.suspended = true;
            await setJSON(st.users, rep.chefId, chefUser);
          }
        }
        await recomputeChefStatus(st, rep.chefId);
      }
      if (process.env.TELEGRAM_BOT_TOKEN) {
        await fetch(
          `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/answerCallbackQuery`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              callback_query_id: cb.id,
              text: `Action "${decision}" recorded.`
            })
          }
        ).catch(() => {});
      }
    }
    return respond(200, { ok: true });
  }

  const action = body.action;
  if (!action) {
    return respond(400, { ok: false, error: 'Missing action field' });
  }

  const authHeader =
    (event.headers && (event.headers.authorization || event.headers.Authorization)) || '';
  const bearerToken = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : body.token || '';
  const tokenPayload = verifyToken(bearerToken);

  let currentUser = null;
  if (tokenPayload && tokenPayload.userId) {
    currentUser = await getJSON(st.users, tokenPayload.userId);
    if (currentUser) {
      const activityNow = Date.now();
      currentUser.lastSeenAt = activityNow;
      // Record a lightweight session visit (not individual page views), at most once per 30 minutes.
      if (!currentUser.lastVisitAt || activityNow - Number(currentUser.lastVisitAt) > 30 * 60 * 1000) {
        currentUser.visitHistory = Array.isArray(currentUser.visitHistory) ? currentUser.visitHistory : [];
        currentUser.visitHistory.unshift({ at: activityNow });
        currentUser.visitHistory = currentUser.visitHistory.slice(0, 10);
        currentUser.lastVisitAt = activityNow;
      }
      if (!currentUser.supportId) {
        await ensureSupportId(st, currentUser);
      } else {
        await setJSON(st.users, currentUser.id, currentUser);
      }
    }
  }

  const requireAuth = () => {
    if (currentUser && currentUser.verification && currentUser.verification.status === 'pending' && Date.now() >= Number(currentUser.verification.pendingUntil || Infinity)) {
      const v = currentUser.verification;
      const durationMs = v.duration === 'lifetime' ? null : v.duration === '6m' ? 183*24*60*60*1000 : 92*24*60*60*1000;
      v.status = 'active'; v.activatedAt = Date.now(); v.expiresAt = durationMs ? Date.now()+durationMs : null;
      setJSON(st.users,currentUser.id,currentUser).then(async()=>{ const profileStore=currentUser.activeRole==='chef'?st.chefs:currentUser.activeRole==='restaurant'?st.restaurants:st.clients; const prof=await getJSON(profileStore,currentUser.id,{}); await setJSON(profileStore,currentUser.id,{...prof,verified:true,verification:{tier:v.tier,duration:v.duration,expiresAt:v.expiresAt}}); await addUserNotification(st,currentUser.id,{title:'You are verified! ✓',body:`Your ${v.tier==='gold'?'Gold':'Blue'} verification is now active.`,type:'verification_active'}); }).catch(()=>{});
    }
    if (!currentUser) {
      throw { status: 401, message: 'Authentication required' };
    }
    if (currentUser.suspended) {
      throw { status: 403, message: 'Account is suspended' };
    }
    return currentUser;
  };

  try {
    switch (action) {
      case 'register': {
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        const initialRole = ['chef', 'client', 'restaurant'].includes(body.role)
          ? body.role
          : 'client';
        const name = String(body.name || '').trim();
        const registrationCountry = String(body.country || 'Ghana').trim().slice(0, 100) || 'Ghana';

        if (!email || !email.includes('@') || password.length < 6) {
          return respond(400, {
            ok: false,
            error: 'Valid email and password (min 6 chars) are required.'
          });
        }

        const existingLookup = await getJSON(st.indexes, `email_${email}`);
        if (existingLookup) {
          return respond(409, { ok: false, error: 'An account with this email already exists.' });
        }

        const userId = `u_${crypto.randomBytes(8).toString('hex')}`;
        const emailConfigured = Boolean(
          process.env.EMAILJS_SERVICE_ID &&
            process.env.EMAILJS_TEMPLATE_ID &&
            process.env.EMAILJS_PUBLIC_KEY &&
            process.env.EMAILJS_PRIVATE_KEY
        );

        const verificationCode = String(crypto.randomInt(100000, 999999));
        const user = {
          id: userId,
          email,
          passwordHash: hashPassword(password),
          roles: [initialRole],
          activeRole: initialRole,
          emailVerified: !emailConfigured,
          verificationCode: emailConfigured ? verificationCode : null,
          createdAt: Date.now(),
          lastSeenAt: Date.now(),
          suspended: false
        };

        await ensureSupportId(st, user);
        await setJSON(st.indexes, `email_${email}`, { userId });
        await addUserNotification(st, userId, { title: 'Welcome to Monica’sCook! 👋', body: 'Your account is ready. Explore chefs, restaurants and services across Monica’sCook.', type: 'welcome' });

        if (initialRole === 'client') {
          const allClients = (await getJSON(st.indexes, 'all_clients', [])) || [];
          if (!allClients.includes(userId)) { allClients.push(userId); await setJSON(st.indexes, 'all_clients', allClients); }
          await setJSON(st.clients, userId, {
            userId,
            name: name || email.split('@')[0],
            country: registrationCountry,
            location: '',
            dietary: ''
          });
        } else if (initialRole === 'chef') {
          const chefList = (await getJSON(st.indexes, 'all_chefs', [])) || [];
          if (!chefList.includes(userId)) {
            chefList.push(userId);
            await setJSON(st.indexes, 'all_chefs', chefList);
          }
          await setJSON(st.chefs, userId, {
            userId,
            name: name || email.split('@')[0],
            profilePic: '',
            gender: '',
            country: registrationCountry,
            whatsapp: '',
            location: '',
            lat: null,
            lng: null,
            cuisines: [],
            experienceYears: 1,
            priceMin: 0,
            priceMax: 0,
            policies: '',
            hygieneCertPic: '',
            hygieneVerified: false,
            foodPhotos: [],
            available: true,
            verified: false,
            elite: false,
            averageRating: 0,
            reviewCount: 0
          });
        } else if (initialRole === 'restaurant') {
          const restList = (await getJSON(st.indexes, 'all_restaurants', [])) || [];
          if (!restList.includes(userId)) {
            restList.push(userId);
            await setJSON(st.indexes, 'all_restaurants', restList);
          }
          await setJSON(st.restaurants, userId, {
            userId,
            name: name || email.split('@')[0],
            profilePic: '',
            country: registrationCountry,
            phone: '',
            location: '',
            lat: null,
            lng: null,
            deliveryHours: '',
            workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
            description: '',
            photos: []
          });
        }

        if (emailConfigured) {
          await sendEmailVerification(email, verificationCode);
          return respond(200, {
            ok: true,
            requiresVerification: true,
            email,
            message: 'Verification code sent to your email.'
          });
        }

        const token = signToken({ userId, exp: Date.now() + 30 * 24 * 3600 * 1000 });
        return respond(200, {
          ok: true,
          requiresVerification: false,
          token,
          user: sanitizeUser(user)
        });
      }

      case 'verify_email': {
        const email = String(body.email || '').trim().toLowerCase();
        const code = String(body.code || '').trim();
        const lookup = await getJSON(st.indexes, `email_${email}`);
        if (!lookup) return respond(404, { ok: false, error: 'Account not found.' });
        const user = await getJSON(st.users, lookup.userId);
        if (!user) return respond(404, { ok: false, error: 'Account not found.' });

        if (user.emailVerified || user.verificationCode === code) {
          user.emailVerified = true;
          user.verificationCode = null;
          user.lastSeenAt = Date.now();
          await ensureSupportId(st, user);
          const token = signToken({ userId: user.id, exp: Date.now() + 30 * 24 * 3600 * 1000 });
          return respond(200, { ok: true, token, user: sanitizeUser(user) });
        }
        return respond(400, { ok: false, error: 'Invalid verification code.' });
      }

      case 'resend_verification_code': {
        const email = String(body.email || '').trim().toLowerCase();
        const lookup = await getJSON(st.indexes, `email_${email}`);
        if (!lookup) return respond(404, { ok: false, error: 'Account not found.' });
        const user = await getJSON(st.users, lookup.userId);
        if (!user) return respond(404, { ok: false, error: 'Account not found.' });

        const code = String(crypto.randomInt(100000, 999999));
        user.verificationCode = code;
        await setJSON(st.users, user.id, user);

        const mailRes = await sendEmailVerification(email, code);
        if (!mailRes.sent && !mailRes.skipped) {
          return respond(502, { ok: false, error: 'EmailJS failed to send code. Check EmailJS env vars.' });
        }
        return respond(200, { ok: true, message: 'Verification code resent.' });
      }

      case 'request_password_reset': {
        const email = String(body.email || '').trim().toLowerCase();
        const lookup = await getJSON(st.indexes, `email_${email}`);
        if (!lookup) return respond(404, { ok: false, error: 'No account found with that email.' });
        const user = await getJSON(st.users, lookup.userId);
        if (!user) return respond(404, { ok: false, error: 'Account not found.' });

        const code = String(crypto.randomInt(100000, 999999));
        user.resetCode = code;
        user.resetExpiresAt = Date.now() + 15 * 60 * 1000;
        await setJSON(st.users, user.id, user);

        const mailRes = await sendEmailVerification(email, code);
        if (!mailRes.sent && !mailRes.skipped) {
          return respond(502, { ok: false, error: 'Could not send reset email. Check EmailJS settings.' });
        }
        return respond(200, { ok: true, message: 'Password reset code sent to your email.' });
      }

      case 'reset_password': {
        const email = String(body.email || '').trim().toLowerCase();
        const code = String(body.code || '').trim();
        const newPassword = String(body.newPassword || '');
        if (newPassword.length < 6) {
          return respond(400, { ok: false, error: 'New password must be at least 6 characters.' });
        }
        const lookup = await getJSON(st.indexes, `email_${email}`);
        if (!lookup) return respond(404, { ok: false, error: 'Account not found.' });
        const user = await getJSON(st.users, lookup.userId);
        if (!user || !user.resetCode || user.resetCode !== code || Date.now() > Number(user.resetExpiresAt || 0)) {
          return respond(400, { ok: false, error: 'Invalid or expired reset code.' });
        }
        user.passwordHash = hashPassword(newPassword);
        user.resetCode = null;
        user.resetExpiresAt = null;
        await setJSON(st.users, user.id, user);
        return respond(200, { ok: true, message: 'Password updated. You can now log in.' });
      }

      case 'update_password': {
        const user = requireAuth();
        const currentPassword = String(body.currentPassword || '');
        const newPassword = String(body.newPassword || '');
        if (!verifyPassword(currentPassword, user.passwordHash)) {
          return respond(400, { ok: false, error: 'Current password is incorrect.' });
        }
        if (newPassword.length < 6) {
          return respond(400, { ok: false, error: 'New password must be at least 6 characters.' });
        }
        user.passwordHash = hashPassword(newPassword);
        await setJSON(st.users, user.id, user);
        return respond(200, { ok: true, message: 'Password updated successfully.' });
      }

      case 'login': {
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        const lookup = await getJSON(st.indexes, `email_${email}`);
        if (!lookup) return respond(401, { ok: false, error: 'Invalid email or password.' });

        const user = await getJSON(st.users, lookup.userId);
        if (!user || !verifyPassword(password, user.passwordHash)) {
          return respond(401, { ok: false, error: 'Invalid email or password.' });
        }
        if (user.suspended) {
          return respond(403, { ok: false, locked: true, supportId: user.supportId || '', error: '🔒 Your account is locked. You cannot book, order, message or use account services while it is suspended. Please contact Monica’sCook Support and quote your Support ID.' });
        }

        user.lastSeenAt = Date.now();
        await ensureSupportId(st, user);
        await addUserNotification(st, user.id, { title: 'Welcome back! 💚', body: 'We’re happy to see you again. Enjoy your Monica’sCook experience.', type: 'welcome_back' });

        const token = signToken({ userId: user.id, exp: Date.now() + 30 * 24 * 3600 * 1000 });
        return respond(200, { ok: true, token, user: sanitizeUser(user) });
      }

      case 'get_me': {
        const user = requireAuth();
        const [chef, client, restaurant] = await Promise.all([
          getJSON(st.chefs, user.id),
          getJSON(st.clients, user.id),
          getJSON(st.restaurants, user.id)
        ]);
        return respond(200, {
          ok: true,
          user: sanitizeUser(user),
          profiles: { chef, client, restaurant }
        });
      }

      case 'switch_role': {
        const user = requireAuth();
        const role = body.role;
        if (!['chef', 'client', 'restaurant'].includes(role)) {
          return respond(400, { ok: false, error: 'Invalid role.' });
        }
        if (!user.roles.includes(role)) {
          user.roles.push(role);
        }
        user.activeRole = role;
        await setJSON(st.users, user.id, user);

        if (role === 'client' && !(await getJSON(st.clients, user.id))) {
          const allClients = (await getJSON(st.indexes, 'all_clients', [])) || [];
          if (!allClients.includes(user.id)) { allClients.push(user.id); await setJSON(st.indexes, 'all_clients', allClients); }
          await setJSON(st.clients, user.id, {
            userId: user.id,
            name: user.email.split('@')[0],
            country: 'Ghana',
            location: '',
            dietary: ''
          });
        } else if (role === 'chef' && !(await getJSON(st.chefs, user.id))) {
          const chefList = (await getJSON(st.indexes, 'all_chefs', [])) || [];
          if (!chefList.includes(user.id)) {
            chefList.push(user.id);
            await setJSON(st.indexes, 'all_chefs', chefList);
          }
          await setJSON(st.chefs, user.id, {
            userId: user.id,
            name: user.email.split('@')[0],
            profilePic: '',
            gender: '',
            country: 'Ghana',
            whatsapp: '',
            location: '',
            lat: null,
            lng: null,
            cuisines: [],
            experienceYears: 1,
            priceMin: 0,
            priceMax: 0,
            policies: '',
            hygieneCertPic: '',
            hygieneVerified: false,
            foodPhotos: [],
            available: true,
            verified: false,
            elite: false,
            averageRating: 0,
            reviewCount: 0
          });
        } else if (role === 'restaurant' && !(await getJSON(st.restaurants, user.id))) {
          const restList = (await getJSON(st.indexes, 'all_restaurants', [])) || [];
          if (!restList.includes(user.id)) {
            restList.push(user.id);
            await setJSON(st.indexes, 'all_restaurants', restList);
          }
          await setJSON(st.restaurants, user.id, {
            userId: user.id,
            name: user.email.split('@')[0],
            profilePic: '',
            country: 'Ghana',
            phone: '',
            location: '',
            lat: null,
            lng: null,
            deliveryHours: '',
            workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
            description: '',
            photos: []
          });
        }

        const chef = await getJSON(st.chefs, user.id);
        const client = await getJSON(st.clients, user.id);
        const restaurant = await getJSON(st.restaurants, user.id);

        return respond(200, {
          ok: true,
          user: sanitizeUser(user),
          profiles: { chef, client, restaurant }
        });
      }

      case 'save_chef_profile': {
        const user = requireAuth();
        if (!user.roles.includes('chef')) user.roles.push('chef');
        await setJSON(st.users, user.id, user);

        const chefList = (await getJSON(st.indexes, 'all_chefs', [])) || [];
        if (!chefList.includes(user.id)) {
          chefList.push(user.id);
          await setJSON(st.indexes, 'all_chefs', chefList);
        }

        const existing = (await getJSON(st.chefs, user.id)) || {};
        const cuisines = Array.isArray(body.cuisines)
          ? body.cuisines.map((c) => String(c).trim()).filter(Boolean)
          : String(body.cuisines || '')
              .split(',')
              .map((c) => c.trim())
              .filter(Boolean);

        const foodPhotos = Array.isArray(body.foodPhotos)
          ? body.foodPhotos.filter(Boolean).slice(0, 3)
          : existing.foodPhotos || [];

        const updated = {
          ...existing,
          userId: user.id,
          name: String(body.name ?? existing.name ?? '').trim(),
          profilePic: String(body.profilePic ?? existing.profilePic ?? ''),
          coverPic: String(body.coverPic ?? existing.coverPic ?? ''),
          gender: String(body.gender ?? existing.gender ?? '').trim(),
          country: String(body.country ?? existing.country ?? 'Ghana').trim(),
          whatsapp: String(body.whatsapp ?? existing.whatsapp ?? '').trim(),
          location: String(body.location ?? existing.location ?? '').trim(),
          lat: body.lat !== undefined && body.lat !== null && body.lat !== '' ? Number(body.lat) : null,
          lng: body.lng !== undefined && body.lng !== null && body.lng !== '' ? Number(body.lng) : null,
          cuisines,
          experienceYears: Number(body.experienceYears ?? existing.experienceYears ?? 0),
          priceMin: Number(body.priceMin ?? existing.priceMin ?? 0),
          priceMax: Number(body.priceMax ?? existing.priceMax ?? 0),
          policies: String(body.policies ?? existing.policies ?? '').trim(),
          hygieneCertPic: String(body.hygieneCertPic ?? existing.hygieneCertPic ?? ''),
          hygieneVerified: Boolean(existing.hygieneVerified),
          foodPhotos,
          available: existing.available !== undefined ? existing.available : true,
          verified: Boolean(existing.verified),
          elite: Boolean(existing.elite),
          averageRating: Number(existing.averageRating || 0),
          reviewCount: Number(existing.reviewCount || 0)
        };

        await setJSON(st.chefs, user.id, updated);
        const recomputed = await recomputeChefStatus(st, user.id);
        return respond(200, { ok: true, profile: recomputed });
      }

      case 'save_client_profile': {
        const user = requireAuth();
        if (!user.roles.includes('client')) user.roles.push('client');
        await setJSON(st.users, user.id, user);

        const existing = (await getJSON(st.clients, user.id)) || {};
        const photos = Array.isArray(body.photos)
          ? body.photos.filter(Boolean).slice(0, 5)
          : existing.photos || [];
        const profilePic = String(body.profilePic ?? photos[0] ?? existing.profilePic ?? '');
        const updated = {
          userId: user.id,
          name: String(body.name ?? existing.name ?? '').trim(),
          profilePic,
          coverPic: String(body.coverPic ?? existing.coverPic ?? ''),
          photos,
          country: String(body.country ?? existing.country ?? 'Ghana').trim(),
          gender: String(body.gender ?? existing.gender ?? '').trim().slice(0, 40),
          location: String(body.location ?? existing.location ?? '').trim(),
          dietary: String(body.dietary ?? existing.dietary ?? '').trim()
        };
        await setJSON(st.clients, user.id, updated);
        return respond(200, { ok: true, profile: updated });
      }

      case 'save_restaurant_profile': {
        const user = requireAuth();
        if (!user.roles.includes('restaurant')) user.roles.push('restaurant');
        await setJSON(st.users, user.id, user);

        const restList = (await getJSON(st.indexes, 'all_restaurants', [])) || [];
        if (!restList.includes(user.id)) {
          restList.push(user.id);
          await setJSON(st.indexes, 'all_restaurants', restList);
        }

        const existing = (await getJSON(st.restaurants, user.id)) || {};
        const validDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
        const workingDays = Array.isArray(body.workingDays)
          ? body.workingDays.filter((d) => validDays.includes(d))
          : existing.workingDays || [];

        const photos = Array.isArray(body.photos)
          ? body.photos.filter(Boolean).slice(0, 5)
          : existing.photos || [];

        const updated = {
          userId: user.id,
          name: String(body.name ?? existing.name ?? '').trim(),
          profilePic: String(body.profilePic ?? existing.profilePic ?? ''),
          coverPic: String(body.coverPic ?? existing.coverPic ?? ''),
          country: String(body.country ?? existing.country ?? 'Ghana').trim(),
          phone: String(body.phone ?? existing.phone ?? '').trim(),
          location: String(body.location ?? existing.location ?? '').trim(),
          lat: body.lat !== undefined && body.lat !== null && body.lat !== '' ? Number(body.lat) : null,
          lng: body.lng !== undefined && body.lng !== null && body.lng !== '' ? Number(body.lng) : null,
          deliveryHours: String(body.deliveryHours ?? existing.deliveryHours ?? '').trim(),
          workingDays,
          description: String(body.description ?? existing.description ?? '').trim(),
          photos,
          isOpen: body.isOpen !== undefined ? Boolean(body.isOpen) : existing.isOpen !== false
        };

        await setJSON(st.restaurants, user.id, updated);
        return respond(200, { ok: true, profile: updated });
      }

      case 'browse_chefs': {
        const chefIds = (await getJSON(st.indexes, 'all_chefs', [])) || [];
        const viewerId = currentUser ? currentUser.id : null;
        const userLat = typeof body.lat === 'number' ? body.lat : null;
        const userLng = typeof body.lng === 'number' ? body.lng : null;
        const maxRadiusKm = body.radiusKm ? Number(body.radiusKm) : null;
        const cuisineFilter = String(body.cuisine || '').trim().toLowerCase();
        const countryFilter = String(body.country || '').trim();
        const minRating = body.minRating ? Number(body.minRating) : 0;
        const maxPrice = body.maxPrice ? Number(body.maxPrice) : null;

        const candidateIds = chefIds.filter((id) => !(viewerId && id === viewerId));
        const fetchedChefs = await Promise.all(
          candidateIds.map(async (id) => {
            const [u, chef] = await Promise.all([getJSON(st.users, id), getJSON(st.chefs, id)]);
            return { u, chef };
          })
        );
        const results = [];
        for (const { u, chef } of fetchedChefs) {
          if (!u || u.suspended) continue;
          if (!chef || !chef.name) continue;

          if (countryFilter && chef.country !== countryFilter) continue;
          if (minRating > 0 && Number(chef.averageRating || 0) < minRating) continue;
          if (maxPrice !== null && maxPrice > 0 && Number(chef.priceMin || 0) > maxPrice) continue;
          if (cuisineFilter) {
            const match = (chef.cuisines || []).some((c) =>
              c.toLowerCase().includes(cuisineFilter)
            );
            if (!match) continue;
          }

          const distKm =
            userLat !== null && userLng !== null
              ? haversineKm(userLat, userLng, chef.lat, chef.lng)
              : null;

          if (maxRadiusKm && distKm !== null && distKm > maxRadiusKm) continue;

          const { whatsapp, ...publicChef } = chef;
          results.push({
            ...publicChef,
            online: isOnline(u.lastSeenAt),
            distanceKm: distKm !== null ? Number(distKm.toFixed(1)) : null
          });
        }

        results.sort((a, b) => {
          if (a.distanceKm !== null && b.distanceKm !== null) {
            return a.distanceKm - b.distanceKm;
          }
          if (a.distanceKm !== null) return -1;
          if (b.distanceKm !== null) return 1;
          if (a.elite !== b.elite) return a.elite ? -1 : 1;
          return (b.averageRating || 0) - (a.averageRating || 0);
        });

        return respond(200, { ok: true, chefs: results });
      }

      case 'get_chef_detail': {
        const chefId = body.chefId;
        const chef = await getJSON(st.chefs, chefId);
        const u = await getJSON(st.users, chefId);
        if (!chef || !u || u.suspended) {
          return respond(404, { ok: false, error: 'Chef not found.' });
        }

        const rawReviews = (await getJSON(st.reviews, `chef_${chefId}`, [])) || [];
        const reviews = await Promise.all(
          rawReviews.map(async (r) => {
            const cp = r.clientId ? await getJSON(st.clients, r.clientId) : null;
            return {
              ...r,
              clientName: (cp && cp.name) || r.clientName || 'Client',
              clientProfilePic: (cp && cp.profilePic) || r.clientProfilePic || ''
            };
          })
        );
        const { whatsapp, ...publicChef } = chef;

        let revealedWhatsapp = null;
        if (currentUser && currentUser.id !== chefId) {
          const clientBookingIds =
            (await getJSON(st.indexes, `client_bookings_${currentUser.id}`, [])) || [];
          for (const bId of clientBookingIds) {
            const b = await getJSON(st.bookings, bId);
            if (b && b.chefId === chefId && (b.status === 'accepted' || b.status === 'completed')) {
              revealedWhatsapp = whatsapp;
              break;
            }
          }
        }

        return respond(200, {
          ok: true,
          chef: {
            ...publicChef,
            whatsapp: revealedWhatsapp,
            online: isOnline(u.lastSeenAt)
          },
          reviews
        });
      }

      case 'browse_restaurants': {
        const restIds = (await getJSON(st.indexes, 'all_restaurants', [])) || [];
        const userLat = typeof body.lat === 'number' ? body.lat : null;
        const userLng = typeof body.lng === 'number' ? body.lng : null;
        const maxRadiusKm = body.radiusKm ? Number(body.radiusKm) : null;
        const countryFilter = String(body.country || '').trim();

        const fetchedRests = await Promise.all(
          restIds.map(async (id) => {
            const [u, rest] = await Promise.all([getJSON(st.users, id), getJSON(st.restaurants, id)]);
            return { u, rest };
          })
        );
        const results = [];
        for (const { u, rest } of fetchedRests) {
          if (!u || u.suspended) continue;
          if (!rest || !rest.name) continue;

          if (countryFilter && rest.country !== countryFilter) continue;

          const distKm =
            userLat !== null && userLng !== null
              ? haversineKm(userLat, userLng, rest.lat, rest.lng)
              : null;

          if (maxRadiusKm && distKm !== null && distKm > maxRadiusKm) continue;

          results.push({
            ...rest,
            online: isOnline(u.lastSeenAt),
            distanceKm: distKm !== null ? Number(distKm.toFixed(1)) : null
          });
        }

        results.sort((a, b) => {
          if (a.distanceKm !== null && b.distanceKm !== null) {
            return a.distanceKm - b.distanceKm;
          }
          if (a.distanceKm !== null) return -1;
          if (b.distanceKm !== null) return 1;
          return a.name.localeCompare(b.name);
        });

        return respond(200, { ok: true, restaurants: results });
      }

      case 'get_restaurant_detail': {
        const restId = body.restaurantId;
        const rest = await getJSON(st.restaurants, restId);
        const u = await getJSON(st.users, restId);
        if (!rest || !u || u.suspended) {
          return respond(404, { ok: false, error: 'Restaurant not found.' });
        }
        const restaurantReviews = (await getJSON(st.reviews, `restaurant_${restId}`, [])) || [];
        const restaurantReviewCount = restaurantReviews.length;
        const restaurantAverageRating = restaurantReviewCount
          ? Number((restaurantReviews.reduce((sum, review) => sum + Number(review.rating || 0), 0) / restaurantReviewCount).toFixed(2))
          : 0;
        const enrichedRestaurantReviews = await Promise.all(restaurantReviews.map(async review => {
          const client = review.clientId ? await getJSON(st.clients, review.clientId) : null;
          return { ...review, clientName: client?.name || review.clientName || 'Customer', clientProfilePic: client?.profilePic || '' };
        }));
        return respond(200, {
          ok: true,
          restaurant: { ...rest, online: isOnline(u.lastSeenAt), averageRating: restaurantAverageRating, reviewCount: restaurantReviewCount },
          reviews: enrichedRestaurantReviews
        });
      }

      case 'create_booking': {
        const user = requireAuth();
        const chefId = body.chefId;
        if (!chefId || chefId === user.id) {
          return respond(400, { ok: false, error: 'Cannot book yourself.' });
        }

        const chefOwner = await getJSON(st.users, chefId);
        if (!chefOwner || chefOwner.suspended) return respond(404, { ok: false, error: 'Chef is not available for booking.' });
        const chef = await recomputeChefStatus(st, chefId);
        if (!chef) return respond(404, { ok: false, error: 'Chef not found.' });
        if (!chef.available) {
          return respond(409, {
            ok: false,
            error: 'This chef is currently busy with another active booking.'
          });
        }

        const requestedDate = String(body.eventDate || '').trim();
        const requestedSlot = String(body.timeSlot || '').trim();
        const normSlotKey = (d, s) => `${String(d || '').trim().toLowerCase()}|${String(s || '').trim().toLowerCase()}`;
        const existingChefBookingIds = (await getJSON(st.indexes, `chef_bookings_${chefId}`, [])) || [];
        if (requestedDate) {
          const existingChefBookings = await Promise.all(
            existingChefBookingIds.map((bId) => getJSON(st.bookings, bId))
          );
          const reqKey = normSlotKey(requestedDate, requestedSlot);
          const hasSlotConflict = existingChefBookings.some((b) => {
            if (!b || !['pending', 'accepted', 'preparing', 'on_the_way', 'ready'].includes(b.status)) {
              return false;
            }
            const bKey = normSlotKey(b.eventDate, b.timeSlot);
            return bKey === reqKey || (!requestedSlot && String(b.eventDate || '').trim().toLowerCase() === requestedDate.toLowerCase());
          });
          if (hasSlotConflict) {
            return respond(409, {
              ok: false,
              error: 'This time slot is already booked for this chef. Please pick another date or slot.'
            });
          }
        }

        const clientProfile = (await getJSON(st.clients, user.id)) || {};
        const bookingId = `bk_${crypto.randomBytes(8).toString('hex')}`;
        const handoverCode = String(crypto.randomInt(100000, 1000000));
        const booking = {
          id: bookingId,
          chefId,
          chefName: chef.name,
          chefProfilePic: chef.profilePic || '',
          clientId: user.id,
          clientName: clientProfile.name || user.email.split('@')[0],
          clientProfilePic: clientProfile.profilePic || '',
          clientPhotos: Array.isArray(clientProfile.photos) ? clientProfile.photos.slice(0, 5) : [],
          clientLocation: clientProfile.location || '',
          clientCountry: clientProfile.country || '',
          clientDietary: clientProfile.dietary || '',
          eventDate: requestedDate,
          timeSlot: requestedSlot,
          guests: Number(body.guests || 1),
          notes: String(body.notes || '').trim(),
          status: 'pending',
          trackingStage: 'pending',
          handoverCode,
          handoverVerified: false,
          reviewed: false,
          messages: [],
          createdAt: Date.now(),
          updatedAt: Date.now()
        };

        await setJSON(st.bookings, bookingId, booking);

        const chefBookings = (await getJSON(st.indexes, `chef_bookings_${chefId}`, [])) || [];
        chefBookings.unshift(bookingId);
        await setJSON(st.indexes, `chef_bookings_${chefId}`, chefBookings);

        const clientBookings = (await getJSON(st.indexes, `client_bookings_${user.id}`, [])) || [];
        clientBookings.unshift(bookingId);
        await setJSON(st.indexes, `client_bookings_${user.id}`, clientBookings);

        await safeNotify(st, chefId, {
          title: 'New booking request 📅',
          body: `${booking.clientName} requested you${requestedDate ? ` for ${requestedDate}` : ''}${requestedSlot ? ` (${requestedSlot})` : ''} · ${booking.guests} guest${booking.guests === 1 ? '' : 's'}.${booking.notes ? ` Notes: ${booking.notes.slice(0, 300)}` : ''}`,
          type: 'booking_new', view: 'bookings', refId: bookingId,
          senderName: booking.clientName, senderPhoto: booking.clientProfilePic || ''
        });

        return respond(200, { ok: true, booking });
      }

      case 'update_booking_status': {
        const user = requireAuth();
        const { bookingId, status } = body;
        const booking = await getJSON(st.bookings, bookingId);
        if (!booking) return respond(404, { ok: false, error: 'Booking not found.' });

        const isChef = booking.chefId === user.id;
        const isClient = booking.clientId === user.id;
        if (!isChef && !isClient) {
          return respond(403, { ok: false, error: 'Not authorized for this booking.' });
        }

        const activeStages = ['accepted', 'preparing', 'on_the_way', 'ready'];
        if (!booking.handoverCode) {
          booking.handoverCode = String(crypto.randomInt(100000, 1000000));
        }
        if (status === 'accepted') {
          if (!isChef) {
            return respond(403, { ok: false, error: 'Only the chef can accept a booking.' });
          }
          if (booking.status !== 'pending') {
            return respond(400, { ok: false, error: 'Only pending bookings can be accepted.' });
          }
          const currentChef = await getJSON(st.chefs, booking.chefId);
          if (currentChef && currentChef.available === false) {
            return respond(409, {
              ok: false,
              error: 'You already have an active accepted booking. Complete or cancel it first.'
            });
          }
          booking.status = 'accepted';
          booking.trackingStage = 'accepted';
          await setJSON(st.bookings, booking.id, booking);
          await recomputeChefStatus(st, booking.chefId);
        } else if (['preparing', 'on_the_way', 'ready'].includes(status)) {
          if (!isChef) {
            return respond(403, { ok: false, error: 'Only the chef can update live order/service progress.' });
          }
          if (!activeStages.includes(booking.status)) {
            return respond(400, { ok: false, error: 'Booking must be active before updating progress.' });
          }
          booking.status = status;
          booking.trackingStage = status;
        } else if (status === 'declined') {
          if (!isChef) {
            return respond(403, { ok: false, error: 'Only the chef can decline a booking.' });
          }
          if (booking.status !== 'pending') {
            return respond(400, { ok: false, error: 'Only pending bookings can be declined.' });
          }
          booking.status = 'declined';
          booking.trackingStage = 'declined';
        } else if (status === 'completed') {
          if (!activeStages.includes(booking.status)) {
            return respond(400, { ok: false, error: 'Only active bookings can be marked completed.' });
          }
          // The customer confirms they received the service/delivery; no handover code needed.
          if (!isClient) {
            return respond(403, { ok: false, error: 'Only the customer can confirm they received this booking.' });
          }
          booking.status = 'completed';
          booking.trackingStage = 'completed';
          booking.receivedConfirmed = true;
          booking.receivedAt = Date.now();
        } else if (status === 'cancelled') {
          if (!['pending', ...activeStages].includes(booking.status)) {
            return respond(400, { ok: false, error: 'Cannot cancel this booking.' });
          }
          booking.status = 'cancelled';
          booking.trackingStage = 'cancelled';
        } else {
          return respond(400, { ok: false, error: 'Invalid status transition.' });
        }

        booking.updatedAt = Date.now();
        await setJSON(st.bookings, bookingId, booking);

        await recomputeChefStatus(st, booking.chefId);

        {
          const stageText = { accepted: 'accepted your booking ✅', declined: 'declined your booking', preparing: 'is preparing your order 👩‍🍳', on_the_way: 'is on the way 🚗', ready: 'marked your order ready 🍽️', cancelled: 'cancelled the booking' };
          if (isChef && stageText[booking.status]) {
            await safeNotify(st, booking.clientId, { title: `Booking ${booking.status.replace(/_/g, ' ')}`, body: `${booking.chefName || 'Your chef'} ${stageText[booking.status]}${booking.eventDate ? ` — ${booking.eventDate}` : ''}.`, type: 'booking_status', view: 'bookings', refId: booking.id, senderName: booking.chefName || 'Chef', senderPhoto: booking.chefProfilePic || '' });
          } else if (isClient && booking.status === 'completed') {
            await safeNotify(st, booking.chefId, { title: 'Customer confirmed received ✅', body: `${booking.clientName || 'Your customer'} confirmed they received the booking${booking.eventDate ? ` for ${booking.eventDate}` : ''}. It is now completed.`, type: 'booking_received', view: 'bookings', refId: booking.id, senderName: booking.clientName || 'Customer', senderPhoto: booking.clientProfilePic || '' });
          } else if (isClient && booking.status === 'cancelled') {
            await safeNotify(st, booking.chefId, { title: 'Booking cancelled', body: `${booking.clientName || 'The customer'} cancelled the booking${booking.eventDate ? ` for ${booking.eventDate}` : ''}.`, type: 'booking_status', view: 'bookings', refId: booking.id, senderName: booking.clientName || 'Customer', senderPhoto: booking.clientProfilePic || '' });
          }
        }

        const [chef, clientProf] = await Promise.all([
          getJSON(st.chefs, booking.chefId),
          getJSON(st.clients, booking.clientId)
        ]);
        return respond(200, {
          ok: true,
          booking: enrichBookingForViewer(booking, user.id, chef, clientProf)
        });
      }

      case 'send_booking_message': {
        const user = requireAuth();
        const { bookingId, text } = body;
        const cleanText = String(text || '').trim();
        if (!cleanText) return respond(400, { ok: false, error: 'Message cannot be empty.' });

        const booking = await getJSON(st.bookings, bookingId);
        if (!booking) return respond(404, { ok: false, error: 'Booking not found.' });
        if (booking.chefId !== user.id && booking.clientId !== user.id) {
          return respond(403, { ok: false, error: 'Not authorized.' });
        }
        if (!['accepted', 'preparing', 'on_the_way', 'ready', 'completed'].includes(booking.status)) {
          return respond(400, {
            ok: false,
            error: 'Chat is only available once the chef accepts the booking.'
          });
        }

        const msg = {
          id: `m_${crypto.randomBytes(6).toString('hex')}`,
          senderId: user.id,
          senderRole: booking.chefId === user.id ? 'chef' : 'client',
          text: cleanText,
          createdAt: Date.now()
        };
        booking.messages = booking.messages || [];
        booking.messages.push(msg);
        booking.updatedAt = Date.now();
        await setJSON(st.bookings, bookingId, booking);

        const [chef, clientProf] = await Promise.all([
          getJSON(st.chefs, booking.chefId),
          getJSON(st.clients, booking.clientId)
        ]);
        return respond(200, {
          ok: true,
          booking: enrichBookingForViewer(booking, user.id, chef, clientProf)
        });
      }

      case 'get_my_bookings': {
        const user = requireAuth();
        const asChefIds = (await getJSON(st.indexes, `chef_bookings_${user.id}`, [])) || [];
        const asClientIds = (await getJSON(st.indexes, `client_bookings_${user.id}`, [])) || [];
        const combinedIds = Array.from(new Set([...asChefIds, ...asClientIds]));

        const rawBookings = (await Promise.all(combinedIds.map((id) => getJSON(st.bookings, id)))).filter(Boolean);
        const list = await Promise.all(
          rawBookings.map(async (b) => {
            const [chef, clientProf] = await Promise.all([
              getJSON(st.chefs, b.chefId),
              getJSON(st.clients, b.clientId)
            ]);
            return enrichBookingForViewer(b, user.id, chef, clientProf);
          })
        );

        list.sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
        return respond(200, { ok: true, bookings: list });
      }

      case 'submit_review': {
        const user = requireAuth();
        const { bookingId, rating, comment } = body;
        const numRating = Number(rating);
        if (!Number.isFinite(numRating) || numRating < 1 || numRating > 5) {
          return respond(400, { ok: false, error: 'Rating must be between 1 and 5.' });
        }

        const booking = await getJSON(st.bookings, bookingId);
        if (!booking) return respond(404, { ok: false, error: 'Booking not found.' });
        if (booking.clientId !== user.id) {
          return respond(403, { ok: false, error: 'Only the client who booked can leave a review.' });
        }
        if (booking.status !== 'completed') {
          return respond(400, { ok: false, error: 'You can only review completed bookings.' });
        }
        if (booking.reviewed) {
          return respond(409, { ok: false, error: 'You have already reviewed this booking.' });
        }

        const [reviewsRaw, clientProfile] = await Promise.all([
          getJSON(st.reviews, `chef_${booking.chefId}`, []),
          getJSON(st.clients, user.id)
        ]);
        const reviews = reviewsRaw || [];
        const review = {
          id: `rv_${crypto.randomBytes(6).toString('hex')}`,
          bookingId,
          chefId: booking.chefId,
          clientId: user.id,
          clientName: (clientProfile && clientProfile.name) || booking.clientName || 'Client',
          clientProfilePic: (clientProfile && clientProfile.profilePic) || booking.clientProfilePic || '',
          rating: Math.round(numRating),
          comment: String(comment || '').trim(),
          createdAt: Date.now()
        };
        reviews.unshift(review);
        await setJSON(st.reviews, `chef_${booking.chefId}`, reviews);

        booking.reviewed = true;
        await setJSON(st.bookings, bookingId, booking);

        const updatedChef = await recomputeChefStatus(st, booking.chefId);
        return respond(200, { ok: true, review, chef: updatedChef });
      }

      case 'guest_support_message': {
        const name=String(body.name||'').trim().slice(0,100), email=String(body.email||'').trim().toLowerCase().slice(0,180), message=String(body.message||'').trim().slice(0,1500);
        if(!name||!email.includes('@')||message.length<5) return respond(400,{ok:false,error:'Enter your name, a valid email and a message of at least 5 characters.'});
        const guestId=`guest_${crypto.randomBytes(7).toString('hex')}`;
        await setJSON(st.support,`guest_meta_${guestId}`,{name,email,createdAt:Date.now(),guest:true});
        await setJSON(st.support,`thread_${guestId}`,[{id:`sup_${crypto.randomBytes(6).toString('hex')}`,sender:'user',text:message,createdAt:Date.now()}]);
        const ids=(await getJSON(st.indexes,'support_threads',[]))||[];ids.unshift(guestId);await setJSON(st.indexes,'support_threads',[...new Set(ids)].slice(0,1000));
        return respond(200,{ok:true,ticketId:guestId,message:'Your message has been sent to Monica’sCook Support. Keep your ticket ID for reference.'});
      }

      case 'get_support_thread': {
        const user = requireAuth();
        const thread = (await getJSON(st.support, `thread_${user.id}`, [])) || [];
        return respond(200, { ok: true, supportId: user.supportId, messages: thread });
      }

      case 'send_support_message': {
        const user = requireAuth();
        const text = String(body.text || '').trim();
        if (!text) return respond(400, { ok: false, error: 'Message cannot be empty.' });

        const thread = (await getJSON(st.support, `thread_${user.id}`, [])) || [];
        const msg = {
          id: `sup_${crypto.randomBytes(6).toString('hex')}`,
          sender: 'user',
          text,
          createdAt: Date.now()
        };
        thread.push(msg);
        await setJSON(st.support, `thread_${user.id}`, thread);

        const activeThreads = (await getJSON(st.indexes, 'support_threads', [])) || [];
        if (!activeThreads.includes(user.id)) {
          activeThreads.unshift(user.id);
          await setJSON(st.indexes, 'support_threads', activeThreads);
        }

        await notifyTelegramSupport(user, text);
        return respond(200, { ok: true, messages: thread });
      }

      case 'get_testimonials': {
        const rawList = (await getJSON(st.testimonials, 'public_list', [])) || [];
        const list = await Promise.all(
          rawList.map(async (t) => {
            if (!t || !t.userId) return t;
            const [cp, ch, rs] = await Promise.all([
              getJSON(st.clients, t.userId),
              getJSON(st.chefs, t.userId),
              getJSON(st.restaurants, t.userId)
            ]);
            const byRole =
              t.role === 'chef' ? ch : t.role === 'restaurant' ? rs : cp;
            const latestName =
              (byRole && byRole.name) ||
              (cp && cp.name) ||
              (ch && ch.name) ||
              (rs && rs.name) ||
              t.name;
            const latestPic =
              (byRole && byRole.profilePic) ||
              (cp && cp.profilePic) ||
              (ch && ch.profilePic) ||
              (rs && rs.profilePic) ||
              t.profilePic ||
              '';
            return {
              ...t,
              name: latestName,
              profilePic: latestPic
            };
          })
        );
        return respond(200, { ok: true, testimonials: list });
      }

      case 'add_testimonial': {
        const user = requireAuth();
        const rating = Number(body.rating);
        const text = String(body.text || '').trim();
        if (!Number.isFinite(rating) || rating < 1 || rating > 5 || !text) {
          return respond(400, {
            ok: false,
            error: 'Please provide a 1–5 star rating and a short comment.'
          });
        }

        const [client, chef, rest] = await Promise.all([
          getJSON(st.clients, user.id),
          getJSON(st.chefs, user.id),
          getJSON(st.restaurants, user.id)
        ]);
        const activeProf =
          user.activeRole === 'chef'
            ? chef
            : user.activeRole === 'restaurant'
              ? rest
              : client;
        const displayName =
          (activeProf && activeProf.name) ||
          (client && client.name) ||
          (chef && chef.name) ||
          (rest && rest.name) ||
          user.email.split('@')[0];
        const profilePic =
          (activeProf && activeProf.profilePic) ||
          (client && client.profilePic) ||
          (chef && chef.profilePic) ||
          (rest && rest.profilePic) ||
          '';

        const list = (await getJSON(st.testimonials, 'public_list', [])) || [];
        const entry = {
          id: `tm_${crypto.randomBytes(6).toString('hex')}`,
          userId: user.id,
          name: displayName,
          profilePic,
          role: user.activeRole,
          rating: Math.round(rating),
          text,
          createdAt: Date.now()
        };
        list.unshift(entry);
        await setJSON(st.testimonials, 'public_list', list);
        return respond(200, { ok: true, testimonials: list });
      }

      case 'report_chef': {
        const user = requireAuth();
        const { chefId, reason } = body;
        const cleanReason = String(reason || '').trim();
        if (!chefId || !cleanReason) {
          return respond(400, { ok: false, error: 'Please provide a reason for your report.' });
        }

        const chef = await getJSON(st.chefs, chefId);
        if (!chef) return respond(404, { ok: false, error: 'Chef not found.' });

        const allReports = (await getJSON(st.reports, 'all_reports', [])) || [];
        const recentBookingIds = (await getJSON(st.indexes, `client_bookings_${user.id}`, [])) || [];
        let relatedBooking = null;
        for (const bid of recentBookingIds.slice(0, 30)) { const candidate = await getJSON(st.bookings, bid); if (candidate && candidate.chefId === chefId) { relatedBooking = candidate; break; } }
        const report = {
          id: `rep_${crypto.randomBytes(6).toString('hex')}`,
          chefId, chefName: chef.name, reporterId: user.id, reporterSupportId: user.supportId,
          reporterEmail: user.email || '', relatedBookingId: relatedBooking?.id || '',
          relatedBookingStatus: relatedBooking?.status || '', reason: cleanReason, status: 'open', createdAt: Date.now()
        };
        allReports.unshift(report);
        await setJSON(st.reports, 'all_reports', allReports);

        await notifyTelegramReport(report, chef.name);

        return respond(200, {
          ok: true,
          message: "Thank you — we'll look into it."
        });
      }

      case 'admin_lookup_user': {
        if (!verifyAdmin(event, body)) {
          return respond(403, { ok: false, error: 'Invalid admin passcode.' });
        }
        const query = String(body.query || '').trim();
        let userId = null;

        if (/^[A-Z]{2}\d{8}$/i.test(query)) {
          const idx = await getJSON(st.indexes, `support_${query.toUpperCase()}`);
          userId = idx && idx.userId;
        } else if (query.includes('@')) {
          const idx = await getJSON(st.indexes, `email_${query.toLowerCase()}`);
          userId = idx && idx.userId;
        } else {
          userId = query;
        }

        if (!userId) return respond(404, { ok: false, error: 'User not found.' });
        const user = await getJSON(st.users, userId);
        if (!user) return respond(404, { ok: false, error: 'User not found.' });

        const [chef, client, restaurant, supportThreadRaw] = await Promise.all([
          getJSON(st.chefs, userId),
          getJSON(st.clients, userId),
          getJSON(st.restaurants, userId),
          getJSON(st.support, `thread_${userId}`, [])
        ]);
        const supportThread = supportThreadRaw || [];

        return respond(200, {
          ok: true,
          user: sanitizeUser(user),
          profiles: { chef, client, restaurant },
          supportThread
        });
      }

      case 'admin_get_user_profile': {
        if (!verifyAdmin(event, body)) return respond(403, { ok: false, error: 'Invalid admin passcode.' });
        const userId = String(body.userId || '').trim();
        if (!userId) return respond(400, { ok: false, error: 'userId is required.' });
        const user = await getJSON(st.users, userId);
        if (!user) return respond(404, { ok: false, error: 'User not found.' });
        const [client, chef, restaurant, clientOrderIds, chefBookingIds, clientBookingIds, restaurantOrderIds] = await Promise.all([
          getJSON(st.clients, userId), getJSON(st.chefs, userId), getJSON(st.restaurants, userId),
          getJSON(st.indexes, `client_orders_${userId}`, []),
          getJSON(st.indexes, `chef_bookings_${userId}`, []),
          getJSON(st.indexes, `client_bookings_${userId}`, []),
          getJSON(st.indexes, `restaurant_orders_${userId}`, [])
        ]);
        const orderIds = [...new Set([...(clientOrderIds || []), ...(restaurantOrderIds || [])])].slice(0, 100);
        const bookingIds = [...new Set([...(clientBookingIds || []), ...(chefBookingIds || [])])].slice(0, 100);
        const [orders, bookings] = await Promise.all([
          Promise.all(orderIds.map(id => getJSON(st.orders, id))),
          Promise.all(bookingIds.map(id => getJSON(st.bookings, id)))
        ]);
        const activeProfile = user.activeRole === 'chef' ? chef : user.activeRole === 'restaurant' ? restaurant : client;
        const profile = { ...(client || {}), ...(chef || {}), ...(restaurant || {}), ...(activeProfile || {}) };
        const safeImage = value => typeof value === 'string' && (/^https?:\/\//i.test(value) || /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(value)) ? value : '';
        const photos = [...new Set([
          safeImage(activeProfile?.profilePic), safeImage(client?.profilePic), safeImage(chef?.profilePic), safeImage(restaurant?.profilePic),
          safeImage(client?.coverPic), safeImage(chef?.coverPic), safeImage(restaurant?.coverPic),
          ...(Array.isArray(client?.photos) ? client.photos.map(safeImage) : []),
          ...(Array.isArray(chef?.photos) ? chef.photos.map(safeImage) : []),
          ...(Array.isArray(chef?.foodPhotos) ? chef.foodPhotos.map(safeImage) : []),
          ...(Array.isArray(restaurant?.photos) ? restaurant.photos.map(safeImage) : [])
        ].filter(Boolean))].slice(0, 12);
        const recentOrders = orders.filter(Boolean).sort((a,b)=>(b.updatedAt||b.createdAt)-(a.updatedAt||a.createdAt)).slice(0, 30).map(o => ({
          id:o.id, status:o.status, createdAt:o.createdAt, updatedAt:o.updatedAt,
          restaurantName:o.restaurantName || '', clientName:o.clientName || '', total:o.total, currency:o.currency,
          itemCount:Array.isArray(o.items)?o.items.reduce((n,x)=>n+Number(x.quantity||1),0):0,
          destination:o.clientId===userId ? (o.destination||'') : '', phone:o.clientId===userId ? (o.clientPhone||'') : ''
        }));
        const recentBookings = bookings.filter(Boolean).sort((a,b)=>(b.updatedAt||b.createdAt)-(a.updatedAt||a.createdAt)).slice(0, 30).map(b => ({
          id:b.id, status:b.status, createdAt:b.createdAt, updatedAt:b.updatedAt,
          chefName:b.chefName || '', clientName:b.clientName || '', eventDate:b.eventDate || '', timeSlot:b.timeSlot || ''
        }));
        return respond(200, { ok:true, user:sanitizeUser(user), profile:{
          name: profile.name || '', profilePic: safeImage(activeProfile?.profilePic || client?.profilePic || chef?.profilePic || restaurant?.profilePic), coverPic: safeImage(profile.coverPic), photos,
          country: profile.country || client?.country || chef?.country || restaurant?.country || user.country || '', gender: profile.gender || client?.gender || chef?.gender || restaurant?.gender || user.gender || '',
          location: profile.location || '', phone: profile.phone || profile.whatsapp || '',
          description: profile.description || '', roles:user.roles || [], activeRole:user.activeRole || '',
          dietary: client?.dietary || '', cuisines: chef?.cuisines || [],
          createdAt:user.createdAt || null, lastSeenAt:user.lastSeenAt || null,
          recentVisits:Array.isArray(user.visitHistory) ? user.visitHistory.slice(0, 10) : [],
          emailVerified:Boolean(user.emailVerified), suspended:Boolean(user.suspended)
        }, orders:recentOrders, bookings:recentBookings });
      }

      case 'admin_reply_support': {
        if (!verifyAdmin(event, body)) {
          return respond(403, { ok: false, error: 'Invalid admin passcode.' });
        }
        const { userId, text } = body;
        const cleanText = String(text || '').trim();
        if (!userId || !cleanText) {
          return respond(400, { ok: false, error: 'userId and text required.' });
        }
        const thread = (await getJSON(st.support, `thread_${userId}`, [])) || [];
        thread.push({
          id: `sup_${crypto.randomBytes(6).toString('hex')}`,
          sender: 'support',
          text: cleanText,
          createdAt: Date.now()
        });
        await setJSON(st.support, `thread_${userId}`, thread);
        return respond(200, { ok: true, messages: thread });
      }

      case 'admin_set_chef_badges': {
        if (!verifyAdmin(event, body)) {
          return respond(403, { ok: false, error: 'Invalid admin passcode.' });
        }
        const { chefId, elite, hygieneVerified } = body;
        const chef = await getJSON(st.chefs, chefId);
        if (!chef) return respond(404, { ok: false, error: 'Chef not found.' });

        if (typeof elite === 'boolean') chef.elite = elite;
        if (typeof hygieneVerified === 'boolean') chef.hygieneVerified = hygieneVerified;
        await setJSON(st.chefs, chefId, chef);
        const updated = await recomputeChefStatus(st, chefId);
        return respond(200, { ok: true, chef: updated });
      }

      case 'admin_refresh_chef': {
        if (!verifyAdmin(event, body)) {
          return respond(403, { ok: false, error: 'Invalid admin passcode.' });
        }
        const { chefId } = body;
        const chef = await getJSON(st.chefs, chefId);
        if (!chef) return respond(404, { ok: false, error: 'Chef not found.' });

        const bookingIds = (await getJSON(st.indexes, `chef_bookings_${chefId}`, [])) || [];
        for (const bId of bookingIds) {
          const b = await getJSON(st.bookings, bId);
          if (b && b.status === 'accepted') {
            b.status = 'completed';
            b.updatedAt = Date.now();
            await setJSON(st.bookings, bId, b);
          }
        }

        chef.available = true;
        await setJSON(st.chefs, chefId, chef);
        const refreshed = await recomputeChefStatus(st, chefId);
        return respond(200, { ok: true, chef: refreshed });
      }

      case 'admin_list_chefs': {
        if (!verifyAdmin(event, body)) {
          return respond(403, { ok: false, error: 'Invalid admin passcode.' });
        }
        const chefIds = (await getJSON(st.indexes, 'all_chefs', [])) || [];
        const chefs = [];
        for (const id of chefIds) {
          const c = await getJSON(st.chefs, id);
          const u = await getJSON(st.users, id);
          if (c) {
            chefs.push({
              ...c,
              email: u?.email || '',
              supportId: u?.supportId || '',
              createdAt: u?.createdAt || c.createdAt || null,
              suspended: Boolean(u?.suspended)
            });
          }
        }
        return respond(200, { ok: true, chefs });
      }

      case 'admin_toggle_suspend': {
        if (!verifyAdmin(event, body)) {
          return respond(403, { ok: false, error: 'Invalid admin passcode.' });
        }
        const { userId, suspended } = body;
        const u = await getJSON(st.users, userId);
        if (!u) return respond(404, { ok: false, error: 'User not found.' });
        u.suspended = Boolean(suspended);
        await setJSON(st.users, userId, u);
        return respond(200, { ok: true, user: sanitizeUser(u) });
      }

      case 'admin_list_restaurants': {
        if (!verifyAdmin(event, body)) {
          return respond(403, { ok: false, error: 'Invalid admin passcode.' });
        }
        const restIds = (await getJSON(st.indexes, 'all_restaurants', [])) || [];
        const restaurants = [];
        for (const id of restIds) {
          const r = await getJSON(st.restaurants, id);
          const u = await getJSON(st.users, id);
          if (r) {
            restaurants.push({
              ...r,
              email: u?.email || '',
              supportId: u?.supportId || '',
              suspended: Boolean(u?.suspended)
            });
          }
        }
        return respond(200, { ok: true, restaurants });
      }

      case 'admin_list_support_threads': {
        if (!verifyAdmin(event, body)) {
          return respond(403, { ok: false, error: 'Invalid admin passcode.' });
        }
        const threadUserIds = (await getJSON(st.indexes, 'support_threads', [])) || [];
        const conversations = [];
        for (const uid of threadUserIds) {
          const u = await getJSON(st.users, uid);
          const guestMeta = !u ? await getJSON(st.support, `guest_meta_${uid}`, {}) : {};
          const messages = (await getJSON(st.support, `thread_${uid}`, [])) || [];
          conversations.push({
            userId: uid,
            email: u?.email || guestMeta?.email || uid,
            guestName: guestMeta?.name || '',
            guest: Boolean(guestMeta?.guest),
            supportId: u?.supportId || '',
            role: u?.activeRole || (guestMeta?.guest ? 'Guest' : 'user'),
            messages,
            lastMessage: messages.length ? messages[messages.length - 1] : null
          });
        }
        return respond(200, { ok: true, conversations });
      }

      case 'admin_list_reports': {
        if (!verifyAdmin(event, body)) {
          return respond(403, { ok: false, error: 'Invalid admin passcode.' });
        }
        const allReports = (await getJSON(st.reports, 'all_reports', [])) || [];
        return respond(200, { ok: true, reports: allReports });
      }

      case 'admin_resolve_report': {
        if (!verifyAdmin(event, body)) {
          return respond(403, { ok: false, error: 'Invalid admin passcode.' });
        }
        const { reportId, status, suspendChef } = body;
        const allReports = (await getJSON(st.reports, 'all_reports', [])) || [];
        const rep = allReports.find((r) => r.id === reportId);
        if (!rep) return respond(404, { ok: false, error: 'Report not found.' });

        rep.status = status === 'upheld' ? 'upheld' : 'dismissed';
        rep.resolvedAt = Date.now();
        await setJSON(st.reports, 'all_reports', allReports);

        if (suspendChef) {
          const chefUser = await getJSON(st.users, rep.chefId);
          if (chefUser) {
            chefUser.suspended = true;
            await setJSON(st.users, rep.chefId, chefUser);
          }
        }
        await recomputeChefStatus(st, rep.chefId);
        return respond(200, { ok: true, report: rep });
      }

      case 'get_user_notifications': {
        const user = requireAuth();
        const result = await loadUserNotifications(st, user);
        return respond(200, { ok: true, ...result });
      }
      case 'mark_notifications_read': {
        const user = requireAuth();
        const notifications = (await getJSON(st.notifications, `user_${user.id}`, [])) || [];
        const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
        let changed = false;
        for (const n of notifications) if ((!ids.length || ids.includes(n.id)) && !n.read) { n.read = true; changed = true; }
        if (changed) await setJSON(st.notifications, `user_${user.id}`, notifications);
        const readState = (await getJSON(st.notifications, `read_${user.id}`, {})) || {};
        if (!ids.length) readState.allAt = Date.now();
        else readState.ids = [...new Set([...ids.filter(id => id.startsWith('bc_')), ...(Array.isArray(readState.ids) ? readState.ids : [])])].slice(0, 300);
        await setJSON(st.notifications, `read_${user.id}`, readState);
        const result = await loadUserNotifications(st, user);
        return respond(200, { ok: true, unread: result.unread });
      }
      case 'admin_get_platform_stats': {
        if (!verifyAdmin(event, body)) return respond(403, { ok: false, error: 'Invalid admin passcode.' });
        const [chefIds, clientIds, restaurantIds, reportList] = await Promise.all([getJSON(st.indexes, 'all_chefs', []), getJSON(st.indexes, 'all_clients', []), getJSON(st.indexes, 'all_restaurants', []), getJSON(st.reports, 'all_reports', [])]);
        const ids = [...new Set([...(chefIds||[]), ...(clientIds||[]), ...(restaurantIds||[])])];
        const profiles = await Promise.all(ids.map(async id => {
          const u = await getJSON(st.users, id);
          const [c, cl, r] = await Promise.all([getJSON(st.chefs,id),getJSON(st.clients,id),getJSON(st.restaurants,id)]);
          return { user:u, profile:(u?.activeRole==='chef'?c:u?.activeRole==='restaurant'?r:cl)||c||r||cl||{} };
        }));
        const countries = {}, genders = { male:0, female:0, other:0, notSet:0 };
        for (const x of profiles) {
          const country = String(x.profile.country || x.user?.country || 'Not set').trim() || 'Not set'; countries[country] = (countries[country] || 0) + 1;
          const g = String(x.profile.gender || x.user?.gender || '').trim().toLowerCase();
          if (g === 'male') genders.male++; else if (g === 'female') genders.female++; else if (g) genders.other++; else genders.notSet++;
        }
        const users = profiles.map(x=>x.user).filter(Boolean);
        return respond(200,{ok:true,totals:{users:users.length,chefs:(chefIds||[]).length,clients:(clientIds||[]).length,restaurants:(restaurantIds||[]).length,suspended:users.filter(u=>u.suspended).length,verified:users.filter(u=>u.verification?.status==='active').length,openReports:(reportList||[]).filter(r=>r.status==='open').length,reports:(reportList||[]).length},countries,genders});
      }
      case 'admin_issue_recovery_code': {
        if (!verifyAdmin(event, body)) return respond(403,{ok:false,error:'Invalid admin passcode.'});
        const userId=String(body.userId||''); const user=await getJSON(st.users,userId);
        if(!user) return respond(404,{ok:false,error:'User not found.'});
        const code=String(crypto.randomInt(100000,1000000)); user.resetCode=code; user.resetExpiresAt=Date.now()+15*60*1000; await setJSON(st.users,user.id,user);
        return respond(200,{ok:true,email:user.email,code,expiresInMinutes:15,message:'One-time recovery code issued. Share it with the account owner through your verified support conversation.'});
      }

      case 'admin_set_verification': {
        if (!verifyAdmin(event, body)) return respond(403,{ok:false,error:'Invalid admin passcode.'});
        const query=String(body.userQuery||'').trim(); let userId=query;
        if(query.includes('@')) { const idx=await getJSON(st.indexes,`email_${query.toLowerCase()}`); userId=idx?.userId; }
        else if(/^[A-Z]{2}\d{8}$/i.test(query)) { const idx=await getJSON(st.indexes,`support_${query.toUpperCase()}`); userId=idx?.userId; }
        const user=await getJSON(st.users,userId); if(!user) return respond(404,{ok:false,error:'User not found.'});
        const tier=body.tier==='gold'?'gold':'blue', duration=['3m','6m','lifetime'].includes(body.duration)?body.duration:'3m', method=body.method==='paid'?'paid':'free';
        if(tier==='blue'&&duration==='lifetime') return respond(400,{ok:false,error:'Lifetime verification is available for Gold only.'});
        const pendingMs=method==='paid'?7*24*60*60*1000:30*60*1000;
        user.verification={tier,duration,method,price:Math.max(0,Number(body.price||0)),status:'pending',requestedAt:Date.now(),pendingUntil:Date.now()+pendingMs,expiresAt:null};
        await setJSON(st.users,user.id,user);
        await addUserNotification(st,user.id,{title:'Verification request received',body:`Your ${tier==='gold'?'Gold':'Blue'} verification is pending. We’ll update you when the review period is complete.`,type:'verification_pending'});
        return respond(200,{ok:true,user:sanitizeUser(user),message:`${tier.toUpperCase()} verification pending for ${method==='paid'?'7 days':'30 minutes'}.`});
      }

      case 'admin_get_notification_profile': {
        if (!verifyAdmin(event, body)) return respond(403,{ok:false,error:'Invalid admin passcode.'});
        const profile=(await getJSON(st.notificationSettings,'profile',{}))||{};
        return respond(200,{ok:true,profile:{name:profile.name||'Monica’sCook Support',photo:profile.photo||''}});
      }
      case 'admin_set_notification_profile': {
        if (!verifyAdmin(event, body)) return respond(403,{ok:false,error:'Invalid admin passcode.'});
        const name=String(body.name||'').trim().slice(0,80), photo=String(body.photo||'').trim();
        if(photo.length>450000) return respond(400,{ok:false,error:'Profile picture is too large. Please use an image under about 300 KB.'});
        if(!name) return respond(400,{ok:false,error:'Admin display name is required.'});
        if(photo && !/^https:\/\//i.test(photo) && !/^data:image\/(png|jpeg|webp);base64,/i.test(photo)) return respond(400,{ok:false,error:'Use a valid image URL or image data.'});
        const profile={name,photo}; await setJSON(st.notificationSettings,'profile',profile); return respond(200,{ok:true,profile});
      }
      case 'admin_send_notification': {
        if (!verifyAdmin(event, body)) return respond(403,{ok:false,error:'Invalid admin passcode.'});
        const message=String(body.message||body.body||body.text||'').trim().slice(0,2000);
        const title=(String(body.title||body.subject||'').trim()||'Message from Monica’sCook').slice(0,120);
        if(!message) return respond(400,{ok:false,error:'Please write a message before sending.'});
        const profile=(await getJSON(st.notificationSettings,'profile',{}))||{};
        const senderName=profile.name||'Monica’sCook Support', senderPhoto=profile.photo||'';
        // Direct message to one member (by user ID, email or Support ID).
        const query=String(body.userId||body.userQuery||'').trim();
        if(query){
          let userId=query;
          if(query.includes('@')){const idx=await getJSON(st.indexes,`email_${query.toLowerCase()}`);userId=idx?.userId;}
          else if(/^[A-Z]{2}\d{8}$/i.test(query)){const idx=await getJSON(st.indexes,`support_${query.toUpperCase()}`);userId=idx?.userId;}
          const target=userId&&await getJSON(st.users,userId);
          if(!target) return respond(404,{ok:false,error:'User not found.'});
          await addUserNotification(st,target.id,{title,body:message,type:'admin',senderName,senderPhoto});
          return respond(200,{ok:true,sent:1});
        }
        const audience=normalizeAudience(body.target||body.audience);
        const countryTarget=String(body.countryTarget||body.country||'All Countries').trim()||'All Countries';
        const [chefIds,clientIds,restaurantIds]=await Promise.all([getJSON(st.indexes,'all_chefs',[]),getJSON(st.indexes,'all_clients',[]),getJSON(st.indexes,'all_restaurants',[])]);
        const sent=audience==='chefs'?(chefIds||[]).length:audience==='clients'?(clientIds||[]).length:audience==='restaurants'?(restaurantIds||[]).length:new Set([...(chefIds||[]),...(clientIds||[]),...(restaurantIds||[])]).size;
        const item=await addBroadcastNotification(st,{title,body:message,type:'admin',audience,countryTarget,senderName,senderPhoto});
        return respond(200,{ok:true,sent,notification:item});
      }
      case 'admin_list_notifications': {
        if (!verifyAdmin(event, body)) return respond(403,{ok:false,error:'Invalid admin passcode.'});
        return respond(200,{ok:true,notifications:(await getJSON(st.notifications,'broadcasts',[]))||[]});
      }
      case 'admin_delete_notification': {
        if (!verifyAdmin(event, body)) return respond(403,{ok:false,error:'Invalid admin passcode.'});
        const id=String(body.id||body.notificationId||'');
        const list=((await getJSON(st.notifications,'broadcasts',[]))||[]).filter(b=>b.id!==id);
        await setJSON(st.notifications,'broadcasts',list);
        return respond(200,{ok:true});
      }
      case 'admin_toggle_restaurant_open': {
        if (!verifyAdmin(event, body)) return respond(403,{ok:false,error:'Invalid admin passcode.'});
        const userId=String(body.userId||''), profile=await getJSON(st.restaurants,userId);
        if(!profile) return respond(404,{ok:false,error:'Restaurant not found.'});
        profile.isOpen=Boolean(body.isOpen); profile.openStatusUpdatedAt=Date.now(); await setJSON(st.restaurants,userId,profile);
        return respond(200,{ok:true,restaurant:profile});
      }

      case 'check_notifications': {
        const user = requireAuth();
        const [asChefIdsRaw, asClientIdsRaw] = await Promise.all([
          getJSON(st.indexes, `chef_bookings_${user.id}`, []),
          getJSON(st.indexes, `client_bookings_${user.id}`, [])
        ]);
        const bookingIds = Array.from(new Set([...(asChefIdsRaw || []), ...(asClientIdsRaw || [])]));
        const bookingsList = await Promise.all(bookingIds.map((id) => getJSON(st.bookings, id)));

        let latestEvent = null;
        for (const b of bookingsList) {
          if (!b) continue;
          const isChef = b.chefId === user.id;
          const msgs = Array.isArray(b.messages) ? b.messages : [];
          const lastMsg = msgs.length ? msgs[msgs.length - 1] : null;

          if (lastMsg && lastMsg.senderId !== user.id) {
            const ts = Number(lastMsg.createdAt || b.updatedAt || b.createdAt || 0);
            if (!latestEvent || ts > latestEvent.ts) {
              latestEvent = {
                key: `msg_${b.id}_${lastMsg.id || ts}`,
                ts,
                title: isChef ? `Message from ${b.clientName || 'Client'}` : `Message from ${b.chefName || 'Chef'}`,
                body: String(lastMsg.text || 'New booking message').slice(0, 120),
                view: 'bookings'
              };
            }
          }

          const statusTs = Number(b.updatedAt || b.createdAt || 0);
          if (isChef && b.status === 'pending') {
            if (!latestEvent || statusTs > latestEvent.ts) {
              latestEvent = {
                key: `bk_req_${b.id}_${statusTs}`,
                ts: statusTs,
                title: 'New Booking Request',
                body: `${b.clientName || 'A client'} requested you for ${b.eventDate || 'an event'}.`,
                view: 'bookings'
              };
            }
          } else if (!isChef && ['accepted', 'declined', 'completed'].includes(b.status)) {
            if (!latestEvent || statusTs > latestEvent.ts) {
              latestEvent = {
                key: `bk_st_${b.id}_${b.status}_${statusTs}`,
                ts: statusTs,
                title: `Booking ${b.status.toUpperCase()}`,
                body: `${b.chefName || 'Your chef'} updated your booking to ${b.status}.`,
                view: 'bookings'
              };
            }
          }
        }

        const thread = (await getJSON(st.support, `thread_${user.id}`, [])) || [];
        const lastSup = thread.length ? thread[thread.length - 1] : null;
        if (lastSup && lastSup.sender === 'support') {
          const supTs = Number(lastSup.createdAt || 0);
          if (!latestEvent || supTs > latestEvent.ts) {
            latestEvent = {
              key: `sup_${lastSup.id || supTs}`,
              ts: supTs,
              title: "Monica'sCook Support",
              body: String(lastSup.text || 'New reply from Support').slice(0, 120),
              view: 'support'
            };
          }
        }

        const storedNotifications = (await loadUserNotifications(st, user)).notifications;
        const unreadNotification = storedNotifications.find(n => !n.read);
        if (unreadNotification && (!latestEvent || Number(unreadNotification.createdAt||0) > latestEvent.ts)) latestEvent = { key: unreadNotification.id, ts: unreadNotification.createdAt, title: unreadNotification.senderName ? `${unreadNotification.senderName}: ${unreadNotification.title || 'New notification'}` : unreadNotification.title, body: unreadNotification.body, view: 'notifications' };
        return respond(200, { ok: true, latestEvent });
      }

      // --- Monica'sCook national-scale additions (additive; existing actions remain intact) ---
      case 'get_site_state': {
        const siteState = (await getJSON(st.siteState, 'current', {})) || {};
        const country = String(body.country || (currentUser && currentUser.country) || '').trim();
        const matchesTarget = (alert) => { const target = String(alert?.countryTarget || siteState.countryTarget || 'All Countries'); return !target || target === 'All Countries' || !country || target.toLowerCase() === country.toLowerCase(); };
        return respond(200, {
          ok: true,
          state: {
            emergency: matchesTarget(siteState.emergency) ? (siteState.emergency || null) : null,
            goodNews: matchesTarget(siteState.goodNews) ? (siteState.goodNews || null) : null,
            ads: (Array.isArray(siteState.ads) ? siteState.ads : []).filter(ad => ad.enabled !== false && matchesTarget(ad)),
            hotfix: siteState.hotfix || { css: '', js: '', version: 0 },
            countryTarget: siteState.countryTarget || 'All Countries',
            updatedAt: siteState.updatedAt || null
          }
        });
      }

      case 'admin_get_site_state': {
        if (!verifyAdmin(event, body)) return respond(403, { ok: false, error: 'Invalid admin passcode.' });
        return respond(200, { ok: true, state: (await getJSON(st.siteState, 'current', {})) || {} });
      }

      case 'admin_update_site_state': {
        if (!verifyAdmin(event, body)) return respond(403, { ok: false, error: 'Invalid admin passcode.' });
        const previous = (await getJSON(st.siteState, 'current', {})) || {};
        const next = { ...previous, updatedAt: Date.now() };
        if (body.emergency !== undefined) {
          const x = body.emergency;
          next.emergency = announcementEnabled(x) ? {
            enabled: true, title: String(x.title || 'Emergency Alert').slice(0, 120),
            message: String(x.message || '').slice(0, 1200),
            contentType: ['html','code'].includes(x.contentType) ? x.contentType : 'text',
            html: ['html','code'].includes(x.contentType) ? String(x.html || '').slice(0, 12000) : '',
            countryTarget: String(x.countryTarget || body.countryTarget || 'All Countries'),
            pinned: Boolean(x.pinned), dismissible: x.dismissible !== false, updatedAt: Date.now()
          } : null;
        }
        if (body.goodNews !== undefined) {
          const x = body.goodNews;
          next.goodNews = announcementEnabled(x) ? {
            enabled: true, title: String(x.title || 'Good News').slice(0, 120),
            message: String(x.message || '').slice(0, 1200),
            contentType: ['html','code'].includes(x.contentType) ? x.contentType : 'text',
            html: ['html','code'].includes(x.contentType) ? String(x.html || '').slice(0, 12000) : '',
            countryTarget: String(x.countryTarget || body.countryTarget || 'All Countries'),
            pinned: Boolean(x.pinned), dismissible: x.dismissible !== false, updatedAt: Date.now()
          } : null;
        }
        if (body.ads !== undefined) {
          if (!Array.isArray(body.ads) || body.ads.length > 20) return respond(400,{ok:false,error:'Provide up to 20 ad banners.'});
          next.ads = body.ads.map((ad,i)=>({id:String(ad.id||`ad_${i+1}`).slice(0,60),title:String(ad.title||'Advertisement').slice(0,120),message:String(ad.message||'').slice(0,500),imageUrl:/^https:\/\//i.test(String(ad.imageUrl||''))?String(ad.imageUrl).slice(0,1500):'',link:/^https:\/\//i.test(String(ad.link||''))?String(ad.link).slice(0,1500):'',countryTarget:String(ad.countryTarget||body.countryTarget||'All Countries'),enabled:ad.enabled!==false,updatedAt:Date.now()}));
        }
        if (body.countryTarget !== undefined) next.countryTarget = String(body.countryTarget || 'All Countries');
        if (body.hotfix !== undefined) {
          const h = body.hotfix || {};
          const css = String(h.css || '').slice(0, 50000);
          const js = String(h.js || '').slice(0, 20000);
          next.hotfix = { css, js, version: Number(previous.hotfix?.version || 0) + 1, updatedAt: Date.now() };
        }
        await setJSON(st.siteState, 'current', next);
        // Every new Command Center announcement also lands in members' Notification Center.
        const posted = [];
        for (const [key, label] of [['emergency', 'Emergency Alert'], ['goodNews', 'Good News']]) {
          if (body[key] === undefined) continue;
          const cur = next[key], prev = previous[key];
          if (!cur) continue;
          const sig = a => a ? `${a.title}|${a.message}|${a.html}|${a.countryTarget}` : '';
          if (sig(cur) === sig(prev)) continue;
          try {
            const text = cur.message || plainTextFromHTML(cur.html) || cur.title;
            posted.push(await addBroadcastNotification(st, { title: cur.title || label, body: text.slice(0, 2000), type: key === 'emergency' ? 'emergency' : 'good_news', audience: 'all', countryTarget: cur.countryTarget || 'All Countries' }));
          } catch (err) { console.error('Announcement notification error:', err && err.message); }
        }
        return respond(200, { ok: true, state: next, notificationsPosted: posted.length });
      }

      case 'restaurant_menu_list': {
        const restaurantId = String(body.restaurantId || (currentUser && currentUser.id) || '').trim();
        if (!restaurantId) return respond(400, { ok: false, error: 'Restaurant ID required.' });
        const ids = (await getJSON(st.indexes, `menu_items_${restaurantId}`, [])) || [];
        const restaurantProfile = await getJSON(st.restaurants, restaurantId);
        const items = (await Promise.all(ids.map((id) => getJSON(st.menu, id)))).filter((x) => x && !x.deleted)
          .map(x => ({ ...x, country: restaurantProfile?.country || x.country || 'Ghana', currency: currencyCodeForCountry(restaurantProfile?.country) || x.currency || 'GHS' }));
        return respond(200, { ok: true, items });
      }

      case 'restaurant_menu_save': {
        const user = requireAuth();
        if (!user.roles.includes('restaurant')) return respond(403, { ok: false, error: 'Restaurant account required.' });
        const itemId = String(body.itemId || `mi_${crypto.randomBytes(9).toString('hex')}`);
        const existing = await getJSON(st.menu, itemId);
        if (existing && existing.restaurantId !== user.id) return respond(403, { ok: false, error: 'Not authorized for this menu item.' });
        const name = String(body.name || '').trim();
        if (!name) return respond(400, { ok: false, error: 'Dish name is required.' });
        const photo = String(body.photo || existing?.photo || '').trim();
        if (photo.length > 1800000) return respond(413, { ok: false, error: 'Dish photo is too large. Please compress it first.' });
        const variants = Array.isArray(body.variants) ? body.variants.slice(0, 40).map(v => ({
          name: String(v.name || '').trim().slice(0, 80), priceDelta: Math.max(0, Number(v.priceDelta || 0))
        })).filter(v => v.name) : [];
        const restaurantProfile = await getJSON(st.restaurants, user.id);
        const item = {
          id: itemId, restaurantId: user.id, country: restaurantProfile?.country || 'Ghana', name: name.slice(0, 140),
          category: String(body.category || 'Main dishes').slice(0, 80),
          description: String(body.description || '').slice(0, 1200),
          photo, price: Math.max(0, Number(body.price || 0)), currency: String(currencyCodeForCountry(restaurantProfile?.country) || body.currency || 'GHS').slice(0, 8),
          variants, available: body.available !== false, updatedAt: Date.now(), createdAt: existing?.createdAt || Date.now()
        };
        await setJSON(st.menu, itemId, item);
        const ids = (await getJSON(st.indexes, `menu_items_${user.id}`, [])) || [];
        if (!ids.includes(itemId)) ids.unshift(itemId);
        await setJSON(st.indexes, `menu_items_${user.id}`, ids);
        return respond(200, { ok: true, item });
      }

      case 'restaurant_menu_delete': {
        const user = requireAuth();
        const item = await getJSON(st.menu, String(body.itemId || ''));
        if (!item) return respond(404, { ok: false, error: 'Menu item not found.' });
        if (item.restaurantId !== user.id) return respond(403, { ok: false, error: 'Not authorized.' });
        item.deleted = true; item.available = false; item.updatedAt = Date.now();
        await setJSON(st.menu, item.id, item);
        return respond(200, { ok: true });
      }

      case 'create_restaurant_order': {
        const user = requireAuth();
        const restaurantId = String(body.restaurantId || '').trim();
        const restaurant = await getJSON(st.restaurants, restaurantId);
        const restaurantOwner = await getJSON(st.users, restaurantId);
        if (!restaurant || !restaurantOwner || restaurantOwner.suspended) return respond(404, { ok: false, error: 'Restaurant not found.' });
        if (restaurant.isOpen === false) return respond(409, { ok:false, error:'This restaurant is currently closed and is not accepting new orders.' });
        if (!Array.isArray(body.items) || !body.items.length || body.items.length > 50) return respond(400, { ok: false, error: 'Select at least one menu item.' });
        const clientPhone = String(body.phone || '').trim().slice(0, 32);
        const destination = String(body.destination || '').trim().slice(0, 240);
        if (!clientPhone || clientPhone.replace(/\D/g, '').length < 7) return respond(400, { ok: false, error: 'Enter a valid contact phone number so the delivery person can reach you.' });
        if (!destination || destination.length < 4) return respond(400, { ok: false, error: 'Enter your delivery destination.' });
        const menuIds = (await getJSON(st.indexes, `menu_items_${restaurantId}`, [])) || [];
        const orderItems = [];
        for (const line of body.items) {
          const itemId = String(line.itemId || '');
          if (!menuIds.includes(itemId)) return respond(400, { ok: false, error: 'One of the selected dishes is unavailable.' });
          const item = await getJSON(st.menu, itemId);
          if (!item || item.deleted || !item.available) return respond(400, { ok: false, error: 'One of the selected dishes is unavailable.' });
          const variantName = String(line.variantName || 'Standard');
          const variant = (item.variants || []).find(v => v.name === variantName);
          if (variantName !== 'Standard' && !variant) return respond(400, { ok: false, error: 'Invalid dish variant.' });
          const quantity = Math.max(1, Math.min(50, Number(line.quantity || 1)));
          const unitPrice = Number(item.price || 0) + Number(variant?.priceDelta || 0);
          orderItems.push({ itemId, name: item.name, photo: item.photo, variantName, quantity, unitPrice, currency: item.currency });
        }
        const total = orderItems.reduce((sum, x) => sum + x.unitPrice * x.quantity, 0);
        const orderId = `MC-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        const order = {
          id: orderId, restaurantId, restaurantName: restaurant.name, restaurantPhoto: restaurant.profilePic || '', restaurantCountry: restaurant.country || '',
          clientId: user.id, clientName: (await getJSON(st.clients, user.id))?.name || user.email, clientPhone,
          items: orderItems, total, currency: orderItems[0]?.currency || 'GHS',
          status: 'accepted', trackingStage: 'accepted', handoverPin: String(crypto.randomInt(100000, 1000000)),
          handoverVerified: false, origin: restaurant.location || '', destination, messages: [], reviewed: false,
          createdAt: Date.now(), updatedAt: Date.now(), events: [{ stage: 'accepted', at: Date.now(), location: restaurant.location || '' }]
        };
        await setJSON(st.orders, orderId, order);
        const restaurantOrders = (await getJSON(st.indexes, `restaurant_orders_${restaurantId}`, [])) || [];
        restaurantOrders.unshift(orderId); await setJSON(st.indexes, `restaurant_orders_${restaurantId}`, restaurantOrders);
        const clientOrders = (await getJSON(st.indexes, `client_orders_${user.id}`, [])) || [];
        clientOrders.unshift(orderId); await setJSON(st.indexes, `client_orders_${user.id}`, clientOrders);
        const allOrderIds = (await getJSON(st.indexes, 'all_restaurant_order_ids', [])) || [];
        allOrderIds.unshift(orderId); await setJSON(st.indexes, 'all_restaurant_order_ids', allOrderIds);
        const clientProf = (await getJSON(st.clients, user.id)) || {};
        await safeNotify(st, restaurantId, {
          title: 'New restaurant order 🛒',
          body: `${order.clientName} ordered ${orderItems.map(i => `${i.name} × ${i.quantity}`).join(', ').slice(0, 400)} · Total ${order.currency} ${Number(total).toLocaleString()}. Deliver to: ${destination}. Phone: ${clientPhone}. Order ID: ${orderId}.`,
          type: 'order_new', view: 'bookings', refId: orderId,
          senderName: order.clientName, senderPhoto: clientProf.profilePic || ''
        });
        return respond(200, { ok: true, order: { ...order, handoverPin: null } });
      }

      case 'get_my_restaurant_orders': {
        const user = requireAuth();
        const ids = [...new Set([
          ...((await getJSON(st.indexes, `client_orders_${user.id}`, [])) || []),
          ...((await getJSON(st.indexes, `restaurant_orders_${user.id}`, [])) || [])
        ])];
        const orders = (await Promise.all(ids.map(id => getJSON(st.orders, id)))).filter(Boolean)
          .map(o => ({ ...o, handoverPin: null, viewerRole: o.clientId === user.id ? 'client' : 'restaurant' }))
          .sort((a,b) => b.updatedAt - a.updatedAt);
        return respond(200, { ok: true, orders });
      }

      case 'update_restaurant_order_status': {
        const user = requireAuth();
        const order = await getJSON(st.orders, String(body.orderId || ''));
        if (!order) return respond(404, { ok: false, error: 'Order not found.' });
        const restaurantOrderIds = order.restaurantId === user.id ? [] : ((await getJSON(st.indexes, `restaurant_orders_${user.id}`, [])) || []);
        const isRestaurant = order.restaurantId === user.id || restaurantOrderIds.includes(order.id);
        const isClient = order.clientId === user.id;
        if (!isRestaurant && !isClient) return respond(403, { ok: false, error: 'Not authorized for this order.' });
        const next = String(body.status || '');
        if (['preparing', 'on_the_way', 'ready'].includes(next)) {
          if (!isRestaurant || !['accepted', 'preparing', 'on_the_way'].includes(order.status)) return respond(400, { ok: false, error: 'Invalid order progress update.' });
          order.status = next; order.trackingStage = next;
        } else if (next === 'completed') {
          // The customer taps "Received" once the order arrives; no handover PIN needed.
          if (!isClient) return respond(403, { ok: false, error: 'Only the customer can confirm they received this order.' });
          if (!['accepted', 'preparing', 'on_the_way', 'ready'].includes(order.status)) return respond(400, { ok: false, error: 'This order is not active.' });
          order.status = 'completed'; order.trackingStage = 'completed'; order.receivedConfirmed = true; order.receivedAt = Date.now();
        } else if (next === 'cancelled') {
          if (!isClient || !['accepted', 'preparing'].includes(order.status)) return respond(400, { ok: false, error: 'This order can no longer be cancelled.' });
          order.status = 'cancelled'; order.trackingStage = 'cancelled';
        } else return respond(400, { ok: false, error: 'Unsupported order status.' });
        order.updatedAt = Date.now();
        order.events = order.events || []; order.events.push({ stage: order.status, at: order.updatedAt, location: String(body.location || '').slice(0, 240) });
        await setJSON(st.orders, order.id, order);
        {
          const stageText = { preparing: 'is preparing your order 👩‍🍳', on_the_way: 'sent your order — it is on the way 🚗', ready: 'marked your order ready 🍽️' };
          if (isRestaurant && stageText[order.status]) {
            await safeNotify(st, order.clientId, { title: `Order ${order.status.replace(/_/g, ' ')}`, body: `${order.restaurantName || 'The restaurant'} ${stageText[order.status]}. Order ID: ${order.id}. Tap "Received" when it arrives.`, type: 'order_status', view: 'bookings', refId: order.id, senderName: order.restaurantName || 'Restaurant', senderPhoto: order.restaurantPhoto || '' });
          } else if (isClient && ['completed', 'cancelled'].includes(order.status)) {
            const clientProf = (await getJSON(st.clients, order.clientId)) || {};
            await safeNotify(st, order.restaurantId, { title: order.status === 'completed' ? 'Customer confirmed received ✅' : 'Order cancelled', body: order.status === 'completed' ? `${order.clientName || 'The customer'} confirmed they received order ${order.id}. It is now completed.` : `${order.clientName || 'The customer'} cancelled order ${order.id}.`, type: order.status === 'completed' ? 'order_received' : 'order_status', view: 'bookings', refId: order.id, senderName: order.clientName || 'Customer', senderPhoto: clientProf.profilePic || '' });
          }
        }
        return respond(200, { ok: true, order: { ...order, handoverPin: null } });
      }

      case 'send_restaurant_order_message': {
        const user = requireAuth();
        const orderId = String(body.orderId || '').trim();
        const order = await getJSON(st.orders, orderId);
        if (!order) return respond(404, { ok: false, error: 'Order not found.' });
        const restaurantOrderIds = order.restaurantId === user.id ? [] : ((await getJSON(st.indexes, `restaurant_orders_${user.id}`, [])) || []);
        if (![order.clientId, order.restaurantId].includes(user.id) && !restaurantOrderIds.includes(order.id)) return respond(403, { ok: false, error: 'You are not part of this order.' });
        const messageText = String(body.text || '').trim().slice(0, 1200);
        if (!messageText) return respond(400, { ok: false, error: 'Write a message before sending.' });
        order.messages = Array.isArray(order.messages) ? order.messages : [];
        order.messages.push({ id: `msg_${crypto.randomBytes(6).toString('hex')}`, senderId: user.id, senderRole: user.id === order.clientId ? 'Customer' : 'Restaurant', text: messageText, at: Date.now() });
        order.messages = order.messages.slice(-300);
        order.updatedAt = Date.now();
        await setJSON(st.orders, order.id, order);
        return respond(200, { ok: true, messages: order.messages });
      }

      case 'submit_restaurant_order_review': {
        const user = requireAuth();
        const orderId = String(body.orderId || '').trim();
        const order = await getJSON(st.orders, orderId);
        if (!order) return respond(404, { ok: false, error: 'Order not found.' });
        if (order.clientId !== user.id) return respond(403, { ok: false, error: 'Only the customer who placed this order can review it.' });
        if (order.status !== 'completed') return respond(400, { ok: false, error: 'You can review this restaurant after the order is completed.' });
        if (order.reviewed) return respond(409, { ok: false, error: 'You have already reviewed this order.' });
        const rating = Number(body.rating);
        const comment = String(body.comment || '').trim().slice(0, 1200);
        if (!Number.isInteger(rating) || rating < 1 || rating > 5) return respond(400, { ok: false, error: 'Choose a rating from 1 to 5 stars.' });
        if (!comment) return respond(400, { ok: false, error: 'Please write a short review.' });
        const reviews = (await getJSON(st.reviews, `restaurant_${order.restaurantId}`, [])) || [];
        reviews.unshift({ id: `rr_${crypto.randomBytes(7).toString('hex')}`, orderId, restaurantId: order.restaurantId, clientId: user.id, clientName: order.clientName || user.email, rating, comment, createdAt: Date.now() });
        await setJSON(st.reviews, `restaurant_${order.restaurantId}`, reviews.slice(0, 2000));
        order.reviewed = true; order.reviewedAt = Date.now(); order.updatedAt = Date.now();
        await setJSON(st.orders, order.id, order);
        return respond(200, { ok: true, message: 'Thank you for reviewing this restaurant.' });
      }

      case 'toggle_favorite': {
        const user = requireAuth();
        const kind = String(body.kind || ''); const targetId = String(body.targetId || '');
        if (!['chef', 'restaurant'].includes(kind) || !targetId || targetId === user.id) return respond(400, { ok: false, error: 'Invalid favorite.' });
        const key = `user_${user.id}`; const fav = (await getJSON(st.favorites, key, { chefs: [], restaurants: [] })) || { chefs: [], restaurants: [] };
        const field = kind === 'chef' ? 'chefs' : 'restaurants';
        fav[field] = Array.isArray(fav[field]) ? fav[field] : [];
        const saved = fav[field].includes(targetId);
        fav[field] = saved ? fav[field].filter(x => x !== targetId) : [targetId, ...fav[field]];
        await setJSON(st.favorites, key, fav);
        return respond(200, { ok: true, saved: !saved, favorites: fav });
      }

      case 'get_favorites': {
        const user = requireAuth();
        const favorites = (await getJSON(st.favorites, `user_${user.id}`, { chefs: [], restaurants: [] })) || { chefs: [], restaurants: [] };
        return respond(200, { ok: true, favorites });
      }

      case 'admin_list_bookings': {
        if (!verifyAdmin(event, body)) return respond(403, { ok: false, error: 'Invalid admin passcode.' });
        const chefIds = (await getJSON(st.indexes, 'all_chefs', [])) || [];
        const clientIds = (await getJSON(st.indexes, 'all_clients', [])) || [];
        const ids = new Set();
        for (const uid of [...chefIds, ...clientIds]) {
          for (const id of ((await getJSON(st.indexes, `chef_bookings_${uid}`, [])) || [])) ids.add(id);
          for (const id of ((await getJSON(st.indexes, `client_bookings_${uid}`, [])) || [])) ids.add(id);
        }
        const bookings = (await Promise.all([...ids].map(id => getJSON(st.bookings, id)))).filter(Boolean).sort((a,b)=>(b.updatedAt||b.createdAt)-(a.updatedAt||a.createdAt));
        return respond(200, { ok: true, bookings });
      }

      case 'admin_list_orders': {
        if (!verifyAdmin(event, body)) return respond(403, { ok: false, error: 'Invalid admin passcode.' });
        const keys = (await getJSON(st.indexes, 'all_restaurant_order_ids', [])) || [];
        const ids = new Set(keys);
        // Index lists are maintained per restaurant/client; combine all restaurant indexes.
        const restIds = (await getJSON(st.indexes, 'all_restaurants', [])) || [];
        for (const rid of restIds) for (const id of ((await getJSON(st.indexes, `restaurant_orders_${rid}`, [])) || [])) ids.add(id);
        const orders = (await Promise.all([...ids].map(id => getJSON(st.orders, id)))).filter(Boolean).sort((a,b)=>b.createdAt-a.createdAt);
        return respond(200, { ok: true, orders });
      }

      default:
        return respond(400, { ok: false, error: `Unknown action: ${action}` });
    }
  } catch (err) {
    if (err && err.status) {
      return respond(err.status, { ok: false, locked: Boolean(currentUser && currentUser.suspended), supportId: currentUser?.supportId || '', error: currentUser?.suspended ? '🔒 Your account is locked. Please contact Monica’sCook Support to request a review.' : err.message });
    }
    console.error('API Error:', err);
    return respond(500, { ok: false, error: 'Internal server error.' });
  }
};

function sanitizeUser(user) {
  return {
    id: user.id,
    email: user.email,
    supportId: user.supportId,
    roles: user.roles || ['client'],
    activeRole: user.activeRole || 'client',
    emailVerified: Boolean(user.emailVerified),
    createdAt: user.createdAt || null,
    lastSeenAt: user.lastSeenAt,
    suspended: Boolean(user.suspended),
    verification: user.verification || null
  };
}

function enrichBookingForViewer(booking, viewerId, chefProfile, clientProfile = null) {
  const isChef = booking.chefId === viewerId;
  const isClient = booking.clientId === viewerId;
  const revealWhatsapp =
    isClient &&
    !isChef &&
    (booking.status === 'accepted' || booking.status === 'completed') &&
    chefProfile &&
    chefProfile.whatsapp
      ? chefProfile.whatsapp
      : null;

  const cp = clientProfile || {};
  return {
    ...booking,
    chefName: (chefProfile && chefProfile.name) || booking.chefName || 'Chef',
    chefProfilePic: (chefProfile && chefProfile.profilePic) || booking.chefProfilePic || '',
    clientName: cp.name || booking.clientName || 'Client',
    clientProfilePic: cp.profilePic || booking.clientProfilePic || '',
    clientPhotos: Array.isArray(cp.photos) && cp.photos.length ? cp.photos.slice(0, 5) : (booking.clientPhotos || []),
    clientLocation: cp.location || booking.clientLocation || '',
    clientCountry: cp.country || booking.clientCountry || '',
    clientDietary: cp.dietary || booking.clientDietary || '',
    viewerRole: isChef ? 'chef' : 'client',
    chefWhatsapp: revealWhatsapp
  };
}
