# Recon: home page layout reference

Source: one Pinterest image of a grocery website concept (a third-party design shot), saved as
`replica/screens/ref-home-layout.jpg`. Reference only: never shipped, never loaded by the site.

What was taken: the **order and arrangement of sections** only. The reference's name, logo, text,
photos and colours were not used. EzyIt keeps its own name, logo colours and photos.

## Scope
- Platform: responsive website (phone 360px to desktop 1280px+).
- Slice: the home page and header. Every other page keeps its current layout.

## Screen inventory
| ID | screen | how you get there | layout in the reference | EzyIt version |
|---|---|---|---|---|
| S01 | Header | every page | utility row (search, logo, wishlist, cart, profile) and a second row of link pills | existing header and nav, plus a second row of category pills with Coupons, Track order and Help (960px and up) |
| S02 | Hero | `#home` | dark green card, store name set very large behind a person holding groceries, copy and button bottom left, product card bottom right, angled badge | green card, "EzyIt" set large in mint behind the basket cut-out, headline and Start shopping bottom left, coupon button, tomato card with add button bottom right, "10 minute delivery" badge |
| S03 | Perks strip | `#home` | five small white cards with icon, title, line | five perks: delivery time, Fresh from Kerala, offers, free delivery, pay on delivery. Scrolls sideways on phones |
| S04 | Shop by category | `#home` | tiles, each a different pastel, photo, name, item count | ten tiles cycling mint, sky, lavender, pink, butter, with item counts |
| S05 | Today's picks | `#home` | 5 x 2 product grid, centred text, wide Add to cart pill | On offer as a 5 x 2 grid (6 on phones), cards with centred text and a wide Add to cart |
| S06 | Produce banner and 3 promo cards | `#home` | sky banner with produce, then green, red and yellow promo cards | kept: sky banner, then three coupon cards |
| S07 | Best selling with tabs | `#home` | category tabs, Show all, product grid | Trending near you with category tabs |
| S08 | New products | `#home` | product row | Fresh from Kerala and New on EzyIt rows |
| S09 | App download banner | `#home` | phones mock-up | replaced: "Fill your cart with freshness" banner, how it works in 3 steps (there is no app) |
| S10 | Footer | every page | link columns | existing footer |

## Flows
F01 Shopper adds an offer from the home page: S02 or S05, then Add to cart (1 tap), then the cart bar.
F02 Shopper browses a category: S01 category pill or S04 tile, then the category page (1 tap).
F03 Shopper filters trending: S07 tab (1 tap), then Add to cart.

## Components
Hero card, perk card, category tile (5 tones), product card (wide add button and stepper), tab chips,
promo card, closing banner, category pill bar.

## Not cloned
The reference's brand name, logo, photos (person, produce, phones), copy and red and yellow colours.
The app download section, because EzyIt has no app.

## Size
S: one page, no new data or server work.

## S06 update: produce banner

Reference: a second Pinterest image of a product teaser (vegetables balanced in a column on a flat colour),
saved as `replica/screens/ref-produce-banner.jpg`. Taken: the arrangement only, meaning a single tall stack of produce
on a plain tinted panel, with short copy on the left. Not taken: its sentence, typeface, brand mark or photo.

EzyIt version: the owner's own photo (`assets/vegies.jpg`) cut out to `img/photos/tower.webp`, standing on a
mint panel with a contact shadow, fully inside the panel. Three small labels
(Picked this morning, Checked by hand, Fresh or your money back) sit around it. On the left: "Fresh vegetables,
stacked high and delivered daily", one line of copy, Shop vegetables, and a link to Fruits.

## S02 update: hero with a basket rising from the bottom edge

Reference: a Pinterest concept of a grocery home page (`replica/screens/ref-hero-basket.jpg`). Taken: the arrangement only.
That means a light panel, a centred two-line headline with one main button, and a wicker basket of produce
cropped by the panel's bottom edge. Not taken: its name, logo, text or photo.

EzyIt version:
- Background: a pale-to-mint panel.
- Text: the kicker "Delivery in N minutes, across Kerala", "Fresh groceries, / delivered in minutes" with the second line in green, and one line of copy.
- Buttons: Start shopping and Track orders.
- Basket: the owner's basket photo (`assets/bskt.jpg`), cut out to `img/photos/hero-basket.webp`, with its bottom fifth hidden by the edge.
- From 1200px: the delivery-location card on the left (opens the location picker) and the coupon deck on the right.
