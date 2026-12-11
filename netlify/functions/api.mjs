import { getStore } from "@netlify/blobs";
import { scryptSync, randomBytes, timingSafeEqual } from "node:crypto";

const J = (o, status = 200) => new Response(JSON.stringify(o), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const pub = (u) => ({ name: u.name, coins: u.coins, peek: u.peek, disc: u.disc });
const PRICE = { peek: 15, disc: 25 };
const validRoom = (x) => /^[A-Z0-9]{3,10}$/.test(x);

export default async (req) => {
  if (req.method !== "POST") return J({ err: "Gunakan POST" }, 405);
  const s = getStore("uno");
  let b;
  try { b = await req.json(); } catch { return J({ err: "Request tidak valid" }, 400); }
  const a = String(b.a || "");

  if (a === "register") {
    const n = String(b.u || "").trim(), p = String(b.p || "");
    if (!/^\w{3,16}$/.test(n) || p.length < 6) return J({ err: "Username 3–16 karakter (huruf/angka/_), password minimal 6 karakter." });
    const k = "u:" + n.toLowerCase();
    if (await s.get(k)) return J({ err: "Username sudah dipakai." });
    const salt = randomBytes(16).toString("hex");
    const u = { name: n, salt, hash: scryptSync(p, salt, 32).toString("hex"), coins: 0, peek: 0, disc: 0, rd: 0, t: randomBytes(32).toString("hex") };
    await s.setJSON(k, u);
    return J({ t: u.t, me: pub(u) });
  }

  if (a === "login") {
    const u = await s.get("u:" + String(b.u || "").trim().toLowerCase(), { type: "json" });
    const bad = J({ err: "Username atau password salah." });
    if (!u) return bad;
    const x = scryptSync(String(b.p || ""), u.salt, 32);
    if (!timingSafeEqual(Buffer.from(u.hash, "hex"), x)) return bad;
    return J({ t: u.t, me: pub(u) });
  }

  const k = "u:" + String(b.u || "").trim().toLowerCase();
  const u = await s.get(k, { type: "json" });
  if (!u || !b.t || u.t !== b.t) return J({ err: "Sesi habis. Silakan login kembali." }, 401);
  const save = () => s.setJSON(k, u);
  const rc = String(b.code || "").trim().toUpperCase(), rk = "r:" + rc;

  if (a === "me") return J({ me: pub(u) });

  if (a === "redeem") {
    if (String(b.code || "").trim().toLowerCase() !== "adminthx") return J({ err: "Kode redeem tidak valid." });
    if (u.rd) return J({ err: "Kode ini sudah pernah kamu gunakan." });
    u.coins += 100000; u.rd = 1; await save();
    return J({ me: pub(u) });
  }

  if (a === "buy") {
    const price = PRICE[b.item];
    if (!price) return J({ err: "Item tidak tersedia." });
    if (u.coins < price) return J({ err: "Koin tidak cukup." });
    u.coins -= price; u[b.item]++; await save();
    return J({ me: pub(u) });
  }

  if (a === "use") {
    if (!PRICE[b.item] || !(u[b.item] > 0)) return J({ err: "Item habis. Beli di Store." });
    u[b.item]--; await save();
    return J({ me: pub(u) });
  }

  if (a === "win") {
    if (b.code) {
      if (!validRoom(rc)) return J({ err: "Room tidak valid." });
      const r = await s.get(rk, { type: "json" });
      if (!r || !r.g || r.g.phase !== "over" || r.g.winner !== u.name || (r.paid || {})[u.name]) return J({ err: "Hadiah tidak valid atau sudah diambil." });
      r.paid = { ...(r.paid || {}), [u.name]: 1 };
      await s.setJSON(rk, r);
    }
    u.coins += 10; await save();
    return J({ me: pub(u) });
  }

  if (!validRoom(rc)) return J({ err: "Kode room harus 3–10 huruf/angka." });

  if (a === "rcreate") {
    const old = await s.get(rk, { type: "json" });
    if (old && Date.now() - old.ts < 6 * 60 * 60 * 1000) return J({ err: "Kode room sedang digunakan." });
    const max = Math.min(6, Math.max(2, Number(b.max) || 2));
    const r = { code: rc, max, host: u.name, players: [u.name], status: "lobby", v: 0, ts: Date.now(), g: null, paid: {} };
    await s.setJSON(rk, r);
    return J({ room: r });
  }

  const r = await s.get(rk, { type: "json" });
  if (!r) return J({ err: "Room tidak ditemukan atau sudah kedaluwarsa." });

  if (a === "rjoin") {
    if (r.players.includes(u.name)) return J({ room: r });
    if (r.status !== "lobby") return J({ err: "Permainan sudah dimulai." });
    if (r.players.length >= r.max) return J({ err: "Room sudah penuh." });
    r.players.push(u.name); r.ts = Date.now();
    await s.setJSON(rk, r);
    return J({ room: r });
  }

  if (a === "rget") {
    if (!r.players.includes(u.name)) return J({ err: "Kamu bukan anggota room ini." });
    return J({ room: r });
  }

  if (a === "rleave") {
    if (!r.players.includes(u.name)) return J({ room: null });
    if (r.status !== "lobby") return J({ err: "Room yang sudah dimulai tidak bisa ditinggalkan dari lobby." });
    r.players = r.players.filter(name => name !== u.name);
    if (!r.players.length) {
      await s.delete(rk);
      return J({ room: null });
    }
    if (r.host === u.name) r.host = r.players[0];
    r.ts = Date.now();
    await s.setJSON(rk, r);
    return J({ room: r });
  }

  if (a === "rput") {
    if (!r.players.includes(u.name)) return J({ err: "Kamu bukan anggota room ini." });
    const n = b.room || {}, g = n.g;
    if (!g || !Array.isArray(g.order) || !g.hands || n.v !== r.v + 1) return J({ room: r });
    if (g.order.length !== r.players.length || r.players.some(p => !g.order.includes(p))) return J({ err: "Data pemain tidak cocok." });

    // Host alone starts a full lobby and advances the entrance animation.
    if (r.status === "lobby") {
      if (u.name !== r.host || r.players.length !== r.max || g.phase !== "intro" || n.status !== "play") return J({ err: "Hanya host yang dapat memulai room penuh." });
    } else if (r.g?.phase === "intro") {
      if (u.name !== r.host || g.phase !== "shuffle") return J({ err: "Menunggu host menyiapkan arena." });
    } else if (r.g?.phase === "shuffle") {
      const shuffler = r.g.order[r.g.sh];
      const finishingLastShuffle = g.phase === "play" && r.g.sh === r.g.order.length - 1;
      if (u.name !== shuffler || !(g.phase === "shuffle" || finishingLastShuffle)) return J({ err: "Bukan giliranmu mengocok kartu." });
    } else if (r.g?.phase === "play") {
      const active = r.g.order[r.g.turn];
      if (u.name !== active || !(g.phase === "play" || g.phase === "over")) return J({ err: "Bukan giliranmu bermain." });
    } else {
      return J({ err: "Status permainan tidak menerima perubahan." });
    }

    r.g = g; r.status = "play"; r.v = n.v; r.ts = Date.now();
    await s.setJSON(rk, r);
    return J({ room: r });
  }

  return J({ err: "Aksi tidak dikenal." }, 400);
};

export const config = { path: "/api" };
