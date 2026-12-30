'use strict';
/* ───────── 공통 ───────── */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = n => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
const enc = encodeURIComponent;
const db = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem('sh.' + k)); return v ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('sh.' + k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem('sh.' + k); } catch { /* 저장소 사용 불가 */ } }
};
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const won = n => Math.round(n).toLocaleString('ko-KR') + '원';
const cny = n => (Math.round(n * 10) / 10).toLocaleString('ko-KR') + '元';
const range = (a, b, f = cny) => a === b ? f(a) : `${f(a).replace(/[元원]$/, '')}~${f(b)}`;
const num = v => { const n = parseFloat(String(v).replace(/,/g, '')); return Number.isFinite(n) && n >= 0 ? n : 0; };
const pad = n => String(n).padStart(2, '0');
const hm = m => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
const dur = m => { m = Math.round(m); return m < 60 ? `${m}분` : `${Math.floor(m / 60)}시간${m % 60 ? ' ' + m % 60 + '분' : ''}`; };
const ago = t => { const m = Math.floor((Date.now() - t) / 6e4); return m < 1 ? '방금' : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.floor(m / 60)}시간 전` : `${Math.floor(m / 1440)}일 전`; };
const zh = s => `<span class="zh" lang="zh-CN">${esc(s)}</span>`;

let toastT;
function toast(msg) {
  $('.toast')?.remove(); clearTimeout(toastT);
  const d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.textContent = msg;
  (document.querySelector('dialog[open]') || document.body).append(d);
  toastT = setTimeout(() => d.remove(), 3200);
}
async function getJSON(url, ms = 9000) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
  finally { clearTimeout(t); }
}
async function copy(text, label = '복사했습니다') {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0';
    (document.querySelector('dialog[open]') || document.body).append(t); t.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { /* 미지원 */ } t.remove();
    if (!ok) { toast('복사하지 못했습니다. 길게 눌러 복사해 주세요.'); return; }
  }
  if (label) toast(label);
}
const loaded = {};
const loadScript = src => loaded[src] ||= new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = src; s.onload = ok;
  s.onerror = () => { delete loaded[src]; s.remove(); no(new Error('load')); }; document.head.append(s);
});
function speak(text, lang = 'zh-CN') {
  stopListen(false);
  if (!('speechSynthesis' in window)) return toast('이 브라우저는 음성 재생을 지원하지 않습니다.');
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.rate = .85;
  const v = speechSynthesis.getVoices().find(v => v.lang.replace('_', '-') === lang); if (v) u.voice = v;
  speechSynthesis.speak(u);
}
const getPos = (fresh = 20000) => new Promise((ok, no) => {
  if (!navigator.geolocation) return no(new Error('이 브라우저는 위치 기능을 지원하지 않습니다.'));
  navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy) }),
    e => no(new Error(e.code === 1 ? '위치 권한이 꺼져 있습니다. 설정 > 개인정보 보호 및 보안 > 위치 서비스 > Safari 웹 사이트에서 허용해 주세요.' : e.code === 3 ? '위치를 찾는 데 시간이 너무 걸립니다. 실외에서 다시 눌러 주세요.' : '위치를 찾지 못했습니다. 잠시 후 다시 눌러 주세요.')),
    { enableHighAccuracy: true, timeout: 15000, maximumAge: fresh });
});

/* ───────── 팝업 ───────── */
const sheet = $('#sheet'), big = $('#big');
const lock = () => document.documentElement.classList.toggle('locked', !!(sheet.open || big.open));
function openSheet(title, html) {
  $('#sheet-title').textContent = title; $('#sheet-body').innerHTML = html;
  if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; lock();
}
const closeSheet = () => sheet.open && sheet.close();
[sheet, big].forEach(d => { d.addEventListener('close', lock); d.addEventListener('click', e => { if (e.target === d && d === sheet) d.close(); }); });
function showBig(text, sub = '') { $('#big-zh').textContent = text; $('#big-sub').textContent = sub; if (!big.open) big.showModal(); lock(); }

/* ───────── 좌표·지도 링크 ───────── */
const rad = d => d * Math.PI / 180;
function dist(a, b) { const s = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2; return 12742000 * Math.asin(Math.min(1, Math.sqrt(s))); }
function gcj({ lat, lng }) { /* GPS → 중국 지도 좌표 */
  if (lng < 72 || lng > 138 || lat < .8 || lat > 55.9 || dist({ lat, lng }, TRIP.city) > 9e5) return { lat, lng };
  const x = lng - 105, y = lat - 35, P = Math.PI, S = Math.sin, q = Math.sqrt(Math.abs(x));
  const w = (20 * S(6 * x * P) + 20 * S(2 * x * P)) * 2 / 3;
  let a = -100 + 2 * x + 3 * y + .2 * y * y + .1 * x * y + .2 * q + w + (20 * S(y * P) + 40 * S(y / 3 * P)) * 2 / 3 + (160 * S(y / 12 * P) + 320 * S(y * P / 30)) * 2 / 3;
  let o = 300 + x + 2 * y + .1 * x * x + .1 * x * y + .1 * q + w + (20 * S(x * P) + 40 * S(x / 3 * P)) * 2 / 3 + (150 * S(x / 12 * P) + 300 * S(x / 30 * P)) * 2 / 3;
  const e = .00669342162296594323, m = 1 - e * S(rad(lat)) ** 2, sm = Math.sqrt(m);
  a = a * 180 / ((6378245 * (1 - e)) / (m * sm) * P); o = o * 180 / (6378245 / sm * Math.cos(rad(lat)) * P);
  return { lat: lat + a, lng: lng + o };
}
const gll = p => { const g = gcj(p); return `${g.lng.toFixed(6)},${g.lat.toFixed(6)}`; };
const kw = p => p.kw || p.zh;
const links = {
  amap: p => p.lat == null ? links.find(p) : `https://uri.amap.com/marker?position=${gll(p)}&name=${enc(p.zh || p.ko)}&coordinate=gaode&src=shtrip&callnative=1`,
  find: p => `https://uri.amap.com/search?keyword=${enc(kw(p))}&city=310000&src=shtrip&callnative=1`,
  nav: (a, b, mode) => `https://uri.amap.com/navigation?${a ? `from=${gll(a)},${enc(a.zh || a.ko || '起点')}&` : ''}to=${gll(b)},${enc(b.zh || b.ko)}&mode=${mode}&coordinate=gaode&src=shtrip&callnative=1`,
  dpWeb: p => `https://www.dianping.com/search/keyword/1/0_${enc(kw(p))}`,
  dpApp: p => `dianping://searchshoplist?keyword=${enc(kw(p))}`
};
const A = (href, cls, inner) => `<a class="${cls}" href="${esc(href)}" target="_blank" rel="noopener">${inner}</a>`;

/* ───────── 일정 상태 ───────── */
const clone = o => JSON.parse(JSON.stringify(o));
const PREV = {}; DAYS.forEach(d => d.items.forEach((it, i) => { PREV[it.id] = d.items[i - 1]?.p; }));
let itin = (() => { const s = db.get('itin', null); return Array.isArray(s) && s.length === DAYS.length && s.every(d => Array.isArray(d.items)) ? s : clone(DAYS); })();
let done = db.get('done', {}), phones = db.get('phones', {});
const saveItin = () => { itin.forEach(d => d.items.sort((a, b) => a.min - b.min)); db.set('itin', itin); };
const placeOf = it => PLACES[it.p] || { ko: it.title || '일정', zh: it.zh || '', icon: 'pin', custom: true };
const nameOf = it => it.title || placeOf(it).ko;
const telOf = id => phones[id] || PLACES[id]?.tel || '';
const epoch = (day, min) => Date.parse(day.date + 'T00:00:00Z') - TRIP.tz * 36e5 + min * 6e4;
const shNow = () => new Date(Date.now() + TRIP.tz * 36e5);
const shMin = () => shNow().getUTCHours() * 60 + shNow().getUTCMinutes();
function nextStop() {
  const now = Date.now(), all = itin.flatMap(d => d.items.map(it => ({ d, it, s: epoch(d, it.min), e: epoch(d, Math.max(it.end, it.min + 10)) })));
  const cur = [...all].reverse().find(x => x.s <= now && now < x.e), next = all.find(x => x.s > now);
  return { cur, next };
}
let dayIdx = (() => { const { cur, next } = nextStop(), t = (cur || next); return t ? itin.indexOf(t.d) : itin.length - 1; })();

/* ───────── 이동 추정 ───────── */
const roadKm = (a, b) => { const d = dist(a, b) / 1000; return d * (d > 20 ? 1.47 : 1.3); };
const isNight = m => { m %= 1440; return m >= 1380 || m < 300; };
function taxi(a, b, m) {
  const km = roadKm(a, b); let f = 14 + Math.max(0, Math.min(km, 15) - 3) * 2.7 + Math.max(0, km - 15) * 4.05;
  if (isNight(m)) f *= 1.3;
  return { mode: 'taxi', min: Math.round(km > 20 ? km / 48 * 60 + 8 : km / 15 * 60 + 5), cost: Math.round(f) * TRIP.cars, km };
}
const walk = (a, b) => { const km = dist(a, b) / 1000 * 1.3; return { mode: 'walk', min: Math.max(1, Math.round(km * 1000 / 75)), cost: 0, km }; };
function metro(a, b) {
  const near = p => STATIONS.map(s => ({ s, w: dist(p, s) * 1.3 })).filter(x => x.w < 2300).sort((x, y) => x.w - y.w).slice(0, 5);
  const ride = (x, y) => { const km = dist(x, y) / 1000 * 1.25; return { km, min: km / (km > 15 ? 40 : 30) * 60 }; };
  let best = null;
  const put = (legs, w) => {
    const km = legs.reduce((t, l) => t + l.r.km, 0), min = Math.round(w / 75 + 6 + legs.reduce((t, l) => t + l.r.min, 0) + (legs.length - 1) * 6);
    if (!best || min < best.min) best = { mode: 'metro', min, km, legs, cost: (3 + Math.max(0, Math.ceil((km - 6) / 10))) * TRIP.people };
  };
  for (const x of near(a)) for (const y of near(b)) {
    if (x.s === y.s) continue;
    const w = x.w + y.w, same = x.s.lines.find(l => y.s.lines.includes(l));
    if (same) put([{ l: same, f: x.s, t: y.s, r: ride(x.s, y.s) }], w);
    for (const t of STATIONS) {
      if (t === x.s || t === y.s) continue;
      const l1 = x.s.lines.find(l => t.lines.includes(l)), l2 = y.s.lines.find(l => t.lines.includes(l) && l !== l1);
      if (l1 && l2) put([{ l: l1, f: x.s, t, r: ride(x.s, t) }, { l: l2, f: t, t: y.s, r: ride(t, y.s) }], w);
    }
  }
  return best;
}
function compare(a, b, m, { luggage = false } = {}) {
  const w = walk(a, b), t = taxi(a, b, m), s = metro(a, b), mm = m % 1440, closed = mm >= 1350 || mm < 330;
  let best, why;
  if (w.min <= 16) { best = 'walk'; why = '걸어갈 만한 거리입니다.'; }
  else if (luggage) { best = 'taxi'; why = '짐이 있어 택시가 편합니다.'; }
  else if (closed) { best = 'taxi'; why = '지하철이 끝났거나 곧 끝나는 시간입니다.'; }
  else if (s && s.min <= t.min + 8) { best = 'metro'; why = `택시와 시간이 비슷하고 약 ${cny(Math.max(0, t.cost - s.cost))} 아낍니다.`; }
  else { best = 'taxi'; why = s ? '지하철보다 빠릅니다.' : '가까운 지하철 노선이 맞지 않습니다.'; }
  return { list: [w.min <= 120 && w, s, t].filter(Boolean), best, why, closed };
}
function legInfo(prev, it) {
  if (!prev || !PLACES[prev.p] || !PLACES[it.p] || prev.p === it.p) return null;
  const a = PLACES[prev.p], b = PLACES[it.p];
  if (dist(a, b) < 60) return null;
  if (it.move && PREV[it.id] === prev.p) {
    const tx = it.move.startsWith('택시');
    return { a, b, text: it.move, mode: tx ? 'taxi' : 'walk', cost: tx ? taxi(a, b, prev.end).cost : 0, min: tx ? taxi(a, b, prev.end).min : walk(a, b).min };
  }
  const c = compare(a, b, prev.end), r = c.list.find(x => x.mode === c.best);
  return { a, b, mode: r.mode, cost: r.cost, min: r.min, text: `${MODE[r.mode][0]} 약 ${dur(r.min)} (추정)` };
}
const MODE = { walk: ['도보', 'walk', 'walk'], metro: ['지하철', 'train', 'bus'], taxi: [`택시 ${TRIP.cars}대`, 'car', 'car'] };
function optsHTML(a, b, m, o) {
  const c = compare(a, b, m, o);
  return `<div class="stack">${c.list.map(x => {
    const [n, i, am] = MODE[x.mode];
    const via = x.mode === 'metro' ? x.legs.map(l => `<span class="ln" style="background:${LINE_COLOR[l.l]}">${l.l}</span> ${esc(l.f.ko)} ${zh(l.f.zh)} → ${esc(l.t.ko)} ${zh(l.t.zh)}`).join('<br>') : `약 ${x.km.toFixed(1)}km`;
    return `<div class="opt ${x.mode === c.best ? 'best' : ''}">${ic(i)}<div><b>${n} ${dur(x.min)}</b>${x.mode === c.best ? '<span class="tag">추천</span>' : ''}<div class="sub">${via}${x.cost ? `<br>5명 합계 약 ${cny(x.cost)}` : ''}${x.mode === 'metro' && c.closed ? '<br>막차 시간을 꼭 확인하세요' : ''}</div></div>${A(links.nav(a, b, am), 'btn', '실시간')}</div>`;
  }).join('')}<p class="sub">${esc(c.why)} 시간과 요금은 거리로 계산한 추정치입니다. "실시간"을 누르면 고덕지도(高德地图)에서 현재 교통 상황과 막차를 확인합니다.</p></div>`;
}

/* ───────── 섹션 틀 ───────── */
const SECTIONS = { weather: '날씨', info: '여행 정보', plan: '일정', move: '이동', money: '예산·환율', share: '위치 공유', trans: '번역·중국어 인식', tools: '여행 도구' };
const layout = () => { const o = db.get('order', []).filter(k => SECTIONS[k]); return [...new Set([...o, ...Object.keys(SECTIONS)])]; };
const main = $('#main');
main.innerHTML = Object.keys(SECTIONS).map(k => `<section id="sec-${k}" class="${k === 'info' ? '' : 'card'}" aria-label="${SECTIONS[k]}"></section>`).join('') +
  `<footer class="foot">날씨 <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> · <a href="https://www.met.no/" target="_blank" rel="noopener">MET Norway</a> / 환율 <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener">Rates By Exchange Rate API</a> / 번역 <a href="https://mymemory.translated.net/" target="_blank" rel="noopener">MyMemory</a><br>영업시간·전화번호는 2026-12-30 웹 자료 기준이며 방문 전 확인이 필요합니다.</footer>`;
const sec = k => $('#sec-' + k);
function applyLayout() {
  const hide = db.get('hidden', []), foot = $('.foot');
  layout().forEach(k => { main.insertBefore(sec(k), foot); sec(k).hidden = hide.includes(k); });
  document.querySelectorAll('.dock button').forEach(b => { b.hidden = hide.includes(b.dataset.go); });
  maps.forEach(m => m.invalidateSize()); markDock();
}
function go(k) { closeSheet(); sec(k).hidden || sec(k).scrollIntoView(); }

/* ───────── 1. 날씨 ───────── */
const WMO = c => c === 0 ? ['맑음', 'sun'] : c <= 2 ? ['구름 조금', 'partly'] : c === 3 ? ['흐림', 'cloud'] : c <= 48 ? ['안개', 'fog'] : c <= 67 || (c >= 80 && c <= 82) ? ['비', 'rain'] : c <= 77 || c === 85 || c === 86 ? ['눈', 'snow'] : ['뇌우', 'storm'];
const symToWmo = s => /thunder/.test(s) ? 95 : /snow|sleet/.test(s) ? 73 : /rain/.test(s) ? 63 : /fog/.test(s) ? 45 : /^cloudy/.test(s) ? 3 : /partly|fair/.test(s) ? 2 : 0;
let wx = db.get('wx', null), wxMode = db.get('wxMode', 'city'), wxBusy = 0;
async function openMeteo(p) {
  const j = await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat.toFixed(3)}&longitude=${p.lng.toFixed(3)}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day&hourly=temperature_2m,precipitation_probability,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=5&forecast_hours=16`);
  const c = j.current, h = j.hourly, d = j.daily;
  return { t: c.temperature_2m, feel: c.apparent_temperature, hum: c.relative_humidity_2m, wind: c.wind_speed_10m, code: c.weather_code, day: c.is_day,
    hours: [3, 6, 9, 12, 15].filter(i => h.time[i]).map(i => ({ h: +h.time[i].slice(11, 13), t: h.temperature_2m[i], c: h.weather_code[i], p: h.precipitation_probability[i] })),
    days: d.time.map((t, i) => ({ d: t, hi: d.temperature_2m_max[i], lo: d.temperature_2m_min[i], c: d.weather_code[i], p: d.precipitation_probability_max[i] })) };
}
async function metNo(p) {
  const j = await getJSON(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${p.lat.toFixed(3)}&lon=${p.lng.toFixed(3)}`);
  const ts = j.properties.timeseries, off = dist(p, TRIP.city) < 1e6 && p.lng < 124 ? TRIP.tz * 36e5 : -new Date().getTimezoneOffset() * 6e4;
  const loc = s => new Date(Date.parse(s) + off), sym = x => symToWmo((x.data.next_1_hours || x.data.next_6_hours || x.data.next_12_hours)?.summary?.symbol_code || 'cloudy');
  let i0 = 0; ts.forEach((x, i) => { if (Date.parse(x.time) <= Date.now()) i0 = i; });
  const n = ts[i0], q = n.data.instant.details, kmh = q.wind_speed * 3.6, T = q.air_temperature;
  const feel = T <= 10 && kmh > 4.8 ? 13.12 + .6215 * T - 11.37 * kmh ** .16 + .3965 * T * kmh ** .16 : T;
  const by = {};
  ts.slice(i0).forEach(x => { const l = loc(x.time), k = l.toISOString().slice(0, 10), o = by[k] ||= { d: k, hi: -99, lo: 99, c: 0, p: null, n: 99 }, t = x.data.instant.details.air_temperature; o.hi = Math.max(o.hi, t); o.lo = Math.min(o.lo, t); const g = Math.abs(l.getUTCHours() - 13); if (g < o.n) { o.n = g; o.c = sym(x); } });
  const h0 = loc(n.time).getUTCHours();
  return { t: T, feel, hum: q.relative_humidity, wind: kmh, code: sym(n), day: h0 >= 7 && h0 < 17,
    hours: [3, 6, 9, 12, 15].map(i => ts[i0 + i]).filter(Boolean).map(x => ({ h: loc(x.time).getUTCHours(), t: x.data.instant.details.air_temperature, c: sym(x), p: null })), days: Object.values(by).slice(0, 5) };
}
function drawWx(msg) {
  const place = wxMode === 'me' ? '내 위치' : '상하이', ok = wx && wx.mode === wxMode;
  const head = `<div class="head"><h2>${place} 날씨</h2><div class="seg" role="group" aria-label="날씨 위치"><button data-act="wxcity" aria-pressed="${wxMode === 'city'}">상하이</button><button data-act="wxme" aria-pressed="${wxMode === 'me'}">내 위치</button></div></div>`;
  if (!ok) { sec('weather').innerHTML = head + `<div class="shimmer"><p>${esc(msg || '날씨를 불러오는 중입니다.')}</p>${msg ? '<button class="btn" data-act="wxretry">다시 불러오기</button>' : ''}</div>`; return; }
  const w = wx.data, [label, icon] = WMO(w.code), today = w.days[0], trip = new Set([...DAYS.map(d => d.date), '2027-01-03']);
  const td = w.days.filter(d => trip.has(d.d)), lo = td.length ? Math.min(...td.map(d => d.lo)) : Math.min(w.feel, today?.lo ?? w.feel);
  const tip = `${td.length ? `여행 기간 최저 ${Math.round(lo)}°입니다. ` : ''}${lo <= 2 ? '두꺼운 패딩과 장갑을 챙기세요. 강변(와이탄 外滩)은 더 춥습니다.' : lo <= 9 ? '코트나 경량 패딩에 목도리를 챙기세요.' : '겉옷 하나면 충분합니다.'}`;
  const old = Date.now() - wx.at > 3 * 36e5;
  sec('weather').innerHTML = head + `<div class="wx-now">${ic(icon === 'sun' && !w.day ? 'moon' : icon)}<div class="wx-t num">${Math.round(w.t)}°</div><div><b>${label}</b><div class="sub">체감 ${Math.round(w.feel)}°, 습도 ${Math.round(w.hum)}%<br>바람 ${Math.round(w.wind)}km/h</div></div></div>
  <div class="wx-hours num">${w.hours.map(h => `<div><span class="sub">${h.h}시</span>${ic(WMO(h.c)[1] === 'sun' && (h.h < 7 || h.h > 17) ? 'moon' : WMO(h.c)[1])}<b>${Math.round(h.t)}°</b>${h.p != null ? `<span class="sub">${h.p}%</span>` : ''}</div>`).join('')}</div>
  <div class="wx-days num">${w.days.map(d => `<div class="${trip.has(d.d) ? 'trip' : ''}"><b>${+d.d.slice(5, 7)}/${+d.d.slice(8)}</b>${ic(WMO(d.c)[1])}<span>${Math.round(d.hi)}°</span><span class="sub">${Math.round(d.lo)}°</span></div>`).join('')}</div>
  <p class="note" style="margin-top:12px">${tip}${w.days.some(d => trip.has(d.d) && [61, 63, 65, 80, 81, 82].includes(d.c)) ? ' 여행 중 비 예보가 있어 우산도 챙기세요.' : ''}</p>
  ${old || msg ? `<p class="sub" style="margin-top:8px">${esc(msg || '')} ${ago(wx.at)}에 받은 정보입니다.</p>` : ''}`;
}
async function loadWx(force) {
  if (!force && wx && wx.mode === wxMode && Date.now() - wx.at < 20 * 6e4) return drawWx();
  const my = ++wxBusy, mode = wxMode; drawWx();
  let p = TRIP.city;
  if (mode === 'me') try { p = await getPos(6e5); } catch (e) { if (my === wxBusy) { wxMode = 'city'; db.set('wxMode', 'city'); toast(e.message); loadWx(); } return; }
  let data; try { data = await openMeteo(p); } catch { try { data = await metNo(p); } catch { /* 둘 다 실패 */ } }
  if (my !== wxBusy) return;
  if (data) { wx = { mode, at: Date.now(), data }; db.set('wx', wx); drawWx(); } else drawWx('날씨를 받지 못했습니다. 인터넷 연결을 확인해 주세요.');
}

/* ───────── 2. 정보 ───────── */
sec('info').innerHTML = `<div class="infos"><button data-act="hotel">${ic('bed')}숙소 정보</button><button data-act="contacts">${ic('phone')}비상 연락망</button><button data-act="cautions">${ic('alert')}주의 사항</button></div>`;
const telBtn = (n, cls = 'btn') => `<a class="${cls}" href="tel:${esc(n)}">${ic('phone')}전화</a>`;
const telFmt = n => n.replace(/^\+86(21)(\d{4})(\d{4})$/, '+86 $1 $2 $3').replace(/^\+86(1\d\d)(\d{4})(\d{4})$/, '+86 $1 $2 $3').replace(/^\+82(2)(\d{4})(\d{4})$/, '+82 $1 $2 $3');
const ACT = {};
ACT.hotel = () => {
  const h = PLACES.hotel, r = db.get('room', {});
  openSheet('숙소 정보', `<div><b>${h.ko}</b><div class="zhname" lang="zh-CN">${h.zh}</div></div>
  <dl class="kv"><dt>주소</dt><dd lang="zh-CN">${h.addr}</dd><dt>전화</dt><dd class="num">${telFmt(h.tel)}</dd><dt>시간</dt><dd>${h.hours}</dd><dt>숙박</dt><dd>12/31(목) ~ 1/2(토), 2박</dd><dt>교통</dt><dd>인민광장역 ${zh('人民广场站')} 도보 약 6분</dd></dl>
  <div class="btns">${telBtn(h.tel, 'btn main')}<button class="btn" data-act="driver" data-p="hotel">${ic('car')}기사님께 보여주기</button>${A(links.amap(h), 'btn', ic('map') + '고덕지도')}${A(links.nav(null, h, 'car'), 'btn', ic('route') + '호텔로 길찾기')}<button class="btn" data-act="copy" data-t="${h.addr} ${h.zh}">${ic('copy')}주소 복사</button></div>
  <h3>객실 정보</h3><div class="stack" id="roomform"><div class="grid2"><label class="f">객실 번호<input type="text" data-room="no" value="${esc(r.no)}" placeholder="예: 1203, 1205"></label><label class="f">예약 번호<input type="text" data-room="bk" value="${esc(r.bk)}" autocomplete="off"></label></div>
  <label class="f">객실 메모 (타입, 와이파이, 방 배정)<textarea data-room="memo" placeholder="예: 트윈 2개 + 싱글 1개 / 와이파이 비밀번호">${esc(r.memo)}</textarea></label><p class="sub">입력하면 바로 저장되며 이 휴대폰에만 남습니다.</p></div>`);
};
ACT.contacts = () => {
  const mine = db.get('contacts', []);
  const row = ([k, z, n], i) => `<div class="row"><div><b>${esc(k)}</b> ${z ? zh(z) : ''}<div class="num sub">${esc(telFmt(n))}</div></div>${i != null ? `<button class="x" data-act="delcontact" data-i="${i}" aria-label="${esc(k)} 삭제">${ic('trash')}</button>` : ''}${telBtn(n)}</div>`;
  openSheet('비상 연락망', CONTACTS.map(g => `<div><h3>${g.group}</h3><div class="list" style="margin-top:8px">${g.rows.map(r => row(r)).join('')}</div></div>`).join('') +
  `<div><h3>일행</h3><div class="list" style="margin-top:8px">${mine.length ? mine.map((c, i) => row([c.n, '', c.t], i)).join('') : '<p class="sub">일행 번호를 추가해 두세요. 이 휴대폰에만 저장됩니다.</p>'}</div></div>
  <div class="grid2"><label class="f">이름<input type="text" id="cn"></label><label class="f">전화번호<input type="tel" id="ct" placeholder="+8210..."></label></div><button class="btn wide" data-act="addcontact">${ic('plus')}일행 추가</button>
  <button class="btn warn wide" data-act="bigtext" data-t="我是韩国人，请帮帮我。请帮我报警或叫救护车。" data-s="저는 한국인입니다. 도와주세요. 경찰이나 구급차를 불러 주세요.">도움 요청 문구 크게 보기</button>`);
};
ACT.addcontact = () => { const n = $('#cn').value.trim(), t = $('#ct').value.replace(/[^\d+]/g, ''); if (!n || t.length < 3) return toast('이름과 전화번호를 모두 입력해 주세요.'); db.set('contacts', [...db.get('contacts', []), { n, t }]); ACT.contacts(); toast('일행을 추가했습니다'); };
ACT.delcontact = b => { const c = db.get('contacts', []); c.splice(+b.dataset.i, 1); db.set('contacts', c); ACT.contacts(); };
ACT.cautions = () => openSheet('주의 사항', `<div class="list">${CAUTIONS.map(([i, t, d, u, l]) => `<div style="display:grid;grid-template-columns:30px minmax(0,1fr);gap:10px"><span style="color:var(--lamp)">${ic(i)}</span><div><b>${t}</b><p class="sub">${d}</p>${u ? A(u, 'btn', l) : ''}</div></div>`).join('')}</div>`);
ACT.driver = b => { const p = PLACES[b.dataset.p]; showBig(`请到：\n${p.zh}\n${p.addr}`, `${p.ko}(으)로 가 주세요.`); };
ACT.bigtext = b => showBig(b.dataset.t, b.dataset.s || '');
ACT.speakbig = () => speak($('#big-zh').textContent);
ACT.closebig = () => big.close();
ACT.close = closeSheet;
ACT.copy = b => copy(b.dataset.t);
ACT.speak = b => speak(b.dataset.t, b.dataset.l || 'zh-CN');

/* ───────── 3. 일정 ───────── */
function dayTotals(d) {
  let lo = 0, hi = 0, mv = 0, stay = 0;
  d.items.forEach((it, i) => { const c = it.cost || [0, 0]; if (!it.opt) { lo += c[0]; hi += c[1]; } stay += Math.max(0, it.end - it.min); const l = legInfo(d.items[i - 1], it); if (l) { lo += l.cost; hi += l.cost; mv += l.min; } });
  return { lo, hi, mv, stay };
}
function drawPlan() {
  const d = itin[dayIdx], t = dayTotals(d), { cur, next } = nextStop(), hot = (cur || next)?.it.id;
  let html = `<div class="head"><h2>일정</h2><button class="btn" data-act="additem">${ic('plus')}추가</button></div>
  <div class="days">${itin.map((x, i) => `<button data-act="day" data-i="${i}" aria-pressed="${i === dayIdx}"><b class="num">${x.label}</b>${x.dow}요일</button>`).join('')}</div>
  <div class="sum num"><div><b>${dur(t.stay)}</b>머무는 시간</div><div><b>약 ${dur(t.mv)}</b>이동 시간</div><div><b>${range(t.lo, t.hi)}</b>5명 예상</div></div><ol class="tl">`;
  d.items.forEach((it, i) => {
    const p = placeOf(it), l = legInfo(d.items[i - 1], it), tel = telOf(it.p), now = it.id === hot;
    html += `<li>${l ? `<div class="leg ${l.mode === 'walk' ? 'walk' : ''}"><span></span><i></i><button data-act="leg" data-a="${d.items[i - 1].p}" data-b="${it.p}" data-m="${d.items[i - 1].end}">${ic(MODE[l.mode][1])}${esc(l.text)}</button></div>` : ''}
    <div class="stop ${done[it.id] ? 'done' : ''} ${now ? 'now' : ''}" id="it-${esc(it.id)}"><div class="t num">${hm(it.min)}${it.end > it.min ? `<small>~${hm(it.end)}</small>` : ''}${it.min >= 1440 ? '<small>다음 날</small>' : ''}</div><div class="dot"></div><div class="body">
    <div class="line"><button class="open" data-act="item" data-id="${esc(it.id)}"><span class="pic">${ic(p.icon)}</span><span><h3>${esc(nameOf(it))}${now ? `<em>${cur ? '지금' : '다음'}</em>` : ''}</h3>${p.zh ? zh(p.zh) : ''}</span></button><button class="tick" data-act="done" data-id="${esc(it.id)}" aria-pressed="${!!done[it.id]}" aria-label="${esc(nameOf(it))} 완료">${ic('check')}</button></div>
    ${it.note ? `<p class="memo">${esc(it.note)}</p>` : ''}${it.cost && it.cost[1] ? `<p class="memo num">5명 약 ${range(it.cost[0], it.cost[1])}</p>` : ''}
    <div class="quick">${p.custom ? '' : A(links.amap(p), '', ic('map') + '고덕지도') + `<button data-act="rate" data-p="${it.p}">${ic('star')}평점</button>`}${tel ? `<a href="tel:${esc(tel)}">${ic('phone')}전화</a>` : ''}</div></div></div></li>`;
  });
  html += '</ol>' + (d.items.length ? '' : '<p class="sub">일정이 없습니다. 추가 버튼으로 넣어 보세요.</p>') + `<p class="sub">금액은 추정치이며 선택 일정과 쇼핑은 합계에서 뺐습니다. 시각은 모두 상하이 현지시간(한국보다 1시간 늦음)입니다.</p>`;
  sec('plan').innerHTML = html;
}
const findItem = id => { for (const d of itin) { const i = d.items.findIndex(x => x.id === id); if (i >= 0) return { d, i, it: d.items[i] }; } return null; };
ACT.day = b => { dayIdx = +b.dataset.i; drawPlan(); drawMove(); };
ACT.done = b => { const id = b.dataset.id; done[id] ? delete done[id] : done[id] = 1; db.set('done', done); drawPlan(); };
ACT.leg = b => { const a = PLACES[b.dataset.a], c = PLACES[b.dataset.b]; openSheet('이동 방법', `<p><b>${a.ko}</b> ${zh(a.zh)}<br>→ <b>${c.ko}</b> ${zh(c.zh)}</p>` + optsHTML(a, c, +b.dataset.m, { luggage: b.dataset.a === 'pvg' || b.dataset.b === 'pvg' }) + `<div class="btns"><button class="btn" data-act="driver" data-p="${b.dataset.b}">${ic('car')}기사님께 보여주기</button>${A(links.nav(null, c, 'bus'), 'btn', ic('gps') + '현재 위치에서 출발')}</div>`); };
ACT.rate = b => { const p = PLACES[b.dataset.p]; openSheet('중국 평점 확인', `<div><b>${p.ko}</b><div class="zhname" lang="zh-CN">${p.zh}</div></div><p class="sub">대중점평(大众点评)은 중국에서 가장 많이 쓰는 평점 앱입니다. 누르면 검색어 "${esc(kw(p))}"도 함께 복사되니, 검색 결과가 바로 뜨지 않으면 붙여넣으세요.</p><div class="btns"><button class="btn main" data-act="dpapp" data-p="${b.dataset.p}">${ic('star')}대중점평 앱</button><a class="btn" data-act="dpcopy" data-p="${b.dataset.p}" href="${esc(links.dpWeb(p))}" target="_blank" rel="noopener">${ic('star')}대중점평 웹</a>${A(links.find(p), 'btn', ic('map') + '고덕지도 평점')}</div><p class="sub">두 평점 모두 앱을 설치하고 보는 편이 정확합니다. 대중점평 웹은 로그인이 필요합니다.</p>`); };
ACT.dpapp = async b => { const p = PLACES[b.dataset.p]; copy(kw(p), '검색어를 복사했습니다'); location.href = links.dpApp(p); };
ACT.dpcopy = b => { copy(kw(PLACES[b.dataset.p]), '검색어를 복사했습니다'); return true; };
ACT.item = b => {
  const f = findItem(b.dataset.id); if (!f) return; const { it, d } = f, p = placeOf(it), id = it.p, tel = telOf(id);
  if (p.custom) return openSheet(nameOf(it), `${it.zh ? `<div class="zhname" lang="zh-CN">${esc(it.zh)}</div>` : ''}<p class="num">${d.label} ${hm(it.min)}~${hm(it.end)}</p>${it.note ? `<p>${esc(it.note)}</p>` : ''}<div class="btns">${it.zh ? A(links.amap({ zh: it.zh }), 'btn', ic('map') + '고덕지도') : ''}<button class="btn" data-act="edititem" data-id="${esc(it.id)}">${ic('edit')}일정 수정</button></div>`);
  openSheet(p.ko, `<div class="row"><div class="zhname" lang="zh-CN">${p.zh}</div><button class="x" data-act="speak" data-t="${esc(p.zh)}" aria-label="중국어로 듣기">${ic('sound')}</button><button class="x" data-act="copy" data-t="${esc(p.zh)}" aria-label="중국어 이름 복사">${ic('copy')}</button></div>
  <dl class="kv"><dt>일정</dt><dd class="num">${d.label}(${d.dow}) ${hm(it.min)}${it.end > it.min ? '~' + hm(it.end) : ''}</dd><dt>주소</dt><dd lang="zh-CN">${p.addr}</dd><dt>영업</dt><dd>${p.hours}</dd>${p.price ? `<dt>가격</dt><dd>${p.price}</dd>` : ''}<dt>전화</dt><dd class="num">${tel ? esc(telFmt(tel)) : '확인된 번호가 없습니다. 대중점평(大众点评)에서 확인해 아래에 저장하세요.'}${tel && !phones[id] && p.telNote ? `<div class="sub">${p.telNote}</div>` : ''}</dd></dl>
  ${p.note ? `<p class="note">${p.note}</p>` : ''}
  <div class="btns">${tel ? telBtn(tel, 'btn main') : ''}${A(links.amap(p), 'btn', ic('map') + '고덕지도')}${A(links.nav(null, p, 'bus'), 'btn', ic('route') + '고덕 길찾기')}<button class="btn" data-act="rate" data-p="${id}">${ic('star')}중국 평점</button><button class="btn" data-act="driver" data-p="${id}">${ic('car')}기사님께</button><button class="btn" data-act="navme" data-p="${id}">${ic('gps')}교통편 비교</button></div>
  ${p.menu ? `<div><h3>추천 메뉴</h3><div class="menu" style="margin-top:8px">${p.menu.map(m => `<div>${m[0]}<br>${zh(m[1])}</div>`).join('')}</div></div><button class="btn wide" data-act="bigtext" data-t="${esc(p.menu.map(m => m[1]).join('\n'))}" data-s="${esc(p.menu.map(m => m[0]).join(', '))}">메뉴 이름 크게 보여주기</button>` : ''}
  <label class="f">전화번호 직접 저장<input type="tel" data-phone="${id}" value="${esc(phones[id] || '')}" placeholder="확인한 번호를 입력하세요"></label>
  <button class="btn wide" data-act="edititem" data-id="${esc(it.id)}">${ic('edit')}이 일정 수정</button>`);
};
function itemForm(it, di) {
  const c = it.cost || [0, 0];
  openSheet(it.id ? '일정 수정' : '일정 추가', `<form id="itemform" class="stack" data-id="${esc(it.id || '')}"><label class="f">장소<select name="p"><option value="">직접 입력</option>${Object.entries(PLACES).map(([k, p]) => `<option value="${k}" ${k === it.p ? 'selected' : ''}>${p.ko} ${p.zh}</option>`).join('')}</select></label>
  <label class="f">제목 (비우면 장소 이름)<input type="text" name="title" value="${esc(it.title || '')}" maxlength="60"></label><label class="f">중국어 이름 (직접 입력한 장소일 때)<input type="text" name="zh" value="${esc(it.zh || '')}" maxlength="60" lang="zh-CN"></label>
  <label class="f">날짜<select name="day">${itin.map((d, i) => `<option value="${i}" ${i === di ? 'selected' : ''}>${d.label} (${d.dow})</option>`).join('')}</select></label>
  <div class="grid2"><label class="f">시작<input type="time" name="s" required value="${hm(it.min)}"></label><label class="f">종료<input type="time" name="e" required value="${hm(it.end)}"></label></div>
  <label class="chk"><input type="checkbox" name="late" ${it.min >= 1440 ? 'checked' : ''}><span>자정이 지난 새벽 일정</span></label>
  <div class="grid2"><label class="f">최소 금액(元)<input type="number" name="lo" min="0" inputmode="decimal" value="${c[0] || ''}"></label><label class="f">최대 금액(元)<input type="number" name="hi" min="0" inputmode="decimal" value="${c[1] || ''}"></label></div>
  <label class="f">메모<textarea name="note" maxlength="300">${esc(it.note || '')}</textarea></label><button class="btn main wide">저장</button>${it.id ? `<button type="button" class="btn warn wide" data-act="delitem" data-id="${esc(it.id)}">일정 삭제</button>` : ''}</form>`);
}
ACT.additem = () => { const l = itin[dayIdx].items.at(-1), m = Math.min(1380, l ? l.end : 540); itemForm({ min: m, end: m + 60 }, dayIdx); };
ACT.edititem = b => { const f = findItem(b.dataset.id); if (f) itemForm(f.it, itin.indexOf(f.d)); };
ACT.delitem = b => { const f = findItem(b.dataset.id); if (!f || !confirm(`"${nameOf(f.it)}" 일정을 삭제할까요?`)) return; f.d.items.splice(f.i, 1); saveItin(); closeSheet(); redraw(); toast('일정을 삭제했습니다'); };
document.addEventListener('submit', e => {
  e.preventDefault(); const f = e.target, v = Object.fromEntries(new FormData(f));
  if (f.id === 'itemform') {
    if (!v.p && !v.title.trim()) return toast('장소를 고르거나 제목을 입력해 주세요.');
    const t = s => { const [h, m] = s.split(':'); return +h * 60 + +m; };
    let s = t(v.s), en = t(v.e); if (v.late) { s += 1440; en += 1440; } if (en < s) en += 1440;
    const old = f.dataset.id && findItem(f.dataset.id), it = old ? old.it : { id: uid() };
    const lo = num(v.lo), hi = Math.max(lo, num(v.hi));
    Object.assign(it, { p: v.p, title: v.title.trim(), zh: v.zh.trim(), min: s, end: en, cost: [lo, hi], note: v.note.trim() });
    if (old) old.d.items.splice(old.i, 1);
    dayIdx = +v.day; itin[dayIdx].items.push(it); saveItin(); closeSheet(); redraw(); toast('일정을 저장했습니다');
  } else if (f.id === 'expform') {
    const a = num(v.amt); if (!a) return toast('금액을 입력해 주세요.');
    exp.unshift({ id: uid(), name: v.name.trim() || v.cat, amt: a, cur: v.cur, cat: v.cat, by: v.by.trim(), t: Date.now() }); db.set('exp', exp); db.set('payer', v.by.trim());
    f.amt.value = ''; f.name.value = ''; f.elements.name.value = ''; drawMoney(); toast('지출을 추가했습니다');
  }
});
const redraw = () => { drawPlan(); drawMove(); drawMoney(); };

/* ───────── 4. 이동 ───────── */
const maps = [];
let dayMap, dayLayer, shareMap, shareLayer, here = null;
function makeMap(el, key) {
  const touch = matchMedia('(pointer:coarse)').matches;
  const m = L.map(el, { dragging: !touch, touchZoom: !touch, scrollWheelZoom: false, zoomControl: true, attributionControl: true }).setView([TRIP.city.lat, TRIP.city.lng], 13);
  m.attributionControl.setPrefix(false);
  let bad = 0, good = 0; const msg = el.parentElement.querySelector('.mapmsg');
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' })
    .on('tileerror', () => { if (++bad > 3 && !good) msg.hidden = false; }).on('tileload', () => { good++; msg.hidden = true; }).addTo(m);
  const b = el.parentElement.querySelector('.maplock'); if (!touch) b.hidden = true;
  b.onclick = () => { const on = !m.dragging.enabled(); m.dragging[on ? 'enable' : 'disable'](); m.touchZoom[on ? 'enable' : 'disable'](); b.textContent = on ? '지도 고정' : '지도 움직이기'; };
  maps.push(m); if (window.ResizeObserver) new ResizeObserver(() => m.invalidateSize()).observe(el);
  return m;
}
const mapBox = id => `<div class="mapwrap"><div class="map" id="${id}"></div><button class="btn maplock">지도 움직이기</button><p class="mapmsg" hidden>지도 그림을 받지 못했습니다. 아래 고덕지도(高德地图) 버튼을 이용해 주세요.</p></div>`;
sec('move').innerHTML = `<div class="head"><h2>이동</h2><button class="btn" data-act="gps">${ic('gps')}내 위치에서</button></div><div class="stack"><div class="stack"><label class="f">출발<select id="mv-a"></select></label><label class="f">도착<select id="mv-b"></select></label><div id="mv-opts"></div></div><h3 id="mv-title" style="margin-top:8px"></h3>${mapBox('daymap')}<div id="mv-rec"></div></div>`;
let mvA = '', mvB = '';
function initMove() {
  const { cur, next } = nextStop(), all = itin.flatMap(d => d.items), n = next?.it || all.at(-1), i = all.indexOf(n);
  mvB = n && PLACES[n.p] ? n.p : 'hotel'; const prev = cur?.it || all[i - 1]; mvA = prev && PLACES[prev.p] && prev.p !== mvB ? prev.p : mvB === 'hotel' ? 'pvg' : 'hotel';
}
function drawOpts() {
  const opt = (sel, me) => (me && here ? `<option value="me" ${sel === 'me' ? 'selected' : ''}>내 현재 위치</option>` : '') + Object.entries(PLACES).map(([k, p]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${p.ko} ${p.zh}</option>`).join('');
  $('#mv-a').innerHTML = opt(mvA, true); $('#mv-b').innerHTML = opt(mvB);
  const a = mvA === 'me' ? { ...here, ko: '내 위치' } : PLACES[mvA], b = PLACES[mvB], d = dist(a, b);
  $('#mv-opts').innerHTML = d < 60 ? '<p class="note">같은 장소입니다. 출발지나 도착지를 바꿔 주세요.</p>' : d > 3e5 ? `<p class="note">지금은 상하이에서 멀리 계십니다. 상하이 도착 후 다시 눌러 주세요.</p>` : `<p class="sub num" style="margin-bottom:8px">상하이 현재 시각 ${hm(shMin())} 기준</p>` + optsHTML(a, b, shMin(), { luggage: mvA === 'pvg' || mvB === 'pvg' });
}
ACT.gps = async b => { b.disabled = true; try { here = await getPos(); mvA = 'me'; drawOpts(); toast(`현재 위치를 찾았습니다 (오차 약 ${here.acc}m)`); } catch (e) { toast(e.message); } b.disabled = false; };
ACT.navme = async b => { try { here = await getPos(); } catch (e) { return toast(e.message); } const p = PLACES[b.dataset.p]; if (dist(here, p) > 3e5) return toast('지금은 상하이에서 멀리 계십니다. 상하이에서 다시 눌러 주세요.'); openSheet('여기서 길찾기', `<p><b>내 위치 → ${p.ko}</b> ${zh(p.zh)}</p>` + optsHTML({ ...here, ko: '내 위치' }, p, shMin(), { luggage: b.dataset.p === 'pvg' })); };

/* 고정 일정(식당 예약 등) 사이의 자유 일정만 순서를 바꿔 가장 짧은 동선을 찾습니다. */
function perms(a) { return a.length < 2 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(r => [x, ...r])); }
function suggest(d) {
  const it = d.items, blocks = []; let s = -1;
  it.forEach((x, i) => { if (x.flex && PLACES[x.p]) { if (s < 0) s = i; } else if (s >= 0) { blocks.push([s, i]); s = -1; } });
  const len = l => l.slice(1).reduce((t, x, i) => t + dist(PLACES[l[i].p], PLACES[x.p]) * 1.3, 0);
  let out = it, saved = 0, tight = 0;
  for (const [i, j] of blocks) {
    const pre = it[i - 1], post = it[j], grp = it.slice(i, j); if (!pre || !post || !PLACES[pre.p] || !PLACES[post.p] || grp.length < 2 || grp.length > 6) continue;
    const base = len([pre, ...grp, post]); let best = grp, bl = base;
    for (const q of perms(grp)) { const n = len([pre, ...q, post]); if (n < bl - 1) { bl = n; best = q; } }
    if (base - bl < 150) continue;
    let t = pre.end, last = pre; const five = m => Math.ceil(m / 5) * 5;
    const gap = (a, b) => { const A1 = PLACES[a.p], B1 = PLACES[b.p]; if (dist(A1, B1) < 60) return 0; const c = compare(A1, B1, t); return five(c.list.find(x => x.mode === c.best).min); };
    const re = best.map(x => { const st = five(t + gap(last, x)), y = { ...x, min: st, end: st + (x.end - x.min) }; t = y.end; last = y; return y; });
    tight = Math.max(tight, t + gap(last, post) - post.min);
    out = out.map((x, k) => k >= i && k < j ? re[k - i] : x); saved += base - bl;
  }
  return saved ? { items: out, saved, tight } : null;
}
function drawMove() {
  const d = itin[dayIdx], pts = d.items.filter(x => PLACES[x.p]);
  $('#mv-title').textContent = `${d.label} 동선 지도`;
  drawOpts();
  if (dayMap) {
    dayLayer.clearLayers(); const ll = pts.map(x => [PLACES[x.p].lat, PLACES[x.p].lng]);
    if (ll.length > 1) L.polyline(ll, { color: '#0f6b63', weight: 4, opacity: .75, dashArray: '2 8' }).addTo(dayLayer);
    const by = {}; pts.forEach((x, i) => (by[x.p] ||= []).push(i + 1));
    Object.entries(by).forEach(([k, n]) => { const p = PLACES[k], w = n.length > 1 ? 22 + n.join(',').length * 6 : 26; L.marker([p.lat, p.lng], { title: p.ko, icon: L.divIcon({ className: 'pinno', html: n.join(','), iconSize: [w, 26] }) }).bindPopup(`<b>${p.ko}</b><br>${zh(p.zh)}<br>${A(links.amap(p), '', '고덕지도에서 열기')}`).addTo(dayLayer); });
    if (ll.length) dayMap.fitBounds(ll, { padding: [34, 34], maxZoom: 15, animate: false });
  }
  const s = suggest(d), km = pts.slice(1).reduce((t, x, i) => t + roadKm(PLACES[pts[i].p], PLACES[x.p]), 0), changed = db.get('itin', null);
  $('#mv-rec').innerHTML = `<div class="stack"><h3>동선 추천</h3><p class="sub">식사·예약 시간은 그대로 두고 자유 일정의 순서만 비교합니다. 이날 총 이동 거리는 약 ${km.toFixed(1)}km입니다.</p>${s ? `<div class="opt best" style="grid-template-columns:36px minmax(0,1fr)">${ic('route')}<div><b>약 ${(s.saved / 1000).toFixed(1)}km 줄일 수 있습니다</b><p class="sub">${s.items.filter(x => x.flex).map(x => `${hm(x.min)} ${esc(nameOf(x))} ${zh(placeOf(x).zh)}`).join('<br>')}</p>${s.tight > 0 ? `<p class="sub">다음 일정까지 ${Math.ceil(s.tight)}분 부족하니 머무는 시간을 줄여야 합니다.</p>` : ''}</div></div><button class="btn main wide" data-act="applyrec">추천 순서로 바꾸기</button>` : `<div class="opt best" style="grid-template-columns:36px minmax(0,1fr)">${ic('check')}<div><b>지금 순서가 가장 짧습니다</b><p class="sub">순서를 바꿀 필요가 없습니다.</p></div></div>`}${changed ? '<button class="btn wide" data-act="resetitin">원래 일정으로 되돌리기</button>' : ''}</div>`;
}
ACT.applyrec = () => { const s = suggest(itin[dayIdx]); if (!s) return; itin[dayIdx].items = s.items; saveItin(); redraw(); toast('추천 순서로 바꿨습니다'); };
ACT.resetitin = () => { if (!confirm('추가하거나 수정한 일정이 모두 사라지고 원래 일정표로 돌아갑니다. 되돌릴까요?')) return; db.del('itin'); itin = clone(DAYS); redraw(); toast('원래 일정으로 되돌렸습니다'); };

/* ───────── 5. 예산·환율 ───────── */
let rate = db.get('rate', { v: 200.04, at: Date.UTC(2026, 11, 30), auto: true }), exp = db.get('exp', []);
if (!(rate?.v > 0)) rate = { v: 200.04, at: Date.UTC(2026, 11, 30), auto: true };
if (!Array.isArray(exp)) exp = [];
const CATS = ['식비', '교통', '쇼핑', '입장료', '숙박', '기타'];
const toC = e => e.cur === 'KRW' ? e.amt / rate.v : e.amt;
sec('money').innerHTML = `<div class="head"><h2>예산·환율</h2></div><div class="stack">
<div class="fx"><label class="f">위안 (元)<input id="fx-c" type="number" inputmode="decimal" min="0" value="100"></label><button data-act="fxswap" aria-label="두 금액 바꾸기">${ic('swap')}</button><label class="f">원 (₩)<input id="fx-k" type="number" inputmode="decimal" min="0"></label></div>
<div class="row"><p class="sub num" id="fx-info"></p><button class="btn" data-act="rate-edit">환율 수정</button></div>
<div id="money-sum"></div>
<form id="expform" class="stack"><h3>사용 금액 추가</h3><div class="grid2"><label class="f">금액<input name="amt" type="number" inputmode="decimal" min="0" step="any"></label><label class="f">통화<select name="cur"><option value="CNY">위안 (元)</option><option value="KRW">원 (₩)</option></select></label></div>
<div class="grid2"><label class="f">분류<select name="cat">${CATS.map(c => `<option>${c}</option>`).join('')}</select></label><label class="f">낸 사람<input name="by" type="text" maxlength="20" value="${esc(db.get('payer', ''))}"></label></div><label class="f">내용<input name="name" type="text" maxlength="40" placeholder="예: 점심 딤섬"></label><button class="btn main wide">${ic('plus')}지출 추가</button></form><div id="money-list"></div></div>`;
const fxc = $('#fx-c'), fxk = $('#fx-k');
const fxInfo = () => { $('#fx-info').textContent = `1元 = ${rate.v.toFixed(2)}원 (${rate.auto ? new Date(rate.at).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' }) + ' 기준' : '직접 입력'})`; };
const fxSync = from => { if (from === 'k') fxc.value = fxk.value === '' ? '' : (num(fxk.value) / rate.v).toFixed(2); else fxk.value = fxc.value === '' ? '' : Math.round(num(fxc.value) * rate.v); };
let fxLast = 'c'; fxc.oninput = () => fxSync(fxLast = 'c'); fxk.oninput = () => fxSync(fxLast = 'k');
ACT.fxswap = () => { if (fxLast === 'c') { fxk.value = fxc.value; fxSync(fxLast = 'k'); } else { fxc.value = fxk.value; fxSync(fxLast = 'c'); } };
ACT['rate-edit'] = () => openSheet('환율 수정', `<p class="sub">환전소나 카드사 환율에 맞춰 직접 입력할 수 있습니다.</p><label class="f">1元 = 원<input type="number" id="rv" inputmode="decimal" step="any" min="1" value="${rate.v}"></label><div class="btns"><button class="btn main" data-act="rate-save">저장</button><button class="btn" data-act="rate-auto">오늘 환율 받기</button></div>`);
ACT['rate-save'] = () => { const v = num($('#rv').value); if (v < 1) return toast('1보다 큰 값을 입력해 주세요.'); setRate({ v, at: Date.now(), auto: false }); closeSheet(); toast('환율을 저장했습니다'); };
ACT['rate-auto'] = async () => { if (await loadRate(true)) { closeSheet(); toast('오늘 환율로 바꿨습니다'); } else toast('환율을 받지 못했습니다. 인터넷 연결을 확인해 주세요.'); };
function setRate(r) { rate = r; db.set('rate', r); fxInfo(); fxSync(fxLast); drawMoney(); }
async function loadRate(force) {
  if (!force && (!rate.auto || (rate.got && Date.now() - rate.got < 6 * 36e5))) return true;
  try { const j = await getJSON('https://open.er-api.com/v6/latest/CNY'), v = j?.rates?.KRW; if (!(v > 0)) throw 0; setRate({ v, at: j.time_last_update_unix * 1000, got: Date.now(), auto: true }); return true; } catch { return false; }
}
function drawMoney() {
  const b = db.get('budget', { amt: 0, cur: 'KRW' }), tot = toC(b), used = exp.reduce((t, e) => t + toC(e), 0), left = tot - used, pct = tot ? Math.min(100, used / tot * 100) : 0;
  const est = itin.map(dayTotals).reduce((t, d) => [t[0] + d.lo, t[1] + d.hi], [0, 0]);
  const by = {}; exp.forEach(e => { if (e.by) by[e.by] = (by[e.by] || 0) + toC(e); }); const cat = {}; exp.forEach(e => { cat[e.cat] = (cat[e.cat] || 0) + toC(e); });
  $('#money-sum').innerHTML = `<div class="stack"><div class="grid2"><label class="f">전체 예산<input id="bud" type="number" inputmode="decimal" min="0" value="${b.amt || ''}" placeholder="0"></label><label class="f">통화<select id="budcur"><option value="KRW">원 (₩)</option><option value="CNY" ${b.cur === 'CNY' ? 'selected' : ''}>위안 (元)</option></select></label></div>
  <div class="result num"><div><span class="sub">${!tot ? '사용한 금액' : left >= 0 ? '남은 예산' : '초과한 금액'}</span><div class="big-num">${cny(tot ? Math.abs(left) : used)}</div><span class="sub">약 ${won((tot ? Math.abs(left) : used) * rate.v)}</span></div>${tot ? `<div class="bar ${left < 0 ? 'over' : ''}" role="img" aria-label="예산의 ${Math.round(used / tot * 100)}% 사용"><i style="width:${pct}%"></i></div>` : ''}<div class="row sub"><span>사용 ${cny(used)}</span><span>1인당 ${cny(used / TRIP.people)} (${won(used / TRIP.people * rate.v)})</span></div>${Object.keys(cat).length ? `<p class="sub">${Object.entries(cat).map(([k, v]) => `${esc(k)} ${cny(v)}`).join(', ')}</p>` : ''}${Object.keys(by).length ? `<p class="sub">낸 사람별: ${Object.entries(by).map(([k, v]) => `${esc(k)} ${cny(v)}`).join(', ')}</p>` : ''}</div>
  <p class="note num">일정 전체 예상: 5명 ${range(est[0], est[1])}, 1인 약 ${range(Math.round(est[0] / 5 * rate.v / 1000) * 1000, Math.round(est[1] / 5 * rate.v / 1000) * 1000, won)}. 식비·입장료·택시만 계산한 추정치입니다.</p></div>`;
  $('#money-list').innerHTML = exp.length ? `<h3>지출 내역</h3><div class="list" style="margin-top:8px">${exp.map(e => `<div class="row"><div><b>${esc(e.name)}</b><div class="sub">${esc(e.cat)}${e.by ? ', ' + esc(e.by) : ''}, ${new Date(e.t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}</div></div><div class="num" style="text-align:right;flex:none"><b>${e.cur === 'KRW' ? won(e.amt) : cny(e.amt)}</b><div class="sub">${e.cur === 'KRW' ? cny(toC(e)) : won(e.amt * rate.v)}</div></div><button class="x" data-act="delexp" data-id="${esc(e.id)}" aria-label="${esc(e.name)} 삭제">${ic('trash')}</button></div>`).join('')}</div>` : '';
}
ACT.delexp = b => { const i = exp.findIndex(e => e.id === b.dataset.id); if (i < 0) return; exp.splice(i, 1); db.set('exp', exp); drawMoney(); toast('지출을 삭제했습니다'); };

/* ───────── 6. 위치 공유 ───────── */
const b64 = o => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));
const validLoc = o => o && typeof o.n === 'string' && Number.isFinite(o.la) && Number.isFinite(o.lo) && Math.abs(o.la) <= 90 && Math.abs(o.lo) <= 180 && Number.isFinite(o.t);
const baseURL = () => location.origin + location.pathname.replace(/index\.html$/, '');
let friends = db.get('friends', []).filter(validLoc), meLoc = null, group = db.get('group', null), live = { on: false, clients: [], members: {}, auto: false, timer: 0 };
const myId = db.get('myid', null) || (() => { const i = uid(); db.set('myid', i); return i; })();
sec('share').innerHTML = `<div class="head"><h2>위치 공유</h2></div><div class="stack"><label class="f">지도에 표시할 내 이름<input type="text" id="me-name" maxlength="12" value="${esc(db.get('me', ''))}" placeholder="예: 민수"></label>
<div class="btns"><button class="btn main" data-act="sendloc">${ic('send')}내 위치 보내기</button><button class="btn" data-act="showme">${ic('gps')}지도에 표시</button></div>${mapBox('sharemap')}<div id="peoplelist"></div>
<h3>실시간 그룹 방</h3><div id="group"></div>
<details><summary class="sub" style="min-height:44px;display:flex;align-items:center;cursor:pointer">받은 위치 링크를 붙여넣기</summary><div class="stack"><input type="text" id="pasteloc" aria-label="받은 위치 링크" placeholder="메신저로 받은 링크"><button class="btn wide" data-act="pasteloc">지도에 추가</button></div></details></div>`;
const myName = () => { const n = $('#me-name').value.trim(); if (!n) { toast('먼저 이름을 입력해 주세요.'); $('#me-name').focus(); return ''; } db.set('me', n); return n; };
async function locate(b) {
  const n = myName(); if (!n) return null; if (b) b.disabled = true;
  try { const p = await getPos(); here = p; meLoc = { n, la: +p.lat.toFixed(5), lo: +p.lng.toFixed(5), t: Date.now() }; drawPeople(true); return meLoc; }
  catch (e) { toast(e.message); return null; } finally { if (b) b.disabled = false; }
}
let ready = null;
ACT.sendloc = async b => {
  const o = await locate(b); if (!o) return;
  const p = { lat: o.la, lng: o.lo, ko: o.n }, sh = new Date(o.t + TRIP.tz * 36e5);
  const text = `${o.n}님의 위치 (상하이 시각 ${pad(sh.getUTCHours())}:${pad(sh.getUTCMinutes())})\n고덕지도: ${links.amap(p)}\n여행 앱에서 보기: ${baseURL()}#loc=${b64(o)}`;
  ready = text;
  openSheet('내 위치 보내기', `<p>위치를 찾았습니다. 보낼 방법을 골라 주세요.</p><div class="btns">${navigator.share ? `<button class="btn main" data-act="sharenow">${ic('send')}메신저로 보내기</button>` : ''}<button class="btn" data-act="copyloc">${ic('copy')}링크 복사</button><button class="btn" data-act="grouploc">${ic('people')}그룹 방에 보내기</button></div><p class="sub">링크에는 이름과 현재 좌표가 들어 있습니다. 믿을 수 있는 사람에게만 보내세요.</p>`);
};
ACT.sharenow = async () => { try { await navigator.share({ title: '내 위치', text: ready }); closeSheet(); } catch (e) { if (e.name !== 'AbortError') copy(ready, '공유 창을 열지 못해 링크를 복사했습니다'); } };
ACT.copyloc = () => { copy(ready, '링크를 복사했습니다'); };
ACT.grouploc = () => { if (!live.on) { closeSheet(); $('#group').scrollIntoView({ block: 'center' }); return toast('먼저 그룹 방에 들어가 주세요.'); } publish(); closeSheet(); };
ACT.showme = b => locate(b);
function addFriend(o) { friends = [o, ...friends.filter(f => f.n !== o.n)].slice(0, 20); db.set('friends', friends); drawPeople(true); toast(`${o.n}님의 위치를 지도에 표시했습니다`); }
function readLoc(s) { const m = /#loc=([\w-]+)/.exec(s); if (!m) return false; try { const o = unb64(m[1]); if (!validLoc(o)) return false; addFriend({ n: o.n.slice(0, 12), la: o.la, lo: o.lo, t: o.t }); return true; } catch { return false; } }
ACT.pasteloc = () => { const el = $('#pasteloc'); if (readLoc(el.value)) { el.value = ''; $('#sharemap').scrollIntoView({ block: 'center' }); } else toast('위치 링크가 아닙니다. #loc= 이 들어 있는 링크를 붙여넣어 주세요.'); };
const people = () => { const l = [...Object.entries(live.members).map(([id, m]) => ({ ...m, id, live: 1 })), ...friends.map(f => ({ ...f }))].filter(p => p.id !== myId); const s = new Set(); return l.filter(p => !s.has(p.n) && s.add(p.n)); };
function drawPeople(fit) {
  const l = people();
  $('#peoplelist').innerHTML = l.length ? `<div class="list">${l.map(p => { const q = { lat: p.la, lng: p.lo, ko: p.n }; return `<div class="row"><div><b>${esc(p.n)}</b><div class="sub">${ago(p.t)}${p.live ? ', 그룹 방' : ', 링크'}${meLoc ? `, 나와 약 ${(d => d < 1000 ? Math.round(d) + 'm' : (d / 1000).toFixed(1) + 'km')(dist(q, { lat: meLoc.la, lng: meLoc.lo }))}` : ''}</div></div>${A(links.nav(null, q, 'walk'), 'btn', '길찾기')}${p.live ? '' : `<button class="x" data-act="delfriend" data-n="${esc(p.n)}" aria-label="${esc(p.n)} 삭제">${ic('trash')}</button>`}</div>`; }).join('')}</div>` : '<p class="sub">일행이 보낸 위치가 여기에 이름으로 표시됩니다.</p>';
  if (!shareMap) return; shareLayer.clearLayers();
  const pin = (p, me) => L.marker([p.la, p.lo], { icon: L.divIcon({ className: 'pinme' + (me ? ' me' : ''), html: esc(p.n), iconSize: null }), title: p.n }).bindPopup(`<b>${esc(p.n)}</b><br>${ago(p.t)}`).addTo(shareLayer);
  L.marker([PLACES.hotel.lat, PLACES.hotel.lng], { icon: L.divIcon({ className: 'pinno', html: 'H', iconSize: [26, 26] }), title: '호텔' }).bindPopup(`<b>${PLACES.hotel.ko}</b><br>${zh(PLACES.hotel.zh)}`).addTo(shareLayer);
  l.forEach(p => pin(p)); if (meLoc) pin(meLoc, true);
  const ll = [...l, ...(meLoc ? [meLoc] : [])].map(p => [p.la, p.lo]);
  if (fit && ll.length) ll.length === 1 ? shareMap.setView(ll[0], 15, { animate: false }) : shareMap.fitBounds(ll, { padding: [48, 48], maxZoom: 16, animate: false });
}
ACT.delfriend = b => { friends = friends.filter(f => f.n !== b.dataset.n); db.set('friends', friends); drawPeople(); };

/* 그룹 방: 방 코드로 암호화한 위치만 공개 중계 서버를 거칩니다. */
const newCode = () => { const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return [...crypto.getRandomValues(new Uint8Array(12))].map(b => c[b & 31]).join(''); };
const cleanCode = s => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
async function derive(code) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('sh-trip-2027'), iterations: 150000 }, k, 384));
  return { key: await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']), topic: 'shtrip27/' + [...bits.slice(32)].map(b => pad(b.toString(16))).join('') };
}
function drawGroup(state) {
  const n = live.clients.filter(c => c.connected).length;
  $('#group').innerHTML = group ? `<div class="stack"><div class="result"><div class="row"><div><span class="sub">방 코드</span><div class="big-num" style="font-size:22px">${esc(group.replace(/(.{4})(?=.)/g, '$1-'))}</div></div><button class="btn" data-act="invite">${ic('send')}초대</button></div><p class="sub">${state || (n ? `연결됨, 일행 ${Object.keys(live.members).filter(k => k !== myId).length}명 표시 중` : '연결하는 중입니다.')}</p></div>
  <div class="btns"><button class="btn main" data-act="pub">${ic('pin')}지금 내 위치 올리기</button><button class="btn" data-act="autopub" aria-pressed="${live.auto}">${live.auto ? '자동 공유 끄기' : '1분마다 자동 공유'}</button></div><button class="btn warn wide" data-act="leave">방 나가고 내 위치 지우기</button><p class="sub">자동 공유는 앱이 화면에 켜져 있을 때만 동작합니다. 마지막 위치는 12시간 뒤 사라집니다.</p></div>`
    : `<div class="stack"><p class="sub">한 명이 방을 만들고 초대 링크를 보내면 5명의 위치가 한 지도에 모입니다.</p><button class="btn main wide" data-act="mkgroup">${ic('people')}새 방 만들기</button><div class="grid2"><input type="text" id="code" aria-label="방 코드" placeholder="받은 방 코드" autocapitalize="characters" autocomplete="off"><button class="btn" data-act="joingroup">방 들어가기</button></div></div>`;
}
async function join() {
  drawGroup('연결하는 중입니다.'); const code = group;
  try {
    if (!window.isSecureContext || !crypto.subtle) throw new Error('보안 연결(https)에서만 쓸 수 있습니다.');
    await loadScript('vendor/mqtt.min.js'); const { key, topic } = await derive(code); if (group !== code) return;
    Object.assign(live, { on: true, key, topic, members: {} });
    live.clients = BROKERS.map(u => {
      const c = mqtt.connect(u, { protocolVersion: 5, clean: true, clientId: 'sh' + uid(), reconnectPeriod: 6000, connectTimeout: 12000 });
      c.on('connect', () => { c.subscribe(topic + '/+', { qos: 1 }); drawGroup(); }); c.on('close', () => live.on && drawGroup()); c.on('error', () => {});
      c.on('message', async (t, buf) => {
        const id = t.split('/').pop(); if (!live.on || live.key !== key) return;
        if (!buf.length) { delete live.members[id]; drawPeople(); drawGroup(); return; }
        try {
          const d = new Uint8Array(buf), o = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.slice(0, 12) }, key, d.slice(12))));
          if (!live.on || live.key !== key || !validLoc(o) || Date.now() - o.t > 432e5 || (live.members[id]?.t || 0) >= o.t) return;
          const first = !live.members[id]; live.members[id] = { n: o.n.slice(0, 12), la: o.la, lo: o.lo, t: o.t }; drawPeople(first); drawGroup();
        } catch { /* 다른 데이터는 무시 */ }
      });
      return c;
    });
  } catch (e) { live.on = false; drawGroup(e.message === 'load' ? '연결 모듈을 받지 못했습니다. 인터넷 연결을 확인하고 앱을 다시 열어 주세요.' : e.message); }
}
async function publish(quiet) {
  if (!live.on || !meLoc) return;
  const iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, live.key, new TextEncoder().encode(JSON.stringify(meLoc))));
  const msg = new Uint8Array(12 + ct.length); msg.set(iv); msg.set(ct, 12);
  const on = live.clients.filter(c => c.connected); if (!on.length) { if (!quiet) toast('아직 연결되지 않았습니다. 잠시 후 다시 눌러 주세요.'); return; }
  on.forEach(c => c.publish(`${live.topic}/${myId}`, mqtt.Buffer ? mqtt.Buffer.from(msg) : msg, { qos: 1, retain: true, properties: { messageExpiryInterval: 43200 } }, err => { if (err) toast('위치를 올리지 못했습니다.'); }));
  if (!quiet) toast('그룹 방에 내 위치를 올렸습니다');
}
const startGroup = c => { group = c; db.set('group', c); join(); };
ACT.mkgroup = () => { if (myName()) startGroup(newCode()); };
ACT.joingroup = () => { const c = cleanCode($('#code').value); if (c.length !== 12) return toast('방 코드는 12자리입니다.'); if (myName()) startGroup(c); };
ACT.pub = async b => { if (await locate(b)) publish(); };
ACT.autopub = async b => { clearInterval(live.timer); live.auto = !live.auto; if (live.auto) { if (!await locate(b)) live.auto = false; else { publish(); live.timer = setInterval(async () => { if (document.hidden || !live.on) return; try { const p = await getPos(); here = p; meLoc = { n: db.get('me', '나'), la: +p.lat.toFixed(5), lo: +p.lng.toFixed(5), t: Date.now() }; drawPeople(); publish(true); } catch { /* 다음 주기에 다시 시도 */ } }, 6e4); } } drawGroup(); };
ACT.invite = async () => { const text = `상하이 여행 위치 공유 방에 초대합니다.\n방 코드: ${group}\n${baseURL()}#room=${group}`; if (navigator.share) { try { await navigator.share({ title: '위치 공유 방', text }); return; } catch (e) { if (e.name === 'AbortError') return; } } copy(text, '초대 링크를 복사했습니다'); };
ACT.leave = () => {
  if (!confirm('방에서 나가고 올린 위치를 지울까요?')) return;
  clearInterval(live.timer); const cs = live.clients, t = live.topic; live.on = false; live.auto = false; live.members = {}; live.clients = [];
  cs.forEach(c => c.connected ? c.publish(`${t}/${myId}`, '', { qos: 1, retain: true }, () => c.end()) : c.end(true)); setTimeout(() => cs.forEach(c => c.end(true)), 5000);
  group = null; db.del('group'); drawGroup(); drawPeople(); toast('방에서 나왔습니다');
};
function readHash() {
  const h = location.hash; if (!h) return;
  const clear = () => history.replaceState(null, '', location.pathname + location.search);
  if (h.startsWith('#loc=')) { clear(); if (readLoc(h)) go('share'); else toast('위치 링크가 올바르지 않습니다.'); }
  else if (h.startsWith('#room=')) { const c = cleanCode(h.slice(6)); clear(); go('share'); if (c.length === 12 && c !== group) { if (group) return toast('이미 다른 방에 있습니다. 먼저 방에서 나가 주세요.'); $('#code').value = c; toast('이름을 입력하고 "방 들어가기"를 눌러 주세요.'); } }
}
addEventListener('hashchange', readHash);

/* ───────── 7. 번역·인식 ───────── */
let dir = db.get('dir', 'ko'), lastOut = '', phr = 0, rec = null, trBusy = 0;
sec('trans').innerHTML = `<div class="head"><h2>번역·중국어 인식</h2></div><div class="stack"><div class="seg" role="group" aria-label="번역 방향"><button data-act="dir" data-d="ko">한국어 → 중국어</button><button data-act="dir" data-d="zh">중국어 → 한국어</button></div>
<textarea id="tr-in" maxlength="1200" aria-label="번역할 문장"></textarea><div class="btns" style="grid-template-columns:repeat(3,minmax(0,1fr))"><button class="btn" data-act="listen">${ic('mic')}<span>말하기</span></button><button class="btn" data-act="photo">${ic('camera')}사진</button><button class="btn main" data-act="translate">번역</button></div>
<p class="sub">말하기는 말이 끝나면 자동으로 번역합니다. 끝난 뒤 다시 누르면 새 문장을 듣습니다.</p><div id="tr-out" aria-live="polite"></div><button class="btn wide" data-act="trclear">${ic('trash')}입력과 결과 지우기</button><p class="sub" id="tr-more"></p><h3>자주 쓰는 표현</h3><div class="chips" id="ph-tabs"></div><div class="list" id="ph-list"></div></div>`;
const trIn = $('#tr-in');
function drawDir() {
  document.querySelectorAll('[data-act=dir]').forEach(b => b.setAttribute('aria-pressed', b.dataset.d === dir));
  trIn.placeholder = dir === 'ko' ? '한국어를 입력하거나 말해 보세요' : '중국어를 말하거나, 메뉴판·간판 사진을 찍어 보세요'; trIn.lang = dir === 'ko' ? 'ko' : 'zh-CN';
  $('#tr-more').innerHTML = `더 정확한 번역이 필요하면 ${A(papago(), '', '파파고')}에서 이어서 볼 수 있습니다.`;
}
const papago = () => `https://papago.naver.com/?sk=${dir === 'ko' ? 'ko' : 'zh-CN'}&tk=${dir === 'ko' ? 'zh-CN' : 'ko'}&st=${enc(trIn.value)}`;
function drawPh() { $('#ph-tabs').innerHTML = PHRASES.map((g, i) => `<button data-act="ph" data-i="${i}" aria-pressed="${i === phr}">${g.g}</button>`).join(''); $('#ph-list').innerHTML = PHRASES[phr].rows.map(([k, z, p]) => `<div class="phr"><div><span class="sub">${k}</span><br>${zh(z)}<br><span class="sub">${p}</span></div><button class="x" data-act="speak" data-t="${z}" aria-label="듣기: ${k}">${ic('sound')}</button><button class="x" data-act="bigtext" data-t="${z}" data-s="${k}" aria-label="크게 보기: ${k}">${ic('grid')}</button></div>`).join(''); }
ACT.ph = b => { phr = +b.dataset.i; drawPh(); };
ACT.dir = b => { if (dir === b.dataset.d) return; stopListen(false); dir = b.dataset.d; db.set('dir', dir); if (lastOut) { trIn.value = lastOut; lastOut = ''; } $('#tr-out').innerHTML = ''; drawDir(); };
const norm = s => s.replace(/[\s.,!?。，！？~]/g, '');
const phraseHit = t => { for (const g of PHRASES) for (const [k, z] of g.rows) { if (dir === 'ko' && norm(k) === norm(t)) return z; if (dir === 'zh' && norm(z) === norm(t)) return k; } return ''; };
function chunks(t) { /* MyMemory는 한 번에 500바이트까지 */
  const out = [];
  t.split('\n').forEach((line, li) => { if (li) out.push('\n'); (line.match(/[^.!?。！？]+[.!?。！？]*/g) || (line ? [line] : [])).forEach(s => { let c = ''; for (const ch of s) { if (new TextEncoder().encode(c + ch).length > 440) { out.push(c); c = ''; } c += ch; } const last = out.at(-1); if (last && last !== '\n' && new TextEncoder().encode(last + c).length < 440) out[out.length - 1] = last + c; else if (c.trim()) out.push(c); }); });
  return out;
}
async function trans1(q) {
  const ck = db.get('tc', {}), id = dir + q; if (ck[id]) return ck[id];
  const j = await getJSON(`https://api.mymemory.translated.net/get?q=${enc(q)}&langpair=${dir === 'ko' ? 'ko|zh-CN' : 'zh-CN|ko'}`, 14000);
  let t = j?.responseData?.translatedText; if (+j?.responseStatus !== 200 || !t || j.quotaFinished || /MYMEMORY WARNING/i.test(t)) throw new Error(j?.quotaFinished || /WARNING/i.test(t || '') ? 'quota' : 'fail');
  const d = new DOMParser().parseFromString(t.replace(/</g, '&lt;'), 'text/html'); t = d.body.textContent;
  const ks = Object.keys(ck); if (ks.length > 80) delete ck[ks[0]]; ck[id] = t; db.set('tc', ck); return t;
}
ACT.translate = async () => {
  const t = trIn.value.trim(), out = $('#tr-out'), my = ++trBusy; if (!t) { toast('번역할 문장을 입력해 주세요.'); return; }
  drawDir(); out.innerHTML = '<p class="sub">번역하는 중입니다.</p>'; const d0 = dir;
  try {
    let r = phraseHit(t);
    if (!r) for (const c of chunks(t)) { r += c === '\n' ? '\n' : await trans1(c.trim()); if (my !== trBusy || dir !== d0) return; }
    if (my !== trBusy || dir !== d0) return;
    lastOut = r; const z = d0 === 'ko';
    out.innerHTML = `<div class="result"><p class="out" lang="${z ? 'zh-CN' : 'ko'}">${esc(r)}</p><div class="btns"><button class="btn" data-act="speak" data-t="${esc(r)}" data-l="${z ? 'zh-CN' : 'ko-KR'}">${ic('sound')}듣기</button><button class="btn" data-act="copy" data-t="${esc(r)}">${ic('copy')}복사</button>${z ? `<button class="btn" data-act="bigtext" data-t="${esc(r)}" data-s="${esc(t)}">${ic('grid')}크게 보여주기</button>` : ''}</div></div>`;
  } catch (e) {
    if (my !== trBusy) return; lastOut = '';
    out.innerHTML = `<div class="note stack"><p>${e.message === 'quota' ? '오늘의 무료 번역 한도를 다 썼습니다.' : '번역 서버에 연결하지 못했습니다.'} 입력한 문장은 아래 앱에서 바로 이어서 번역할 수 있습니다.</p><div class="btns">${A(papago(), 'btn', '파파고')}</div></div>`;
  }
};
const dictHelp = () => openSheet('음성 입력 방법', `<p>이 화면에서는 브라우저 음성 인식을 쓸 수 없습니다. 아이폰 키보드의 받아쓰기는 그대로 동작합니다.</p><ol class="steps"><li>설정 > 일반 > 키보드 > 키보드에서 "중국어(간체)"를 추가합니다.</li><li>번역 입력창을 누르고 지구본 키로 중국어 키보드를 고릅니다.</li><li>키보드의 마이크를 누르고 상대방에게 말해 달라고 합니다.</li><li>글자가 입력되면 "번역"을 누릅니다.</li></ol><button class="btn main wide" data-act="focustr">입력창으로 가기</button>`);
ACT.focustr = () => { closeSheet(); trIn.focus(); };
const listenUI = st => { const b = $('[data-act=listen]'); b.classList.toggle('warn', st === 'on'); b.setAttribute('aria-pressed', st === 'on'); $('span', b).textContent = { off: '말하기', on: '듣는 중', end: '정리 중' }[st]; };
/* 아이폰은 인식이 끝나도 종료 신호(onend)를 보내지 않을 때가 있어, 타이머로 반드시 초기화합니다. */
function stopListen(send) {
  const s = rec; if (!s || s.ending) return; s.ending = true; s.send = send; clearTimeout(s.quiet); listenUI('end');
  try { send ? s.r.stop() : s.r.abort(); } catch { /* 이미 끝남 */ }
  s.force = setTimeout(() => endListen(s), send ? 1200 : 200);
}
function endListen(s) {
  if (s.done) return; s.done = true; [s.quiet, s.force, s.guard].forEach(clearTimeout);
  const r = s.r; r.onstart = r.onresult = r.onerror = r.onend = null; try { r.abort(); } catch { /* 이미 끝남 */ }
  if (rec === s) { rec = null; listenUI('off'); }
  if (s.send === false) return;
  if (s.got.trim()) { db.set('srOk', 1); trIn.value = s.got.trim(); ACT.translate(); }
  else if (s.err === 'help') dictHelp();
  else toast(s.err || '소리가 들리지 않았습니다. 다시 눌러 주세요.');
}
ACT.listen = () => {
  if (rec) return stopListen(true);
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) return dictHelp();
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  trBusy++; trIn.value = ''; lastOut = ''; $('#tr-out').innerHTML = '';
  const r = new SR(), s = rec = { r, got: '', err: '', send: true, done: false, ending: false };
  r.lang = dir === 'ko' ? 'ko-KR' : 'zh-CN'; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
  const quiet = ms => { clearTimeout(s.quiet); s.quiet = setTimeout(() => stopListen(true), ms); };
  r.onstart = () => { clearTimeout(s.guard); if (!s.ending) quiet(9000); };
  r.onresult = e => { if (s.done) return; clearTimeout(s.guard); s.got = [...e.results].map(x => x[0].transcript).join(''); trIn.value = s.got; if (!s.ending) quiet(2200); };
  r.onerror = e => {
    const again = '마이크를 다시 준비했습니다. 한 번 더 눌러 주세요.';
    if (['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported'].includes(e.error)) s.err = db.get('srOk', 0) ? again : 'help';
    else if (e.error === 'network') s.err = '음성 인식에는 인터넷 연결이 필요합니다.'; else if (e.error !== 'no-speech') s.err = again;
    clearTimeout(s.force); s.force = setTimeout(() => endListen(s), 300);
  };
  r.onend = () => endListen(s);
  s.guard = setTimeout(() => { s.err ||= '마이크가 켜지지 않았습니다. 한 번 더 눌러 주세요.'; endListen(s); }, 15000);
  try { r.start(); listenUI('on'); } catch { s.err = '마이크를 다시 준비했습니다. 한 번 더 눌러 주세요.'; endListen(s); }
};
ACT.trclear = () => { stopListen(false); trBusy++; trIn.value = ''; lastOut = ''; $('#tr-out').innerHTML = ''; drawDir(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) stopListen(false); });
ACT.photo = () => { stopListen(false); $('#photo').click(); };
const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('time')), ms))]);
let ocr = null;
async function getOcr() {
  if (ocr) return ocr; await loadScript('ocr/tesseract.min.js'); const base = new URL('ocr/', location.href.split(/[?#]/)[0]).href;
  ocr = await Tesseract.createWorker('chi_sim', 1, { workerPath: base + 'worker.min.js', corePath: base + 'tesseract-core-simd-lstm.wasm.js', langPath: base.replace(/\/$/, ''), gzip: true, workerBlobURL: false, errorHandler: () => {} });
  return ocr;
}
$('#photo').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return; if (dir !== 'zh') { dir = 'zh'; db.set('dir', dir); lastOut = ''; } trIn.value = ''; drawDir(); const out = $('#tr-out'), my = ++trBusy, url = URL.createObjectURL(f);
  out.innerHTML = '<p class="sub">사진에서 중국어를 읽는 중입니다. 처음 한 번은 인식 파일(약 6MB)을 받느라 오래 걸릴 수 있습니다.</p>';
  try {
    const im = new Image(); im.src = url; await im.decode(); const L0 = Math.max(im.naturalWidth, im.naturalHeight), k = L0 > 1800 ? 1800 / L0 : L0 < 900 ? Math.min(2.5, 1400 / L0) : 1;
    const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
    const w = await within(getOcr(), 120000), { data } = await within(w.recognize(c), 60000); if (my !== trBusy) return;
    const t = data.text.replace(/([\u3400-\u9fff，。！？、（）：])[ \t]+(?=[\u3400-\u9fff，。！？、（）：])/g, '$1').split('\n').map(s => s.trim()).filter(s => /[\u3400-\u9fff]/.test(s)).join('\n').slice(0, 1200);
    if (!t) { out.innerHTML = '<p class="note">글자를 찾지 못했습니다. 글자가 크고 바르게 나오도록 가까이에서 다시 찍어 주세요.</p>'; return; }
    trIn.value = t; await ACT.translate(); if (my + 1 === trBusy) out.insertAdjacentHTML('beforeend', '<p class="sub" style="margin-top:8px">사진 인식은 비슷한 글자를 틀리게 읽을 수 있습니다. 위 입력창의 글자를 고친 뒤 다시 번역할 수 있습니다.</p>');
  } catch { if (my === trBusy) out.innerHTML = '<p class="note">사진을 읽지 못했습니다. 인터넷 연결을 확인하고 다시 시도하거나, 아이폰 사진 앱에서 글자를 길게 눌러 복사한 뒤 붙여넣어 주세요.</p>'; }
  finally { URL.revokeObjectURL(url); }
};

/* ───────── 8. 도구 ───────── */
sec('tools').innerHTML = `<div class="head"><h2>여행 도구</h2></div><div class="tools"><button data-act="checks">${ic('list')}체크리스트</button><button data-act="delivery">${ic('bike')}호텔 배달 가이드</button><button data-act="driver" data-p="hotel">${ic('car')}호텔 주소 보여주기</button><button data-act="apps">${ic('grid')}중국 앱 열기</button><button data-act="layout">${ic('swap')}화면 배치 바꾸기</button><button data-act="install">${ic('install')}앱 설치 방법</button></div>`;
ACT.checks = () => { const c = db.get('checks', {}); openSheet('체크리스트', CHECKS.map((g, i) => `<div><h3>${g.g}</h3>${g.rows.map((r, j) => `<label class="chk"><input type="checkbox" data-check="${i}-${j}" ${c[i + '-' + j] ? 'checked' : ''}><span>${r}</span></label>`).join('')}</div>`).join('') + '<p class="sub">영업 확인은 고덕지도나 대중점평에서 중국어 이름으로 검색해 "元旦营业时间" 공지를 보시면 됩니다.</p>'); };
ACT.delivery = () => openSheet('호텔 배달 가이드', `<ol class="steps"><li>메이퇀(美团) 또는 타오바오 번개배송(淘宝闪购)을 엽니다.</li><li>주소를 호텔로 바꿉니다. 이동 중에는 현재 위치로 잡히니 꼭 확인하세요.</li><li>가게가 목록에 보이면 배달할 수 있습니다.</li></ol>
<div class="btns"><button class="btn" data-act="copy" data-t="上海市黄浦区汉口路558号 上海古象杉丽酒店">${ic('copy')}호텔 주소</button><button class="btn" data-act="copymemo">${ic('copy')}요청 메모</button><button class="btn" data-act="copy" data-t="不要放香菜。">${ic('copy')}고수 빼기</button></div><p class="note" lang="zh-CN">${HOTEL_MEMO}</p>` +
  '<p class="sub">가게를 누르면 메뉴별 설명과 맛있게 먹는 법이 열립니다.</p>' +
  DELIVERY.map(g => `<div><h3>${g.g}</h3><div class="list" style="margin-top:8px">${g.rows.map(([k, z, d, ms]) => `<details class="shop"><summary><span><b>${k}</b> ${zh(z)}<span class="sub">${ms.map(m => FOOD[m][0]).join(', ')}</span></span>${ic('down')}</summary>
  ${d ? `<p class="sub">${d}</p>` : ''}<button class="btn" data-act="copy" data-t="${z}">${ic('copy')}가게 이름 복사</button>
  ${ms.map(m => { const [n, about, eat] = FOOD[m]; return `<div class="food"><div class="row"><div><b>${n}</b><br><span class="zh" lang="zh-CN">${m}</span></div><button class="x" data-act="copy" data-t="${m}" aria-label="${n} 중국어 이름 복사">${ic('copy')}</button><button class="x" data-act="bigtext" data-t="${m}" data-s="${n}" aria-label="${n} 크게 보기">${ic('grid')}</button></div><p>${about}</p><p class="eat"><b>먹는 법</b> ${eat}</p></div>`; }).join('')}</details>`).join('')}</div></div>`).join('') + '<p class="sub">메뉴 구성은 지점마다 다르고, 일부 중국어 이름은 일반 명칭이라 앱 표기와 조금 다를 수 있습니다. 알레르기가 있으면 주문 전에 재료를 확인하세요.</p>');
ACT.copymemo = () => { const n = (db.get('room', {}).no || '').trim(); copy(n ? HOTEL_MEMO.replace('____', n) : HOTEL_MEMO, n ? '객실 번호를 넣어 복사했습니다' : '복사했습니다. 객실 번호를 채워 주세요'); };
ACT.apps = () => openSheet('중국 앱 열기', `<div class="list">${APPS.map(([k, z, d, u, w]) => `<div class="row"><div><b>${k}</b> ${zh(z)}<div class="sub">${d}</div></div><a class="btn" href="${u}">열기</a>${A(w, 'btn', '웹')}</div>`).join('')}</div><p class="sub">"열기"는 앱이 설치되어 있을 때 동작합니다. 없다면 App Store에서 중국어 이름으로 검색해 설치하세요.</p>`);
ACT.layout = () => { const hide = db.get('hidden', []); openSheet('화면 배치 바꾸기', `<p class="sub">왼쪽 손잡이를 끌거나 화살표로 순서를 바꾸세요. 체크를 풀면 화면에서 숨깁니다.</p><div class="list" id="sorter">${layout().map(k => `<div class="sort" data-k="${k}"><span class="grip">${ic('grip')}</span><b>${SECTIONS[k]}</b><button class="x" data-act="mv" data-d="-1" aria-label="${SECTIONS[k]} 위로">${ic('up')}</button><button class="x" data-act="mv" data-d="1" aria-label="${SECTIONS[k]} 아래로">${ic('down')}</button><label class="chk"><input type="checkbox" data-show="${k}" aria-label="${SECTIONS[k]} 보이기" ${hide.includes(k) ? '' : 'checked'}></label></div>`).join('')}</div><button class="btn wide" data-act="layreset">처음 배치로 되돌리기</button>`); };
const saveOrder = () => { db.set('order', [...document.querySelectorAll('#sorter .sort')].map(e => e.dataset.k)); applyLayout(); };
ACT.mv = b => { const r = b.closest('.sort'), up = b.dataset.d === '-1', o = up ? r.previousElementSibling : r.nextElementSibling; if (!o) return; up ? o.before(r) : o.after(r); b.focus(); saveOrder(); };
ACT.layreset = () => { db.del('order'); db.del('hidden'); applyLayout(); ACT.layout(); };
document.addEventListener('pointerdown', e => {
  const g = e.target.closest('.grip'); if (!g) return; e.preventDefault();
  const r = g.closest('.sort'), rows = [...r.parentElement.children], i = rows.indexOf(r), h = r.offsetHeight, y0 = e.clientY; let to = i;
  r.classList.add('drag'); try { g.setPointerCapture(e.pointerId); } catch { /* 이미 끝난 터치 */ }
  const mv = ev => {
    const dy = ev.clientY - y0; to = Math.max(0, Math.min(rows.length - 1, i + Math.round(dy / h)));
    rows.forEach((x, k) => { x.style.transform = x === r ? `translateY(${dy}px)` : k > i && k <= to ? `translateY(${-h}px)` : k < i && k >= to ? `translateY(${h}px)` : ''; });
  };
  const up = ev => {
    g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up);
    rows.forEach(x => { x.style.transform = ''; }); r.classList.remove('drag');
    if (ev.type === 'pointerup' && to !== i) { to > i ? rows[to].after(r) : rows[to].before(r); saveOrder(); }
  };
  g.addEventListener('pointermove', mv); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
});

/* ───────── 설치·테마·이벤트 ───────── */
let bip = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); bip = e; });
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
ACT.install = async () => {
  if (standalone()) return openSheet('앱 설치', '<p>이미 설치된 앱으로 보고 계십니다. 인터넷이 끊겨도 일정과 회화 표현을 볼 수 있습니다.</p>');
  if (bip) { const p = bip; bip = null; p.prompt(); return; }
  openSheet('앱 설치 방법', `<h3>아이폰 (Safari)</h3><ol class="steps"><li>이 페이지를 Safari에서 엽니다. 카카오톡 안에서 열렸다면 "Safari로 열기"를 먼저 누르세요.</li><li>공유 버튼 ${ic('send')}을 누릅니다. 보이지 않으면 ··· 메뉴 안에 있습니다.</li><li>"홈 화면에 추가"를 누릅니다.</li><li>"웹 앱으로 열기"가 보이면 켜 둔 채 "추가"를 누릅니다.</li></ol><h3>안드로이드 (Chrome)</h3><ol class="steps"><li>오른쪽 위 ⋮ 메뉴를 누릅니다.</li><li>"홈 화면에 추가" 또는 "앱 설치"를 누릅니다.</li></ol><p class="note">출국 전에 설치하고 인터넷이 될 때 한 번 열어 두세요. 입력한 내용은 Safari와 설치된 앱에 따로 저장되니 설치한 뒤 입력하는 편이 좋습니다.</p>`);
};
ACT.theme = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; db.set('theme', t); toast(t === 'dark' ? '어두운 테마' : '밝은 테마'); };
ACT.top = () => scrollTo({ top: 0 });
ACT.wxcity = () => { wxMode = 'city'; db.set('wxMode', wxMode); loadWx(); };
ACT.wxme = () => { wxMode = 'me'; db.set('wxMode', wxMode); loadWx(); };
ACT.wxretry = () => loadWx(true);
document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]'); if (g) return go(g.dataset.go);
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return; const r = ACT[b.dataset.act]?.(b); if (b.tagName === 'A' && r !== true) e.preventDefault();
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.room) db.set('room', { ...db.get('room', {}), [t.dataset.room]: t.value });
  else if (t.dataset.phone) { const v = t.value.replace(/[^\d+]/g, ''); v ? phones[t.dataset.phone] = v : delete phones[t.dataset.phone]; db.set('phones', phones); drawPlan(); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'mv-a') { mvA = t.value; drawOpts(); } else if (t.id === 'mv-b') { mvB = t.value; drawOpts(); }
  else if (t.id === 'bud' || t.id === 'budcur') { db.set('budget', { amt: num($('#bud').value), cur: $('#budcur').value }); drawMoney(); }
  else if (t.id === 'me-name') db.set('me', t.value.trim());
  else if (t.dataset.check) { const c = db.get('checks', {}); t.checked ? c[t.dataset.check] = 1 : delete c[t.dataset.check]; db.set('checks', c); }
  else if (t.dataset.show) { const h = new Set(db.get('hidden', [])); t.checked ? h.delete(t.dataset.show) : h.add(t.dataset.show); db.set('hidden', [...h]); applyLayout(); }
});
let tick = 0;
function markDock() { const y = innerHeight * .4; let on = ''; document.querySelectorAll('.dock button').forEach(b => { if (!b.hidden) { const r = sec(b.dataset.go).getBoundingClientRect(); if (r.top <= y && r.bottom > y) on = b.dataset.go; } }); document.querySelectorAll('.dock button').forEach(b => b.dataset.go === on ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')); }
addEventListener('scroll', () => { if (!tick) tick = requestAnimationFrame(() => { tick = 0; markDock(); }); }, { passive: true });

/* ───────── 시작 ───────── */
initMove(); drawPlan();
if (window.L) { dayMap = makeMap($('#daymap')); dayLayer = L.layerGroup().addTo(dayMap); shareMap = makeMap($('#sharemap')); shareLayer = L.layerGroup().addTo(shareMap); shareMap.setView([PLACES.hotel.lat, PLACES.hotel.lng], 14); }
drawMove(); fxInfo(); fxSync('c'); drawMoney(); drawPeople(true); drawGroup(); drawDir(); drawPh(); applyLayout(); loadWx(); loadRate(); readHash();
if (group) join();
let hot = nextStop().next?.it.id;
setInterval(() => { const h = nextStop(), k = h.next?.it.id; if (k !== hot) { hot = k; drawPlan(); } }, 6e4);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { loadWx(); loadRate(); drawPlan(); drawPeople(); } });
addEventListener('online', () => { loadWx(true); loadRate(); });
if ('serviceWorker' in navigator && window.isSecureContext) {
  const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) toast('새 버전을 받았습니다. 앱을 다시 열면 적용됩니다.'); });
}
