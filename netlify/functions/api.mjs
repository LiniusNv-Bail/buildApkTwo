import { getStore } from "@netlify/blobs";
import { scryptSync, randomBytes, timingSafeEqual } from "node:crypto";

const J = (o) => new Response(JSON.stringify(o), { headers: { "content-type": "application/json" } });
const pub = (u) => ({ name: u.name, coins: u.coins, peek: u.peek, disc: u.disc });
const PRICE = { peek: 15, disc: 25 };

export default async (req) => {
  const s = getStore("uno");
  let b;
  try { b = await req.json(); } catch { return J({ err: "Request salah" }); }
  const a = b.a;

  if (a === "register") {
    const n = String(b.u || ""), p = String(b.p || "");
    if (!/^\w{3,16}$/.test(n) || p.length < 4) return J({ err: "Username 3-16 huruf/angka, password min 4 karakter" });
    const k = "u:" + n.toLowerCase();
    if (await s.get(k)) return J({ err: "Username sudah dipakai" });
    const salt = randomBytes(16).toString("hex");
    const u = { name: n, salt, hash: scryptSync(p, salt, 32).toString("hex"), coins: 0, peek: 0, disc: 0, rd: 0, t: randomBytes(16).toString("hex") };
    await s.setJSON(k, u);
    return J({ t: u.t, me: pub(u) });
  }
  if (a === "login") {
    const u = await s.get("u:" + String(b.u || "").toLowerCase(), { type: "json" });
    const bad = J({ err: "Username atau password salah" });
    if (!u) return bad;
    const x = scryptSync(String(b.p || ""), u.salt, 32);
    if (!timingSafeEqual(Buffer.from(u.hash, "hex"), x)) return bad;
    return J({ t: u.t, me: pub(u) });
  }

  const k = "u:" + String(b.u || "").toLowerCase();
  const u = await s.get(k, { type: "json" });
  if (!u || u.t !== b.t) return J({ err: "Sesi habis, silakan login ulang" });
  const save = () => s.setJSON(k, u);
  const rc = String(b.code || "").toUpperCase(), rk = "r:" + rc;

  if (a === "me") return J({ me: pub(u) });

  if (a === "redeem") {
    if (String(b.code || "").trim().toLowerCase() !== "adminthx") return J({ err: "Kode tidak valid" });
    if (u.rd) return J({ err: "Kode sudah pernah kamu pakai" });
    u.coins += 100000; u.rd = 1; await save();
    return J({ me: pub(u) });
  }
  if (a === "buy") {
    const p = PRICE[b.item];
    if (!p) return J({ err: "Item tidak ada" });
    if (u.coins < p) return J({ err: "Koin tidak cukup" });
    u.coins -= p; u[b.item]++; await save();
    return J({ me: pub(u) });
  }
  if (a === "use") {
    if (!PRICE[b.item] || !(u[b.item] > 0)) return J({ err: "Item habis. Beli di Store!" });
    u[b.item]--; await save();
    return J({ me: pub(u) });
  }
  if (a === "win") {
    if (b.code) {
      const r = await s.get(rk, { type: "json" });
      if (!r || !r.g || r.g.winner !== u.name || (r.paid || {})[u.name]) return J({ err: "Hadiah tidak valid / sudah diambil" });
      r.paid = { ...(r.paid || {}), [u.name]: 1 };
      await s.setJSON(rk, r);
    }
    u.coins += 10; await save();
    return J({ me: pub(u) });
  }

  if (!/^[A-Z0-9]{3,10}$/.test(rc)) return J({ err: "Kode room 3-10 huruf/angka" });
  if (a === "rcreate") {
    const o = await s.get(rk, { type: "json" });
    if (o && Date.now() - o.ts < 36e5) return J({ err: "Kode room sudah dipakai" });
    const r = { code: rc, max: Math.min(6, Math.max(2, +b.max || 2)), host: u.name, players: [u.name], status: "lobby", v: 0, ts: Date.now(), g: null };
    await s.setJSON(rk, r);
    return J({ room: r });
  }
  const r = await s.get(rk, { type: "json" });
  if (!r) return J({ err: "Room tidak ditemukan" });
  if (a === "rjoin") {
    if (r.players.includes(u.name)) return J({ room: r });
    if (r.status !== "lobby") return J({ err: "Permainan sudah dimulai" });
    if (r.players.length >= r.max) return J({ err: "Room penuh" });
    r.players.push(u.name); r.ts = Date.now();
    await s.setJSON(rk, r);
    return J({ room: r });
  }
  if (a === "rget") return J({ room: r });
  if (a === "rput") {
    if (!r.players.includes(u.name)) return J({ err: "Bukan pemain room ini" });
    const n = b.room || {};
    if (n.v > r.v) {
      r.g = n.g; r.status = n.status; r.v = n.v; r.ts = Date.now();
      await s.setJSON(rk, r);
    }
    return J({ room: r });
  }
  return J({ err: "Aksi tidak dikenal" });
};

export const config = { path: "/api" };
