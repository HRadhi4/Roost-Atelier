import { dims } from "./furniture.js";
// Room boxes for the dashboard card: one picture of every room cut out like a model (by day and in the evening), and
// one glow picture for each lamp in it (only what that lamp adds). The card (Roost Atelier Rooms, in Roost Cards) lays the
// glows of the lamps that are on over the room, so it shows the real lights without drawing any 3D.
import * as THREE from "three";
import { withCamera } from "./still.js";

const W = 1200, H = 900;
const clean = (s) => String(s).replace(/[^A-Za-z0-9-]/g, "");
const jpeg = (cv, q) => new Promise((r) => cv.toBlob(r, "image/jpeg", q));
const frame = () => new Promise((r) => { const t = setTimeout(r, 60); requestAnimationFrame(() => { clearTimeout(t); r(); }); });

export async function makeBoxPictures(engine, hass, planId, onProgress = () => {}, signal, look = "real") {
  const e = engine, r = e.renderer, cam = e.camera, fi = e.floorIndex || 0;
  const rooms = e.floor.rooms.filter((x) => x.pts?.length > 2);
  const was = { pos: cam.position.clone(), tgt: e.controls.target.clone(), fov: cam.fov, far: cam.far, aspect: cam.aspect, view: e.view, section: e.section, pret: e.pretends ? new Map(e.pretends) : null, vis: e.visible, hot: e.opts.hotspots, line: e.lineStyle, art: e.art, room: e.boxRoom, whole: e.wholeBox };
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H; const cx = cv.getContext("2d", { willReadFrequently: true });
  const put = async (key, blob, meta) => {
    const body = meta ? await withCamera(blob, meta) : blob;
    const res = await hass.fetchWithAuth(`/api/roost_atelier/photo/${clean(planId)}_${fi}_${key}`, { method: "POST", body });
    if (!res.ok) throw new Error("save " + res.status);
  };
  const shot = (opt) => { e.settleLights(); e.dollWalls(); r.shadowMap.needsUpdate = true; if (e.baked) e.bakeMgr.mix?.(r); if (e.art !== "pixel") e.drawSection(opt); if (e.art) e.repaint(!!opt.evening); cx.drawImage(r.domElement, 0, 0, W, H); return cx.getImageData(0, 0, W, H); };
  const lights = [...e.devices.values()].filter((d) => d.kind === "light");
  const setAll = (on) => { for (const d of lights) if (e.isOn(d.dv.id) !== on) e.pretend(d.dv.id, on); };
  let done = 0; const total = rooms.length;
  // every lamp is switched by this page while the pictures are made (a lamp that is really on must not be in every picture)
  let real = e.states; e.states = {}; e.setStates = (st) => { real = st || {}; };
  e.setVisible(false); e.busy = true; e.lineStyle = false; e.art = look === "story" || look === "pixel" ? look : null; e._instant = true;
  try {
    r.setPixelRatio(1); r.setSize(W, H, false); e.composer.setPixelRatio(1); e.composer.setSize(W, H); cam.aspect = W / H; cam.updateProjectionMatrix();
    for (const room of rooms) {
      if (signal?.aborted) throw new Error("cancelled");
      onProgress({ f: done / total, room: room.name, preview: cv });
      if (e.view !== "3d") e.view = "3d";
      e.cutRoom(room.id); cam.aspect = W / H; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); e.applyWalls(); e._doll = null;
      setAll(false);
      const b = e.section, inBox = (d) => d.dv.x >= b.x0 && d.dv.x <= b.x1 && d.dv.y >= b.y0 && d.dv.y <= b.y1;
      const day = shot({ evening: false }); cx.putImageData(day, 0, 0); const dayB = await jpeg(cv, 0.9);
      const eve = shot({ evening: true }); cx.putImageData(eve, 0, 0); const eveB = await jpeg(cv, 0.9);
      // where every device of the room sits in the picture (0..1), so the card can put its button and its motion there
      const v = new THREE.Vector3(), size = new THREE.Vector3(), box = new THREE.Box3(), devices = [], boxes = e.deviceBoxes();
      // only what belongs to this room: inside it, or on its walls
      const near = (x, y) => {
        const P = room.pts; let inside = false, best = Infinity;
        for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
          const [ax, ay] = P[j], [bx, by] = P[i];
          if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
          const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
          best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
        }
        return inside || best < 0.4;
      };
      // a point of the home, as a spot in the picture (0..1)
      const at = (x, y, z) => { const o = new THREE.Vector3(x, y, z).project(cam); return [+((o.x + 1) / 2).toFixed(4), +((1 - o.y) / 2).toFixed(4)]; };
      const xs = room.pts.map((p) => p[0]), ys = room.pts.map((p) => p[1]), X0 = Math.min(...xs), X1 = Math.max(...xs), Y0 = Math.min(...ys), Y1 = Math.max(...ys), rc = [(X0 + X1) / 2, (Y0 + Y1) / 2];
      // the room's floor for the card: where its corners are in the picture, how big it is, and which squares of it
      // are free to drive on (inside the room, off the walls, clear of furniture), for the robot vacuum
      const gw = Math.max(6, Math.min(26, Math.round((X1 - X0) / 0.32))), gh = Math.max(6, Math.min(26, Math.round((Y1 - Y0) / 0.32)));
      const solid = e.floor.items.filter((it) => it.kind !== "rug" && !["wall", "ceiling"].includes(dims(it).mount)).map((it) => { const dm = dims(it), r = ((it.rot || 0) * Math.PI) / 180; return { x: it.x, y: it.y, c: Math.cos(r), s: Math.sin(r), hw: dm.w / 2 + 0.14, hd: dm.d / 2 + 0.14 }; });
      const edge = (x, y) => { const P = room.pts; let inside = false, best = Infinity; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ax, ay] = P[j], [bx2, by2] = P[i]; if ((ay > y) !== (by2 > y) && x < ((bx2 - ax) * (y - ay)) / (by2 - ay) + ax) inside = !inside; const ex = bx2 - ax, ey = by2 - ay, t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1))); best = Math.min(best, Math.hypot(x - ax - t * ex, y - ay - t * ey)); } return inside ? best : -best; };
      let grid = "";
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
        const x = X0 + ((i + 0.5) / gw) * (X1 - X0), y = Y0 + ((j + 0.5) / gh) * (Y1 - Y0);
        const free = edge(x, y) > 0.28 && !solid.some((o) => { const dx = x - o.x, dy = y - o.y; return Math.abs(dx * o.c + dy * o.s) < o.hw && Math.abs(-dx * o.s + dy * o.c) < o.hd; });
        grid += free ? "1" : "0";
      }
      const floor = { o: at(X0, 0, Y0), u: at(X1, 0, Y0), v: at(X0, 0, Y1), w: +(X1 - X0).toFixed(2), d: +(Y1 - Y0).toFixed(2), gw, gh, grid };
      for (const d of e.devices.values()) {
        if (!inBox(d) || d.kind === "person") continue;
        const bx = boxes[d.dv.id];
        if (bx) { box.min.set(bx[0], bx[1], bx[2]); box.max.set(bx[3], bx[4], bx[5]); box.getCenter(v); box.getSize(size); }
        else { v.set(d.dv.x, d.dv.z ?? 1.2, d.dv.y); size.set(0.3, 0.3, 0.3); }
        if (!near(v.x, v.z) && !near(d.dv.x, d.dv.y)) continue;
        const p = v.clone().project(cam), q = v.clone().add(new THREE.Vector3(0, Math.max(size.x, size.y, size.z) / 2, 0)).project(cam);
        if (Math.abs(p.x) > 0.98 || Math.abs(p.y) > 0.98) continue;
        const dev = { id: d.dv.id, entity: d.dv.entity || "", kind: d.kind, look: d.look || "", name: d.dv.name || "", x: +((p.x + 1) / 2).toFixed(4), y: +((1 - p.y) / 2).toFixed(4), r: +Math.max(0.02, Math.abs(q.y - p.y) / 2).toFixed(4) };
        // its shape in the picture, for motion that fits it: the four corners of its face (a screen, a unit's front, a
        // disc on the floor), the spot on the floor under it, and a spot on the floor a step into the room
        if (bx) {
          const mnx = bx[0], mny = bx[1], mnz = bx[2], mxx = bx[3], mxy = bx[4], mxz = bx[5], toX = rc[0] > v.x ? 1 : -1, toZ = rc[1] > v.z ? 1 : -1;
          let quad, nx = 0, nz = 0;
          if (size.y <= size.x && size.y <= size.z) quad = [[mnx, v.y, mnz], [mxx, v.y, mnz], [mxx, v.y, mxz], [mnx, v.y, mxz]];
          else if (size.x <= size.z) { const fx = toX > 0 ? mxx : mnx; quad = [[fx, mxy, mnz], [fx, mxy, mxz], [fx, mny, mxz], [fx, mny, mnz]]; nx = toX; }
          else { const fz = toZ > 0 ? mxz : mnz; quad = [[mnx, mxy, fz], [mxx, mxy, fz], [mxx, mny, fz], [mnx, mny, fz]]; nz = toZ; }
          dev.q = quad.flatMap((c) => at(c[0], c[1], c[2]));
          dev.f = at(v.x, 0, v.z); dev.n = at(v.x + nx * 1.3, 0, v.z + nz * 1.3);
        }
        devices.push(dev);
      }
      // one glow per lamp: the evening room with only that lamp on, less the evening room (and a little more, so no
      // faint haze is left round the room)
      let n = 0;
      for (const d of lights.filter(inBox)) {
        if (signal?.aborted) throw new Error("cancelled");
        e.pretend(d.dv.id, true);
        const on = shot({ evening: true }), a = on.data, z = eve.data; let sum = 0;
        for (let i = 0; i < a.length; i += 4) { const R = Math.max(0, a[i] - z[i] - 4), G = Math.max(0, a[i + 1] - z[i + 1] - 4), B = Math.max(0, a[i + 2] - z[i + 2] - 4); a[i] = R; a[i + 1] = G; a[i + 2] = B; a[i + 3] = 255; sum += R + G + B; }
        e.pretend(d.dv.id, false);
        const dev = devices.find((x) => x.id === d.dv.id);
        if (sum / (W * H) > 0.15 && dev) { cx.putImageData(on, 0, 0); await put(`boxl-${clean(room.id)}-${n}`, await jpeg(cv, 0.82)); dev.glow = n++; onProgress({ f: done / total, room: room.name, preview: cv }); await frame(); }
      }
      const meta = { box: 2, w: W, h: H, room: room.id, name: room.name, glows: n, devices, floor, look };
      await put(`box-${clean(room.id)}`, dayB, meta); await put(`boxe-${clean(room.id)}`, eveB);
      done++; onProgress({ f: done / total, room: room.name, preview: cv }); await frame();
    }
  } finally {
    delete e.setStates; e.states = real; e._instant = false; e.pretends = was.pret; e.lineStyle = was.line; e.art = was.art; e.updateDevices(false);
    e.view = was.view; e.setSection(was.section || null); e.boxRoom = was.room; e.wholeBox = was.whole; cam.aspect = was.aspect; cam.fov = was.fov; cam.far = was.far; cam.position.copy(was.pos); e.controls.target.copy(was.tgt); cam.lookAt(was.tgt); cam.updateProjectionMatrix();
    e.busy = false; e.applyWalls(); e.resize(); if (was.vis) e.setVisible(true); e.request(true);
  }
  return done;
}
