const assert = require('assert');
const Module = require('module');

let lambdaConnected = false;
const memoryStores = new Map();

function getMockStore(name) {
  if (!lambdaConnected) {
    throw new Error('MissingBlobsEnvironmentError: connectLambda(event) was not called before getStore()!');
  }
  if (!memoryStores.has(name)) memoryStores.set(name, new Map());
  const map = memoryStores.get(name);
  return {
    async get(key, opts) {
      if (!map.has(key)) return null;
      const raw = map.get(key);
      return opts && opts.type === 'json' ? JSON.parse(raw) : raw;
    },
    async setJSON(key, val) {
      map.set(key, JSON.stringify(val));
    }
  };
}

const origRequire = Module.prototype.require;
Module.prototype.require = function (id) {
  if (id === '@netlify/blobs') {
    return {
      connectLambda(event) {
        if (!event) throw new Error('connectLambda requires event');
        lambdaConnected = true;
      },
      getStore: getMockStore
    };
  }
  return origRequire.apply(this, arguments);
};

process.env.SESSION_SECRET = 'test-secret-12345';
process.env.ADMIN_PASSCODE = 'admin-secret-999';

const { handler } = require('./netlify/functions/api');

async function callApi(payload, token = '', headers = {}) {
  lambdaConnected = false;
  const res = await handler({
    httpMethod: 'POST',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers
    },
    body: JSON.stringify(payload)
  });
  return { status: res.statusCode, data: JSON.parse(res.body) };
}

(async () => {
  console.log("Running Monica'sCook end-to-end tests...");

  const chefReg = await callApi({
    action: 'register',
    name: 'Chef Kwame',
    email: 'kwame@example.com',
    password: 'password123',
    role: 'chef'
  });
  assert.strictEqual(chefReg.data.ok, true);
  assert.match(chefReg.data.user.supportId, /^[A-HJ-NP-Z]{2}\d{8}$/);
  const chefToken = chefReg.data.token;
  const chefId = chefReg.data.user.id;

  const clientReg = await callApi({
    action: 'register',
    name: 'Ama Mensah',
    email: 'ama@example.com',
    password: 'password123',
    role: 'client',
    country: 'Nigeria'
  });
  assert.strictEqual(clientReg.data.ok, true);
  const clientToken = clientReg.data.token;
  const clientMe = await callApi({ action: 'get_me' }, clientToken);
  assert.strictEqual(clientMe.data.profiles.client.country, 'Nigeria');
  const clientProfileSaved = await callApi({ action: 'save_client_profile', name: 'Ama Mensah', country: 'Nigeria', gender: 'Female' }, clientToken);
  assert.strictEqual(clientProfileSaved.data.profile.gender, 'Female');

  const badAuth = await callApi({ action: 'get_me' }, 'short.token');
  assert.strictEqual(badAuth.status, 401);

  const usersStore = memoryStores.get('mc_users');
  const rawAma = JSON.parse(usersStore.get(clientReg.data.user.id));
  delete rawAma.supportId;
  usersStore.set(clientReg.data.user.id, JSON.stringify(rawAma));
  const meAfterLazy = await callApi({ action: 'get_me' }, clientToken);
  assert.match(meAfterLazy.data.user.supportId, /^[A-HJ-NP-Z]{2}\d{8}$/);

  await callApi(
    {
      action: 'save_chef_profile',
      name: 'Chef Kwame',
      country: 'Ghana',
      whatsapp: '+233240000001',
      location: 'Osu, Accra',
      lat: 5.556,
      lng: -0.182,
      cuisines: ['Jollof', 'Banku & Tilapia'],
      experienceYears: 6,
      priceMin: 300,
      priceMax: 1200,
      policies: '50% ingredient deposit on arrival.'
    },
    chefToken
  );

  const publicChefBefore = await callApi({ action: 'get_chef_detail', chefId }, clientToken);
  assert.strictEqual(publicChefBefore.data.chef.whatsapp, null);
  assert.strictEqual(publicChefBefore.data.chef.available, true);

  await callApi({ action: 'switch_role', role: 'restaurant' }, chefToken);
  await callApi(
    {
      action: 'save_restaurant_profile',
      name: 'Osu Chop Bar',
      country: 'Kenya',
      phone: '+233240000002',
      location: 'Oxford Street, Osu',
      deliveryHours: '10:00 AM - 9:00 PM',
      workingDays: ['Mon', 'Wed', 'Fri'],
      description: 'Fresh local dishes daily.'
    },
    chefToken
  );

  const restDetail = await callApi({ action: 'get_restaurant_detail', restaurantId: chefId });
  assert.strictEqual(restDetail.data.restaurant.location, 'Oxford Street, Osu');
  assert.strictEqual(restDetail.data.restaurant.deliveryHours, '10:00 AM - 9:00 PM');
  assert.deepStrictEqual(restDetail.data.restaurant.workingDays, ['Mon', 'Wed', 'Fri']);
  assert.strictEqual(restDetail.data.restaurant.description, 'Fresh local dishes daily.');

  const bk = await callApi(
    {
      action: 'create_booking',
      chefId,
      eventDate: 'Friday 7pm',
      guests: 4,
      notes: 'Anniversary dinner'
    },
    clientToken
  );
  const bookingId = bk.data.booking.id;

  const accepted = await callApi(
    { action: 'update_booking_status', bookingId, status: 'accepted' },
    chefToken
  );
  assert.strictEqual(accepted.data.booking.status, 'accepted');

  const publicChefBusy = await callApi({ action: 'get_chef_detail', chefId }, clientToken);
  assert.strictEqual(publicChefBusy.data.chef.available, false);
  assert.strictEqual(publicChefBusy.data.chef.whatsapp, '+233240000001');

  const blockedBk = await callApi(
    { action: 'create_booking', chefId, eventDate: 'Saturday', guests: 2 },
    clientToken
  );
  assert.strictEqual(blockedBk.status, 409);

  await callApi(
    { action: 'send_booking_message', bookingId, text: 'Looking forward to cooking for you!' },
    chefToken
  );
  await callApi(
    { action: 'update_booking_status', bookingId, status: 'completed' },
    clientToken
  );

  const publicChefFree = await callApi({ action: 'get_chef_detail', chefId }, clientToken);
  assert.strictEqual(publicChefFree.data.chef.available, true);

  await callApi(
    { action: 'submit_review', bookingId, rating: 5, comment: 'Amazing food!' },
    clientToken
  );
  for (let i = 0; i < 4; i++) {
    const bExtra = await callApi(
      { action: 'create_booking', chefId, eventDate: `Day ${i}`, guests: 2 },
      clientToken
    );
    await callApi(
      { action: 'update_booking_status', bookingId: bExtra.data.booking.id, status: 'accepted' },
      chefToken
    );
    await callApi(
      { action: 'update_booking_status', bookingId: bExtra.data.booking.id, status: 'completed' },
      clientToken
    );
    await callApi(
      { action: 'submit_review', bookingId: bExtra.data.booking.id, rating: 5, comment: 'Superb!' },
      clientToken
    );
  }
  const verifiedChef = await callApi({ action: 'get_chef_detail', chefId });
  assert.strictEqual(verifiedChef.data.chef.verified, true);
  assert.strictEqual(verifiedChef.data.chef.elite, false);

  await callApi(
    { action: 'admin_set_chef_badges', chefId, elite: true },
    '',
    { 'X-Admin-Passcode': 'admin-secret-999' }
  );
  const eliteChef = await callApi({ action: 'get_chef_detail', chefId });
  assert.strictEqual(eliteChef.data.chef.elite, true);

  await callApi({ action: 'send_support_message', text: 'Need help with my listing' }, clientToken);
  const supThread = await callApi({ action: 'get_support_thread' }, clientToken);
  assert.strictEqual(supThread.data.messages.length, 1);

  await callApi(
    { action: 'add_testimonial', rating: 5, text: 'Found an amazing chef in Accra!' },
    clientToken
  );
  const tms = await callApi({ action: 'get_testimonials' });
  assert.strictEqual(tms.data.testimonials.length, 1);

  const rep = await callApi(
    { action: 'report_chef', chefId, reason: 'Test report' },
    clientToken
  );
  assert.strictEqual(rep.data.message, "Thank you — we'll look into it.");

  // National-scale restaurant menu, cart/order sync, favorites and command-centre tests.
  const menuSaved = await callApi({
    action: 'restaurant_menu_save', name: 'Waakye Special', category: 'Local dishes',
    description: 'Rice and beans with sides', price: 50, currency: 'GHS',
    variants: [{ name: 'Chicken', priceDelta: 15 }, { name: 'Tilapia', priceDelta: 25 }]
  }, chefToken);
  assert.strictEqual(menuSaved.data.ok, true);
  assert.strictEqual(menuSaved.data.item.variants.length, 2);
  const menuList = await callApi({ action: 'restaurant_menu_list', restaurantId: chefId });
  assert.strictEqual(menuList.data.items.length, 1);
  assert.strictEqual(menuList.data.items[0].currency, 'KES');

  const missingPhoneOrder = await callApi({
    action: 'create_restaurant_order', restaurantId: chefId,
    destination: 'Adum, Kumasi', items: [{ itemId: menuSaved.data.item.id, variantName: 'Chicken', quantity: 1 }]
  }, clientToken);
  assert.strictEqual(missingPhoneOrder.status, 400);
  const restaurantOrder = await callApi({
    action: 'create_restaurant_order', restaurantId: chefId,
    phone: '+233241234567', destination: 'Adum, Kumasi', items: [{ itemId: menuSaved.data.item.id, variantName: 'Chicken', quantity: 2 }]
  }, clientToken);
  assert.strictEqual(restaurantOrder.data.ok, true);
  assert.strictEqual(restaurantOrder.data.order.total, 130);
  assert.strictEqual(restaurantOrder.data.order.handoverPin, null);
  assert.match(restaurantOrder.data.order.id, /^MC-/);
  const orderId = restaurantOrder.data.order.id;
  for (const status of ['preparing', 'on_the_way', 'ready']) {
    const moved = await callApi({ action: 'update_restaurant_order_status', orderId, status }, chefToken);
    assert.strictEqual(moved.data.order.status, status);
  }
  const clientOrderList = await callApi({ action: 'get_my_restaurant_orders' }, clientToken);
  assert.strictEqual(clientOrderList.data.orders[0].handoverPin, null);
  const restaurantCannotReceive = await callApi({ action: 'update_restaurant_order_status', orderId, status: 'completed' }, chefToken);
  assert.strictEqual(restaurantCannotReceive.status, 403);
  const legacyOrderStore = memoryStores.get('mc_orders');
  const legacyOrder = JSON.parse(legacyOrderStore.get(orderId)); legacyOrder.restaurantId = 'legacy_restaurant_profile_id'; legacyOrderStore.set(orderId, JSON.stringify(legacyOrder));
  const completedOrder = await callApi({ action: 'update_restaurant_order_status', orderId, status: 'completed' }, clientToken);
  assert.strictEqual(completedOrder.data.order.status, 'completed');
  assert.strictEqual(completedOrder.data.order.receivedConfirmed, true);
  const restaurantInbox = await callApi({ action: 'get_user_notifications' }, chefToken);
  assert.ok(restaurantInbox.data.notifications.some(n => n.type === 'order_new' && n.refId === orderId));
  assert.ok(restaurantInbox.data.notifications.some(n => n.type === 'booking_new'));
  const customerInbox = await callApi({ action: 'get_user_notifications' }, clientToken);
  assert.ok(customerInbox.data.notifications.some(n => n.type === 'order_status' && n.refId === orderId));
  const orderMsg = await callApi({ action: 'send_restaurant_order_message', orderId, text: 'I am at the front gate.' }, clientToken);
  assert.strictEqual(orderMsg.data.messages.length, 1);
  const legacyRestaurantChat = await callApi({ action: 'send_restaurant_order_message', orderId, text: 'Restaurant account ownership confirmed.' }, chefToken);
  assert.strictEqual(legacyRestaurantChat.data.messages.length, 2);
  const restoredOrder = JSON.parse(legacyOrderStore.get(orderId)); restoredOrder.restaurantId = chefId; legacyOrderStore.set(orderId, JSON.stringify(restoredOrder));
  const restaurantOrderView = await callApi({ action: 'get_my_restaurant_orders' }, chefToken);
  assert.strictEqual(restaurantOrderView.data.orders[0].clientPhone, '+233241234567');
  const orderReview = await callApi({ action: 'submit_restaurant_order_review', orderId, rating: 5, comment: 'Delicious food and smooth delivery.' }, clientToken);
  assert.strictEqual(orderReview.data.ok, true);
  const reviewedRestaurant = await callApi({ action: 'get_restaurant_detail', restaurantId: chefId });
  assert.strictEqual(reviewedRestaurant.data.reviews.length, 1);
  assert.strictEqual(reviewedRestaurant.data.restaurant.averageRating, 5);
  const duplicateOrderReview = await callApi({ action: 'submit_restaurant_order_review', orderId, rating: 5, comment: 'Duplicate review.' }, clientToken);
  assert.strictEqual(duplicateOrderReview.status, 409);
  const closedRestaurant = await callApi({ action: 'admin_toggle_restaurant_open', userId: chefId, isOpen: false }, '', { 'X-Admin-Passcode': 'admin-secret-999' });
  assert.strictEqual(closedRestaurant.data.restaurant.isOpen, false);
  const closedOrderAttempt = await callApi({ action: 'create_restaurant_order', restaurantId: chefId, phone: '+233241234567', destination: 'Adum, Kumasi', items: [{ itemId: menuSaved.data.item.id, variantName: 'Chicken', quantity: 1 }] }, clientToken);
  assert.strictEqual(closedOrderAttempt.status, 409);
  await callApi({ action: 'admin_toggle_restaurant_open', userId: chefId, isOpen: true }, '', { 'X-Admin-Passcode': 'admin-secret-999' });

  const editedMenu = await callApi({ action: 'restaurant_menu_save', itemId: menuSaved.data.item.id, name: 'Waakye Special Updated', price: 55, variants: [{ name: 'Chicken', priceDelta: 18 }] }, chefToken);
  assert.strictEqual(editedMenu.data.item.name, 'Waakye Special Updated');
  assert.strictEqual((await callApi({ action: 'get_my_restaurant_orders' }, clientToken)).data.orders[0].items[0].unitPrice, 65);
  await callApi({ action: 'restaurant_menu_delete', itemId: menuSaved.data.item.id }, chefToken);
  assert.strictEqual((await callApi({ action: 'restaurant_menu_list', restaurantId: chefId })).data.items.length, 0);

  const fav = await callApi({ action: 'toggle_favorite', kind: 'restaurant', targetId: chefId }, clientToken);
  assert.strictEqual(fav.data.saved, true);
  const favList = await callApi({ action: 'get_favorites' }, clientToken);
  assert.deepStrictEqual(favList.data.favorites.restaurants, [chefId]);

  const stateUpdate = await callApi({
    action: 'admin_update_site_state',
    emergency: { enabled: true, title: 'Test Alert', message: 'Test national alert', countryTarget: 'Ghana', dismissible: true },
    goodNews: { enabled: true, title: 'Good News', contentType: 'html', html: '<h2>Welcome</h2><p><strong>HTML announcement</strong></p><script>alert(1)</script>', countryTarget: 'All Countries' },
    hotfix: { css: '.test{display:block}', js: 'window.__mcTestHotfix = true;' }
  }, '', { 'X-Admin-Passcode': 'admin-secret-999' });
  assert.strictEqual(stateUpdate.data.ok, true);
  const siteState = await callApi({ action: 'get_site_state', country: 'Ghana' });
  assert.strictEqual(siteState.data.state.emergency.title, 'Test Alert');
  assert.strictEqual(siteState.data.state.goodNews.contentType, 'html');
  assert.ok(siteState.data.state.goodNews.html.includes('<h2>Welcome</h2>'));
  assert.strictEqual(siteState.data.state.hotfix.version, 1);
  const countryFilteredState = await callApi({ action: 'get_site_state', country: 'Nigeria' });
  assert.strictEqual(countryFilteredState.data.state.emergency, null);
  const deniedProfile = await callApi({ action: 'admin_get_user_profile', userId: clientReg.data.user.id });
  assert.strictEqual(deniedProfile.status, 403);
  const adminProfile = await callApi({ action: 'admin_get_user_profile', userId: clientReg.data.user.id }, '', { 'X-Admin-Passcode': 'admin-secret-999' });
  assert.strictEqual(adminProfile.data.ok, true);
  assert.strictEqual(adminProfile.data.profile.name, 'Ama Mensah');
  assert.strictEqual(adminProfile.data.profile.country, 'Nigeria');
  assert.strictEqual(adminProfile.data.profile.gender, 'Female');
  assert.ok(adminProfile.data.profile.recentVisits.length >= 1);
  assert.strictEqual(adminProfile.data.orders.some(o => o.id === orderId), true);
  assert.strictEqual(adminProfile.data.orders.find(o => o.id === orderId).phone, '+233241234567');

  const orderAdmin = await callApi({ action: 'admin_list_orders' }, '', { 'X-Admin-Passcode': 'admin-secret-999' });
  assert.strictEqual(orderAdmin.data.orders.some(o => o.id === orderId), true);
  const bookingAdmin = await callApi({ action: 'admin_list_bookings' }, '', { 'X-Admin-Passcode': 'admin-secret-999' });
  assert.strictEqual(bookingAdmin.data.bookings.some(o => o.id === bookingId), true);


  // Platform overview, notification centre, guest support, verification and ad banner regression tests.
  const stats = await callApi({ action: 'admin_get_platform_stats' }, '', { 'X-Admin-Passcode': 'admin-secret-999' });
  assert.strictEqual(stats.data.ok, true);
  assert.ok(stats.data.totals.users >= 2);
  assert.ok(stats.data.countries.Nigeria >= 1);
  assert.strictEqual(typeof stats.data.genders.female, 'number');

  const guestTicket = await callApi({ action: 'guest_support_message', name: 'Guest User', email: 'guest@example.com', message: 'I need help creating my account.' });
  assert.strictEqual(guestTicket.data.ok, true);
  const adminThreads = await callApi({ action: 'admin_list_support_threads' }, '', { 'X-Admin-Passcode': 'admin-secret-999' });
  assert.ok(adminThreads.data.conversations.some(c => c.userId === guestTicket.data.ticketId && c.guest));

  await callApi({ action: 'admin_set_notification_profile', name: 'Monica Support', photo: '' }, '', { 'X-Admin-Passcode': 'admin-secret-999' });
  const manualNotification = await callApi({ action: 'admin_send_notification', title: 'Platform update', message: 'New features are available.', target: 'all' }, '', { 'X-Admin-Passcode': 'admin-secret-999' });
  assert.ok(manualNotification.data.sent >= 2);
  const userNotifications = await callApi({ action: 'get_user_notifications' }, clientToken);
  assert.ok(userNotifications.data.notifications.some(n => n.title === 'Welcome to Monica’sCook! 👋'));
  assert.ok(userNotifications.data.notifications.some(n => n.title === 'Platform update'));
  const platformNote = userNotifications.data.notifications.find(n => n.title === 'Platform update');
  assert.strictEqual(platformNote.senderName, 'Monica Support');
  const beforeOpen = userNotifications.data.unread;
  const openedOne = await callApi({ action: 'mark_notifications_read', ids: [platformNote.id] }, clientToken);
  assert.strictEqual(openedOne.data.unread, beforeOpen - 1);
  const commandPost = await callApi({ action: 'admin_update_site_state', goodNews: { title: 'Holiday promo', message: 'Free delivery this weekend!' } }, '', { 'X-Admin-Passcode': 'admin-secret-999' });
  assert.strictEqual(commandPost.data.state.goodNews.enabled, true);
  assert.strictEqual(commandPost.data.notificationsPosted, 1);
  assert.ok((await callApi({ action: 'get_user_notifications' }, chefToken)).data.notifications.some(n => n.title === 'Holiday promo' && !n.read));
  await callApi({ action: 'mark_notifications_read' }, clientToken);
  assert.strictEqual((await callApi({ action: 'get_user_notifications' }, clientToken)).data.unread, 0);

  const adState = await callApi({ action: 'admin_update_site_state', ads: [{ id: 'ad_test', title: 'Test Ad', message: 'Test sponsored banner', imageUrl: 'https://example.com/ad.jpg', link: 'https://example.com', countryTarget: 'Ghana', enabled: true }] }, '', { 'X-Admin-Passcode': 'admin-secret-999' });
  assert.strictEqual(adState.data.state.ads.length, 1);
  const codeAnnouncement = await callApi({ action: 'admin_update_site_state', goodNews: { enabled: true, title: 'Animated announcement', contentType: 'code', html: '<div class="test">Animated</div><style>.test{color:green}</style><script>document.body.dataset.ready="yes"</script>', countryTarget: 'All Countries' } }, '', { 'X-Admin-Passcode': 'admin-secret-999' });
  assert.strictEqual(codeAnnouncement.data.state.goodNews.contentType, 'code');
  const codeState = await callApi({ action: 'get_site_state', country: 'Ghana' });
  assert.ok(codeState.data.state.goodNews.html.includes('<script>'));

  const adsVisible = await callApi({ action: 'get_site_state', country: 'Ghana' });
  assert.strictEqual(adsVisible.data.state.ads[0].title, 'Test Ad');
  const adsHidden = await callApi({ action: 'get_site_state', country: 'Nigeria' });
  assert.strictEqual(adsHidden.data.state.ads.length, 0);

  const verificationStart = await callApi({ action: 'admin_set_verification', userQuery: clientReg.data.user.id, tier: 'gold', duration: '3m', method: 'free', price: 0 }, '', { 'X-Admin-Passcode': 'admin-secret-999' });
  assert.strictEqual(verificationStart.data.user.verification.status, 'pending');
  assert.strictEqual(verificationStart.data.user.verification.tier, 'gold');

  const recoveryCode = await callApi({ action: 'admin_issue_recovery_code', userId: clientReg.data.user.id }, '', { 'X-Admin-Passcode': 'admin-secret-999' });
  assert.match(recoveryCode.data.code, /^\d{6}$/);

  const suspended = await callApi({ action: 'admin_toggle_suspend', userId: clientReg.data.user.id, suspended: true }, '', { 'X-Admin-Passcode': 'admin-secret-999' });
  assert.strictEqual(suspended.data.user.suspended, true);
  const lockedAccess = await callApi({ action: 'get_me' }, clientToken);
  assert.strictEqual(lockedAccess.status, 403);
  assert.strictEqual(lockedAccess.data.locked, true);
  await callApi({ action: 'admin_toggle_suspend', userId: clientReg.data.user.id, suspended: false }, '', { 'X-Admin-Passcode': 'admin-secret-999' });

  console.log('ALL END-TO-END TESTS PASSED!');
})();
