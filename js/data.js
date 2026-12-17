/* EzyIt shop data. Most shop changes happen here.
   Sample products and prices only. Photo credits: img/CREDITS.md */
"use strict";

/* Amounts are stored in base units: g, ml or pc. */
const UNITS = { g: ["g", 1], kg: ["g", 1000], ml: ["ml", 1], L: ["ml", 1000], pc: ["pc", 1] };

function fmtAmt(n, unit) {
  const k = x => +(x / 1000).toFixed(3);
  if (unit === "g") return n >= 1000 ? `${k(n)} kg` : `${n} g`;
  if (unit === "ml") return n >= 1000 ? `${k(n)} L` : `${n} ml`;
  return n === 1 ? "1 pc" : `${n} pcs`;
}

/* P(id, name, category, picture, mode, sizes, tags, description, packShape?, packTone?)
   sizes: "label:price/mrp" smallest first. mode: "loose" (type any weight or count) or "pack" (type number of packs).
   picture: file name in img/ without .webp, or "" to draw a branded pack (shape pouch|bottle|jar|carton|tub, tone green|black|pale|white). */
function P(id, name, cat, img, mode, sizes, tags, desc, shape, tone) {
  const list = sizes.trim().split(/\s+/).map(s => {
    const m = s.match(/^([\d.]+)(g|kg|ml|L|pc):(\d+)\/(\d+)$/);
    if (!m) throw new Error(`Bad size "${s}" in ${id}`);
    const [unit, mul] = UNITS[m[2]];
    const amt = Math.round(+m[1] * mul);
    return { name: fmtAmt(amt, unit), amt, unit, price: +m[3], mrp: +m[4] };
  });
  const unit = list[0].unit;
  const d = Math.max(0, list.findIndex(s => s.amt === 1000 && unit !== "pc"));
  const words = name.split(" ");
  const short = words[words.length - 1].replace(/^./, c => c.toUpperCase());
  return {
    id, name, cat, mode, unit, d, desc, short,
    img: img ? `img/${img}.webp` : "",
    shape: shape || "pouch", tone: tone || "green",
    sizes: list,
    tags: tags ? tags.split(" ") : []
  };
}

/* Category tiles. Photo: img/photos/cat-<id>.webp once listed in PHOTOS (a transparent cut-out). Until then:
   pics (1 to 3 products with cut-outs in img/photos/, grouped), else img (a photo in img/) or the first pic's
   photo filling the tile. short: the name on category chips and the header row; thumb: the chip photo, if not the first pic. */
const CATEGORIES = [
  { id: "fruits", name: "Fresh fruits", short: "Fruits", thumb: "apple", pics: ["grapes", "apple", "orange"] },
  { id: "vegetables", name: "Fresh vegetables", short: "Vegetables", pics: ["broccoli", "onion", "tomato"] },
  { id: "dairy", name: "Dairy and eggs", short: "Dairy", pics: ["milk", "cheese"] },
  { id: "bakery", name: "Bread and bakery", short: "Bakery", pics: ["croissant"] },
  { id: "staples", name: "Atta, rice and dal", short: "Atta, rice", pics: ["peanuts"] },
  { id: "spices", name: "Spices and masala", short: "Spices", img: "banner-staples" },
  { id: "breakfast", name: "Breakfast and cereals", short: "Breakfast", img: "banner-breakfast" },
  { id: "snacks", name: "Snacks and sweets", short: "Snacks", pics: ["murukku"] },
  { id: "drinks", name: "Tea, coffee and drinks", short: "Drinks", pics: ["juice"] },
  { id: "household", name: "Cleaning", short: "Cleaning", pics: ["cleaner"] }
];

/* Never rename an id. Saved carts store the size position, so add new sizes with care. */
const RAW = [
  // Fruits
  P("apple", "Shimla apple", "fruits", "apple", "loose", "250g:49/60 500g:95/120 1kg:179/230 2kg:345/440", "offer trending", "Crisp, juicy apples from Himachal. Great for snacking and salads."),
  P("banana", "Robusta banana", "fruits", "banana", "loose", "6pc:42/50 12pc:80/96 18pc:115/144 24pc:150/192", "trending kerala", "Sweet, ready-to-eat bananas from Kerala farms."),
  P("jackfruit", "Jackfruit bulbs", "fruits", "jackfruit", "pack", "250g:60/75 500g:115/150 1kg:220/300 2kg:420/600", "new trending kerala", "Sweet varikka chakka, cleaned and deseeded. Ready to eat."),
  P("grapes", "Green grapes", "fruits", "grapes", "loose", "250g:45/55 500g:85/105 1kg:160/200 2kg:300/390", "offer", "Seedless and crunchy, washed before packing."),
  P("mango", "Mango", "fruits", "mango", "loose", "2pc:149/180 4pc:289/360 6pc:420/540 12pc:820/1080", "new offer trending", "Naturally ripened, sweet and juicy."),
  P("pineapple", "Pineapple", "fruits", "pineapple", "loose", "1pc:79/95 2pc:150/190 3pc:219/285 4pc:285/380", "kerala", "Sweet Vazhakulam pineapple. Ask us to cut it in the delivery notes."),
  P("watermelon", "Watermelon", "fruits", "watermelon", "loose", "1kg:39/50 2kg:75/100 3kg:110/150 5kg:180/250", "trending", "Sweet and juicy, sold by weight."),
  P("strawberry", "Strawberries", "fruits", "strawberry", "pack", "200g:89/120 400g:170/240 600g:249/360 1kg:399/600", "new offer", "Fresh strawberries in a punnet."),
  P("orange", "Orange", "fruits", "orange", "loose", "500g:59/75 1kg:110/150 2kg:210/300 3kg:300/450", "", "Easy to peel, full of juice."),
  P("pear", "Pear", "fruits", "pear", "loose", "250g:49/59 500g:95/118 1kg:180/236 2kg:340/472", "new", "Soft and sweet when ripe."),
  P("kiwi", "Kiwi", "fruits", "kiwi", "loose", "3pc:69/90 6pc:135/180 9pc:198/270 12pc:255/360", "offer", "Tangy green kiwi, high in vitamin C."),
  P("coconut", "Tender coconut", "fruits", "coconut", "loose", "1pc:55/65 2pc:105/130 4pc:205/260 6pc:300/390", "trending kerala", "Full of sweet coconut water. Cut and ready to drink."),
  P("avocado", "Avocado", "fruits", "avocado", "loose", "1pc:99/129 2pc:190/258 3pc:280/387 4pc:360/516", "new", "Creamy avocado. Ripens in 2 to 3 days."),

  // Vegetables
  P("tomato", "Tomato", "vegetables", "tomato", "loose", "250g:12/16 500g:23/32 1kg:44/64 2kg:85/128", "trending offer", "Firm, red tomatoes for curries and salads."),
  P("potato", "Potato", "vegetables", "potato", "loose", "500g:20/26 1kg:38/52 2kg:74/104 5kg:180/260", "trending", "Everyday potatoes, good for every dish."),
  P("onion", "Onion", "vegetables", "onion", "loose", "500g:25/32 1kg:48/64 2kg:94/128 5kg:230/320", "trending", "Medium onions, firm and dry."),
  P("carrot", "Ooty carrot", "vegetables", "carrot", "loose", "250g:18/24 500g:35/48 1kg:68/96 2kg:132/192", "", "Sweet orange carrots."),
  P("garlic", "Garlic", "vegetables", "garlic", "loose", "100g:22/28 250g:52/70 500g:100/140 1kg:195/280", "", "Big cloves, easy to peel."),
  P("broccoli", "Broccoli", "vegetables", "broccoli", "loose", "250g:45/60 500g:88/120 750g:129/180 1kg:170/240", "new", "Fresh green florets."),
  P("cucumber", "Cucumber", "vegetables", "cucumber", "loose", "250g:12/15 500g:23/30 1kg:44/60 2kg:86/120", "", "Cool and crunchy."),
  P("chilli", "Green chilli", "vegetables", "chilli", "loose", "100g:9/12 250g:21/30 500g:40/60 1kg:76/120", "", "Medium hot green chillies."),
  P("capsicum", "Green capsicum", "vegetables", "capsicum", "loose", "250g:22/30 500g:42/60 1kg:80/120 2kg:156/240", "offer", "Glossy, thick-walled capsicum."),
  P("corn", "Sweet corn", "vegetables", "corn", "loose", "1pc:25/30 2pc:48/60 4pc:94/120 6pc:138/180", "new", "Juicy sweet corn cobs."),
  P("spinach", "Spinach", "vegetables", "spinach", "loose", "1pc:19/25 2pc:36/50 3pc:52/75 5pc:85/125", "", "Fresh spinach, sold by the bunch."),
  P("curryleaves", "Curry leaves", "vegetables", "curryleaves", "pack", "50g:10/12 100g:18/24 200g:34/48 500g:80/120", "new kerala", "Fresh kariveppila, picked this morning."),
  P("brinjal", "Brinjal", "vegetables", "brinjal", "loose", "250g:15/20 500g:28/40 1kg:54/80 2kg:104/160", "", "Purple brinjal for curries and fries."),
  P("mushroom", "Fresh mushrooms", "vegetables", "mushroom", "pack", "200g:45/60 400g:88/120 600g:129/180 1kg:210/300", "new", "Clean, firm mushrooms."),
  P("ginger", "Ginger", "vegetables", "ginger", "loose", "100g:14/20 250g:33/50 500g:64/100 1kg:124/200", "offer kerala", "Fresh, strong Kerala ginger."),
  P("lemon", "Lemon", "vegetables", "lemon", "loose", "4pc:20/28 8pc:38/56 12pc:55/84 20pc:89/140", "", "Juicy lemons."),
  P("peas", "Green peas", "vegetables", "peas", "loose", "250g:30/40 500g:58/80 1kg:112/160 2kg:218/320", "", "Sweet peas in the pod."),

  // Dairy and eggs
  P("milk", "Toned milk", "dairy", "milk", "pack", "500ml:29/30 1L:56/60 2L:110/120 5L:270/300", "trending", "Fresh toned milk, delivered chilled."),
  P("eggs", "Farm eggs", "dairy", "eggs", "loose", "6pc:48/54 12pc:92/108 18pc:135/162 30pc:215/270", "trending", "Farm eggs, checked one by one."),
  P("cheese", "Cheese block", "dairy", "cheese", "pack", "100g:65/75 200g:125/150 400g:240/300 1kg:580/750", "offer", "Mild, creamy cheese block."),
  P("butter", "Salted butter", "dairy", "butter", "pack", "100g:56/58 200g:108/116 500g:265/290 1kg:520/580", "", "Creamy salted butter."),
  P("curd", "Fresh curd", "dairy", "curd", "pack", "200g:22/25 400g:42/50 1kg:100/125 2kg:195/250", "trending", "Thick curd set from toned milk."),
  P("paneer", "Malai paneer", "dairy", "paneer", "pack", "100g:35/40 200g:68/80 500g:165/200 1kg:320/400", "new", "Soft fresh paneer."),
  P("icecream", "Vanilla ice cream", "dairy", "icecream", "pack", "100ml:30/35 500ml:140/175 750ml:205/262 1L:270/350", "new offer", "Rich vanilla ice cream."),

  // Bread and bakery
  P("bread", "Whole wheat bread", "bakery", "bread", "pack", "200g:25/30 400g:45/55 600g:66/80 800g:86/105", "trending", "Soft whole wheat loaf, baked daily."),
  P("croissant", "Butter croissant", "bakery", "croissant", "pack", "1pc:45/55 2pc:88/110 4pc:170/220 6pc:250/330", "new", "Flaky, buttery croissants."),
  P("cookies", "Choco chip cookies", "bakery", "cookies", "pack", "75g:30/35 150g:58/70 300g:112/140 600g:215/280", "offer trending", "Crunchy cookies loaded with chocolate chips."),
  P("rusk", "Toast rusk", "bakery", "rusk", "pack", "100g:20/25 200g:38/50 300g:56/75 600g:108/150", "", "Crisp rusk for your evening chai."),

  // Atta, rice and dal
  P("atta", "Whole wheat atta", "staples", "atta", "pack", "1kg:55/65 2kg:105/130 5kg:250/325 10kg:480/650", "trending offer", "Stone-ground whole wheat atta for soft chapatis.", "pouch", "green"),
  P("rice", "Basmati rice", "staples", "rice", "pack", "1kg:120/150 2kg:230/300 5kg:560/750 10kg:1080/1500", "offer", "Long-grain aged basmati."),
  P("dal", "Masoor dal", "staples", "dal", "pack", "500g:60/75 1kg:115/150 2kg:225/300 5kg:550/750", "", "Split red lentils. Cooks fast."),
  P("sugar", "Sugar", "staples", "sugar", "pack", "500g:26/30 1kg:50/60 2kg:98/120 5kg:240/300", "", "Fine white sugar."),
  P("salt", "Sea salt", "staples", "salt", "pack", "500g:14/15 1kg:27/30 2kg:52/60 4kg:100/120", "", "Iodised sea salt."),
  P("oil", "Coconut oil", "staples", "oil", "pack", "500ml:120/140 1L:230/280 2L:450/560 5L:1100/1400", "offer trending kerala", "Pure Kerala coconut oil for cooking."),
  P("ghee", "Cow ghee", "staples", "ghee", "pack", "200ml:150/170 500ml:365/425 1L:720/850 2L:1420/1700", "new", "Pure cow ghee with a rich aroma."),
  P("honey", "Pure honey", "staples", "honey", "pack", "250g:99/125 500g:190/250 1kg:370/500 2kg:720/1000", "kerala", "Raw honey from Wayanad."),
  P("peanuts", "Raw peanuts", "staples", "peanuts", "loose", "250g:45/55 500g:88/110 1kg:170/220 2kg:330/440", "", "Bold raw peanuts."),
  P("rajma", "Red rajma", "staples", "rajma", "pack", "250g:50/60 500g:98/120 1kg:190/240 2kg:370/480", "", "Red kidney beans."),

  // Spices and masala
  P("pepper", "Black pepper", "spices", "", "pack", "50g:45/55 100g:85/110 250g:200/275 500g:390/550", "kerala trending", "Bold Malabar black pepper from Wayanad.", "pouch", "black"),
  P("cardamom", "Green cardamom", "spices", "", "pack", "25g:65/80 50g:125/160 100g:240/320 250g:580/800", "kerala offer", "Fragrant Idukki cardamom pods.", "pouch", "green"),
  P("turmeric", "Turmeric powder", "spices", "", "pack", "100g:30/38 200g:58/76 500g:140/190 1kg:270/380", "", "Bright, pure turmeric powder.", "pouch", "pale"),
  P("chillipowder", "Kashmiri chilli powder", "spices", "", "pack", "100g:35/45 200g:68/90 500g:165/225 1kg:320/450", "new", "Rich red colour, gentle heat.", "pouch", "black"),

  // Breakfast and cereals
  P("puttu", "Puttu podi", "breakfast", "", "pack", "500g:45/55 1kg:85/110 2kg:165/220 5kg:400/550", "kerala trending", "Steamed rice flour for soft puttu.", "pouch", "white"),
  P("appam", "Appam mix", "breakfast", "", "pack", "500g:60/75 1kg:115/150 2kg:225/300 5kg:550/750", "kerala new", "Ready mix for soft, lacy appams.", "pouch", "pale"),
  P("oats", "Rolled oats", "breakfast", "", "pack", "500g:99/130 1kg:190/260 2kg:370/520 3kg:540/780", "offer", "Wholegrain rolled oats.", "jar", "pale"),
  P("cornflakes", "Corn flakes", "breakfast", "", "pack", "250g:85/110 500g:160/220 1kg:300/440 2kg:580/880", "", "Crisp, golden corn flakes.", "carton", "green"),

  // Snacks and sweets
  P("chips", "Salted potato chips", "snacks", "chips", "pack", "25g:10/10 52g:20/20 90g:30/35 160g:50/60", "trending", "Thin, crispy and lightly salted."),
  P("murukku", "Murukku", "snacks", "murukku", "pack", "100g:30/35 200g:58/70 400g:110/140 1kg:260/350", "trending kerala", "Crunchy rice murukku, fried in coconut oil."),
  P("popcorn", "Butter popcorn", "snacks", "popcorn", "pack", "50g:30/35 100g:58/70 200g:110/140 400g:210/280", "new", "Ready-to-eat butter popcorn."),
  P("chocolate", "Dark chocolate", "snacks", "chocolate", "pack", "40g:50/60 80g:95/120 150g:175/225 300g:340/450", "offer", "Rich dark chocolate."),

  // Tea, coffee and drinks
  P("tea", "Tea leaves", "drinks", "tea", "pack", "100g:55/65 250g:130/160 500g:250/320 1kg:480/640", "trending kerala", "Strong Munnar tea."),
  P("coffee", "Coffee beans", "drinks", "coffee", "pack", "100g:90/110 200g:175/220 500g:420/550 1kg:820/1100", "kerala", "Freshly roasted Wayanad coffee beans."),
  P("juice", "Orange juice", "drinks", "juice", "pack", "200ml:20/25 1L:99/125 2L:190/250 4L:370/500", "offer", "No added preservatives."),
  P("soda", "Lemon soda", "drinks", "soda", "pack", "250ml:20/20 750ml:40/45 1.25L:65/75 2L:95/110", "", "Fizzy lemon soda. Serve chilled."),
  P("water", "Mineral water", "drinks", "water", "pack", "500ml:10/10 1L:20/20 2L:30/35 5L:70/80", "", "Packaged drinking water."),

  // Cleaning
  P("detergent", "Detergent powder", "household", "detergent", "pack", "500g:65/75 1kg:125/150 2kg:240/300 4kg:460/600", "offer", "Gentle on clothes, tough on stains."),
  P("cleaner", "Surface cleaner", "household", "cleaner", "pack", "500ml:99/115 1L:190/230 2L:370/460 5L:900/1150", "new", "Kills 99.9% of germs."),
  P("towels", "Kitchen towels", "household", "towels", "pack", "1pc:60/75 2pc:115/150 4pc:220/300 6pc:320/450", "", "Two-ply absorbent kitchen rolls.")
];

const PRODUCTS = Object.fromEntries(RAW.map(p => [p.id, p]));

/* New product photos that exist in img/photos/. Add the file name without .webp when you add a photo:
   product id (e.g. "apple"), "cat-<category id>", or a banner (hero-rider, crate, basket, promo-1, promo-2, promo-3).
   Anything not listed falls back to the older photo in img/, or a drawn EzyIt pack. */
const PHOTOS = new Set([
  "apple", "avocado", "basket", "broccoli", "cheese", "croissant", "cucumber", "grapes", "kiwi", "lemon", "mango", "milk", "onion", "orange", "peanuts", "pear", "peas", "pineapple", "potato", "strawberry", "tomato", "watermelon"
]);
const CAT = Object.fromEntries(CATEGORIES.map(c => [c.id, c]));

/* Other words shoppers type */
const ALIASES = {
  aloo: "potato", pyaz: "onion", pyaaz: "onion", tamatar: "tomato", kela: "banana", seb: "apple", aam: "mango",
  doodh: "milk", dahi: "curd", anda: "eggs", egg: "eggs", chawal: "rice", cheeni: "sugar", namak: "salt",
  adrak: "ginger", lehsun: "garlic", mirchi: "chilli", palak: "spinach", baingan: "brinjal", matar: "peas",
  nimbu: "lemon", chai: "tea", makhan: "butter", biscuit: "cookies", namkeen: "murukku", flour: "atta",
  // Malayalam
  pazham: "banana", nenthran: "banana", chakka: "jackfruit", thenga: "coconut", karikku: "coconut", kariveppila: "curry",
  ulli: "onion", savala: "onion", thakkali: "tomato", inji: "ginger", velichenna: "coconut oil", enna: "oil",
  paal: "milk", mutta: "eggs", thairu: "curd", ari: "rice", panchasara: "sugar", uppu: "salt", kaapi: "coffee", chaya: "tea", murukk: "murukku"
};
const POPULAR = ["milk", "coconut oil", "banana", "eggs", "onion", "curry leaves"];

/* One coupon per order.
   type: flat (₹ value off), pct (value % off, up to max), delivery (free delivery).
   min: minimum item total. cats: only these categories count. firstOrder: only before the first order. */
const COUPONS = [
  { code: "FIRST100", type: "flat", value: 100, min: 499, firstOrder: true, title: "₹100 off your first order", text: "On orders above ₹499" },
  { code: "FRESH20", type: "pct", value: 20, max: 120, min: 199, cats: ["fruits", "vegetables"], title: "20% off fruits and vegetables", text: "Up to ₹120 on ₹199 of fresh produce" },
  { code: "EZY50", type: "flat", value: 50, min: 349, title: "₹50 off", text: "On orders above ₹349" },
  { code: "SAVE10", type: "pct", value: 10, max: 150, min: 999, title: "10% off big orders", text: "Up to ₹150 on orders above ₹999" },
  { code: "FREEDEL", type: "delivery", min: 149, title: "Free delivery", text: "On orders above ₹149" }
];

/* Fees and order limits */
const FEES = {
  delivery: 30,      // delivery fee below freeOver
  freeOver: 499,     // free delivery from this item total
  handling: 5,       // every order
  minOrder: 99,      // smallest item total we deliver
  maxQty: 10,        // per cart line
  maxGrams: 25000,   // largest typed weight
  minGrams: 100,     // smallest typed weight
  maxPcs: 60         // largest typed count
};

/* Offer banners: the carousel under the hero. Each is one photo from img/banners/ (1200px, plus -750 for phones)
   with real text on top. ink: the text colour, "white" on dark photos, "black" on light ones.
   shade: the photo's own colour as "r g b", used for the fade behind the text (tuned for 4.5:1 contrast).
   coupon: tapping saves that code and opens link. **text** is shown in bold.
   brand: a partner logo in img/brands/, shown as a white tab at the top right. Leave "" until there's a real partner.
   Offers must match COUPONS above. */
const BANNERS = [
  { image: "banner-first", title: "Your first basket, ₹100 lighter", text: "**₹100 off** orders of ₹499 or more", button: "Claim ₹100 off", link: "#cat-vegetables", coupon: "FIRST100", ink: "white", shade: "79 76 65", brand: "" },
  { image: "banner-veg", title: "Farm-fresh veggies, 20% off", text: "**Up to ₹120 off** orders of ₹199 or more", button: "Shop veggies", link: "#cat-vegetables", coupon: "FRESH20", ink: "black", shade: "151 145 128", brand: "" },
  { image: "banner-fruit", title: "Beat the heat, slice by slice", text: "Watermelon, kiwi and grapes", button: "Shop fruits", link: "#cat-fruits", coupon: "", ink: "black", shade: "191 168 174", brand: "" },
  { image: "banner-snacks", title: "Movie night starts here", text: "**₹50 off** orders of ₹349 or more", button: "Grab snacks", link: "#cat-snacks", coupon: "EZY50", ink: "white", shade: "79 78 75", brand: "" },
  { image: "banner-staples", title: "Fill the kitchen, save more", text: "**10% off** orders of ₹999 or more, up to ₹150", button: "Stock up", link: "#cat-staples", coupon: "SAVE10", ink: "black", shade: "186 144 122", brand: "" }
];

/* Photos for coupons on the Offers page that have no banner above. Same fields as BANNERS. */
const COUPON_ART = {
  FREEDEL: { image: "banner-freedel", ink: "white", shade: "74 57 29" }
};

/* Home hero. title: two lines, the second in green. The basket is img/photos/hero-basket.webp. */
const HERO = {
  title: ["Fresh groceries,", "delivered in minutes"],
  text: "Fruit, vegetables and daily needs from stores near you, across Kerala. Pay by cash or UPI when it arrives.",
  cta: "Start shopping", href: "#shop"
};


/* Where we deliver: Kerala only. eta in minutes. alt: other names people type.
   lat/lng pick the nearest area for "Use my current location".
   Any Kerala PIN code (670000 to 695999) is accepted and matched to the nearest listed area by its first 3 digits. */
const CITY_ALT = {
  "Kochi": "cochin ernakulam", "Thiruvananthapuram": "trivandrum tvm", "Kozhikode": "calicut", "Thrissur": "trichur",
  "Alappuzha": "alleppey", "Kollam": "quilon", "Kannur": "cannanore", "Palakkad": "palghat", "Kottayam": "", "Malappuram": "",
  "Kalpetta": "wayanad", "Thodupuzha": "idukki", "Pathanamthitta": "", "Kasaragod": "kasargod", "Guruvayur": ""
};
const AREAS = [
  { name: "Kakkanad", city: "Kochi", pin: "682030", eta: 10, lat: 10.0159, lng: 76.3419 },
  { name: "Edappally", city: "Kochi", pin: "682024", eta: 9, lat: 10.0261, lng: 76.3125 },
  { name: "Kaloor", city: "Kochi", pin: "682017", eta: 9, lat: 9.9971, lng: 76.2916 },
  { name: "MG Road", city: "Kochi", pin: "682035", eta: 10, lat: 9.9711, lng: 76.2852 },
  { name: "Panampilly Nagar", city: "Kochi", pin: "682036", eta: 10, lat: 9.9563, lng: 76.2925 },
  { name: "Vyttila", city: "Kochi", pin: "682019", eta: 11, lat: 9.9686, lng: 76.3186 },
  { name: "Fort Kochi", city: "Kochi", pin: "682001", eta: 14, lat: 9.9658, lng: 76.2421 },
  { name: "Tripunithura", city: "Kochi", pin: "682301", eta: 13, lat: 9.9439, lng: 76.3497 },
  { name: "Kalamassery", city: "Kochi", pin: "683104", eta: 12, lat: 10.0511, lng: 76.3157 },
  { name: "Aluva", city: "Kochi", pin: "683101", eta: 14, lat: 10.1076, lng: 76.3516 },
  { name: "Pattom", city: "Thiruvananthapuram", pin: "695004", eta: 10, lat: 8.5241, lng: 76.9426 },
  { name: "Kowdiar", city: "Thiruvananthapuram", pin: "695003", eta: 10, lat: 8.5214, lng: 76.9597 },
  { name: "Vazhuthacaud", city: "Thiruvananthapuram", pin: "695014", eta: 11, lat: 8.4985, lng: 76.9616 },
  { name: "East Fort", city: "Thiruvananthapuram", pin: "695023", eta: 12, lat: 8.4827, lng: 76.9479 },
  { name: "Technopark", city: "Thiruvananthapuram", pin: "695581", eta: 12, lat: 8.5560, lng: 76.8810 },
  { name: "Kazhakoottam", city: "Thiruvananthapuram", pin: "695582", eta: 13, lat: 8.5679, lng: 76.8740 },
  { name: "Mananchira", city: "Kozhikode", pin: "673001", eta: 10, lat: 11.2588, lng: 75.7804 },
  { name: "Nadakkavu", city: "Kozhikode", pin: "673011", eta: 11, lat: 11.2681, lng: 75.7749 },
  { name: "Medical College", city: "Kozhikode", pin: "673008", eta: 13, lat: 11.2738, lng: 75.8358 },
  { name: "Feroke", city: "Kozhikode", pin: "673631", eta: 15, lat: 11.1795, lng: 75.8392 },
  { name: "Swaraj Round", city: "Thrissur", pin: "680001", eta: 10, lat: 10.5276, lng: 76.2144 },
  { name: "Punkunnam", city: "Thrissur", pin: "680002", eta: 11, lat: 10.5340, lng: 76.2003 },
  { name: "Ayyanthole", city: "Thrissur", pin: "680003", eta: 12, lat: 10.5196, lng: 76.1960 },
  { name: "Guruvayur", city: "Guruvayur", pin: "680101", eta: 14, lat: 10.5946, lng: 76.0369 },
  { name: "Kottayam town", city: "Kottayam", pin: "686001", eta: 11, lat: 9.5916, lng: 76.5222 },
  { name: "Alappuzha town", city: "Alappuzha", pin: "688001", eta: 12, lat: 9.4981, lng: 76.3388 },
  { name: "Kollam town", city: "Kollam", pin: "691001", eta: 12, lat: 8.8932, lng: 76.6141 },
  { name: "Kannur town", city: "Kannur", pin: "670001", eta: 12, lat: 11.8745, lng: 75.3704 },
  { name: "Palakkad town", city: "Palakkad", pin: "678001", eta: 12, lat: 10.7867, lng: 76.6548 },
  { name: "Malappuram town", city: "Malappuram", pin: "676505", eta: 13, lat: 11.0510, lng: 76.0711 },
  { name: "Kalpetta", city: "Kalpetta", pin: "673121", eta: 14, lat: 11.6085, lng: 76.0830 },
  { name: "Thodupuzha", city: "Thodupuzha", pin: "685584", eta: 14, lat: 9.8959, lng: 76.7184 },
  { name: "Pathanamthitta town", city: "Pathanamthitta", pin: "689645", eta: 14, lat: 9.2648, lng: 76.7870 },
  { name: "Kasaragod town", city: "Kasaragod", pin: "671121", eta: 15, lat: 12.4996, lng: 74.9869 }
];
const isKeralaPin = pin => /^6(7\d|8\d|9[0-5])\d{3}$/.test(pin);

/* Shown on the account page */
const FAQ = [
  ["How fast is delivery?", "Most orders arrive in 10 to 15 minutes. You can also pick a later slot at checkout."],
  ["What does delivery cost?", "Free on orders of ₹499 or more, otherwise ₹30. A ₹5 handling fee applies to every order."],
  ["How do I pay?", "Pay cash or with any UPI app when your order arrives."],
  ["Can I cancel?", "Yes, until your order is on its way. Open the order and tap Cancel order."],
  ["Can I buy an exact amount?", "Yes. On a product page, type the amount you want, like 5 kg or 15 pieces."]
];

/* Warn about data mistakes while editing */
RAW.forEach(p => {
  const s = p.sizes, w = m => console.warn(`data.js ${p.id}: ${m}`);
  if (s.length < 4) w("needs at least 4 sizes");
  if (!CAT[p.cat]) w(`unknown category ${p.cat}`);
  if (p.mode === "loose" && p.unit === "ml") w("don't use loose with ml or L");
  s.forEach((z, i) => {
    if (z.price > z.mrp) w(`${z.name} price is above MRP`);
    if (z.unit !== p.unit) w("all sizes need the same kind of unit");
    if (i && z.price / z.amt > s[i - 1].price / s[i - 1].amt + 1e-9) w(`${z.name} costs more per unit than ${s[i - 1].name}`);
    if (i && z.amt <= s[i - 1].amt) w("sizes must go smallest first");
  });
});
