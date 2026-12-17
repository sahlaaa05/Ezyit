/* Demo versions of everything that needs a server.
   To launch: replace these function bodies with calls to your server, set DEMO = false, and keep the return shapes.
   API keys belong on the server, never in these files. */
"use strict";

const DEMO = true;
const DEMO_CODE = "123456";

const wait = ms => new Promise(r => setTimeout(r, ms));
const demoLimits = { sends: [], tries: 0 };

/* → {ok, error?}
   Server: create the code, store it hashed with a 5-minute expiry, send it with an approved WhatsApp
   authentication template (or by SMS when channel is "sms"). Limit requests per phone and IP. Never return the code. */
async function sendOtp(phone, channel) {
  await wait(500);
  if (!/^[6-9]\d{9}$/.test(phone)) return { ok: false, error: "Enter a valid 10-digit mobile number" };
  const now = Date.now();
  demoLimits.sends = demoLimits.sends.filter(t => now - t < 10 * 60e3);
  if (demoLimits.sends.length >= 5) return { ok: false, error: "Too many codes. Try again in a few minutes" };
  demoLimits.sends.push(now);
  demoLimits.tries = 0;
  return { ok: true };
}

/* → {ok, error?}
   Server: check the code, limit attempts, then set a secure HttpOnly session cookie. */
async function verifyOtp(phone, code) {
  await wait(500);
  if (!/^\d{6}$/.test(code)) return { ok: false, error: "Enter the 6-digit code" };
  if (++demoLimits.tries > 5) return { ok: false, error: "Too many tries. Ask for a new code" };
  if (code !== DEMO_CODE) return { ok: false, error: "That code isn't right. Check and try again" };
  return { ok: true };
}

/* → {ok, id, error?}
   Server: require the session. Recalculate prices, stock, coupons and fees; never trust totals from the browser. */
async function placeOrder(order) {
  await wait(700);
  if (!order.lines.length) return { ok: false, error: "Your cart is empty" };
  const id = "EZ" + Date.now().toString(36).slice(-6).toUpperCase();
  return { ok: true, id };
}
