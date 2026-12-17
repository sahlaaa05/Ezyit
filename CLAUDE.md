# EzyIt

Quick-delivery grocery store website. Plain HTML, CSS and JavaScript: no framework, no build step, no dependencies.
Written as "Ezyit" in text the owner types; the logo reads "EzyIt", and the interface follows the logo.

## Run it

Open `index.html`, or run `python3 -m http.server 8000` and visit http://localhost:8000.
"Use my current location" needs `localhost` or HTTPS.

## Files

| File | What it holds |
|---|---|
| `index.html` | Page shell: header, nav, footer, dialogs |
| `styles.css` | Design tokens at the top, then one block per area |
| `js/data.js` | Products, categories, coupons, banners, delivery areas, fees. Most shop changes happen here |
| `js/api.js` | Demo versions of everything that needs a server |
| `js/app.js` | State, pricing, views, routing, actions |
| `img/` | `logo.svg` (traced from `assets/ezyit-wordmark.pdf`), `icon.svg` (tab icon), real product and banner photos (`banner-*.webp`). Licences and sources are in `img/CREDITS.md` |
| `fonts/` | Rubik in two files, `rubik-latin.woff2` and `rubik-latin-ext.woff2` (the second holds ₹), with `OFL.txt` |
| `img/banners/` | Offer banner photos, 1200 px and `-750` for phones, each under 150 KB. Sources in `img/banners/CREDITS.md` |
| `assets/` | The original logo file. Not loaded by the site |
| `replica/` | Layout notes and a third-party reference image for the home page. Reference only: never load or ship it |

Scripts load in order: data, api, app. They are plain scripts, not modules, so the site also opens from disk.

## Features that must keep working

1. First visit asks for a delivery location, requests the browser location straight away, and cannot be dismissed until one is set. Each later visit (a new browser session) asks the shopper to confirm it. It can be changed from the header. EzyIt delivers in Kerala only: areas are in `AREAS`, other city names (Cochin, Calicut…) in `CITY_ALT`, and any Kerala PIN code is accepted.
2. Nav bar: Home, Shop, Offers, Favourites, Cart, Account, in the header: a website, not an app bar. From 960px they sit beside the search bar and the logo is Home. Below 960px the top bar is ☰ menu, logo, search icon (opens the search box), Favourites and Cart; the ☰ menu holds the location, Home, Shop, Offers, My orders, Favourites, Account, the categories and Sign in.
3. Home, in order: light hero with the basket rising from its bottom edge (location and Track orders cards from 1200px), offer banner carousel (BANNERS in data.js: one photo from img/banners/ per card with real text on top; a coupon banner saves its code and opens its page; the FIRST100 banner hides once a shopper has ordered), (Order again for past buyers), category tiles, On offer row, Trending with category tabs, New on EzyIt row, then the how-it-works banner. Category pages show the categories as photo chips under the title.
4. Every product has at least 4 sizes.
5. Product page: shoppers can type their own amount (5 kg, 750 g, 15 pieces, or a number of packs), then Add to cart or Buy now.
   Every product card shows the size picker; for loose items its sheet also takes a typed amount, with kg selected by default and a kg | g switch.
6. Cart: quantities, undo on remove, coupons typed or tapped, free-delivery progress, full bill.
7. Sign in with a 6-digit WhatsApp code, or SMS instead. Required only at checkout.
8. Checkout: address, delivery slot, cash or UPI on delivery. Then order tracking, share on WhatsApp, order again, cancel. Every order is listed on My orders (`#orders`), with filters for On the way, Delivered and Cancelled; Track orders, the footer and the Account page link there.
9. Search: the header bar shows suggestions as you type (categories, up to 6 products with photo, price and Add, and "See all results"), recent and popular searches when empty, arrow keys and Escape. Enter opens the results page (`#search`).

## Design rules

- Colours come from the logo only: green `#0d662e`, black `#0b0b0b`, white, plus the green tints `--mint`, `--pale` and `--line`, and `--ink-2` (black at reduced strength) for secondary text. Use the CSS variables. `--bad` (red) is for error text only.
- Font: Rubik everywhere. Headings 800, buttons 600, body 400.
- Corners: `--r` for cards and boxes, `--rs` for buttons and inputs. Tap targets are at least 44px. Inputs use 16px text so iPhones don't zoom.
- Reuse `.btn`, `.btn.alt`, `.chip`, `.box`, `.in`, `.card` before adding a new style.
- Light theme only. Must work at 360px wide with no sideways page scroll.
- Interface text is short, plain and in sentence case. Prices go through `rs()`, which formats as ₹1,180.

## Common changes

Add a product to `RAW` in `js/data.js`:

```js
P("papaya", "Ripe papaya", "fruits", "papaya", "loose", "500g:35/42 1kg:65/84 2kg:125/168 3kg:180/252", "new offer", "Short description.")
```

- Sizes are `label:price/mrp`, smallest first. Units: `g kg ml L pc`. Keep the rate per kg level or falling as sizes grow, and the price at or below MRP.
- `loose` lets shoppers type any weight or count. `pack` lets them type how many packs. Don't use `loose` with ml or L.
- The fourth value is a photo in `img/`, here `img/papaya.webp`: a real photo, square, 520px, filling the frame. Add its source and licence to `img/CREDITS.md`. Use `""` to draw a branded pack instead.
- Tag `kerala` lists a product on the Fresh from Kerala page (`#t-kerala`).
- Two more optional values draw a branded pack: shape `pouch|bottle|jar|carton|tub` and tone `green|black|pale|white`.
- Saved carts and favourites store product ids and the position of the size. Never rename an id, and add new sizes with care.

Coupons, fees, order limits, banners and delivery areas are in the same file.

## How it works

- `S` is the saved state (localStorage key `ezyit-v1`). `ui` is temporary state. If the shape of `S` changes, convert old data instead of changing the key.
- Views in `V` return HTML strings. Buttons carry `data-a="name"`, which runs `ACT.name`.
- After a change call `changed(productId)`, or `keep(draw)` to redraw without losing keyboard focus.
- Routes are plain hashes: `#home`, `#cat-fruits`, `#p-apple`, `#shop` (every product, with a category list, sort and an On offer filter), `#orders` (My orders), `#o-<order id>`.
- Cart line keys: `apple|v2` is the third listed size, `apple|a5000` is a typed 5,000 g.
- `quote()` prices typed amounts at the rate of the largest size at or below that amount, and never above the next size up. 5 kg of apples uses the 2 kg rate.
- `bill()` is the only place totals are calculated. One coupon per order. A coupon that stops qualifying is removed from the bill and the reason is shown.
- Anything typed by a person must go through `esc()` before it reaches HTML.

## Not real yet

Everything is stored in the shopper's browser. Products, prices and delivery times are samples, and tracking runs on a timer. The demo sign-in code is `123456`.
To launch, replace the function bodies in `js/api.js`, set `DEMO = false`, and keep the return shapes:

| Function | Server work |
|---|---|
| `sendOtp(phone, channel)` → `{ok, error?}` | Create the code, store it hashed with a 5-minute expiry, send it with an approved WhatsApp authentication template (Meta WhatsApp Business Platform or a provider such as Twilio or MSG91), or by SMS. Limit requests per phone and IP. Never return the code |
| `verifyOtp(phone, code)` → `{ok, error?}` | Check the code, limit attempts, set a secure HttpOnly session cookie |
| `placeOrder(order)` → `{ok, id, error?}` | Require the session. Recalculate prices, stock, coupons and fees on the server; never trust totals from the browser |

API keys belong on the server, never in these files. Also needed before launch: a products and stock database, an admin page, online payments, real delivery areas, order status from riders, privacy policy and terms, and real product photos.

## Before finishing a change

Try it at 360px and 1280px: set a location, type 5 kg of apples, buy now, apply `FIRST100`, sign in, place the order, order again. Total should be ₹862 for the apples and ₹767 to pay. The browser console should show no errors.
