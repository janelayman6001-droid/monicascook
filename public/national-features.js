/* Monica'sCook national features — additive extension. Existing v50 app.js remains intact. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const token = () => localStorage.getItem('mc_token') || '';
  const country = () => {
    try { const p = JSON.parse(localStorage.getItem('mc_cached_profiles') || '{}'); const u = JSON.parse(localStorage.getItem('mc_cached_user') || '{}'); const active = u.activeRole; return p?.[active]?.country || p?.client?.country || p?.restaurant?.country || p?.chef?.country || 'Ghana'; } catch { return 'Ghana'; }
  };
  const currencies = {
    Algeria:['دج','DZD'], Angola:['Kz','AOA'], Benin:['CFA','XOF'], Botswana:['P','BWP'], 'Burkina Faso':['CFA','XOF'], Burundi:['FBu','BIF'], 'Cabo Verde':['Esc','CVE'], Cameroon:['FCFA','XAF'], 'Central African Republic':['FCFA','XAF'], Chad:['FCFA','XAF'], Comoros:['CF','KMF'], 'Congo (Republic of the)':['FCFA','XAF'], 'Congo (Democratic Republic of the)':['FC','CDF'], 
    "Côte d'Ivoire":['CFA','XOF'], Djibouti:['Fdj','DJF'], Egypt:['E£','EGP'], 'Equatorial Guinea':['FCFA','XAF'], Eritrea:['Nfk','ERN'], Eswatini:['E','SZL'], Ethiopia:['Br','ETB'], Gabon:['FCFA','XAF'], Gambia:['D','GMD'], Ghana:['GH₵','GHS'], Guinea:['FG','GNF'], 'Guinea-Bissau':['CFA','XOF'], Kenya:['KSh','KES'], Lesotho:['L','LSL'], Liberia:['L$','LRD'], Libya:['LD','LYD'], Madagascar:['Ar','MGA'], Malawi:['MK','MWK'], Mali:['CFA','XOF'], Mauritania:['UM','MRU'], Mauritius:['Rs','MUR'], Morocco:['د.م.','MAD'], Mozambique:['MT','MZN'], Namibia:['N$','NAD'], Niger:['CFA','XOF'], Nigeria:['₦','NGN'], Rwanda:['FRw','RWF'], 'São Tomé and Príncipe':['Db','STN'], Senegal:['CFA','XOF'], Seychelles:['Rs','SCR'], 'Sierra Leone':['Le','SLE'], Somalia:['Sh','SOS'], 'South Africa':['R','ZAR'], 'South Sudan':['SSP','SSP'], Sudan:['SDG','SDG'], Tanzania:['TSh','TZS'], Togo:['CFA','XOF'], Tunisia:['DT','TND'], Uganda:['USh','UGX'], Zambia:['ZK','ZMW'], Zimbabwe:['ZiG','$'],
    'United Kingdom':['£','GBP'], 'United States':['$','USD'], Canada:['$','CAD'], Australia:['$','AUD'], 'New Zealand':['$','NZD'], 'Other (outside Africa)':['$','USD']
  };
  const currencySymbols = {GHS:'GH₵',NGN:'₦',KES:'KSh',ZAR:'R',GBP:'£',USD:'$',CAD:'$',AUD:'$',NZD:'$',EGP:'E£',XOF:'CFA',XAF:'FCFA',RWF:'FRw',UGX:'USh',TZS:'TSh',ZMW:'ZK',BWP:'P',NAD:'N$',LSL:'L',SZL:'E',LRD:'L$',SLE:'Le'};
  const currencyCodes = {Algeria:'DZD',Angola:'AOA',Benin:'XOF',Botswana:'BWP','Burkina Faso':'XOF',Burundi:'BIF','Cabo Verde':'CVE',Cameroon:'XAF','Central African Republic':'XAF',Chad:'XAF',Comoros:'KMF','Congo (Republic of the)':'XAF','Congo (Democratic Republic of the)':'CDF',"Côte d\'Ivoire":'XOF',Djibouti:'DJF',Egypt:'EGP','Equatorial Guinea':'XAF',Eritrea:'ERN',Eswatini:'SZL',Ethiopia:'ETB',Gabon:'XAF',Gambia:'GMD',Ghana:'GHS',Guinea:'GNF','Guinea-Bissau':'XOF',Kenya:'KES',Lesotho:'LSL',Liberia:'LRD',Libya:'LYD',Madagascar:'MGA',Malawi:'MWK',Mali:'XOF',Mauritania:'MRU',Mauritius:'MUR',Morocco:'MAD',Mozambique:'MZN',Namibia:'NAD',Niger:'XOF',Nigeria:'NGN',Rwanda:'RWF','São Tomé and Príncipe':'STN',Senegal:'XOF',Seychelles:'SCR','Sierra Leone':'SLE',Somalia:'SOS','South Africa':'ZAR','South Sudan':'SSP',Sudan:'SDG',Tanzania:'TZS',Togo:'XOF',Tunisia:'TND',Uganda:'UGX',Zambia:'ZMW',Zimbabwe:'USD','United Kingdom':'GBP','United States':'USD',Canada:'CAD',Australia:'AUD','New Zealand':'NZD','Other (outside Africa)':'USD'};
  const money = (amount, c = 'GHS') => { const symbol = currencySymbols[c] || Object.values(currencies).find(x => x[1] === c)?.[0] || (currencies[country()] || ['$','USD'])[0]; return `${symbol}${Number(amount || 0).toLocaleString()}`; };
  async function api(action, payload = {}, admin = false) {
    const headers = {'Content-Type':'application/json'};
    if (token()) headers.Authorization = `Bearer ${token()}`;
    const response = await fetch('/.netlify/functions/api', {method:'POST', headers, body:JSON.stringify({action,...payload})});
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) throw new Error(data.error || `Request failed (${response.status})`);
    return data;
  }
  function toast(msg) {
    const t = $('#toast');
    if (t) { t.textContent = msg; t.classList.remove('hidden'); setTimeout(() => t.classList.add('hidden'), 3000); }
  }

  // Live emergency/good-news state and admin hotfixes.
  let hotfixVersion = 0;
  // Allowlist HTML renderer for admin-authored announcements. Scripts, event handlers,
  // styles, embeds, forms and unsafe URL schemes are deliberately discarded.
  function safeAnnouncementHTML(input) {
    const allowed = new Set(['P','BR','STRONG','B','EM','I','U','UL','OL','LI','A','H1','H2','H3','H4','BLOCKQUOTE','CODE','SPAN']);
    const doc = new DOMParser().parseFromString(String(input || ''), 'text/html');
    const clean = node => {
      if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.nodeValue || '');
      if (node.nodeType !== Node.ELEMENT_NODE) return document.createDocumentFragment();
      if (!allowed.has(node.tagName)) {
        const fragment = document.createDocumentFragment();
        [...node.childNodes].forEach(child => fragment.append(clean(child)));
        return fragment;
      }
      const out = document.createElement(node.tagName.toLowerCase());
      if (node.tagName === 'A') {
        const href = node.getAttribute('href') || '';
        if (/^(https?:|mailto:)/i.test(href)) { out.setAttribute('href', href); out.setAttribute('rel','noopener noreferrer'); out.setAttribute('target','_blank'); }
        const title = node.getAttribute('title'); if (title) out.setAttribute('title', title.slice(0,160));
      }
      [...node.childNodes].forEach(child => out.append(clean(child)));
      return out;
    };
    const holder = document.createElement('div');
    [...doc.body.childNodes].forEach(child => holder.append(clean(child)));
    return holder.innerHTML;
  }
  function announcementSandboxDocument(source){const csp="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: https:; font-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'";return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${csp}"><style>html,body{margin:0;padding:0;width:100%;font-family:system-ui,sans-serif}*{box-sizing:border-box}</style></head><body>${String(source||'')}</body></html>`;}
  function addBanner(alert, kind) {
    if (!alert?.enabled || (!(alert.contentType === 'html' && alert.html) && !alert.message)) return;
    const key = `mc_dismiss_${kind}_${alert.updatedAt || ''}`;
    if (alert.dismissible && localStorage.getItem(key) === '1') return;
    const bar = document.createElement('section');
    bar.className = `mc-live-banner ${kind}${alert.pinned ? ' pinned' : ''}`;
    const content = document.createElement('div');
    const heading = document.createElement('strong'); heading.textContent = alert.title || (kind === 'emergency' ? 'Emergency Alert' : 'Good News');
    const body = document.createElement('div');
    if (alert.contentType === 'code' && alert.html) { const frame=document.createElement('iframe'); frame.title=alert.title||'Announcement'; frame.setAttribute('sandbox','allow-scripts'); frame.setAttribute('referrerpolicy','no-referrer'); frame.style.cssText='display:block;width:100%;min-height:180px;border:0;background:transparent'; frame.srcdoc=announcementSandboxDocument(alert.html); body.append(frame); }
    else if (alert.contentType === 'html' && alert.html) body.innerHTML = safeAnnouncementHTML(alert.html);
    else body.textContent = alert.message || ''; 
    content.append(heading, body); bar.append(content);
    if (alert.dismissible) { const close = document.createElement('button'); close.type='button'; close.setAttribute('aria-label','Dismiss'); close.textContent='×'; close.onclick=()=>{localStorage.setItem(key,'1');bar.remove();};bar.append(close); }
    const app = $('#app'); if (app) app.parentNode.insertBefore(bar, app);
  }
  let adAdvanceTimer=null;
  function addAdCarousel(ads){
    document.getElementById('mc-live-ad-carousel')?.remove(); if(adAdvanceTimer){clearInterval(adAdvanceTimer);adAdvanceTimer=null;}
    if(!Array.isArray(ads)||!ads.length)return;
    const wrap=document.createElement('section');wrap.id='mc-live-ad-carousel';wrap.className='mc-ad-carousel';
    wrap.innerHTML=`<div class="mc-ad-track">${ads.map(ad=>`<a class="mc-ad-slide" href="${esc(ad.link||'#')}" ${ad.link?'target="_blank" rel="noopener noreferrer"':''}>${ad.imageUrl?`<img src="${esc(ad.imageUrl)}" alt="${esc(ad.title)}" loading="lazy">`:''}<div><small>SPONSORED</small><strong>${esc(ad.title)}</strong>${ad.message?`<span>${esc(ad.message)}</span>`:''}</div></a>`).join('')}</div><div class="mc-ad-hint">Swipe to explore · Sponsored</div>`;
    const app=$('#app');if(app)app.parentNode.insertBefore(wrap,app);
    const track=wrap.querySelector('.mc-ad-track');let paused=false;track.addEventListener('touchstart',()=>paused=true,{passive:true});track.addEventListener('touchend',()=>{paused=false;},{passive:true});track.addEventListener('mouseenter',()=>paused=true);track.addEventListener('mouseleave',()=>paused=false);
    adAdvanceTimer=setInterval(()=>{if(paused||!document.body.contains(track))return;const max=track.scrollWidth-track.clientWidth;if(max<=0)return;if(track.scrollLeft>=max-8)track.scrollTo({left:0,behavior:'smooth'});else track.scrollBy({left:Math.max(220,track.clientWidth*.8),behavior:'smooth'});},4200);
  }
  async function pollSiteState() {
    try {
      const {state: s} = await api('get_site_state', {country:country()});
      document.querySelectorAll('.mc-live-banner').forEach(x => x.remove());
      addBanner(s.emergency, 'emergency'); addBanner(s.goodNews, 'good-news'); addAdCarousel(s.ads || []);
      if (s.hotfix && Number(s.hotfix.version || 0) > hotfixVersion) {
        hotfixVersion = Number(s.hotfix.version || 0);
        let style = $('#mc-live-hotfix-css'); if (!style) { style = document.createElement('style'); style.id='mc-live-hotfix-css'; document.head.appendChild(style); }
        style.textContent = String(s.hotfix.css || '');
        if (s.hotfix.js) { const script = document.createElement('script'); script.dataset.mcHotfix = String(hotfixVersion); script.textContent = `try { (function(){ ${String(s.hotfix.js).replace(/<\/script/gi,'<\\/script')} })(); } catch(e) { console.error('MonicasCook hotfix',e); }`; document.body.appendChild(script); }
      }
    } catch (_) { /* offline: retain current UI */ }
  }

  // Persistent local cart.
  const CART_KEY = 'mc_restaurant_cart_v1';
  const readCart = () => { try { return JSON.parse(localStorage.getItem(CART_KEY) || '[]'); } catch { return []; } };
  const writeCart = (cart) => localStorage.setItem(CART_KEY, JSON.stringify(cart));
  async function renderMenuShop() {
    const app = $('#app'); if (!app) return;
    document.querySelectorAll('.nav-strip .nav-tab').forEach(x=>x.classList.remove('active')); $('#mcMenuNav')?.classList.add('active');
    app.innerHTML = `<div class="card"><h2>Restaurant Menu & Cart</h2><p class="muted">Browse restaurant menus, choose dish variants and place your order request.</p><div class="form-group"><label class="form-label">Choose restaurant</label><select class="input" id="mcShopRestaurant"><option value="">Loading restaurants…</option></select></div><div id="mcShopMenu"></div><div id="mcCartPanel"></div></div>`;
    try {
      const res = await api('browse_restaurants', {});
      const select = $('#mcShopRestaurant');
      select.innerHTML = `<option value="">Select a restaurant</option>` + (res.restaurants || []).map(r => `<option value="${esc(r.userId)}">${esc(r.name)} — ${esc(r.country || '')}</option>`).join('');
      select.onchange = () => loadMenu(select.value);
      renderCart();
    } catch (e) { $('#mcShopMenu').innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
  }
  async function loadMenu(restaurantId) {
    const target = $('#mcShopMenu'); if (!restaurantId || !target) return;
    target.innerHTML = '<p class="muted">Loading menu…</p>';
    try {
      const data = await api('restaurant_menu_list', {restaurantId});
      target.innerHTML = (data.items || []).filter(i => i.available).map(i => `<article class="card mc-menu-item"><div class="mc-menu-row">${i.photo ? `<img src="${esc(i.photo)}" alt="${esc(i.name)}">` : ''}<div><strong>${esc(i.name)}</strong><div class="muted">${esc(i.category)} · ${esc(i.description)}</div><strong>${money(i.price, i.currency || 'GHS')}</strong></div></div><div class="form-group"><label class="form-label">Variant</label><select class="input" id="mcVariant_${esc(i.id)}"><option value="Standard" data-delta="0">Standard</option>${(i.variants || []).map(v => `<option value="${esc(v.name)}" data-delta="${Number(v.priceDelta)}">${esc(v.name)} + ${money(v.priceDelta)}</option>`).join('')}</select></div><div class="mc-menu-row"><input class="input" type="number" min="1" max="50" value="1" id="mcQty_${esc(i.id)}"><button class="btn btn-primary" type="button" data-add-cart="${esc(i.id)}">Add to cart</button></div></article>`).join('') || '<p class="muted">This restaurant has not published menu items yet.</p>';
      target.querySelectorAll('[data-add-cart]').forEach(btn => btn.onclick = () => {
        const id = btn.dataset.addCart, item = data.items.find(x => x.id === id), sel = $(`#mcVariant_${CSS.escape(id)}`), option = sel.options[sel.selectedIndex];
        const cart = readCart(); const variantName = sel.value; const line = cart.find(x => x.itemId === id && x.variantName === variantName && x.restaurantId === restaurantId);
        if (line) line.quantity += Math.max(1, Number($(`#mcQty_${CSS.escape(id)}`).value || 1));
        else cart.push({restaurantId, restaurantName:($('#mcShopRestaurant').selectedOptions[0] || {}).textContent || '', itemId:id, name:item.name, photo:item.photo, variantName, price:Number(item.price)+Number(option.dataset.delta||0), currency:item.currency, quantity:Math.max(1,Number($(`#mcQty_${CSS.escape(id)}`).value||1))});
        writeCart(cart); renderCart(); toast('Added to your cart.');
      });
    } catch (e) { target.innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
  }
  function renderCart() {
    const box = $('#mcCartPanel'); if (!box) return;
    const cart = readCart();
    const totals=new Map();cart.forEach(x=>{const cur=x.currency||'GHS';totals.set(cur,(totals.get(cur)||0)+x.price*x.quantity);});
    const totalsText=[...totals].map(([cur,total])=>money(total,cur)).join(' + ');
    box.innerHTML = `<hr><h3>Your Cart (${cart.reduce((n,x)=>n+x.quantity,0)} items)</h3>${cart.map((x,i)=>`<div class="mc-cart-line"><span><small>${esc(x.restaurantName)}</small><br>${esc(x.name)} · ${esc(x.variantName)} × ${x.quantity}</span><strong>${money(x.price*x.quantity,x.currency||'GHS')}</strong><button type="button" data-remove-cart="${i}">Remove</button></div>`).join('') || '<p class="muted">Your cart is empty.</p>'}<p><strong>Subtotal by currency: ${totalsText||'—'}</strong></p><button type="button" class="btn btn-primary" id="mcCheckout" ${cart.length?'':'disabled'}>Continue to Delivery Details</button>`;
    box.querySelectorAll('[data-remove-cart]').forEach(b => b.onclick = () => { const c=readCart(); c.splice(Number(b.dataset.removeCart),1); writeCart(c); renderCart(); });
    $('#mcCheckout')?.addEventListener('click', () => {
      if (!token()) { toast('Please sign in before checkout.'); return; }
      document.getElementById('mcCheckoutModal')?.remove();
      const modal=document.createElement('div'); modal.id='mcCheckoutModal'; modal.className='lightbox'; modal.setAttribute('role','dialog'); modal.setAttribute('aria-modal','true');
      modal.innerHTML=`<form id="mcCheckoutForm" class="card" style="max-width:460px;width:94%;margin:auto;text-align:left;max-height:88vh;overflow:auto;"><h2>Delivery Details</h2><p class="muted">Please provide a number the delivery person can call and the exact delivery destination.</p><div class="form-group"><label class="form-label" for="mcCustomerPhone">Customer phone number</label><input class="input" id="mcCustomerPhone" type="tel" autocomplete="tel" placeholder="e.g. +233 24 123 4567" required maxlength="32"></div><div class="form-group"><label class="form-label" for="mcCustomerDestination">Delivery destination</label><textarea class="input" id="mcCustomerDestination" placeholder="Town, area, street, house number or useful landmark" required maxlength="240" rows="3"></textarea></div><div style="display:flex;gap:8px;justify-content:flex-end;"><button type="button" class="btn btn-ghost" id="mcCheckoutCancel">Cancel</button><button type="submit" class="btn btn-primary">Submit Order</button></div></form>`;
      document.body.appendChild(modal); $('#mcCheckoutCancel',modal).onclick=()=>modal.remove(); modal.addEventListener('click',e=>{if(e.target===modal)modal.remove();});
      $('#mcCheckoutForm',modal).onsubmit=async e=>{e.preventDefault();const phone=$('#mcCustomerPhone',modal).value.trim(),destination=$('#mcCustomerDestination',modal).value.trim();if(phone.replace(/\D/g,'').length<7){toast('Please enter a valid phone number.');return;}if(destination.length<4){toast('Please enter a complete delivery destination.');return;}
        const groups=new Map();cart.forEach(x=>{if(!groups.has(x.restaurantId))groups.set(x.restaurantId,[]);groups.get(x.restaurantId).push(x);});const submit=$('button[type=submit]',modal);submit.disabled=true;submit.textContent='Submitting…';
        try{for(const [restaurantId,lines] of groups)await api('create_restaurant_order',{restaurantId,phone,destination,items:lines.map(x=>({itemId:x.itemId,variantName:x.variantName,quantity:x.quantity}))});writeCart([]);modal.remove();renderCart();toast('Your order request has been sent to the restaurant.');}
        catch(err){submit.disabled=false;submit.textContent='Submit Order';toast(err.message);}
      };
    });
  }

  function compressMenuPhoto(file) {
    return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=reject;reader.onload=()=>{const img=new Image();img.onerror=reject;img.onload=()=>{const scale=Math.min(1,1000/Math.max(img.width,img.height));const canvas=document.createElement('canvas');canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);resolve(canvas.toDataURL('image/jpeg',0.76));};img.src=reader.result;};reader.readAsDataURL(file);});
  }
  // Restaurant owners can maintain an unlimited catalogue from Account → Restaurant.
  async function mountRestaurantEditor() {
    const profile = (() => { try { return JSON.parse(localStorage.getItem('mc_cached_user') || '{}'); } catch { return {}; } })();
    const profiles = (() => { try { return JSON.parse(localStorage.getItem('mc_cached_profiles') || '{}'); } catch { return {}; } })();
    if (!token() || profile.activeRole !== 'restaurant') return;
    const host = $('#roleEditorContainer'); if (!host || $('#mcMenuManager')) return;
    const wrap = document.createElement('section'); wrap.id='mcMenuManager'; wrap.className='card';
    wrap.innerHTML = `<h3>Restaurant Menu Manager</h3><p class="muted">Add as many dishes as your restaurant needs. Each dish can have protein or package variants.</p><form id="mcMenuForm"><input type="hidden" id="mcMenuId"><div class="form-group"><label class="form-label">Dish name</label><input class="input" id="mcDishName" required maxlength="140"></div><div class="form-group"><label class="form-label">Category</label><input class="input" id="mcDishCategory" placeholder="Main dishes"></div><div class="form-group"><label class="form-label">Description</label><textarea class="input" id="mcDishDescription"></textarea></div><div class="form-group"><label class="form-label">Base price</label><input class="input" id="mcDishPrice" type="number" min="0" step="0.01" required></div><div class="form-group"><label class="form-label">Currency code</label><input class="input" id="mcDishCurrency" value="${esc(currencyCodes[profiles?.restaurant?.country || 'Ghana'] || 'GHS')}" maxlength="8"></div><div class="form-group"><label class="form-label">Dish photo</label><input class="input" id="mcDishPhoto" type="file" accept="image/*"></div><div class="form-group"><label class="form-label">Variants (one per line: Name + price)</label><textarea class="input" id="mcDishVariants" placeholder="Chicken +15&#10;Tilapia +25&#10;Family Platter +40"></textarea></div><button class="btn btn-primary" type="submit">Save Dish</button> <button class="btn btn-ghost" type="reset">Clear</button></form><div id="mcOwnerMenu"></div>`;
    host.appendChild(wrap);
    const load = async () => { try { const r=await api('restaurant_menu_list',{restaurantId:profile.id}); $('#mcOwnerMenu').innerHTML=(r.items||[]).map(i=>`<div class="mc-cart-line"><span><strong>${esc(i.name)}</strong> · ${money(i.price)} · ${i.available?'Available':'Paused'}</span><button type="button" data-edit-dish="${esc(i.id)}">Edit</button><button type="button" data-delete-dish="${esc(i.id)}">Delete</button></div>`).join('') || '<p class="muted">No dishes added yet.</p>'; $('#mcOwnerMenu').querySelectorAll('[data-edit-dish]').forEach(b=>b.onclick=()=>{const i=r.items.find(x=>x.id===b.dataset.editDish); $('#mcMenuId').value=i.id; $('#mcDishName').value=i.name; $('#mcDishCategory').value=i.category; $('#mcDishDescription').value=i.description; $('#mcDishPrice').value=i.price; $('#mcDishCurrency').value=i.currency; $('#mcDishVariants').value=(i.variants||[]).map(v=>`${v.name} +${v.priceDelta}`).join('\n');}); $('#mcOwnerMenu').querySelectorAll('[data-delete-dish]').forEach(b=>b.onclick=async()=>{if(confirm('Delete this dish?')){await api('restaurant_menu_delete',{itemId:b.dataset.deleteDish});load();}}); } catch(e) { $('#mcOwnerMenu').textContent=e.message; } };
    $('#mcMenuForm').onsubmit=async e=>{e.preventDefault();let photo='';const f=$('#mcDishPhoto').files[0];if(f) photo=await compressMenuPhoto(f);const variants=$('#mcDishVariants').value.split('\n').map(line=>{const m=line.match(/^(.+?)\s*\+\s*(\d+(?:\.\d+)?)$/);return m?{name:m[1].trim(),priceDelta:Number(m[2])}:null;}).filter(Boolean);try{await api('restaurant_menu_save',{itemId:$('#mcMenuId').value||undefined,name:$('#mcDishName').value,category:$('#mcDishCategory').value,description:$('#mcDishDescription').value,price:Number($('#mcDishPrice').value),currency:$('#mcDishCurrency').value,photo,variants});$('#mcMenuForm').reset();$('#mcMenuId').value='';load();toast('Dish saved.');}catch(err){toast(err.message);}};
    load();
  }

  async function mountOrderTracking() {
    const app = $('#app'); if (!app || !token() || !/Your Bookings/i.test(app.textContent) || $('#mcRestaurantOrders')) return;
    const section=document.createElement('section'); section.id='mcRestaurantOrders'; section.className='card';
    section.innerHTML='<h2>Restaurant Order Tracking</h2><div class="mc-order-filters"><button data-filter="all">All Orders</button><button data-filter="on_the_way">In Transit</button><button data-filter="preparing">Preparing</button><button data-filter="completed">Delivered</button></div><div id="mcOrderList">Loading orders…</div>';
    app.appendChild(section);
    const chefPane=document.createElement('section');chefPane.id='mcChefBookingsPane';chefPane.className='mc-booking-pane chef-pane';
    const restaurantPane=document.createElement('section');restaurantPane.id='mcRestaurantBookingsPane';restaurantPane.className='mc-booking-pane restaurant-pane';
    [...app.children].forEach(node=>{if(node!==section)chefPane.appendChild(node);});restaurantPane.appendChild(section);
    const switcher=document.createElement('div');switcher.className='mc-booking-switch';switcher.innerHTML='<button type="button" data-booking-pane="chef" class="active">👨‍🍳 Chef Bookings</button><button type="button" data-booking-pane="restaurant">🍽️ Restaurant Orders</button>';
    const panes=document.createElement('div');panes.className='mc-booking-panes';panes.append(chefPane,restaurantPane);app.append(switcher,panes);
    switcher.querySelectorAll('[data-booking-pane]').forEach(btn=>btn.onclick=()=>{switcher.querySelectorAll('button').forEach(x=>x.classList.toggle('active',x===btn));panes.dataset.active=btn.dataset.bookingPane;});
    panes.dataset.active='chef';
    let orders=[]; let filter='all'; const revealedPins=new Set(); const reviewPrompted=new Set();
    const statusLabel=o=>o.status==='completed'?'<strong class="mc-order-status status-completed">✓ COMPLETED</strong>':`<span class="mc-order-status status-${esc(String(o.status||'pending'))}">${esc(String(o.status||'pending').replace(/_/g,' '))}</span>`;
    const openReview=order=>{
      if(reviewPrompted.has(order.id)||order.reviewed||order.viewerRole!=='client'||order.status!=='completed')return;
      reviewPrompted.add(order.id); document.getElementById('mcRestaurantReviewModal')?.remove();
      const modal=document.createElement('div');modal.id='mcRestaurantReviewModal';modal.className='lightbox';modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');
      modal.innerHTML=`<form id="mcRestaurantReviewForm" class="card" style="max-width:460px;width:94%;margin:auto;text-align:left;"><h2>How was your order? ⭐</h2><p class="muted">Your review helps other customers choose this restaurant.</p><label class="form-label" for="mcOrderReviewRating">Your rating</label><select class="input" id="mcOrderReviewRating"><option value="5">★★★★★ — Excellent</option><option value="4">★★★★ — Very good</option><option value="3">★★★ — Good</option><option value="2">★★ — Fair</option><option value="1">★ — Poor</option></select><label class="form-label" for="mcOrderReviewComment" style="display:block;margin-top:10px;">Your review</label><textarea class="input" id="mcOrderReviewComment" rows="4" maxlength="1200" placeholder="Tell others about the food and delivery experience…" required></textarea><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;"><button type="button" class="btn btn-ghost" id="mcReviewLater">Maybe later</button><button type="submit" class="btn btn-primary">Submit Review</button></div></form>`;
      document.body.appendChild(modal);$('#mcReviewLater',modal).onclick=()=>modal.remove();
      $('#mcRestaurantReviewForm',modal).onsubmit=async e=>{e.preventDefault();const submit=$('button[type=submit]',modal);submit.disabled=true;try{await api('submit_restaurant_order_review',{orderId:order.id,rating:Number($('#mcOrderReviewRating',modal).value),comment:$('#mcOrderReviewComment',modal).value});modal.remove();toast('Thank you! Your review is now on the restaurant profile.');await load();}catch(err){submit.disabled=false;toast(err.message);}};
    };
    const render=()=>{
      const list=orders.filter(o=>filter==='all'||(filter==='on_the_way'?o.status==='on_the_way':filter==='completed'?o.status==='completed':o.status==='preparing'));
      $('#mcOrderList').innerHTML=list.map(o=>{
        const stages=['pending','accepted','preparing','on_the_way','ready','completed'];const stageNames=['Order placed','Accepted','Preparing','On the way','Ready','Completed'];const idx=stages.indexOf(o.status);const isClient=o.viewerRole==='client';
        const messages=(o.messages||[]).map(m=>`<div class="chat-bubble ${m.senderId===JSON.parse(localStorage.getItem('mc_cached_user')||'{}').id?'chat-mine':'chat-theirs'}"><div>${esc(m.text)}</div><div class="chat-meta">${esc(m.senderRole||'Message')} · ${m.at?new Date(m.at).toLocaleString():''}</div></div>`).join('')||'<p class="muted">No messages yet. Start a conversation about your order.</p>';
        return `<article class="mc-order-card"><div class="mc-order-head">${(o.restaurantPhoto||(o.items?.[0]?.photo))?`<img class="mc-order-thumb" src="${esc(o.restaurantPhoto||o.items[0].photo)}" alt="Order">`:''}<strong>ID: ${esc(o.id)}</strong>${statusLabel(o)}</div><div><strong>${esc(o.restaurantName||'Restaurant')}</strong></div><div>${(o.items||[]).map(i=>`${esc(i.name)} × ${i.quantity}`).join(' · ')}</div><div class="mc-progress-wrap" aria-label="Order progress"><div class="mc-progress" data-progress-step="${Math.max(idx,0)}">${stages.map((st,i)=>`<div class="mc-progress-step ${i<idx?'is-done':i===idx?'is-current':''}"><span class="mc-progress-node">${i<idx?'✓':i+1}</span><span class="mc-progress-label">${stageNames[i]}</span></div>${i<stages.length-1?`<span class="mc-progress-connector ${i<idx?'is-done':''}"></span>`:''}`).join('')}</div></div><div class="mc-order-delivery-grid">${!isClient?`<div class="mc-delivery-info"><small>CUSTOMER PHONE</small><a class="mc-delivery-value mc-call-link" href="tel:${esc(o.clientPhone||'')}">☎ ${esc(o.clientPhone||'Not provided')}</a></div>`:''}<div class="mc-delivery-info"><small>PICKUP / ORIGIN</small><strong class="mc-delivery-value">📍 ${esc(o.origin||'Restaurant')}</strong></div><div class="mc-delivery-info"><small>DELIVERY DESTINATION</small><strong class="mc-delivery-value">📦 ${esc(o.destination||'Not provided')}</strong></div><div class="mc-delivery-info"><small>LAST UPDATED</small><strong class="mc-delivery-value">${o.updatedAt?new Date(o.updatedAt).toLocaleString():''}</strong></div></div>${isClient&&o.status==='ready'?`<div class="mc-order-pin"><button type="button" class="btn btn-primary" data-reveal-pin="${esc(o.id)}">${revealedPins.has(o.id)?'Hide Handover Code':'Show Handover Code'}</button><div data-pin-value="${esc(o.id)}" style="display:${revealedPins.has(o.id)?'block':'none'};margin-top:9px;">Your 6-digit handover code: <strong>${esc(o.handoverPin||'------')}</strong><br><small>Show this code to the restaurant/delivery person when your order arrives.</small></div></div>`:''}${!isClient?`<div class="mc-order-actions">${o.status==='accepted'?`<button class="btn btn-sm btn-ghost" data-status="preparing" data-order="${esc(o.id)}">Preparing</button>`:''}${o.status==='preparing'?`<button class="btn btn-sm btn-ghost" data-status="on_the_way" data-order="${esc(o.id)}">On the Way</button>`:''}${o.status==='on_the_way'?`<button class="btn btn-sm btn-ghost" data-status="ready" data-order="${esc(o.id)}">Ready for Handover</button>`:''}${o.status==='ready'?`<div class="form-group"><label class="form-label">Enter customer's 6-digit handover code</label><input class="input" id="mcPin_${esc(o.id)}" inputmode="numeric" maxlength="6" placeholder="Enter code"></div><button class="btn btn-primary" data-confirm-order="${esc(o.id)}">Verify Code & Complete</button>`:''}${o.status==='completed'?'<strong style="color:#16803c;font-weight:800;">✓ HANDOVER VERIFIED — COMPLETED</strong>':''}</div>`:''}<div style="margin-top:14px;border-top:1px solid var(--border);padding-top:12px;"><strong>Order Chat 💬</strong><div class="chat-box" style="max-height:230px;overflow:auto;margin-top:8px;">${messages}</div><form class="chat-compose" data-order-chat="${esc(o.id)}"><input class="input" name="message" type="text" maxlength="1200" placeholder="Write a message…" required><button type="submit" class="btn btn-primary">Send</button></form></div>${isClient&&o.status==='completed'&&!o.reviewed?`<button type="button" class="btn btn-primary" style="margin-top:10px;" data-open-review="${esc(o.id)}">Rate & Review Restaurant</button>`:isClient&&o.reviewed?'<p class="muted" style="margin-top:10px;">✓ You have reviewed this restaurant. Thank you!</p>':''}</article>`;
      }).join('')||'<p class="muted">No restaurant orders yet.</p>';
      section.querySelectorAll('[data-reveal-pin]').forEach(b=>b.onclick=()=>{const id=b.dataset.revealPin;if(revealedPins.has(id))revealedPins.delete(id);else revealedPins.add(id);const val=section.querySelector(`[data-pin-value="${CSS.escape(id)}"]`);if(val)val.style.display=revealedPins.has(id)?'block':'none';b.textContent=revealedPins.has(id)?'Hide Handover Code':'Show Handover Code';});
      section.querySelectorAll('[data-status]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{await api('update_restaurant_order_status',{orderId:b.dataset.order,status:b.dataset.status});await load();}catch(e){b.disabled=false;toast(e.message);}});
      section.querySelectorAll('[data-confirm-order]').forEach(b=>b.onclick=async()=>{const pin=$(`#mcPin_${CSS.escape(b.dataset.confirmOrder)}`)?.value||'';b.disabled=true;try{await api('update_restaurant_order_status',{orderId:b.dataset.order,status:'completed',handoverPin:pin});toast('Handover code verified. Order completed.');await load();}catch(e){b.disabled=false;toast(e.message);}});
      section.querySelectorAll('[data-order-chat]').forEach(form=>form.onsubmit=async e=>{e.preventDefault();const input=form.elements.message;const textValue=input.value.trim();if(!textValue)return;const button=form.querySelector('button');button.disabled=true;try{await api('send_restaurant_order_message',{orderId:form.dataset.orderChat,text:textValue});await load();}catch(err){toast(err.message);button.disabled=false;}});
      section.querySelectorAll('[data-open-review]').forEach(b=>b.onclick=()=>{const order=orders.find(x=>x.id===b.dataset.openReview);if(order){reviewPrompted.delete(order.id);openReview(order);}});
      list.filter(o=>o.viewerRole==='client'&&o.status==='completed'&&!o.reviewed).forEach(openReview);
    };
    const load=async()=>{try{orders=(await api('get_my_restaurant_orders')).orders||[];render();}catch(e){$('#mcOrderList').textContent=e.message;}};
    section.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;render();});await load();setInterval(()=>{if(document.body.contains(section)&&!section.querySelector('input:focus,textarea:focus'))load();},15000);
  }

  let lastFavSyncToken='';
  let lastProfileSyncToken='';
  async function syncProfileContext() {
    if(!token()||lastProfileSyncToken===token())return;const active=token();try{const r=await api('get_me');localStorage.setItem('mc_cached_user',JSON.stringify(r.user));localStorage.setItem('mc_cached_profiles',JSON.stringify(r.profiles||{}));lastProfileSyncToken=active;addProviderCurrencyLabels();mountRestaurantEditor();pollSiteState();}catch(_){}
  }
  async function syncFavorites() {
    if (!token() || lastFavSyncToken===token()) return;
    const activeToken=token();
    try { const r=await api('get_favorites'); const fav=r.favorites||{}; localStorage.setItem('mc_favorites',JSON.stringify(fav)); lastFavSyncToken=activeToken; addFavoriteButtons(); } catch(_) {}
  }
  function addFavoriteButtons() {
    const cards=document.querySelectorAll('[data-open-chef],[data-open-rest]');
    cards.forEach(card=>{
      if(card.querySelector('.mc-favorite-btn')) return;
      const isChef=card.hasAttribute('data-open-chef'), id=card.getAttribute(isChef?'data-open-chef':'data-open-rest');
      const button=document.createElement('button'); button.type='button'; button.className='mc-favorite-btn'; const savedState=(()=>{try{return JSON.parse(localStorage.getItem('mc_favorites')||'{"chefs":[],"restaurants":[]}');}catch{return {chefs:[],restaurants:[]};}})(); const alreadySaved=(isChef?savedState.chefs:savedState.restaurants)||[]; button.textContent=alreadySaved.includes(id)?'♥ Saved':'♡ Save'; button.setAttribute('aria-label','Save to favorites');
      button.onclick=async e=>{e.stopPropagation();if(!token()){toast('Sign in to save favorites.');return;}try{const r=await api('toggle_favorite',{kind:isChef?'chef':'restaurant',targetId:id});localStorage.setItem('mc_favorites',JSON.stringify(r.favorites||{}));button.textContent=r.saved?'♥ Saved':'♡ Save';}catch(err){toast(err.message);}};
      card.appendChild(button);
    });
  }
  function addDetailFavoriteButtons() {
    document.querySelectorAll('.profile-hero[data-mc-entity-id]').forEach(hero=>{if(hero.querySelector('.mc-detail-favorite'))return;const id=hero.dataset.mcEntityId,kind=hero.dataset.mcEntityType;const saved=(()=>{try{const f=JSON.parse(localStorage.getItem('mc_favorites')||'{\"chefs\":[],\"restaurants\":[]}');return (kind==='chef'?f.chefs:f.restaurants)||[];}catch{return [];}})();const b=document.createElement('button');b.type='button';b.className='mc-favorite-btn mc-detail-favorite';b.textContent=saved.includes(id)?'♥ Saved':'♡ Save';b.onclick=async e=>{e.stopPropagation();if(!token()){toast('Sign in to save favorites.');return;}try{const r=await api('toggle_favorite',{kind,targetId:id});localStorage.setItem('mc_favorites',JSON.stringify(r.favorites||{}));b.textContent=r.saved?'♥ Saved':'♡ Save';}catch(err){toast(err.message);}};hero.appendChild(b);});
  }
  function addMenuTab() {
    const nav=$('.nav-strip'); if(!nav||$('#mcMenuNav')) return;
    const b=document.createElement('button');b.type='button';b.id='mcMenuNav';b.className='nav-tab';b.textContent='Menu & Cart';b.onclick=renderMenuShop;nav.appendChild(b);
  }
  function addProviderCurrencyLabels() {
    document.querySelectorAll('.listing-card').forEach(card => {
      const rate = Array.from(card.querySelectorAll('.listing-body > div')).find(el => /^Rate:/i.test(el.textContent.trim()));
      if (!rate || rate.dataset.mcCurrency) return;
      const place = card.dataset.country || card.querySelector('.mc-rating-row')?.textContent || '';
      const match = Object.keys(currencies).find(name => place.toLowerCase().includes(name.toLowerCase()));
      const symbol = (currencies[match] || currencies.Ghana)[0];
      rate.textContent = rate.textContent.replace(/^Rate:\s*/, `Rate: ${symbol}`); rate.dataset.mcCurrency='1';
    });
    document.querySelectorAll('.detail-row').forEach(row => {
      const label=row.querySelector('.detail-label'), value=row.querySelector('.detail-value');
      if(!label||!value||label.textContent.trim()!=='Price Range & Experience'||value.dataset.mcCurrency) return;
      const hero=$('.hero-sub')?.textContent||''; const match=Object.keys(currencies).find(name=>hero.toLowerCase().includes(name.toLowerCase()));
      const symbol=(currencies[match]||currencies.Ghana)[0]; value.textContent=value.textContent.replace(/^(\d)/,`${symbol}$1`); value.dataset.mcCurrency='1';
    });
    ['#clCountry','#chCountry','#rsCountry'].forEach(sel=>{const input=$(sel);if(!input||input.dataset.mcCurrencyWired)return;input.dataset.mcCurrencyWired='1';const note=document.createElement('small');note.className='muted';note.style.display='block';note.style.marginTop='4px';input.parentElement.appendChild(note);const refresh=()=>{const c=input.value;note.textContent=`Local currency: ${(currencies[c]||currencies.Ghana)[0]} (${currencyCodes[c]||'USD'})`;};input.addEventListener('change',()=>{refresh();pollSiteState();});refresh();});
  }
  function enhance() {
    addMenuTab(); if(!$('#mcShopRestaurant')) $('#mcMenuNav')?.classList.remove('active'); addFavoriteButtons(); addDetailFavoriteButtons(); mountRestaurantEditor(); mountOrderTracking(); addProviderCurrencyLabels(); if(token()) { syncFavorites(); syncProfileContext(); }
    const saved=$('[data-hub-tile="favorites"]'); if(saved && !saved.dataset.mcWired){saved.dataset.mcWired='1';saved.onclick=async()=>{await syncFavorites();const fav=JSON.parse(localStorage.getItem('mc_favorites')||'{"chefs":[],"restaurants":[]}');document.querySelectorAll('[data-open-chef],[data-open-rest]').forEach(card=>{const id=card.getAttribute('data-open-chef')||card.getAttribute('data-open-rest');const ids=card.hasAttribute('data-open-chef')?fav.chefs:fav.restaurants;card.style.display=ids.includes(id)?'':'none';});toast('Showing your saved chefs and restaurants.');};}
  }
  const observer=new MutationObserver(()=>{clearTimeout(window.__mcEnhanceTimer);window.__mcEnhanceTimer=setTimeout(enhance,120);});
  window.addEventListener('DOMContentLoaded',()=>{observer.observe($('#app')||document.body,{childList:true,subtree:true});pollSiteState();setInterval(pollSiteState,30000);syncFavorites();enhance();});
  // Expose helpers for profile editors and diagnostics without modifying v50 app globals.
  window.MCNationalFeatures={api,money,currencies,renderMenuShop,pollSiteState};
})();
