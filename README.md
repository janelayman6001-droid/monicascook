# Monica'sCook — Setup & Netlify Drag-and-Drop Deployment Guide

Monica'sCook runs 100% on Netlify's free tier using Netlify Functions and Netlify Blobs—no paid database, no external API keys required to launch, and no build step.

## Step 1: Install Dependencies & Run End-to-End Tests

Because Netlify's drag-and-drop uploader does not run `npm install` for you, install `@netlify/blobs` into `node_modules` inside the project folder before deploying:

1. Install [Node.js](https://nodejs.org/) (LTS version).
2. Open your terminal / Command Prompt inside the `monicas-cook` folder.
3. Run:
   ```bash
   npm install
   npm test
   ```
   You should see `ALL END-TO-END TESTS PASSED!` and a `node_modules` folder will now sit inside `monicas-cook`.

## Step 2: Deploy via Netlify Drag-and-Drop

1. Log in to [app.netlify.com](https://app.netlify.com) (free account).
2. Click **Add new site** → **Deploy manually**.
3. Drag the entire `monicas-cook` folder (including `node_modules`, `netlify`, `public`, `netlify.toml`, and `package.json`) into the upload box.
4. Go to **Site configuration** → **Environment variables** and add the variables below, then trigger a redeploy (**Deploys** → **Trigger deploy** → **Deploy site**).

## Step 3: Environment Variables

### Required Variables
- `SESSION_SECRET`: Any long random string (32+ characters) used to sign user login tokens.
- `ADMIN_PASSCODE`: Any strong secret password you choose for your separate Admin Dashboard.

### Optional Variables (App works without them)
- `TELEGRAM_BOT_TOKEN`: Telegram bot token from `@BotFather` to receive Support & Chef Report alerts.
- `TELEGRAM_ADMIN_CHAT_ID`: Your personal Telegram numeric chat ID so only you can tap Flag/Warn/Suspend/Dismiss buttons.
- `EMAILJS_SERVICE_ID`: EmailJS Service ID (if omitted, new users log straight in without email code verification).
- `EMAILJS_TEMPLATE_ID`: EmailJS Template ID (expects `{{to_email}}` and `{{verification_code}}`).
- `EMAILJS_PUBLIC_KEY`: EmailJS Public Key.
- `EMAILJS_PRIVATE_KEY`: EmailJS Private Key (`accessToken`).

## Separate Admin Dashboard API Actions

Call `POST https://<your-site>.netlify.app/.netlify/functions/api` with header `X-Admin-Passcode: <ADMIN_PASSCODE>` and JSON body:
- `admin_lookup_user`: `{ "action": "admin_lookup_user", "query": "FD44530963" }`
- `admin_reply_support`: `{ "action": "admin_reply_support", "userId": "u_...", "text": "Hello!" }`
- `admin_set_chef_badges`: `{ "action": "admin_set_chef_badges", "chefId": "u_...", "elite": true, "hygieneVerified": true }`
- `admin_list_reports`: `{ "action": "admin_list_reports" }`
- `admin_resolve_report`: `{ "action": "admin_resolve_report", "reportId": "rep_...", "status": "upheld", "suspendChef": false }`

## National-scale additions (v51 working build)

The v50 website screens, existing routes, banners, AU country selector, verification badges, Support ID flow, lightbox, role switcher, and original PWA setup are retained. The additive files `public/national-features.js` and `public/national-features.css` provide the new UI layer; the API additions are appended to the existing `netlify/functions/api.js` handler.

### New connected features
- Country is selected during sign-up and stored in the member's existing client/chef/restaurant profile. The existing Account profile country selectors remain editable.
- Restaurant owners can manage a menu catalogue under **Account → Restaurant**. Each dish supports a photo, category, description, base price, and multiple price variants. The menu is stored in Netlify Blobs and has no application-level item-count cap.
- Customers can open **Menu & Cart**, select a restaurant, choose dish variants, keep a cart in local storage, and submit order requests. A multi-restaurant cart is split into separate restaurant orders.
- Orders have an `MC-...` ID, tracking stages, timestamps/locations, and a six-digit handover PIN. The customer sees the PIN; the restaurant enters it to confirm handover after marking the order Ready.
- Chef and restaurant favourites are saved server-side in `mc_favorites`; the existing Saved chip filters the displayed cards.
- Restaurant menu prices use the restaurant's registered country currency code. Chef price ranges display a local currency symbol based on the provider's country.
- `mc_site_state` stores country-targeted emergency and good-news broadcasts plus CSS/JavaScript hotfix payloads. The Main Website polls `get_site_state` every 30 seconds.
- The Admin Dashboard has new **Command Center**, **Live Orders**, and **Bookings** tabs. Existing admin controls and panels remain available.

### New API actions
Member-facing: `get_site_state`, `restaurant_menu_list`, `restaurant_menu_save`, `restaurant_menu_delete`, `create_restaurant_order`, `get_my_restaurant_orders`, `update_restaurant_order_status`, `toggle_favorite`, `get_favorites`.

Admin-only (requires the existing `ADMIN_PASSCODE`): `admin_get_site_state`, `admin_update_site_state`, `admin_list_orders`, `admin_list_bookings`.

### Deploy / test
1. Deploy the updated `monicas-cook` folder to the same Main Website Netlify site. Keep the existing environment variables; `SESSION_SECRET` and `ADMIN_PASSCODE` remain required for the existing authentication/admin flows.
2. Install dependencies in the main project folder with `npm install`.
3. Run `npm test`. The test harness mocks Netlify Blobs in memory and exercises the existing API flows plus menu, order, PIN, favorites, country currency, country-targeted state, and admin sync actions.
4. Deploy the updated `monicascook-admin` folder to the existing separate Admin Dashboard Netlify site. Keep it private. It uses the saved Main Website API URL and existing admin passcode.
5. After deploying, sign in on both sites and test with real test accounts. Netlify Blobs storage is persistent only in the deployed Netlify site context; the local in-memory test is not a live deployment test.

### Live hotfix safety
A published JavaScript hotfix executes in the Main Website page context. Only trusted administrators should publish reviewed code. Keep the Admin Dashboard private and protect `ADMIN_PASSCODE`; do not paste untrusted scripts. CSS and JS hotfix payloads are centrally stored and delivered by polling, without a redeploy.
