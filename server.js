// Server Roborix (tanpa library tambahan). Jalankan: node server.js
// Port bisa diubah lewat env PORT. Data postingan disimpan di posts.json.
const http = require('http');
const fs = require('fs');
const PORT = process.env.PORT || 3000;
const FILE = __dirname + '/posts.json';

let posts = [];
try { posts = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { posts = []; }
const rooms = {};

function savePosts() {
  fs.writeFile(FILE, JSON.stringify(posts.slice(-200)), function () {});
}
function send(res, code, obj) {
  const s = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
  res.end(s);
}
function readBody(req, cb) {
  let d = '';
  req.on('data', function (c) { d += c; if (d.length > 100000) req.destroy(); });
  req.on('end', function () {
    let o = {};
    try { o = JSON.parse(d || '{}'); } catch (e) { o = {}; }
    cb(o);
  });
}
function r_status(b) { return 'waiting'; }
function str(v, n) { return String(v == null ? '' : v).slice(0, n); }
function num(v) { v = Number(v); return isFinite(v) ? v : 0; }

setInterval(function () {
  const t = Date.now();
  Object.keys(rooms).forEach(function (id) {
    const r = rooms[id];
    Object.keys(r.players).forEach(function (u) {
      if (t - r.players[u].seen > 15000) delete r.players[u];
    });
    if (Object.keys(r.players).length === 0 || t - r.created > 3600000) delete rooms[id];
  });
}, 5000);

function advance(r) {
  const now = Date.now();
  const ids = Object.keys(r.players);
  const all = function (f) { return ids.every(function (u) { return f(r.players[u]); }); };
  if ((r.status === 'waiting' || r.status === 'finished') && ids.length === 2 && all(function (p) { return p.ready; })) {
    r.status = 'countdown';
    r.startAt = now + 4500;
    ids.forEach(function (u) {
      const p = r.players[u];
      p.done = false; p.time = 0; p.dist = 0; p.speed = 0;
    });
  }
  if (r.status === 'countdown' && now >= r.startAt) r.status = 'racing';
  if (r.status === 'racing' && (ids.length < 2 || all(function (p) { return p.done; }) || now > r.startAt + 120000)) {
    r.status = 'finished';
  }
}

function pub(p) {
  const v = p.veh || {};
  return { name: p.name, dist: p.dist, speed: p.speed, done: p.done, time: p.time, ready: p.ready,
    x: p.x, z: p.z, hd: p.hd,
    vname: v.name || '', vspec: v.spec || '', vparts: v.parts || '', vmotor: v.motor || 0,
    vskin: v.skin || 0, vshirt: v.shirt || 0,
    vacc: v.acc || '', vup: v.up || 0, vcst: v.cst || 0, vtaunt: v.taunt || 0, vtidx: v.tidx || 0 };
}

function view(r, uid) {
  const others = [];
  Object.keys(r.players).forEach(function (u) {
    if (u !== uid) others.push(pub(r.players[u]));
  });
  return { now: Date.now(), status: r.status, startAt: r.startAt, mode: r.mode, kind: r.kind,
    other: others[0] || null, others: others };
}

function maxPlayers(r) { return r.kind === 'roam' ? 4 : 2; }
function newPlayer(b) {
  return { name: str(b.name, 24), dist: 0, speed: 0, ready: false, done: false, time: 0, seen: Date.now(),
    x: 0, z: 0, hd: 0, veh: null };
}

const server = http.createServer(function (req, res) {
  const url = req.url.split('?')[0];
  if (req.method === 'OPTIONS') { send(res, 200, {}); return; }

  if (req.method === 'GET' && (url === '/' || url === '/ping')) {
    send(res, 200, { ok: true, name: 'Roborix server', now: Date.now() });
    return;
  }
  if (req.method === 'GET' && url === '/posts') {
    const m = /[?&]uid=([^&]*)/.exec(req.url);
    const me = m ? decodeURIComponent(m[1]).slice(0, 40) : '';
    const out = posts.slice(-40).reverse().map(function (p) {
      return { id: p.id, user: p.user, name: p.name, text: p.text, os: p.os, followers: p.followers, likes: p.likes,
        t: p.t, liked: p.likedBy.indexOf(me) >= 0, mine: !!me && p.uid === me };
    });
    send(res, 200, { posts: out });
    return;
  }
  if (req.method === 'GET' && url === '/rooms') {
    const list = Object.keys(rooms).map(function (id) { return rooms[id]; })
      .filter(function (r) { const n = Object.keys(r.players).length; return n >= 1 && n < maxPlayers(r); })
      .map(function (r) {
        const p = r.players[Object.keys(r.players)[0]];
        return { id: r.id, mode: r.mode, kind: r.kind, name: p.name, count: Object.keys(r.players).length };
      });
    send(res, 200, { rooms: list });
    return;
  }
  if (req.method !== 'POST') { send(res, 404, { error: 'not found' }); return; }

  readBody(req, function (b) {
    const uid = str(b.uid, 40);
    if (url === '/post') {
      if (!uid || !str(b.text, 200)) { send(res, 400, { error: 'kosong' }); return; }
      const p = {
        id: String(Date.now()) + Math.floor(Math.random() * 1000),
        user: str(b.user, 24), name: str(b.name, 24), text: str(b.text, 140),
        uid: uid, os: str(b.os, 30), followers: num(b.followers), likes: 0, likedBy: [], t: Date.now()
      };
      posts.push(p);
      savePosts();
      send(res, 200, { ok: true, id: p.id });
    } else if (url === '/like') {
      const p = posts.filter(function (x) { return x.id === b.id; })[0];
      if (!p) { send(res, 404, { error: 'tidak ada' }); return; }
      const at = p.likedBy.indexOf(uid);
      if (at < 0) p.likedBy.push(uid);          // suka
      else p.likedBy.splice(at, 1);             // batal suka
      p.likes = p.likedBy.length;
      savePosts();
      send(res, 200, { ok: true, likes: p.likes, liked: at < 0 });
    } else if (url === '/post/delete') {
      // Semua pemain di server ini bisa menghapus postingan (server untuk teman sendiri).
      const at = posts.map(function (x) { return x.id; }).indexOf(b.id);
      if (at < 0) { send(res, 404, { error: 'tidak ada' }); return; }
      posts.splice(at, 1);
      savePosts();
      send(res, 200, { ok: true });
    } else if (url === '/room/create') {
      if (!uid) { send(res, 400, { error: 'uid' }); return; }
      const id = Math.random().toString(36).slice(2, 7).toUpperCase();
      const r = { id: id, mode: b.mode === 'onthel' ? 'onthel' : 'drag', kind: b.kind === 'roam' ? 'roam' : 'race',
        created: Date.now(), status: r_status(b), startAt: 0, players: {} };
      r.players[uid] = newPlayer(b);
      rooms[id] = r;
      send(res, 200, { id: id, mode: r.mode, kind: r.kind });
    } else if (url === '/room/join') {
      const r = rooms[str(b.id, 10)];
      if (!r) { send(res, 404, { error: 'Room tidak ada' }); return; }
      if (!r.players[uid] && Object.keys(r.players).length >= maxPlayers(r)) { send(res, 409, { error: 'Room penuh' }); return; }
      r.players[uid] = newPlayer(b);
      send(res, 200, { id: r.id, mode: r.mode, kind: r.kind });
    } else if (url === '/room/leave') {
      const r = rooms[str(b.id, 10)];
      if (r) {
        delete r.players[uid];
        if (r.status !== 'waiting') r.status = 'finished';
      }
      send(res, 200, { ok: true });
    } else if (url === '/room/sync') {
      const r = rooms[str(b.id, 10)];
      const p = r && r.players[uid];
      if (!p) { send(res, 404, { error: 'tidak di room' }); return; }
      p.seen = Date.now();
      p.veh = { name: str(b.vname, 40), spec: str(b.vspec, 160), parts: str(b.vparts, 8), motor: num(b.vmotor),
        skin: num(b.vskin), shirt: num(b.vshirt),
        acc: str(b.vacc, 8), up: num(b.vup), cst: num(b.vcst), taunt: num(b.vtaunt), tidx: num(b.vtidx) };
      if (r.kind === 'roam') {
        p.x = num(b.x); p.z = num(b.z); p.hd = num(b.hd); p.speed = num(b.speed);
      } else {
        p.ready = b.ready === true;
        if (r.status === 'racing' || r.status === 'countdown') {
          p.dist = num(b.dist);
          p.speed = num(b.speed);
        }
        if (r.status === 'racing' && b.done === true && !p.done) {
          p.done = true;
          p.time = num(b.time);
        }
        advance(r);
      }
      send(res, 200, view(r, uid));
    } else {
      send(res, 404, { error: 'not found' });
    }
  });
});

server.listen(PORT, '0.0.0.0', function () {
  console.log('Roborix server jalan di port ' + PORT);
});
