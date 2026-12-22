// A first home made from what Home Assistant already knows: one level for every floor, one room for every area, laid out
// side by side at sensible sizes with doors between them and windows outside. Then you pull the walls to where they are.
import { newPlan, rect, uid, round } from "./model.js";

const KINDS = [["majlis", /majlis|مجلس/i, 5, 6], ["living", /living|lounge|family|salon|wohn|sal[oó]n|гостин|客厅|صالة|معيشة/i, 5, 4.6], ["kitchen", /kitchen|küche|cocina|кухн|厨房|مطبخ/i, 3.8, 3.6], ["dining", /dining|comedor|столов|餐厅|طعام/i, 3.6, 3.6],
  ["bath", /bath|toilet|wc|shower|ba[nñ]o|ванн|туалет|卫|浴|حمام/i, 2.4, 2.6], ["bedroom", /bed|master|kid|child|nursery|guest|schlaf|dormitorio|спальн|детск|卧|نوم|أطفال/i, 4, 4], ["office", /office|study|work|b[uü]ro|oficina|кабинет|书房|مكتب/i, 3.2, 3.2],
  ["laundry", /laundry|utility|lavander|прач|洗衣|غسيل/i, 2.2, 2.4], ["entrance", /entrance|entry|foyer|entrada|прихож|玄关|مدخل/i, 2.4, 3], ["hall", /hall|corridor|landing|stairs|pasillo|коридор|走廊|ممر/i, 2, 4], ["balcony", /balcon|terrace|patio|terraza|балкон|阳台|شرفة|بلكونة/i, 4, 1.8], ["garden", /garden|yard|outdoor|outside|jard[ií]n|garten|сад|花园|حديقة/i, 8, 4], ["other", /./, 3.4, 3.4]];
export const typeOf = (name) => KINDS.find((k) => k[1].test(name || "Room"));

export function planFromAreas(hass, name = "My home") {
  const p = newPlan(name), areas = Object.entries(hass?.areas || {}).map(([id, a]) => ({ id, name: a.name, floor: a.floor_id || "" }));
  const floors = Object.entries(hass?.floors || {}).map(([id, f]) => ({ id, name: f.name, level: f.level ?? 0 })).filter((f) => areas.some((a) => a.floor === f.id)).sort((a, b) => a.level - b.level);
  const groups = floors.length ? floors.map((f, i) => ({ name: f.name, list: areas.filter((a) => a.floor === f.id || (i === 0 && !floors.some((q) => q.id === a.floor))) })) : [{ name: p.floors[0].name, list: areas }];
  const base = p.floors[0];
  p.floors = groups.map((g, gi) => {
    const f = { ...base, id: gi ? uid("f") : base.id, name: g.name, elevation: round(gi * 3, 2), rooms: [], openings: [], items: [], devices: [], walls: [], notes: [] }, W = Math.max(8, Math.sqrt(g.list.reduce((s, a) => { const k = typeOf(a.name); return s + k[2] * k[3]; }, 0)) * 1.25);
    const inn = g.list.filter((a) => !["garden", "balcony"].includes(typeOf(a.name)[0])), out = g.list.filter((a) => !inn.includes(a));
    // rows of rooms, every row stretched to the same width so the outside is one clean rectangle
    let y = 0, row = [], w = 0; const rows = [];
    for (const a of inn) { const k = typeOf(a.name); if (row.length && w + k[2] > W + 1) { rows.push(row); row = []; w = 0; } row.push([a, k]); w += k[2]; } if (row.length) rows.push(row);
    for (const [ri, r] of rows.entries()) {
      const sum = r.reduce((s, [, k]) => s + k[2], 0), h = round(r.reduce((s, [, k]) => s + k[3], 0) / r.length, 1); let x = 0;
      r.forEach(([a, k], i) => { const x1 = i === r.length - 1 ? W : round(x + (k[2] / sum) * W, 1), rw = x1 - x, cx = x + rw / 2; f.rooms.push({ id: uid("r"), type: k[0], name: a.name, area: a.id, pts: rect(x, y, rw, h) });
        const win = (wx, wy) => f.openings.push({ id: uid("o"), type: "window", x: round(wx, 2), y: round(wy, 2), width: k[0] === "bath" ? 0.7 : 1.6, height: k[0] === "bath" ? 0.6 : 1.4, sill: k[0] === "bath" ? 1.5 : 0.9 });
        if (ri === 0) win(cx, y); else if (ri === rows.length - 1) win(cx, y + h); else if (i === 0) win(0, y + h / 2); else if (i === r.length - 1) win(W, y + h / 2);
        if (i) f.openings.push({ id: uid("o"), type: "door", x: round(x, 2), y: round(y + h - 0.8, 2), width: 0.9, height: 2.1, sill: 0, swing: 1 }); else if (ri) f.openings.push({ id: uid("o"), type: "door", x: round(Math.min(cx, rw - 0.6), 2), y: round(y, 2), width: 0.9, height: 2.1, sill: 0, swing: 1 }); x = x1; });
      y = round(y + h, 2);
    }
    if (rows.length && !gi) f.openings.push({ id: uid("o"), type: "door", x: 0.9, y: round(y, 2), width: 1, height: 2.1, sill: 0, swing: 1, main: true });
    let ox = 0; for (const a of out) { const k = typeOf(a.name); f.rooms.push({ id: uid("r"), type: k[0], name: a.name, area: a.id, pts: rect(round(ox, 2), y, k[2], k[3]) }); ox += k[2]; }
    return f;
  });
  return p;
}
