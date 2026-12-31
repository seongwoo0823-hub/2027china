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
const sheet = $('#sheet'), big = $('#big'), pbox = $('#fphoto');
const lock = () => document.documentElement.classList.toggle('locked', !!(sheet.open || big.open || pbox.open));
function openSheet(title, html) {
  $('#sheet-title').textContent = title; $('#sheet-body').innerHTML = html;
  if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; lock();
}
const closeSheet = () => sheet.open && sheet.close();
[sheet, big, pbox].forEach(d => { d.addEventListener('close', lock); d.addEventListener('click', e => { if (e.target === d && d === sheet) d.close(); }); });
function showBig(text, sub = '') { big.classList.toggle('long', text.length > 45); $('#big-zh').textContent = text; $('#big-sub').textContent = sub; if (!big.open) big.showModal(); lock(); }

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
let done = db.get('done', {}), phones = db.get('phones', {}), idel = db.get('idel', {}), xdel = db.get('xdel', {}), mates = db.get('mates', { l: [], u: 0 });
if (!Array.isArray(mates?.l)) mates = { l: [], u: 0 };
const touch = it => { it.u = Date.now(); return it; };
/* 이전 버전에서 고친 일정에 수정 시각과 예약 고정 정보를 채워 넣습니다. */
if (db.get('sv', 0) < 3) {
  if (db.get('itin', null)) {
    const base = {}, have = new Set(), key = x => JSON.stringify([x.p, x.title || '', x.min, x.end, x.note || '', x.cost]);
    DAYS.forEach((d, i) => d.items.forEach(x => { base[x.id] = { x, i }; }));
    itin.forEach((d, i) => d.items.forEach(x => { have.add(x.id); const b = base[x.id]; if (b?.x.fix && x.fix === undefined) x.fix = b.x.fix; if (b?.x.go !== undefined && x.go === undefined && x.min === b.x.min) x.go = b.x.go; if (!x.u && (!b || b.i !== i || key(b.x) !== key(x))) x.u = 1; }));
    Object.keys(base).forEach(id => { if (!have.has(id) && id !== 'c4b') idel[id] ||= 1; }); db.set('itin', itin); db.set('idel', idel);
  }
  db.set('sv', 3);
}
/* data.js에 새로 넣거나 바꾼 일정을 저장된 일정에도 반영합니다. 직접 고치거나 지운 일정(u, idel)은 건드리지 않습니다. */
function adopt() {
  if (!db.get('itin', null)) return; const have = new Map(); itin.forEach(d => d.items.forEach((x, i) => have.set(x.id, [d, i])));
  DAYS.forEach((d, i) => d.items.forEach(x => { const h = have.get(x.id); if (!h) { if (!idel[x.id]) itin[i].items.push(clone(x)); } else if (!h[0].items[h[1]].u && h[0] === itin[i]) h[0].items[h[1]] = clone(x); }));
  itin.forEach(d => d.items.sort((a, b) => a.min - b.min)); db.set('itin', itin);
}
adopt();
const saveItin = () => { itin.forEach(d => d.items.sort((a, b) => a.min - b.min)); db.set('itin', itin); };
const placeOf = it => PLACES[it.p] || { ko: it.title || '일정', zh: it.zh || '', icon: 'pin', custom: true };
const nameOf = it => it.title || placeOf(it).ko;
const telOf = id => phones[id] || PLACES[id]?.tel || '';
const epoch = (day, min) => Date.parse(day.date + 'T00:00:00Z') - TRIP.tz * 36e5 + min * 6e4;
const shNow = () => new Date(Date.now() + TRIP.tz * 36e5);
const shMin = () => shNow().getUTCHours() * 60 + shNow().getUTCMinutes();
function nextStop() {
  const now = Date.now(), all = itin.flatMap(d => d.items.map(it => ({ d, it, s: epoch(d, it.min), e: epoch(d, Math.max(it.end, it.min + 10)) })));
  const cur = [...all].reverse().find(x => x.s <= now && now < x.e && !done[x.it.id]), next = all.find(x => x.s > now && !done[x.it.id]);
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
    const g = /(\d+)(?:~(\d+))?분/.exec(it.move), hr = /(\d+)시간/.exec(it.move); /* 일정표에 적힌 시간이 있으면 긴 쪽을 씁니다. */
    const min = g || hr ? (hr ? +hr[1] * 60 : 0) + (g ? +(g[2] || g[1]) : 0) : tx ? taxi(a, b, prev.end).min : walk(a, b).min;
    return { a, b, text: it.move, mode: tx ? 'taxi' : 'walk', cost: tx ? taxi(a, b, prev.end).cost : 0, min };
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
const SECTIONS = { now: '지금 할 일', weather: '날씨', info: '여행 정보', plan: '일정', move: '이동', share: '위치 공유', money: '예산·환율', trans: '번역·중국어 인식', tools: '여행 도구' };
const layout = () => { const o = db.get('order', []).filter(k => SECTIONS[k]); return [...new Set([...(o.includes('now') ? [] : ['now']), ...o, ...Object.keys(SECTIONS)])]; };
const main = $('#main');
main.innerHTML = Object.keys(SECTIONS).map(k => `<section id="sec-${k}" class="${k === 'info' ? '' : 'card'}" aria-label="${SECTIONS[k]}"></section>`).join('') +
  `<footer class="foot">날씨 <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> · <a href="https://www.met.no/" target="_blank" rel="noopener">MET Norway</a> / 환율 <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener">Rates By Exchange Rate API</a> / 번역 <a href="https://mymemory.translated.net/" target="_blank" rel="noopener">MyMemory</a><br>영업시간·전화번호는 2026-12-30 웹 자료 기준이며 방문 전 확인이 필요합니다.</footer>`;
const sec = k => $('#sec-' + k);
/* 아래 메뉴를 누르면 그 화면만 보입니다. 일정 화면에는 지금 할 일·날씨·정보·일정이 함께 있습니다. */
const HOME = ['now', 'weather', 'info', 'plan'], tabOf = k => k === 'home' || HOME.includes(k) ? 'home' : k;
const hiddenSet = () => new Set(db.get('hidden', []).filter(k => SECTIONS[k] && k !== 'tools'));
let tab = 'home'; const scrolls = {}, stale = { move: true, share: true };
const jump = y => scrollTo({ top: y, behavior: 'instant' });
const tabUsable = (t, hide) => t === 'home' ? HOME.some(k => !hide.has(k)) : !hide.has(t);
function showTab(t, top) {
  const hide = hiddenSet(); if (!tabUsable(t, hide)) t = [...new Set(layout().map(tabOf))].find(x => tabUsable(x, hide));
  const change = t !== tab; if (change) scrolls[tab] = scrollY; tab = t;
  Object.keys(SECTIONS).forEach(k => { sec(k).hidden = hide.has(k) || tabOf(k) !== t; });
  document.querySelectorAll('.dock button').forEach(b => { b.hidden = !tabUsable(b.dataset.go, hide); b.dataset.go === t ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); });
  if (change || top) jump(top ? 0 : scrolls[t] || 0);
  if (t === 'move' || t === 'share') requestAnimationFrame(() => { if (tab !== t) return; maps.forEach(m => m.invalidateSize()); if (stale[t]) { stale[t] = false; t === 'move' ? drawMove() : drawPeople(true); } });
}
function applyLayout() {
  const foot = $('.foot'), dock = $('.dock'), o = layout();
  o.forEach(k => main.insertBefore(sec(k), foot));
  [...new Set(o.map(tabOf))].forEach(t => { const b = dock.querySelector(`[data-go=${t}]`); if (b) dock.append(b); });
  showTab(tab);
}
function go(k) { /* 다른 곳에서 특정 화면을 열 때 */
  closeSheet(); const t = tabOf(k); showTab(t, true); if (t === 'home' && k !== 'home' && !sec(k).hidden) sec(k).scrollIntoView({ behavior: 'instant' });
}
const shown = id => !!document.getElementById(id)?.offsetWidth;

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
  <div class="wx-hours num" ${db.get('wxh', false) ? '' : 'hidden'}>${w.hours.map(h => `<div><span class="sub">${h.h}시</span>${ic(WMO(h.c)[1] === 'sun' && (h.h < 7 || h.h > 17) ? 'moon' : WMO(h.c)[1])}<b>${Math.round(h.t)}°</b>${h.p != null ? `<span class="sub">${h.p}%</span>` : ''}</div>`).join('')}</div>
  <div class="wx-days num">${w.days.map(d => `<div class="${trip.has(d.d) ? 'trip' : ''}"><b>${+d.d.slice(5, 7)}/${+d.d.slice(8)}</b>${ic(WMO(d.c)[1])}<span>${Math.round(d.hi)}°</span><span class="sub">${Math.round(d.lo)}°</span></div>`).join('')}</div>
  <p class="wx-tip">${tip}${w.days.some(d => trip.has(d.d) && [61, 63, 65, 80, 81, 82].includes(d.c)) ? ' 여행 중 비 예보가 있어 우산도 챙기세요.' : ''}</p><button class="more" data-act="wxh" aria-expanded="${!!db.get('wxh', false)}">${db.get('wxh', false) ? '시간별 날씨 접기' : '시간별 날씨 보기'}${ic(db.get('wxh', false) ? 'up' : 'down')}</button>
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

/* ───────── 음식 사진 ───────── */
const FOODC = 'sh-food', foodURL = k => new URL(`food/${k}.jpg`, baseURL()).href;
const pic = (z, k, cls = '') => DISH[z] ? `<button type="button" class="pic ${cls}" data-act="fphoto" data-z="${esc(z)}" data-k="${esc(k)}" aria-label="${esc(k)} 사진 크게 보기"><img src="food/${DISH[z][0]}.jpg" alt="" width="480" height="360" ${cls ? '' : 'loading="lazy"'}>${DISH[z][1] && !cls ? '<em>비슷한 음식</em>' : ''}</button>` : '';
const menuGrid = l => `<div class="menu pics">${l.map(m => `<div>${pic(m[1], m[0])}<b>${esc(m[0])}</b><br>${zh(m[1])}</div>`).join('')}</div>`;
document.addEventListener('error', e => { if (e.target.matches?.('.pic img')) e.target.closest('.pic').classList.add('off'); else if (e.target.id === 'ph-img') pbox.classList.add('off'); }, true);
let gal = [], gi = 0;
function drawPhoto() {
  const [z, k] = gal[gi], [f, sim] = DISH[z], [by, lic, file] = PHOTOS[f], pk = Object.values(PLACES).flatMap(p => p.picks || []).find(m => m.zh === z), about = pk ? [pk.about, pk.eat] : FOOD[z] ? FOOD[z].slice(1) : null;
  pbox.classList.remove('off'); pbox.scrollTop = 0; $('#ph-img').src = `food/${f}.jpg`; $('#ph-img').alt = sim ? `${sim} 사진` : `${k} 사진`;
  $('#ph-body').innerHTML = `${sim ? `<p class="note"><b>비슷한 음식 사진입니다.</b> 사진 속 음식: ${esc(sim)}</p>` : ''}
  <div class="row"><div><h2>${esc(k)}</h2><div class="zhname" lang="zh-CN">${esc(z)}</div></div><button class="x" data-act="speak" data-t="${esc(z)}" aria-label="중국어로 듣기">${ic('sound')}</button><button class="x" data-act="copy" data-t="${esc(z)}" aria-label="중국어 이름 복사">${ic('copy')}</button></div>
  ${about ? `<p>${about[0]}</p><p class="eat"><b>먹는 법</b> ${about[1]}</p>` : ''}
  ${gal.length > 1 ? `<div class="pnav"><button class="btn" data-act="phmove" data-d="-1">${ic('up')}이전</button><span class="num" aria-live="polite">${gi + 1} / ${gal.length}</span><button class="btn" data-act="phmove" data-d="1">다음${ic('down')}</button></div>` : ''}
  ${A('https://image.baidu.com/search/index?tn=baiduimage&word=' + encodeURIComponent(`${z} ${SHOPS.find(x => x.menu.some(m => m[1] === z))?.zh.replace(/[(·].*/, '') || ''}`.trim()), 'btn wide', ic('camera') + '중국 사이트에서 실제 사진 더 보기')}
  <p class="sub">예시 사진이라 가게에서 나오는 모양과 다를 수 있습니다. 사진: ${esc(by)}, ${lic}, ${A('https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(file.replace(/ /g, '_')), '', '위키미디어 공용')} (자르고 줄였습니다)</p>`;
}
ACT.fphoto = b => {
  const all = [...(b.closest('details, #sheet-body') || b.parentElement).querySelectorAll('.pic')].filter(x => x.offsetWidth || x === b), seen = new Set();
  gal = all.map(x => [x.dataset.z, x.dataset.k]).filter(([z]) => !seen.has(z) && seen.add(z)); gi = Math.max(0, gal.findIndex(x => x[0] === b.dataset.z));
  drawPhoto(); if (!pbox.open) pbox.showModal(); lock();
};
ACT.phmove = b => { gi = (gi + +b.dataset.d + gal.length) % gal.length; const d = b.dataset.d; drawPhoto(); pbox.querySelector(`[data-act=phmove][data-d="${d}"]`)?.focus({ preventScroll: true }); };
ACT.closephoto = () => pbox.close();
{ let sx = null, sy = 0; const im = $('#ph-img'); im.addEventListener('touchstart', e => { sx = e.touches.length === 1 ? e.touches[0].clientX : null; sy = e.touches[0].clientY; }, { passive: true });
  im.addEventListener('touchend', e => { if (sx === null || gal.length < 2) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null; if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) { gi = (gi + (dx < 0 ? 1 : -1) + gal.length) % gal.length; drawPhoto(); } }, { passive: true }); }
addEventListener('keydown', e => { if (pbox.open && gal.length > 1 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { gi = (gi + (e.key === 'ArrowRight' ? 1 : -1) + gal.length) % gal.length; drawPhoto(); } });
/* 가게별 사진 모아 보기 */
let fs = -1;
const shopOf = id => SHOPS.findIndex(s => s.zh.replace(/\(.*/, '') === PLACES[id].zh.replace(/\(.*/, ''));
ACT.foods = b => { if (b?.dataset.p) fs = shopOf(b.dataset.p); drawFoods(); };
function drawFoods() {
  const l = fs < 0 ? SHOPS : [SHOPS[fs]];
  openSheet('음식 사진', `<label class="f">가게<select id="fd-s"><option value="-1">전체 보기</option>${SHOPS.map((s, i) => `<option value="${i}" ${i === fs ? 'selected' : ''}>${esc(s.ko)} ${esc(s.zh)}</option>`).join('')}</select></label>
  <p class="sub">사진을 누르면 크게 보이고, 옆으로 밀면 다음 음식으로 넘어갑니다.</p>${l.map(s => `<div><h3>${esc(s.ko)} ${zh(s.zh)}</h3>${menuGrid(s.menu)}</div>`).join('')}
  ${fs < 0 ? '' : `<button class="btn main wide" data-act="ordshop" data-i="${fs}">${ic('dish')}수량 골라 주문 카드 만들기</button>`}`);
}
ACT.ordshop = b => { const i = +b.dataset.i; if (i !== ord.s) { ord.s = i; ord.q = {}; ord.x = ''; } drawOrder(); };
async function foodCount() { try { const c = await caches.open(FOODC), k = new Set((await c.keys()).map(r => r.url)); return Object.keys(PHOTOS).filter(x => k.has(foodURL(x))).length; } catch { return 0; } }
let foodBusy = false;
async function saveFoods() { /* 인터넷 없이도 보이도록 한 장씩 미리 받아 둡니다. */
  if (foodBusy || !('caches' in window) || !navigator.onLine || navigator.connection?.saveData) return; foodBusy = true;
  try { const c = await caches.open(FOODC); for (const k of Object.keys(PHOTOS)) { const u = foodURL(k); if (await c.match(u)) continue; const r = await fetch(u); if (!r.ok) break; await c.put(u, r); } } catch { /* 다음에 열 때 이어서 받습니다. */ } foodBusy = false; if ($('#off')) drawOff();
}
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
  const detail = db.get('detail', false), d = itin[dayIdx], t = dayTotals(d), { cur, next } = nextStop(), hot = (cur || next)?.it.id;
  let html = `<div class="head"><h2>일정</h2><div class="hbtns"><button class="btn" data-act="detail" aria-pressed="${detail}">${detail ? '간단히' : '자세히'}</button><button class="btn" data-act="additem">${ic('plus')}추가</button></div></div>
  <div class="days">${itin.map((x, i) => `<button data-act="day" data-i="${i}" aria-pressed="${i === dayIdx}"><b class="num">${x.label}</b> ${x.dow}<span class="vh">요일</span></button>`).join('')}</div>
  <div class="sum num"><div><b>${dur(t.stay)}</b>머무는 시간</div><div><b>약 ${dur(t.mv)}</b>이동 시간</div><div><b>${range(t.lo, t.hi)}</b>5명 예상</div></div>${detail ? '' : '<p class="hint">장소를 누르면 길찾기, 전화, 메뉴가 열립니다.</p>'}<ol class="tl ${detail ? '' : 'brief'}">`;
  d.items.forEach((it, i) => {
    const p = placeOf(it), l = legInfo(d.items[i - 1], it), tel = telOf(it.p), now = it.id === hot, full = detail || now;
    html += `<li>${l ? `<div class="leg ${l.mode === 'walk' ? 'walk' : ''}"><span></span><i></i><button data-act="leg" data-a="${d.items[i - 1].p}" data-b="${it.p}" data-m="${d.items[i - 1].end}">${ic(MODE[l.mode][1])}${esc(l.text)}</button></div>` : ''}
    <div class="stop ${done[it.id] ? 'done' : ''} ${now ? 'now' : ''}" id="it-${esc(it.id)}"><div class="t num">${hm(it.min)}${it.end > it.min ? `<small>~${hm(it.end)}</small>` : ''}${it.min >= 1440 ? '<small>다음 날</small>' : ''}</div><div class="dot"></div><div class="body">
    <div class="line"><button class="open" data-act="item" data-id="${esc(it.id)}"><span class="pic">${ic(p.icon)}</span><span><h3>${esc(nameOf(it))}${now ? `<em>${cur ? '지금' : '다음'}</em>` : ''}${it.fix === 1 ? '<em class="res">예약</em>' : ''}</h3>${p.zh ? zh(p.zh) : ''}</span></button><button class="tick" data-act="done" data-id="${esc(it.id)}" aria-pressed="${!!done[it.id]}" aria-label="${esc(nameOf(it))} 완료">${ic('check')}</button></div>
    ${it.note && (full || !done[it.id]) ? `<p class="memo">${esc(it.note)}</p>` : ''}${full && it.cost && it.cost[1] ? `<p class="memo num">5명 약 ${range(it.cost[0], it.cost[1])}</p>` : ''}
    <div class="quick">${p.custom || !full ? '' : A(links.amap(p), '', ic('map') + '고덕지도') + `<button data-act="rate" data-p="${it.p}">${ic('star')}평점</button>`}${p.picks ? `<button data-act="picks" data-p="${it.p}" data-id="${esc(it.id)}">${ic('cake')}추천 메뉴 ${p.picks.length}</button>` : ''}${!p.custom && p.menu && !p.picks ? `<button data-act="foods" data-p="${it.p}">${ic('dish')}음식 사진 ${p.menu.length}</button>` : ''}${full && tel ? `<a href="tel:${esc(tel)}">${ic('phone')}전화</a>` : ''}</div></div></div></li>`;
  });
  html += '</ol>' + (d.items.length ? '' : '<p class="sub">일정이 없습니다. 추가 버튼으로 넣어 보세요.</p>') + `<div class="acts"><button data-act="shiftnext">${ic('clock')}미루기</button><button data-act="sync">${ic('people')}주고받기</button><button data-act="cal">${ic('calendar')}캘린더</button></div><p class="sub">금액은 추정치이며 선택 일정과 쇼핑은 합계에서 뺐습니다. 시각은 모두 상하이 현지시간(한국보다 1시간 늦음)입니다.</p>${undoBtn()}`;
  sec('plan').innerHTML = html;
}
const findItem = id => { for (const d of itin) { const i = d.items.findIndex(x => x.id === id); if (i >= 0) return { d, i, it: d.items[i] }; } return null; };
ACT.day = b => { dayIdx = +b.dataset.i; drawPlan(); drawMove(); if (tab === 'home' && sec('plan').getBoundingClientRect().top < 0) sec('plan').scrollIntoView({ behavior: 'instant' }); };
ACT.detail = () => { db.set('detail', !db.get('detail', false)); drawPlan(); };
ACT.done = b => { const id = b.dataset.id; done[id] ? delete done[id] : done[id] = 1; db.set('done', done); drawPlan(); drawNow(); };
ACT.shiftnext = () => { const { next } = nextStop(), d = itin[dayIdx], it = next?.d === d ? next.it : d.items.find(x => x.fix !== 2); if (!it) return toast('미룰 일정이 없습니다.'); ACT.shift({ dataset: { id: it.id } }); };
ACT.leg = b => { const a = PLACES[b.dataset.a], c = PLACES[b.dataset.b]; openSheet('이동 방법', `<p><b>${a.ko}</b> ${zh(a.zh)}<br>→ <b>${c.ko}</b> ${zh(c.zh)}</p>` + optsHTML(a, c, +b.dataset.m, { luggage: b.dataset.a === 'pvg' || b.dataset.b === 'pvg' }) + `<div class="btns"><button class="btn" data-act="driver" data-p="${b.dataset.b}">${ic('car')}기사님께 보여주기</button>${A(links.nav(null, c, 'bus'), 'btn', ic('gps') + '현재 위치에서 출발')}</div>`); };
ACT.rate = b => { const p = PLACES[b.dataset.p]; openSheet('중국 평점 확인', `<div><b>${p.ko}</b><div class="zhname" lang="zh-CN">${p.zh}</div></div><p class="sub">대중점평(大众点评)은 중국에서 가장 많이 쓰는 평점 앱입니다. 누르면 검색어 "${esc(kw(p))}"도 함께 복사되니, 검색 결과가 바로 뜨지 않으면 붙여넣으세요.</p><div class="btns"><button class="btn main" data-act="dpapp" data-p="${b.dataset.p}">${ic('star')}대중점평 앱</button><a class="btn" data-act="dpcopy" data-p="${b.dataset.p}" href="${esc(links.dpWeb(p))}" target="_blank" rel="noopener">${ic('star')}대중점평 웹</a>${A(links.find(p), 'btn', ic('map') + '고덕지도 평점')}</div><p class="sub">두 평점 모두 앱을 설치하고 보는 편이 정확합니다. 대중점평 웹은 로그인이 필요합니다.</p>`); };
ACT.picks = b => {
  const id = b.dataset.p, p = PLACES[id]; if (!p?.picks) return;
  openSheet(`${p.ko} 추천 메뉴`, `<div class="zh" lang="zh-CN">${p.zh}</div>${p.picks.map(m => `<div class="food">${pic(m.zh, m.ko)}<div class="row"><div><b>${m.ko}</b><br><span class="zh" lang="zh-CN">${m.zh}</span></div><button class="x" data-act="copy" data-t="${m.zh}" aria-label="${m.ko} 중국어 이름 복사">${ic('copy')}</button><button class="x" data-act="bigtext" data-t="${m.zh}" data-s="${m.ko}" aria-label="${m.ko} 크게 보기">${ic('grid')}</button></div><p class="num"><b>${cny(m.price)}</b> <span class="sub">약 ${won(m.price * rate.v)}</span></p><p>${m.about}</p>${m.tip ? `<p class="sub">${m.tip}</p>` : ''}<p class="eat"><b>먹는 법</b> ${m.eat}</p></div>`).join('')}
  <button class="btn main wide" data-act="order" data-p="${id}">${ic('dish')}수량 골라 주문 카드 만들기</button><button class="btn wide" data-act="item" data-id="${esc(b.dataset.id)}">${ic('pin')}가게 정보 보기</button><p class="sub">SNS 후기 가격이라 지점과 시기에 따라 다를 수 있습니다. 원화는 앱의 환율로 계산했습니다.</p>`);
};
ACT.dpapp = async b => { const p = PLACES[b.dataset.p]; copy(kw(p), '검색어를 복사했습니다'); location.href = links.dpApp(p); };
ACT.dpcopy = b => { copy(kw(PLACES[b.dataset.p]), '검색어를 복사했습니다'); return true; };
ACT.item = b => {
  const f = findItem(b.dataset.id); if (!f) return; const { it, d } = f, p = placeOf(it), id = it.p, tel = telOf(id);
  if (p.custom) return openSheet(nameOf(it), `${it.zh ? `<div class="zhname" lang="zh-CN">${esc(it.zh)}</div>` : ''}<p class="num">${d.label} ${hm(it.min)}~${hm(it.end)}</p>${it.note ? `<p>${esc(it.note)}</p>` : ''}<div class="btns">${it.zh ? A(links.amap({ zh: it.zh }), 'btn', ic('map') + '고덕지도') : ''}<button class="btn" data-act="edititem" data-id="${esc(it.id)}">${ic('edit')}일정 수정</button></div>`);
  openSheet(p.ko, `<div class="row"><div class="zhname" lang="zh-CN">${p.zh}</div><button class="x" data-act="speak" data-t="${esc(p.zh)}" aria-label="중국어로 듣기">${ic('sound')}</button><button class="x" data-act="copy" data-t="${esc(p.zh)}" aria-label="중국어 이름 복사">${ic('copy')}</button></div>
  <div class="big3">${A(links.nav(null, p, 'bus'), 'btn main', ic('route') + '길찾기')}${tel ? telBtn(tel) : `<button class="btn" data-act="rate" data-p="${id}">${ic('star')}평점·번호</button>`}<button class="btn" data-act="driver" data-p="${id}">${ic('car')}기사님께</button></div>
  ${p.note ? `<p class="note">${p.note}</p>` : ''}
  <dl class="kv"><dt>일정</dt><dd class="num">${d.label}(${d.dow}) ${hm(it.min)}${it.end > it.min ? '~' + hm(it.end) : ''}</dd><dt>영업</dt><dd>${p.hours}</dd>${p.price ? `<dt>가격</dt><dd>${p.price}</dd>` : ''}<dt>주소</dt><dd lang="zh-CN">${p.addr}</dd><dt>전화</dt><dd class="num">${tel ? esc(telFmt(tel)) : '확인된 번호가 없습니다. 대중점평(大众点评)에서 확인해 아래에 저장하세요.'}${tel && !phones[id] && p.telNote ? `<div class="sub">${p.telNote}</div>` : ''}</dd></dl>
  ${p.picks ? `<button class="btn main wide" data-act="picks" data-p="${id}" data-id="${esc(it.id)}">${ic('cake')}SNS 추천 메뉴 ${p.picks.length}가지와 가격 보기</button>` : ''}
  ${p.menu ? `<div><h3>메뉴</h3>${menuGrid(p.menu)}</div><div class="btns"><button class="btn main" data-act="order" data-p="${id}">${ic('dish')}주문 카드 만들기</button><button class="btn" data-act="bigtext" data-t="${esc(p.menu.map(m => m[1]).join('\n'))}" data-s="${esc(p.menu.map(m => m[0]).join(', '))}">${ic('grid')}메뉴 크게 보기</button></div>` : ''}
  <div><h3>더 보기</h3><div class="btns" style="margin-top:8px">${A(links.amap(p), 'btn', ic('map') + '고덕지도')}${tel ? `<button class="btn" data-act="rate" data-p="${id}">${ic('star')}중국 평점</button>` : ''}<button class="btn" data-act="navme" data-p="${id}">${ic('gps')}교통편 비교</button></div></div>
  <details class="fold" ${tel ? '' : 'open'}><summary>전화번호 직접 저장</summary><input type="tel" data-phone="${id}" aria-label="전화번호 직접 저장" value="${esc(phones[id] || '')}" placeholder="확인한 번호를 입력하세요"></details>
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
  <label class="chk"><input type="checkbox" name="fix" ${it.fix ? 'checked' : ''}><span>예약 일정 (미루기 할 때 시간 고정)</span></label><label class="f">메모<textarea name="note" maxlength="300">${esc(it.note || '')}</textarea></label><button class="btn main wide">저장</button>${it.id ? `<button type="button" class="btn warn wide" data-act="delitem" data-id="${esc(it.id)}">일정 삭제</button>` : ''}</form>`);
}
ACT.additem = () => { const l = itin[dayIdx].items.at(-1), m = Math.min(1380, l ? l.end : 540); itemForm({ min: m, end: m + 60 }, dayIdx); };
ACT.edititem = b => { const f = findItem(b.dataset.id); if (f) itemForm(f.it, itin.indexOf(f.d)); };
ACT.delitem = b => { const f = findItem(b.dataset.id); if (!f || !confirm(`"${nameOf(f.it)}" 일정을 삭제할까요?`)) return; idel[f.it.id] = Date.now(); db.set('idel', idel); f.d.items.splice(f.i, 1); saveItin(); closeSheet(); redraw(); toast('일정을 삭제했습니다'); };
document.addEventListener('submit', e => {
  e.preventDefault(); const f = e.target, v = Object.fromEntries(new FormData(f));
  if (f.id === 'itemform') {
    if (!v.p && !v.title.trim()) return toast('장소를 고르거나 제목을 입력해 주세요.');
    const t = s => { const [h, m] = s.split(':'); return +h * 60 + +m; };
    let s = t(v.s), en = t(v.e); if (v.late) { s += 1440; en += 1440; } if (en < s) en += 1440;
    const old = f.dataset.id && findItem(f.dataset.id), it = old ? old.it : { id: uid() };
    const lo = num(v.lo), hi = Math.max(lo, num(v.hi));
    if (Number.isFinite(it.go)) it.go = Math.max(0, it.go + s - it.min);
    Object.assign(it, { p: v.p, title: v.title.trim(), zh: v.zh.trim(), min: s, end: en, cost: [lo, hi], note: v.note.trim(), fix: v.fix ? it.fix || 1 : 0 }); touch(it);
    if (old) old.d.items.splice(old.i, 1);
    dayIdx = +v.day; itin[dayIdx].items.push(it); saveItin(); closeSheet(); redraw(); toast('일정을 저장했습니다');
  } else FORMS[f.id]?.(f, v);
});
const redraw = () => { drawPlan(); drawMove(); drawPayers(); drawMoney(); drawNow(); };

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
sec('move').innerHTML = `<div class="head"><h2>이동</h2><button class="btn" data-act="gps">${ic('gps')}내 위치에서</button></div><div class="stack"><div class="stack"><div class="ab"><div class="stack"><label class="f">출발<select id="mv-a"></select></label><label class="f">도착<select id="mv-b"></select></label></div><button class="x" data-act="mvswap" aria-label="출발과 도착 바꾸기">${ic('updown')}</button></div><div id="mv-opts"></div></div><h3 id="mv-title" class="part"></h3><div class="seg" id="mv-days" role="group" aria-label="날짜"></div>${mapBox('daymap')}<div id="mv-rec"></div></div>`;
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
ACT.mvswap = () => { if (mvA === 'me') return toast('내 위치는 출발지로만 쓸 수 있습니다.'); [mvA, mvB] = [mvB, mvA]; drawOpts(); };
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
  $('#mv-title').textContent = `${d.label} 동선 지도`; $('#mv-days').innerHTML = itin.map((x, i) => `<button data-act="day" data-i="${i}" aria-pressed="${i === dayIdx}">${x.label} ${x.dow}</button>`).join('');
  drawOpts();
  if (dayMap) {
    dayLayer.clearLayers(); const ll = pts.map(x => [PLACES[x.p].lat, PLACES[x.p].lng]);
    if (ll.length > 1) L.polyline(ll, { color: '#0f6b63', weight: 4, opacity: .75, dashArray: '2 8' }).addTo(dayLayer);
    const by = {}; pts.forEach((x, i) => (by[x.p] ||= []).push(i + 1));
    Object.entries(by).forEach(([k, n]) => { const p = PLACES[k], w = n.length > 1 ? 22 + n.join(',').length * 6 : 26; L.marker([p.lat, p.lng], { title: p.ko, icon: L.divIcon({ className: 'pinno', html: n.join(','), iconSize: [w, 26] }) }).bindPopup(`<b>${p.ko}</b><br>${zh(p.zh)}<br>${A(links.amap(p), '', '고덕지도에서 열기')}`).addTo(dayLayer); });
    if (!shown('daymap')) stale.move = true; else if (ll.length) dayMap.fitBounds(ll, { padding: [34, 34], maxZoom: 15, animate: false });
  }
  const s = suggest(d), km = pts.slice(1).reduce((t, x, i) => t + roadKm(PLACES[pts[i].p], PLACES[x.p]), 0), changed = db.get('itin', null);
  $('#mv-rec').innerHTML = `<div class="stack"><h3>동선 추천</h3><p class="sub">식사·예약 시간은 그대로 두고 자유 일정의 순서만 비교합니다. 이날 총 이동 거리는 약 ${km.toFixed(1)}km입니다.</p>${s ? `<div class="opt best" style="grid-template-columns:36px minmax(0,1fr)">${ic('route')}<div><b>약 ${(s.saved / 1000).toFixed(1)}km 줄일 수 있습니다</b><p class="sub">${s.items.filter(x => x.flex).map(x => `${hm(x.min)} ${esc(nameOf(x))} ${zh(placeOf(x).zh)}`).join('<br>')}</p>${s.tight > 0 ? `<p class="sub">다음 일정까지 ${Math.ceil(s.tight)}분 부족하니 머무는 시간을 줄여야 합니다.</p>` : ''}</div></div><button class="btn main wide" data-act="applyrec">추천 순서로 바꾸기</button>` : `<div class="opt best" style="grid-template-columns:36px minmax(0,1fr)">${ic('check')}<div><b>지금 순서가 가장 짧습니다</b><p class="sub">순서를 바꿀 필요가 없습니다.</p></div></div>`}${changed ? '<button class="btn wide" data-act="resetitin">원래 일정으로 되돌리기</button>' : ''}</div>`;
}
ACT.applyrec = () => { const s = suggest(itin[dayIdx]); if (!s) return; snap('추천 순서로 바꾸기'); s.items.forEach(x => { if (x.flex) touch(x); }); itin[dayIdx].items = s.items; saveItin(); redraw(); toast('추천 순서로 바꿨습니다'); };
ACT.resetitin = () => { if (!confirm('추가하거나 수정한 일정이 모두 사라지고 원래 일정표로 돌아갑니다. 되돌릴까요?')) return; snap('원래 일정으로 되돌리기'); db.del('itin'); idel = {}; db.del('idel'); itin = clone(DAYS); redraw(); toast('원래 일정으로 되돌렸습니다'); };

/* ───────── 5. 예산·환율 ───────── */
let rate = db.get('rate', { v: 200.04, at: Date.UTC(2026, 11, 30), auto: true }), exp = db.get('exp', []);
if (!(rate?.v > 0)) rate = { v: 200.04, at: Date.UTC(2026, 11, 30), auto: true };
if (!Array.isArray(exp)) exp = [];
const CATS = ['식비', '교통', '쇼핑', '입장료', '숙박', '기타'];
const toC = e => e.cur === 'KRW' ? e.amt / rate.v : e.amt;
sec('money').innerHTML = `<div class="head"><h2>예산</h2><button class="btn" data-act="settle">${ic('people')}정산하기</button></div><div class="stack">
<div id="money-sum"></div><button class="btn main wide tall" data-act="addexp">${ic('plus')}지출 추가</button><div id="money-list"></div>
<h3 class="part">환율 계산</h3><div class="fx"><label class="f">위안 (元)<input id="fx-c" type="number" inputmode="decimal" min="0" value="100"></label><button data-act="fxswap" aria-label="두 금액 바꾸기">${ic('swap')}</button><label class="f">원 (₩)<input id="fx-k" type="number" inputmode="decimal" min="0"></label></div>
<div class="wrap fxq">${[10, 50, 100, 300, 500].map(n => `<button data-act="fxq" data-n="${n}">${n}元</button>`).join('')}</div>
<div class="row"><p class="sub num" id="fx-info"></p><button class="btn" data-act="rate-edit">환율 수정</button></div></div>`;
const fxc = $('#fx-c'), fxk = $('#fx-k');
const fxInfo = () => { $('#fx-info').textContent = `1元 = ${rate.v.toFixed(2)}원 (${rate.auto ? new Date(rate.at).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' }) + ' 기준' : '직접 입력'})`; };
const fxSync = from => { if (from === 'k') fxc.value = fxk.value === '' ? '' : (num(fxk.value) / rate.v).toFixed(2); else fxk.value = fxc.value === '' ? '' : Math.round(num(fxc.value) * rate.v); };
let fxLast = 'c'; fxc.oninput = () => fxSync(fxLast = 'c'); fxk.oninput = () => fxSync(fxLast = 'k');
ACT.fxq = b => { fxc.value = b.dataset.n; fxSync(fxLast = 'c'); };
ACT.fxswap = () => { if (fxLast === 'c') { fxk.value = fxc.value; fxSync(fxLast = 'k'); } else { fxc.value = fxk.value; fxSync(fxLast = 'c'); } };
ACT['rate-edit'] = () => openSheet('환율 수정', `<p class="sub">환전소나 카드사 환율에 맞춰 직접 입력할 수 있습니다.</p><label class="f">1元 = 원<input type="number" id="rv" inputmode="decimal" step="any" min="1" value="${rate.v}"></label><div class="btns"><button class="btn main" data-act="rate-save">저장</button><button class="btn" data-act="rate-auto">오늘 환율 받기</button></div>`);
ACT['rate-save'] = () => { const v = num($('#rv').value); if (v < 1) return toast('1보다 큰 값을 입력해 주세요.'); setRate({ v, at: Date.now(), auto: false }); closeSheet(); toast('환율을 저장했습니다'); };
ACT['rate-auto'] = async () => { if (await loadRate(true)) { closeSheet(); toast('오늘 환율로 바꿨습니다'); } else toast('환율을 받지 못했습니다. 인터넷 연결을 확인해 주세요.'); };
function setRate(r) { rate = r; db.set('rate', r); fxInfo(); fxSync(fxLast); drawMoney(); }
async function loadRate(force) {
  if (!force && (!rate.auto || (rate.got && Date.now() - rate.got < 6 * 36e5))) return true;
  try { const j = await getJSON('https://open.er-api.com/v6/latest/CNY'), v = j?.rates?.KRW; if (!(v > 0)) throw 0; setRate({ v, at: j.time_last_update_unix * 1000, got: Date.now(), auto: true }); return true; } catch { return false; }
}
let expAll = false, draft = {}, backExp = false;
ACT.expall = () => { expAll = !expAll; drawMoney(); };
ACT.budget = () => { const b = db.get('budget', { amt: 0, cur: 'KRW' }); openSheet('예산 정하기', `<div class="grid2"><label class="f">전체 예산<input id="bud" type="number" inputmode="decimal" min="0" value="${b.amt || ''}" placeholder="0"></label><label class="f">통화<select id="budcur"><option value="KRW">원 (₩)</option><option value="CNY" ${b.cur === 'CNY' ? 'selected' : ''}>위안 (元)</option></select></label></div><button class="btn main wide" data-act="budsave">저장</button>`); };
ACT.budsave = () => { db.set('budget', { amt: num($('#bud').value), cur: $('#budcur').value }); closeSheet(); drawMoney(); toast('예산을 저장했습니다'); };
ACT.addexp = () => { const v = draft; openSheet('지출 추가', `<form id="expform" class="stack"><div class="grid2"><label class="f">금액<input name="amt" class="amt" type="number" inputmode="decimal" min="0" step="any" value="${esc(v.amt || '')}"></label><label class="f">통화<select name="cur"><option value="CNY">위안 (元)</option><option value="KRW" ${v.cur === 'KRW' ? 'selected' : ''}>원 (₩)</option></select></label></div>
  <label class="f">내용<input name="name" type="text" maxlength="40" value="${esc(v.name || '')}" placeholder="예: 점심 딤섬"></label><div class="grid2"><label class="f">분류<select name="cat">${CATS.map(c => `<option ${c === v.cat ? 'selected' : ''}>${c}</option>`).join('')}</select></label><label class="f">낸 사람<span id="payer"></span></label></div><div id="who"></div><button class="btn main wide tall">저장</button></form>`); drawPayers(); };
function drawMoney() {
  const heads = mates.l.length > 1 ? mates.l.length : TRIP.people, b = db.get('budget', { amt: 0, cur: 'KRW' }), tot = toC(b), used = exp.reduce((t, e) => t + toC(e), 0), left = tot - used, pct = tot ? Math.min(100, used / tot * 100) : 0;
  const est = itin.map(dayTotals).reduce((t, d) => [t[0] + d.lo, t[1] + d.hi], [0, 0]);
  const by = {}; exp.forEach(e => { if (e.by) by[e.by] = (by[e.by] || 0) + toC(e); }); const cat = {}; exp.forEach(e => { cat[e.cat] = (cat[e.cat] || 0) + toC(e); });
  $('#money-sum').innerHTML = `<div class="stack">
  <div class="result num"><div class="row"><div><span class="sub">${!tot ? '사용한 금액' : left >= 0 ? '남은 예산' : '초과한 금액'}</span><div class="big-num">${cny(tot ? Math.abs(left) : used)}</div><span class="sub">약 ${won((tot ? Math.abs(left) : used) * rate.v)}</span></div><button class="btn" data-act="budget">${tot ? '예산 수정' : '예산 정하기'}</button></div>${tot ? `<div class="bar ${left < 0 ? 'over' : ''}" role="img" aria-label="예산의 ${Math.round(used / tot * 100)}% 사용"><i style="width:${pct}%"></i></div>` : ''}<div class="row sub"><span>사용 ${cny(used)}</span><span>1인당 ${cny(used / heads)} (${won(used / heads * rate.v)})</span></div>${Object.keys(cat).length ? `<p class="sub">${Object.entries(cat).map(([k, v]) => `${esc(k)} ${cny(v)}`).join(', ')}</p>` : ''}${Object.keys(by).length ? `<p class="sub">낸 사람별: ${Object.entries(by).map(([k, v]) => `${esc(k)} ${cny(v)}`).join(', ')}</p>` : ''}</div>
  <p class="sub num">일정 전체 예상: 5명 ${range(est[0], est[1])}, 1인 약 ${range(Math.round(est[0] / 5 * rate.v / 1000) * 1000, Math.round(est[1] / 5 * rate.v / 1000) * 1000, won)}. 식비·입장료·택시만 계산한 추정치입니다.</p></div>`;
  $('#money-list').innerHTML = exp.length ? `<h3>지출 내역</h3><p class="sub">누르면 고칠 수 있습니다.</p><div class="list" style="margin-top:8px">${exp.slice(0, expAll ? undefined : 5).map(e => `<div class="row"><button class="exp" data-act="editexp" data-id="${esc(e.id)}"><b>${esc(e.name)}</b><span class="sub">${esc(e.cat)}${e.by ? ', ' + esc(e.by) : ''}${e.for ? `, ${e.for.length}명이 나눔` : ''}, ${new Date(e.t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}</span></button><div class="num" style="text-align:right;flex:none"><b>${e.cur === 'KRW' ? won(e.amt) : cny(e.amt)}</b><div class="sub">${e.cur === 'KRW' ? cny(toC(e)) : won(e.amt * rate.v)}</div></div><button class="x" data-act="delexp" data-id="${esc(e.id)}" aria-label="${esc(e.name)} 삭제">${ic('trash')}</button></div>`).join('')}</div>${exp.length > 5 ? `<button class="more" data-act="expall">${expAll ? '최근 5건만 보기' : `전체 ${exp.length}건 보기`}${ic(expAll ? 'up' : 'down')}</button>` : ''}` : '<p class="sub">아직 기록한 지출이 없습니다.</p>';
}
ACT.delexp = b => { const i = exp.findIndex(e => e.id === b.dataset.id); if (i < 0) return; if (!confirm(`"${exp[i].name}" 지출을 삭제할까요?`)) return; xdel[exp[i].id] = Date.now(); db.set('xdel', xdel); exp.splice(i, 1); db.set('exp', exp); closeSheet(); drawMoney(); toast('지출을 삭제했습니다'); };

/* ───────── 6. 위치 공유 ───────── */
const b64 = o => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));
const validLoc = o => o && typeof o.n === 'string' && Number.isFinite(o.la) && Number.isFinite(o.lo) && Math.abs(o.la) <= 90 && Math.abs(o.lo) <= 180 && Number.isFinite(o.t);
const baseURL = () => location.origin + location.pathname.replace(/index\.html$/, '');
let friends = db.get('friends', []).filter(validLoc), meLoc = null, group = db.get('group', null), live = { on: false, clients: [], members: {}, inbox: {}, auto: false, timer: 0 };
const myId = db.get('myid', null) || (() => { const i = uid(); db.set('myid', i); return i; })();
sec('share').innerHTML = `<div class="head"><h2>위치 공유</h2></div><div class="stack"><label class="f">지도에 표시할 내 이름<input type="text" id="me-name" maxlength="12" value="${esc(db.get('me', ''))}" placeholder="예: 민수"></label>
<div class="btns"><button class="btn main" data-act="sendloc">${ic('send')}내 위치 보내기</button><button class="btn" data-act="showme">${ic('gps')}지도에 표시</button></div>${mapBox('sharemap')}<div id="peoplelist"></div><h3 class="part">집합 장소</h3><div id="meet"></div>
<h3 class="part">실시간 그룹 방</h3><div id="group"></div>
<details><summary class="sub" style="min-height:44px;display:flex;align-items:center;cursor:pointer">받은 링크를 붙여넣기 (위치·집합 장소)</summary><div class="stack"><input type="text" id="pasteloc" aria-label="받은 위치 링크" placeholder="메신저로 받은 링크"><button class="btn wide" data-act="pasteloc">지도에 추가</button></div></details></div>`;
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
ACT.grouploc = () => { if (!live.on) { go('share'); $('#group').scrollIntoView({ block: 'center' }); return toast('먼저 그룹 방에 들어가 주세요.'); } publish(); closeSheet(); };
ACT.showme = b => locate(b);
function addFriend(o) { friends = [o, ...friends.filter(f => f.n !== o.n)].slice(0, 20); db.set('friends', friends); drawPeople(true); toast(`${o.n}님의 위치를 지도에 표시했습니다`); }
function readLoc(s) { const m = /#loc=([\w-]+)/.exec(s); if (!m) return false; try { const o = unb64(m[1]); if (!validLoc(o)) return false; addFriend({ n: o.n.slice(0, 12), la: o.la, lo: o.lo, t: o.t }); return true; } catch { return false; } }
ACT.pasteloc = () => { const el = $('#pasteloc'); if (!el.value.trim()) return toast('받은 링크를 붙여넣어 주세요.'); if (readAny(el.value)) el.value = ''; };
const people = () => { const l = [...Object.entries(live.members).map(([id, m]) => ({ ...m, id, live: 1 })), ...friends.map(f => ({ ...f }))].filter(p => p.id !== myId); const s = new Set(); return l.filter(p => !s.has(p.n) && s.add(p.n)); };
function drawPeople(fit) {
  const l = people();
  $('#peoplelist').innerHTML = l.length ? `<div class="list">${l.map(p => { const q = { lat: p.la, lng: p.lo, ko: p.n }; return `<div class="row"><div><b>${esc(p.n)}</b><div class="sub">${ago(p.t)}${p.live ? ', 그룹 방' : ', 링크'}${meLoc ? `, 나와 약 ${(d => d < 1000 ? Math.round(d) + 'm' : (d / 1000).toFixed(1) + 'km')(dist(q, { lat: meLoc.la, lng: meLoc.lo }))}` : ''}</div></div>${A(links.nav(null, q, 'walk'), 'btn', '길찾기')}${p.live ? '' : `<button class="x" data-act="delfriend" data-n="${esc(p.n)}" aria-label="${esc(p.n)} 삭제">${ic('trash')}</button>`}</div>`; }).join('')}</div>` : '<p class="sub">일행이 보낸 위치가 여기에 이름으로 표시됩니다.</p>';
  if (!shareMap) return; shareLayer.clearLayers();
  const pin = (p, me) => L.marker([p.la, p.lo], { icon: L.divIcon({ className: 'pinme' + (me ? ' me' : ''), html: esc(p.n), iconSize: null }), title: p.n }).bindPopup(`<b>${esc(p.n)}</b><br>${ago(p.t)}`).addTo(shareLayer);
  L.marker([PLACES.hotel.lat, PLACES.hotel.lng], { icon: L.divIcon({ className: 'pinno', html: 'H', iconSize: [26, 26] }), title: '호텔' }).bindPopup(`<b>${PLACES.hotel.ko}</b><br>${zh(PLACES.hotel.zh)}`).addTo(shareLayer);
  l.forEach(p => pin(p)); if (meLoc) pin(meLoc, true);
  const mt = meetNow(); if (mt) L.marker([mt.y, mt.x], { icon: L.divIcon({ className: 'pinme meetpin', html: `집합 ${hm(meetMin(mt))}`, iconSize: null }), title: '집합 장소', zIndexOffset: 500 }).bindPopup(`<b>${esc(mt.n)}</b><br>${zh(mt.z)}<br>${esc(mt.m)}`).addTo(shareLayer);
  const ll = [...[...l, ...(meLoc ? [meLoc] : [])].map(p => [p.la, p.lo]), ...(mt ? [[mt.y, mt.x]] : [])];
  if (fit && !shown('sharemap')) stale.share = true; else if (fit && ll.length) ll.length === 1 ? shareMap.setView(ll[0], 15, { animate: false }) : shareMap.fitBounds(ll, { padding: [48, 48], maxZoom: 16, animate: false });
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
    Object.assign(live, { on: true, key, topic, members: {}, inbox: {} });
    live.clients = BROKERS.map(u => {
      const c = mqtt.connect(u, { protocolVersion: 5, clean: true, clientId: 'sh' + uid(), reconnectPeriod: 6000, connectTimeout: 12000 });
      c.on('connect', () => { c.subscribe(topic + '/+', { qos: 1 }); drawGroup(); }); c.on('close', () => live.on && drawGroup()); c.on('error', () => {});
      c.on('message', async (t, buf) => {
        const id = t.split('/').pop(); if (!live.on || live.key !== key) return;
        if (!buf.length) { if (id.startsWith('sync-')) { delete live.inbox[id.slice(5)]; drawNow(); return; } delete live.members[id]; drawPeople(); drawGroup(); return; }
        try {
          const d = new Uint8Array(buf), o = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.slice(0, 12) }, key, d.slice(12))));
          if (!live.on || live.key !== key) return;
          if (o?.k === 'meet') { if (id === 'meet' && okMeet(o) && Date.now() - o.t < 72e5 && o.c > Math.max(meet?.c || 0, db.get('meetSeen', 0))) { db.set('meetSeen', o.c); setMeet(cleanMeet(o), true); if (o.b !== db.get('me', '')) toast(`${meet.b}님이 집합 장소를 정했습니다`); } return; }
          if (o?.k === 'sync') { const from = id.slice(5); if (!id.startsWith('sync-') || !okId(from) || from === myId || o.v !== 1 || !okT(o.t) || Date.now() - o.t > 432e5 || o.t <= Math.max(db.get('seen', {})[from] || 0, live.inbox[from]?.t || 0)) return; o.b = str(o.b, 12) || '일행'; if (!merge(o).sum) return; live.inbox[from] = o; drawNow(); toast(`${o.b}님이 일정·지출을 보냈습니다. 맨 위에서 확인하세요.`); return; }
          if (!validLoc(o) || Date.now() - o.t > 432e5 || (live.members[id]?.t || 0) >= o.t) return;
          const first = !live.members[id]; live.members[id] = { n: o.n.slice(0, 12), la: o.la, lo: o.lo, t: o.t }; drawPeople(first); drawGroup();
        } catch { /* 다른 데이터는 무시 */ }
      });
      return c;
    });
  } catch (e) { live.on = false; drawGroup(e.message === 'load' ? '연결 모듈을 받지 못했습니다. 인터넷 연결을 확인하고 앱을 다시 열어 주세요.' : e.message); }
}
async function sendGroup(name, obj, quiet) {
  const { key, topic } = live, iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj))));
  const msg = new Uint8Array(12 + ct.length); msg.set(iv); msg.set(ct, 12);
  const on = live.on ? live.clients.filter(c => c.connected) : []; if (!on.length) { if (!quiet) toast('아직 연결되지 않았습니다. 잠시 후 다시 눌러 주세요.'); return false; }
  const res = await Promise.all(on.map(c => new Promise(ok => { const t = setTimeout(() => ok(false), 8000); c.publish(`${topic}/${name}`, mqtt.Buffer ? mqtt.Buffer.from(msg) : msg, { qos: 1, retain: true, properties: { messageExpiryInterval: 43200 } }, err => { clearTimeout(t); ok(!err); }); })));
  if (!res.some(Boolean) && !quiet) toast('보내지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.'); return res.some(Boolean);
}
async function publish(quiet) { if (live.on && meLoc && await sendGroup(myId, meLoc, quiet) && !quiet) toast('그룹 방에 내 위치를 올렸습니다'); }
const startGroup = c => { group = c; db.set('group', c); join(); };
ACT.mkgroup = () => { if (myName()) startGroup(newCode()); };
ACT.joingroup = () => { const c = cleanCode($('#code').value); if (c.length !== 12) return toast('방 코드는 12자리입니다.'); if (myName()) startGroup(c); };
ACT.pub = async b => { if (await locate(b)) publish(); };
ACT.autopub = async b => { clearInterval(live.timer); live.auto = !live.auto; if (live.auto) { if (!await locate(b)) live.auto = false; else { publish(); live.timer = setInterval(async () => { if (document.hidden || !live.on) return; try { const p = await getPos(); here = p; meLoc = { n: db.get('me', '나'), la: +p.lat.toFixed(5), lo: +p.lng.toFixed(5), t: Date.now() }; drawPeople(); publish(true); } catch { /* 다음 주기에 다시 시도 */ } }, 6e4); } } drawGroup(); };
ACT.invite = async () => { const text = `상하이 여행 위치 공유 방에 초대합니다.\n방 코드: ${group}\n${baseURL()}#room=${group}`; if (navigator.share) { try { await navigator.share({ title: '위치 공유 방', text }); return; } catch (e) { if (e.name === 'AbortError') return; } } copy(text, '초대 링크를 복사했습니다'); };
ACT.leave = () => {
  if (!confirm('방에서 나가고 올린 위치를 지울까요?')) return;
  clearInterval(live.timer); const cs = live.clients, t = live.topic; live.on = false; live.auto = false; live.members = {}; live.inbox = {}; live.clients = [];
  cs.forEach(c => { if (!c.connected) return c.end(true); c.publish(`${t}/sync-${myId}`, '', { qos: 1, retain: true }); c.publish(`${t}/${myId}`, '', { qos: 1, retain: true }, () => c.end()); }); setTimeout(() => cs.forEach(c => c.end(true)), 5000);
  group = null; db.del('group'); drawGroup(); drawPeople(); drawNow(); toast('방에서 나왔습니다');
};
function readHash() {
  const h = location.hash; if (!h) return;
  const clear = () => history.replaceState(null, '', location.pathname + location.search);
  if (h.startsWith('#loc=')) { clear(); if (readLoc(h)) go('share'); else toast('위치 링크가 올바르지 않습니다.'); }
  else if (/^#(sync|meet)=/.test(h)) { clear(); readAny(h); }
  else if (h.startsWith('#room=')) { const c = cleanCode(h.slice(6)); clear(); go('share'); if (c.length === 12 && c !== group) { if (group) return toast('이미 다른 방에 있습니다. 먼저 방에서 나가 주세요.'); $('#code').value = c; toast('이름을 입력하고 "방 들어가기"를 눌러 주세요.'); } }
}
addEventListener('hashchange', readHash);

/* ───────── 7. 번역·인식 ───────── */
let dir = db.get('dir', 'ko'), lastOut = '', phr = 0, rec = null, trBusy = 0;
sec('trans').innerHTML = `<div class="head"><h2>번역·중국어 인식</h2></div><div class="stack"><div class="seg" role="group" aria-label="번역 방향"><button data-act="dir" data-d="ko">한국어 → 중국어</button><button data-act="dir" data-d="zh">중국어 → 한국어</button></div>
<textarea id="tr-in" maxlength="1200" aria-label="번역할 문장"></textarea><div class="btns" style="grid-template-columns:repeat(3,minmax(0,1fr))"><button class="btn" data-act="listen">${ic('mic')}<span>말하기</span></button><button class="btn" data-act="photo">${ic('camera')}사진</button><button class="btn main" data-act="translate">번역</button></div>
<p class="sub">말하기는 말이 끝나면 자동으로 번역합니다. 끝난 뒤 다시 누르면 새 문장을 듣습니다.</p><div id="tr-out" aria-live="polite"></div><button class="btn wide clr" data-act="trclear">${ic('trash')}입력과 결과 지우기</button><p class="sub" id="tr-more"></p><h3 class="part">자주 쓰는 표현</h3><div class="chips" id="ph-tabs"></div><div class="list" id="ph-list"></div></div>`;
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
const TOOLS = [['식당·택시에서', [['foods', 'camera', '음식 사진', '메뉴를 사진으로 보기'], ['order', 'dish', '주문 카드', '수량 골라 중국어로'], ['driver', 'car', '호텔 주소', '기사님께 보여주기'], ['delivery', 'bike', '배달 가이드', '메뉴 설명·먹는 법'], ['apps', 'grid', '중국 앱 열기', '결제·택시·평점']]], ['일행과 함께', [['sync', 'people', '주고받기', '일정·지출 합치기'], ['settle', 'wallet', '자동 정산', '누가 얼마 보낼지']]], ['준비·설정', [['checks', 'list', '체크리스트', '준비물·예약 확인'], ['offline', 'wifi', '오프라인 점검', '인터넷 없이 쓰기'], ['cal', 'calendar', '캘린더 내보내기', '출발 알림 받기'], ['layout', 'updown', '화면 배치', '순서 바꾸기·숨기기'], ['install', 'install', '앱 설치 방법', '홈 화면에 추가']]]];
sec('tools').innerHTML = `<div class="head"><h2>여행 도구</h2></div>${TOOLS.map(([g, l]) => `<h3 class="part">${g}</h3><div class="tools">${l.map(([a, i, t, d]) => `<button data-act="${a}" ${a === 'driver' ? 'data-p="hotel"' : ''}>${ic(i)}<span>${t}<span class="sub">${d}</span></span></button>`).join('')}</div>`).join('')}`;
ACT.checks = () => { const c = db.get('checks', {}); openSheet('체크리스트', CHECKS.map((g, i) => `<div><h3>${g.g}</h3>${g.rows.map((r, j) => `<label class="chk"><input type="checkbox" data-check="${i}-${j}" ${c[i + '-' + j] ? 'checked' : ''}><span>${r}</span></label>`).join('')}</div>`).join('') + '<p class="sub">영업 확인은 고덕지도나 대중점평에서 중국어 이름으로 검색해 "元旦营业时间" 공지를 보시면 됩니다.</p>'); };
ACT.delivery = () => openSheet('호텔 배달 가이드', `<ol class="steps"><li>메이퇀(美团) 또는 타오바오 번개배송(淘宝闪购)을 엽니다.</li><li>주소를 호텔로 바꿉니다. 이동 중에는 현재 위치로 잡히니 꼭 확인하세요.</li><li>가게가 목록에 보이면 배달할 수 있습니다.</li></ol>
<div class="btns"><button class="btn" data-act="copy" data-t="上海市黄浦区汉口路558号 上海古象杉丽酒店">${ic('copy')}호텔 주소</button><button class="btn" data-act="copymemo">${ic('copy')}요청 메모</button><button class="btn" data-act="copy" data-t="不要放香菜。">${ic('copy')}고수 빼기</button></div><p class="note" lang="zh-CN">${HOTEL_MEMO}</p>` +
  '<p class="sub">가게를 누르면 메뉴별 설명과 맛있게 먹는 법이 열립니다.</p>' +
  DELIVERY.map(g => `<div><h3>${g.g}</h3><div class="list" style="margin-top:8px">${g.rows.map(([k, z, d, ms]) => `<details class="shop"><summary><span><b>${k}</b> ${zh(z)}<span class="sub">${ms.map(m => FOOD[m][0]).join(', ')}</span></span>${ic('down')}</summary>
  ${d ? `<p class="sub">${d}</p>` : ''}<button class="btn" data-act="copy" data-t="${z}">${ic('copy')}가게 이름 복사</button>
  ${ms.map(m => { const [n, about, eat] = FOOD[m]; return `<div class="food">${pic(m, n)}<div class="row"><div><b>${n}</b><br><span class="zh" lang="zh-CN">${m}</span></div><button class="x" data-act="copy" data-t="${m}" aria-label="${n} 중국어 이름 복사">${ic('copy')}</button><button class="x" data-act="bigtext" data-t="${m}" data-s="${n}" aria-label="${n} 크게 보기">${ic('grid')}</button></div><p>${about}</p><p class="eat"><b>먹는 법</b> ${eat}</p></div>`; }).join('')}</details>`).join('')}</div></div>`).join('') + '<p class="sub">메뉴 구성은 지점마다 다르고, 일부 중국어 이름은 일반 명칭이라 앱 표기와 조금 다를 수 있습니다. 알레르기가 있으면 주문 전에 재료를 확인하세요.</p>');
ACT.copymemo = () => { const n = (db.get('room', {}).no || '').trim(); copy(n ? HOTEL_MEMO.replace('____', n) : HOTEL_MEMO, n ? '객실 번호를 넣어 복사했습니다' : '복사했습니다. 객실 번호를 채워 주세요'); };
ACT.apps = () => openSheet('중국 앱 열기', `<div class="list">${APPS.map(([k, z, d, u, w]) => `<div class="row"><div><b>${k}</b> ${zh(z)}<div class="sub">${d}</div></div><a class="btn" href="${u}">열기</a>${A(w, 'btn', '웹')}</div>`).join('')}</div><p class="sub">"열기"는 앱이 설치되어 있을 때 동작합니다. 없다면 App Store에서 중국어 이름으로 검색해 설치하세요.</p>`);
ACT.layout = () => { const hide = [...hiddenSet()]; openSheet('화면 배치 바꾸기', `<p class="sub">왼쪽 손잡이를 끌거나 화살표로 순서를 바꾸세요. 위 네 가지는 일정 화면 안의 순서, 나머지는 아래 메뉴의 순서입니다. 체크를 풀면 숨깁니다.</p><div class="list" id="sorter">${layout().map(k => `<div class="sort" data-k="${k}"><span class="grip">${ic('grip')}</span><b>${SECTIONS[k]}</b><button class="x" data-act="mv" data-d="-1" aria-label="${SECTIONS[k]} 위로">${ic('up')}</button><button class="x" data-act="mv" data-d="1" aria-label="${SECTIONS[k]} 아래로">${ic('down')}</button><label class="chk"><input type="checkbox" data-show="${k}" aria-label="${SECTIONS[k]} 보이기" ${hide.includes(k) ? '' : 'checked'} ${k === 'tools' ? 'disabled' : ''}></label></div>`).join('')}</div><button class="btn wide" data-act="layreset">처음 배치로 되돌리기</button>`); };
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

/* ───────── 되돌리기 (미루기·추천·받기 직전 상태 1회분) ───────── */
const snap = why => db.set('undo', { why, at: Date.now(), itin: db.get('itin', null), idel, exp, xdel, mates });
const undoInfo = () => { const u = db.get('undo', null); return u && Date.now() - u.at < 864e5 ? u : null; };
ACT.undo = () => {
  const u = undoInfo(); if (!u) return;
  itin = Array.isArray(u.itin) ? u.itin : clone(DAYS); u.itin ? db.set('itin', itin) : db.del('itin');
  idel = u.idel || {}; exp = u.exp || []; xdel = u.xdel || {}; mates = u.mates || { l: [], u: 0 };
  db.set('idel', idel); db.set('exp', exp); db.set('xdel', xdel); db.set('mates', mates); adopt(); db.del('undo'); closeSheet(); redraw(); toast('이전 상태로 되돌렸습니다');
};
const undoBtn = () => { const u = undoInfo(); return u ? `<button class="btn wide" data-act="undo">방금 한 "${esc(u.why)}" 취소하기</button>` : ''; };

/* ───────── 지금 할 일 ───────── */
const span = ms => { const m = Math.max(0, Math.round(ms / 6e4)); return m >= 1440 ? `${Math.floor(m / 1440)}일 ${Math.floor(m % 1440 / 60)}시간` : dur(m); };
function departOf(d, i) { /* 이 일정에 맞추려면 언제 출발해야 하는지 */
  const it = d.items[i]; if (Number.isFinite(it.go)) return it.go;
  const l = legInfo(d.items[i - 1], it); return l ? it.min - l.min : null;
}
function drawNow() {
  const { cur, next } = nextStop(), now = Date.now(), box = sec('now'), x = next || cur;
  const inbox = Object.entries(live.inbox || {}).map(([id, o]) => `<button class="btn main wide" data-act="inbox" data-id="${esc(id)}">${ic('people')}${esc(o.b)}님이 보낸 일정·지출 확인</button>`).join('');
  const mt = meetNow(), mtHTML = mt ? `<div class="row meetrow"><div><b>집합 ${hm(meetMin(mt))} ${esc(mt.n)}</b><div class="sub">${mt.t > now ? `${span(mt.t - now)} 남음` : '집합 시간이 지났습니다'}${mt.m ? ', ' + esc(mt.m) : ''}</div></div>${A(links.nav(null, meetPlace(mt), 'walk'), 'btn', '길찾기')}</div>` : '';
  if (!x) { box.innerHTML = `<div class="stack">${inbox}${mtHTML}<h2>여행 일정이 모두 끝났습니다</h2><button class="btn main wide" data-act="settle">${ic('wallet')}정산하기</button></div>`; return; }
  const d = x.d, i = d.items.indexOf(x.it), it = x.it, p = placeOf(it), l = legInfo(d.items[i - 1], it), dep = next ? departOf(d, i) : null, wait = x.s - now;
  const depMs = dep == null ? null : epoch(d, dep) - now;
  const head = cur && next ? `<div class="row nowcur"><div><span class="sub">지금</span> <b>${esc(nameOf(cur.it))}</b> ${placeOf(cur.it).zh ? zh(placeOf(cur.it).zh) : ''}<div class="sub num">${hm(cur.it.end)}까지, ${span(cur.e - now)} 남음</div></div><button class="btn" data-act="done" data-id="${esc(cur.it.id)}">${ic('check')}완료</button></div>` : '';
  box.innerHTML = `<div class="stack">${inbox}${mtHTML}${head}<div class="nowmain"><span class="pic">${ic(p.icon)}</span><div><span class="sub">${next ? '다음 일정' : '지금'}</span><h2>${esc(nameOf(it))}</h2>${p.zh ? zh(p.zh) : ''}</div></div>
  <div class="nowtime num"><div><span class="sub">${d.label} (${d.dow})</span><b>${hm(it.min)}</b></div><div><span class="sub">${next ? '시작까지' : '끝날 때까지'}</span><b>${span(next ? wait : x.e - now)}</b></div>${depMs != null && depMs < 432e5 ? `<div class="${depMs <= 0 ? 'hurry' : ''}"><span class="sub">출발</span><b>${depMs <= 0 ? '지금' : hm(dep)}</b></div>` : ''}</div>
  ${l ? `<p class="sub">${ic(MODE[l.mode][1])} ${esc(l.text)}</p>` : ''}
  <div class="big3">${p.custom ? '' : `${A(links.nav(null, p, l ? MODE[l.mode][2] : 'bus'), 'btn main', ic('route') + '길찾기')}<button class="btn" data-act="driver" data-p="${it.p}">${ic('car')}기사님께</button>`}${next ? it.fix === 2 ? '' : `<button class="btn" data-act="shift" data-id="${esc(it.id)}">${ic('clock')}미루기</button>` : `<button class="btn" data-act="done" data-id="${esc(it.id)}">${ic('check')}완료</button>`}</div></div>`;
}

/* ───────── 일정 미루기 ───────── */
let sh = { id: '', n: 30, all: false };
function shiftPlan(id, n, all) {
  const f = findItem(id); if (!f) return null; const L = f.d.items, moved = []; let stop = null;
  for (let i = f.i; i < L.length; i++) { const it = L[i]; if (it.fix === 2 || (it.fix === 1 && !all && i !== f.i)) { stop = it; break; } moved.push(it); }
  if (!moved.length || moved.some(x => x.min + n > 2879)) return { f, moved: [], stop, late: 0 };
  const last = moved.at(-1), l = stop ? legInfo(last, stop) : null;
  return { f, moved, stop, late: stop ? last.end + n + (l ? l.min : 0) - (Number.isFinite(stop.go) ? stop.go + (l ? l.min : 0) : stop.min) : 0 };
}
function drawShift() {
  const r = shiftPlan(sh.id, sh.n, sh.all); if (!r) return closeSheet(); const hasFix = r.f.d.items.slice(r.f.i + 1).some(x => x.fix === 1);
  openSheet('일정 미루기', `<label class="f">이 일정부터<select id="sh-from">${r.f.d.items.filter(x => x.fix !== 2).map(x => `<option value="${esc(x.id)}" ${x.id === sh.id ? 'selected' : ''}>${hm(x.min)} ${esc(nameOf(x))}</option>`).join('')}</select></label>
  <div class="seg" role="group" aria-label="미룰 시간">${[10, 20, 30, 60].map(n => `<button data-act="shn" data-n="${n}" aria-pressed="${sh.n === n}">${n}분</button>`).join('')}</div>
  ${hasFix ? `<label class="chk"><input type="checkbox" id="sh-all" ${sh.all ? 'checked' : ''}><span>예약한 일정도 함께 미루기 (가게에 직접 연락해야 합니다)</span></label>` : ''}
  <div class="list num">${r.moved.map(x => `<div class="row"><div>${esc(nameOf(x))} ${zh(placeOf(x).zh)}</div><div style="flex:none"><span class="sub">${hm(x.min)}</span> → <b>${hm(x.min + sh.n)}</b></div></div>`).join('')}${r.stop ? `<div class="row"><div><b>${esc(nameOf(r.stop))}</b> ${zh(placeOf(r.stop).zh)}<div class="sub">시간 고정</div></div><b style="flex:none">${hm(r.stop.min)}</b></div>` : ''}</div>
  ${!r.moved.length ? '<p class="note">이 일정은 더 미룰 수 없습니다.</p>' : r.late > 0 ? `<p class="note"><b>${esc(nameOf(r.stop))}에 약 ${dur(r.late)} 늦습니다.</b> ${r.stop.fix === 2 ? '비행기 시간은 바뀌지 않으니 중간 일정을 하나 빼는 편이 좋습니다.' : '중간 일정을 줄이거나 가게에 연락해 예약을 바꾸세요.'}</p>` : r.stop ? '<p class="sub">미뤄도 고정된 일정에는 늦지 않습니다.</p>' : ''}
  <button class="btn main wide" data-act="shgo" ${r.moved.length ? '' : 'disabled'}>${sh.n}분 미루기</button>`);
}
ACT.shift = b => { sh = { id: b.dataset.id, n: 30, all: false }; if (findItem(sh.id)?.it.fix === 2) return toast('비행기와 공항 일정은 미룰 수 없습니다. 일정 수정에서 바꿔 주세요.'); drawShift(); };
ACT.shn = b => { sh.n = +b.dataset.n; drawShift(); };
ACT.shgo = () => { const r = shiftPlan(sh.id, sh.n, sh.all); if (!r?.moved.length) return; snap(`${sh.n}분 미루기`); r.moved.forEach(x => { x.min += sh.n; x.end += sh.n; if (Number.isFinite(x.go)) x.go += sh.n; touch(x); }); saveItin(); closeSheet(); redraw(); toast(`${r.moved.length}개 일정을 ${sh.n}분 미뤘습니다`); };

/* ───────── 캘린더(.ics) ───────── */
function icsText(alarm) {
  const E = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const T = ms => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, ''), te = new TextEncoder();
  const fold = l => { let o = '', c = '', first = true; for (const ch of l) { if (te.encode(c + ch).length > (first ? 74 : 73)) { o += (first ? '' : ' ') + c + '\r\n'; c = ''; first = false; } c += ch; } return o + (first ? '' : ' ') + c; };
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//shtrip//KR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + E(TRIP.title)];
  const ev = (uidv, a, b, title, loc, desc, al, u) => { L.push('BEGIN:VEVENT', `UID:${uidv}@shtrip`, `DTSTAMP:${T(Date.now())}`, `SEQUENCE:${Math.floor((u || 0) / 1000) % 2147483647}`, `DTSTART:${T(a)}`, `DTEND:${T(Math.max(b, a + 6e5))}`, 'SUMMARY:' + E(title)); if (loc) L.push('LOCATION:' + E(loc)); if (desc) L.push('DESCRIPTION:' + E(desc)); [...new Set(al)].forEach(m => L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + E(title), `TRIGGER:-PT${m}M`, 'END:VALARM')); L.push('END:VEVENT'); };
  itin.forEach(d => d.items.forEach((it, i) => {
    const p = placeOf(it), l = legInfo(d.items[i - 1], it), at = epoch(d, it.min), loc = p.custom ? it.zh || '' : `${p.zh} ${p.addr}`;
    const desc = [p.zh || it.zh, l ? `이동: ${l.text}` : '', it.note || '', p.custom ? '' : `고덕지도: ${links.amap(p)}`].filter(Boolean).join('\n');
    if (Number.isFinite(it.go)) ev(it.id + '-go', epoch(d, it.go), at, `출발: ${p.ko}`, loc, l ? l.text : '', [60, alarm], it.u);
    ev(it.id, at, epoch(d, it.end), nameOf(it) + (it.opt && !/선택/.test(nameOf(it)) ? ' (선택)' : ''), loc, desc, Number.isFinite(it.go) ? [] : it.fix === 1 ? [60, alarm] : [(l ? Math.min(l.min, 120) : 0) + alarm], it.u);
  }));
  L.push('END:VCALENDAR'); return L.map(fold).join('\r\n') + '\r\n';
}
let icsFile = null;
const makeIcs = () => { icsFile = new File([icsText(+($('#ics-al')?.value || 10))], 'shanghai-trip.ics', { type: 'text/calendar' }); };
ACT.cal = () => {
  openSheet('캘린더로 내보내기', `<p>일정을 휴대폰 캘린더에 넣으면 앱을 닫아 두어도 알림이 울립니다. 이동 시간을 뺀 출발 시각에 맞춰 알려 줍니다.</p>
  <label class="f">출발 몇 분 전에 알릴까요?<select id="ics-al"><option value="5">5분 전</option><option value="10" selected>10분 전</option><option value="20">20분 전</option><option value="30">30분 전</option></select></label>
  <div class="btns">${navigator.canShare ? `<button class="btn main" data-act="icsshare">${ic('send')}공유로 추가</button>` : ''}<button class="btn" data-act="icssave">${ic('install')}파일로 받기</button></div>
  <div class="note"><b>아이폰에서 추가하기</b><ol class="steps" style="margin-top:6px"><li>"파일로 받기"를 누르고 받은 shanghai-trip.ics를 엽니다.</li><li>일정 목록이 뜨면 "모두 추가"를 누릅니다.</li><li>목록이 뜨지 않으면 "공유로 추가"에서 "파일에 저장"을 고른 뒤 파일 앱에서 여세요.</li></ol></div>
  <a class="btn wide" href="shanghai-trip.ics" target="_blank" rel="noopener">${ic('calendar')}수정 전 원래 일정만 바로 열기</a>
  <p class="sub">예약 일정은 1시간 전에도 한 번 더 울립니다. 일정을 고친 뒤 다시 추가하면 겹쳐 보일 수 있으니 먼저 넣은 일정을 지워 주세요.</p>`); makeIcs();
};
ACT.icssave = () => { makeIcs(); const u = URL.createObjectURL(icsFile), a = document.createElement('a'); a.href = u; a.download = icsFile.name; (sheet.open ? sheet : document.body).append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 6e4); };
ACT.icsshare = async () => { try { if (!navigator.canShare({ files: [icsFile] })) return ACT.icssave(); await navigator.share({ files: [icsFile] }); } catch (e) { if (e.name !== 'AbortError') ACT.icssave(); } };

/* ───────── 일정·지출 주고받기 ───────── */
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const okId = s => typeof s === 'string' && /^[\w-]{1,40}$/.test(s) && !own(Object.prototype, s);
const okT = t => Number.isFinite(t) && t > 0 && t < Date.now() + 864e5;
const str = (s, n) => typeof s === 'string' ? s.slice(0, n) : '';
const wire = {
  item: (d, x) => [d, x.id, x.p || '', x.title || '', x.zh || '', x.min, x.end, x.cost?.[0] || 0, x.cost?.[1] || 0, x.note || '', (x.flex ? 1 : 0) | (x.opt ? 2 : 0), x.fix || 0, x.u || 0, x.move || '', x.go ?? null],
  exp: e => [e.id, e.name, e.amt, e.cur === 'KRW' ? 1 : 0, Math.max(0, CATS.indexOf(e.cat)), e.by || '', e.for || 0, e.t, e.u || e.t]
};
function readItem(a) {
  if (!Array.isArray(a)) return null; const [d, id, p, title, zhn, min, end, lo, hi, note, fl, fix, u, move, go] = a, int = n => Number.isInteger(n);
  if (!(int(d) && d >= 0 && d < DAYS.length && okId(id) && int(min) && min >= 0 && min < 2880 && int(end) && end >= min && end < 4320 && okT(u))) return null;
  if (p && !(typeof p === 'string' && own(PLACES, p))) return null; if (!p && !str(title, 60).trim()) return null;
  const c = [lo, hi].map(n => Number.isFinite(n) && n >= 0 && n < 1e7 ? n : 0);
  const it = { id, p: p || '', title: str(title, 60), zh: str(zhn, 60), min, end, cost: [c[0], Math.max(...c)], note: str(note, 300), u };
  if (fl & 1) it.flex = 1; if (fl & 2) it.opt = 1; if (fix === 1 || fix === 2) it.fix = fix; if (str(move, 60)) it.move = str(move, 60); if (int(go) && go >= 0 && go < 2880) it.go = go;
  return { d, it };
}
function readExp(a) {
  if (!Array.isArray(a)) return null; const [id, name, amt, k, c, by, fr, t, u] = a;
  if (!okId(id) || !(Number.isFinite(amt) && amt > 0 && amt < 1e10) || !okT(t) || !okT(u)) return null;
  const e = { id, name: str(name, 40) || '지출', amt, cur: k === 1 ? 'KRW' : 'CNY', cat: CATS[c] || '기타', by: str(by, 20), t, u };
  if (Array.isArray(fr)) { const l = [...new Set(fr.map(x => str(x, 20)).filter(Boolean))].slice(0, 12); if (l.length) e.for = l; } return e;
}
const readDel = o => o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).filter(([k, t]) => okId(k) && okT(t)).slice(0, 500)) : {};
function makePkg(plan, money) {
  const o = { v: 1, b: db.get('me', '') || '일행', t: Date.now() };
  if (plan) { o.i = itin.flatMap((d, i) => d.items.filter(x => x.u).map(x => wire.item(i, x))); o.x = idel; }
  if (money) { o.e = exp.map(wire.exp); o.y = xdel; if (mates.l.length) o.m = [mates.l, mates.u]; }
  return o;
}
function merge(pkg) { /* 항목마다 더 나중에 고친 쪽을 남깁니다. 실제 데이터는 바꾸지 않고 결과만 돌려줍니다. */
  const n = { ia: 0, im: 0, id: 0, ea: 0, em: 0, ed: 0, m: 0 }, I = clone(itin), D = { ...idel }, X = clone(exp), Y = { ...xdel }; let M = clone(mates);
  const at = id => { for (const d of I) { const i = d.items.findIndex(x => x.id === id); if (i >= 0) return { d, i, it: d.items[i] }; } return null; };
  (Array.isArray(pkg.i) ? pkg.i.slice(0, 300) : []).forEach(a => { const r = readItem(a); if (!r) return; const c = at(r.it.id); if (Math.max(c?.it.u || 0, D[r.it.id] || 0) >= r.it.u) return; if (c) c.d.items.splice(c.i, 1); I[r.d].items.push(r.it); delete D[r.it.id]; c ? n.im++ : n.ia++; });
  Object.entries(readDel(pkg.x)).forEach(([id, t]) => { const c = at(id); if (c && (c.it.u || 0) < t) { c.d.items.splice(c.i, 1); n.id++; } if (!at(id)) D[id] = Math.max(D[id] || 0, t); });
  I.forEach(d => d.items.sort((a, b) => a.min - b.min));
  (Array.isArray(pkg.e) ? pkg.e.slice(0, 1000) : []).forEach(a => { const e = readExp(a); if (!e) return; const i = X.findIndex(x => x.id === e.id); if (Math.max(i < 0 ? 0 : X[i].u || X[i].t, Y[e.id] || 0) >= e.u) return; if (i < 0) { X.push(e); n.ea++; } else { X[i] = e; n.em++; } delete Y[e.id]; });
  Object.entries(readDel(pkg.y)).forEach(([id, t]) => { const i = X.findIndex(x => x.id === id); if (i >= 0 && (X[i].u || X[i].t) < t) { X.splice(i, 1); n.ed++; } if (!X.some(x => x.id === id)) Y[id] = Math.max(Y[id] || 0, t); });
  X.sort((a, b) => b.t - a.t);
  if (Array.isArray(pkg.m) && Array.isArray(pkg.m[0]) && okT(pkg.m[1]) && pkg.m[1] > (M.u || 0)) { const l = [...new Set(pkg.m[0].map(x => str(x, 20).trim()).filter(Boolean))].slice(0, 12); if (l.length && l.join('\n') !== M.l.join('\n')) { M = { l, u: pkg.m[1] }; n.m = 1; } }
  return { itin: I, idel: D, exp: X, xdel: Y, mates: M, n, sum: Object.values(n).reduce((a, b) => a + b, 0) };
}
const pipe = async (bytes, tr, max) => { const r = new Blob([bytes]).stream().pipeThrough(tr).getReader(), out = []; let n = 0; for (;;) { const { done: fin, value } = await r.read(); if (fin) break; n += value.length; if (n > max) { r.cancel(); throw new Error('size'); } out.push(value); } return new Uint8Array(await new Blob(out).arrayBuffer()); };
const toB64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
async function pack(o) { const raw = new TextEncoder().encode(JSON.stringify(o)); try { return 'z' + toB64(await pipe(raw, new CompressionStream('deflate-raw'), 1e6)); } catch { return 'j' + toB64(raw); } }
async function unpack(s) {
  if (s.length > 3e5) throw new Error('size'); const u8 = Uint8Array.from(atob(s.slice(1).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const raw = s[0] === 'z' ? await pipe(u8, new DecompressionStream('deflate-raw'), 1e6) : s[0] === 'j' ? u8 : (() => { throw new Error('type'); })();
  const o = JSON.parse(new TextDecoder().decode(raw)); if (!o || o.v !== 1 || !okT(o.t)) throw new Error('form'); o.b = str(o.b, 12) || '일행'; return o;
}
let outText = '', outSeq = 0;
async function prepSync() {
  const my = ++outSeq, a = $('#sy-plan'), b = $('#sy-money'); if (!a) return; outText = '';
  const o = makePkg(a.checked, b.checked), cnt = (o.i?.length || 0) + Object.keys(o.x || {}).length, ce = (o.e?.length || 0) + Object.keys(o.y || {}).length, any = cnt || ce || o.m;
  const s = any ? await pack(o) : ''; if (my !== outSeq || !$('#sy-info')) return;
  if (any) outText = `${o.b}님이 여행 일정·지출을 보냈습니다.\n${baseURL()}#sync=${s}`;
  $('#sy-info').textContent = any ? `보낼 내용: 바뀐 일정 ${cnt}건, 지출 ${ce}건${s.length > 6000 ? '. 링크가 길어 메신저에서 잘릴 수 있으니 그룹 방으로 보내세요.' : ''}` : '아직 바뀐 일정이나 기록한 지출이 없습니다.';
  document.querySelectorAll('[data-sy]').forEach(x => { x.disabled = !any; });
}
ACT.sync = () => {
  openSheet('일정·지출 주고받기', `<p>내가 고친 일정과 기록한 지출을 일행의 앱에 합칩니다. 서로 다른 항목은 모두 남고, 같은 항목은 나중에 고친 쪽이 남습니다.</p>
  <label class="f">보내는 사람<input type="text" id="sy-me" maxlength="12" value="${esc(db.get('me', ''))}" placeholder="예: 민수"></label>
  <div><label class="chk"><input type="checkbox" id="sy-plan" checked><span>바뀐 일정</span></label><label class="chk"><input type="checkbox" id="sy-money" checked><span>지출과 일행 이름</span></label></div><p class="sub" id="sy-info">준비하는 중입니다.</p>
  <div class="btns">${navigator.share ? `<button class="btn main" data-act="syshare" data-sy disabled>${ic('send')}메신저로 보내기</button>` : ''}<button class="btn" data-act="sycopy" data-sy disabled>${ic('copy')}링크 복사</button><button class="btn" data-act="sygroup" data-sy disabled>${ic('people')}그룹 방으로 보내기</button></div>
  <h3>받기</h3><p class="sub">받은 메시지를 길게 눌러 전체 복사한 뒤 아래에 붙여넣으세요.</p><input type="text" id="sy-in" aria-label="받은 일정·지출 링크" placeholder="받은 링크 붙여넣기" autocomplete="off"><button class="btn wide" data-act="syread">받은 내용 확인</button>${undoBtn()}`); prepSync();
};
ACT.syshare = async () => { try { await navigator.share({ title: '여행 일정·지출', text: outText }); } catch (e) { if (e.name !== 'AbortError') copy(outText, '공유 창을 열지 못해 링크를 복사했습니다'); } };
ACT.sycopy = () => copy(outText, '링크를 복사했습니다');
ACT.sygroup = async () => { if (!live.on) return toast('먼저 "위치"에서 그룹 방에 들어가 주세요.'); if (await sendGroup('sync-' + myId, { k: 'sync', ...makePkg($('#sy-plan').checked, $('#sy-money').checked) })) { closeSheet(); toast('그룹 방으로 보냈습니다'); } };
ACT.syread = () => { const s = $('#sy-in').value; if (/#(loc|meet)=/.test(s)) { closeSheet(); return readAny(s); } readSync(s); };
let inPkg = null, inFrom = '';
async function readSync(s) {
  const m = /#sync=([\w-]+)/.exec(s); if (!m) return toast('일정·지출 링크가 아닙니다. 받은 메시지 전체를 붙여넣어 주세요.');
  let o; try { o = await unpack(m[1]); } catch { return toast('링크가 잘렸거나 올바르지 않습니다. 다시 받아 주세요.'); }
  showPkg(o, '', m[0]);
}
function showPkg(o, from, raw) {
  const r = merge(o), n = r.n; inPkg = o; inFrom = from;
  const line = (t, v) => v.some(x => x[1]) ? `<div class="row"><b>${t}</b><span>${v.filter(x => x[1]).map(x => `${x[0]} ${x[1]}건`).join(', ')}</span></div>` : '';
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) && !standalone() && raw;
  openSheet(`${o.b}님이 보낸 내용`, `${r.sum ? `<div class="list">${line('일정', [['추가', n.ia], ['수정', n.im], ['삭제', n.id]])}${line('지출', [['추가', n.ea], ['수정', n.em], ['삭제', n.ed]])}${n.m ? `<div class="row"><b>일행 이름</b><span>${esc(r.mates.l.join(', '))}</span></div>` : ''}</div>` : '<p class="note">이미 모두 반영되어 있어 바뀌는 내용이 없습니다.</p>'}
  ${ios ? `<div class="note"><b>홈 화면에 설치한 앱을 쓰신다면</b><p>지금 화면은 Safari라서 여기서 합치면 설치한 앱에는 들어가지 않습니다. 아래 버튼으로 복사한 뒤, 앱 아래의 도구 > 일정·지출 주고받기에서 붙여넣으세요.</p><button class="btn wide" style="margin-top:8px" data-act="copy" data-t="${esc(baseURL() + raw)}">${ic('copy')}앱에 붙여넣을 링크 복사</button></div>` : ''}
  ${r.sum ? '<button class="btn main wide" data-act="syapply">내 앱에 합치기</button>' : ''}<button class="btn wide" data-act="syskip">${r.sum ? '합치지 않기' : '닫기'}</button>`);
}
const seen = () => { if (!inFrom || !inPkg) return; const s = db.get('seen', {}); s[inFrom] = Math.max(s[inFrom] || 0, inPkg.t); db.set('seen', s); if ((live.inbox[inFrom]?.t || 0) <= inPkg.t) delete live.inbox[inFrom]; };
ACT.syapply = () => { if (!inPkg) return; const r = merge(inPkg); snap(`${inPkg.b}님 내용 합치기`); ({ itin, idel, exp, xdel, mates } = r); db.set('itin', itin); db.set('idel', idel); db.set('exp', exp); db.set('xdel', xdel); db.set('mates', mates); seen(); inPkg = null; closeSheet(); redraw(); toast('내 앱에 합쳤습니다'); };
ACT.syskip = () => { seen(); inPkg = null; closeSheet(); drawNow(); };
ACT.inbox = b => { const o = live.inbox[b.dataset.id]; if (o) showPkg(o, b.dataset.id); };

/* ───────── 정산 ───────── */
let setCur = 'KRW';
function settle(cur) {
  const unit = cur === 'KRW' ? 1 : 100, R = {}, P = n => R[n] ||= { paid: 0, share: 0 }; let skip = 0; mates.l.forEach(P);
  exp.forEach(e => {
    const who = e.for?.length ? e.for : mates.l; if (!e.by || !who.length) { skip++; return; }
    const tot = Math.round((cur === 'KRW' ? toC(e) * rate.v : toC(e)) * unit), n = who.length, base = Math.floor(tot / n), rem = tot - base * n, off = [...e.id].reduce((a, c) => a + c.charCodeAt(0), 0);
    who.forEach((w, i) => { P(w).share += base + ((i + off) % n < rem ? 1 : 0); }); P(e.by).paid += tot;
  });
  const bal = Object.entries(R).map(([n, v]) => ({ n, v: v.paid - v.share })), cr = bal.filter(x => x.v > 0), dr = bal.filter(x => x.v < 0).map(x => ({ n: x.n, v: -x.v })), out = [];
  while (cr.length && dr.length) { cr.sort((a, b) => b.v - a.v); dr.sort((a, b) => b.v - a.v); const v = Math.min(cr[0].v, dr[0].v); out.push({ f: dr[0].n, t: cr[0].n, v: v / unit }); cr[0].v -= v; dr[0].v -= v; if (!cr[0].v) cr.shift(); if (!dr[0].v) dr.shift(); }
  return { rows: Object.entries(R).map(([n, v]) => ({ n, paid: v.paid / unit, share: v.share / unit, extra: !mates.l.includes(n) })), out, skip };
}
const mfmt = (v, c) => c === 'KRW' ? won(v) : (Math.round(v * 100) / 100).toLocaleString('ko-KR') + '元';
ACT.settle = () => {
  if (mates.l.length < 2) return ACT.mates();
  const r = settle(setCur), F = v => mfmt(v, setCur);
  openSheet('정산', `<div class="seg" role="group" aria-label="정산 통화"><button data-act="setcur" data-c="KRW" aria-pressed="${setCur === 'KRW'}">원 (₩)</button><button data-act="setcur" data-c="CNY" aria-pressed="${setCur === 'CNY'}">위안 (元)</button></div>
  <div><h3>보낼 돈</h3><div class="list num" style="margin-top:8px">${r.out.length ? r.out.map(x => `<div class="row"><div><b>${esc(x.f)}</b> → <b>${esc(x.t)}</b></div><b style="flex:none">${F(x.v)}</b></div>`).join('') : `<p class="sub">${exp.length ? '주고받을 돈이 없습니다.' : '아직 기록한 지출이 없습니다.'}</p>`}</div></div>
  <div><h3>사람별 내역</h3><div class="list num" style="margin-top:8px">${r.rows.map(x => `<div class="row"><div><b>${esc(x.n)}</b>${x.extra ? '<div class="sub">일행 이름에 없음</div>' : ''}</div><div style="flex:none;text-align:right">낸 돈 ${F(x.paid)}<div class="sub">쓴 돈 ${F(x.share)}</div></div></div>`).join('')}</div></div>
  ${r.skip ? `<p class="note">낸 사람을 고르지 않은 지출 ${r.skip}건은 계산에서 뺐습니다. 지출 내역을 눌러 낸 사람을 정해 주세요.</p>` : ''}
  <p class="sub">환율 1元 = ${rate.v.toFixed(2)}원으로 계산했습니다. 다른 일행의 지출까지 넣으려면 먼저 "일정·지출 주고받기"로 합치세요.</p>
  <div class="btns">${r.out.length ? `<button class="btn main" data-act="setcopy">${ic('copy')}결과 복사</button>` : ''}<button class="btn" data-act="sync">${ic('people')}일정·지출 주고받기</button><button class="btn" data-act="mates">${ic('edit')}일행 이름 수정</button></div>`);
};
ACT.setcur = b => { setCur = b.dataset.c; ACT.settle(); };
ACT.setcopy = () => copy('상하이 여행 정산\n' + settle(setCur).out.map(x => `${x.f} → ${x.t}: ${mfmt(x.v, setCur)}`).join('\n'), '정산 결과를 복사했습니다');
ACT.mates = () => { const f = $('#expform'); backExp = !!f; if (f) draft = Object.fromEntries(new FormData(f)); openSheet('일행 이름', `<p class="sub">정산에 쓸 이름을 적어 주세요. 이름을 고치면 이미 기록한 지출에도 함께 반영됩니다.</p><form id="mateform" class="stack">${Array.from({ length: Math.max(TRIP.people, mates.l.length) + 1 }, (_, i) => `<label class="f">${i + 1}번<input type="text" name="n" maxlength="20" value="${esc(mates.l[i] || (i || mates.l.length ? '' : db.get('me', '')))}" autocomplete="off"></label>`).join('')}<button class="btn main wide">저장</button></form>`); };
const FORMS = {
  mateform(f) {
    const raw = [...f.querySelectorAll('[name=n]')].map(x => x.value.trim()), l = raw.filter(Boolean);
    if (l.length < 2) return toast('두 명 이상 적어 주세요.'); if (new Set(l).size !== l.length) return toast('같은 이름이 있습니다. 구분되게 적어 주세요.');
    const map = {}; mates.l.forEach((o, i) => { if (raw[i] && raw[i] !== o) map[o] = raw[i]; });
    if (Object.keys(map).length) { const re = n => own(map, n) ? map[n] : n; exp.forEach(e => { const b = re(e.by), w = e.for?.map(re); if (b !== e.by || (w && w.join('\n') !== e.for.join('\n'))) { e.by = b; if (w) e.for = [...new Set(w)]; e.u = Date.now(); } }); db.set('exp', exp); }
    mates = { l, u: Date.now() }; db.set('mates', mates); drawMoney(); if (backExp) { backExp = false; ACT.addexp(); } else closeSheet(); toast('일행 이름을 저장했습니다');
  },
  expform(f, v) { const e = readExpForm(f, v); if (!e) return; exp.unshift({ id: uid(), t: Date.now(), u: Date.now(), ...e }); db.set('exp', exp); db.set('payer', e.by); draft = { cur: e.cur, cat: e.cat }; closeSheet(); drawMoney(); drawNow(); toast('지출을 추가했습니다'); },
  expedit(f, v) { const o = exp.find(x => x.id === f.dataset.id), e = readExpForm(f, v); if (!o || !e) return; delete o.for; Object.assign(o, e, { u: Date.now() }); db.set('exp', exp); drawMoney(); closeSheet(); toast('지출을 고쳤습니다'); },
  meetform(f, v) { saveMeet(v); }
};
function readExpForm(f, v) {
  const a = num(v.amt); if (!a) return void toast('금액을 입력해 주세요.'); const all = f.querySelectorAll('[name=who]'), w = [...all].filter(x => x.checked).map(x => x.value);
  if (all.length && !w.length) return void toast('나눌 사람을 한 명 이상 골라 주세요.');
  const e = { name: v.name.trim() || v.cat, amt: a, cur: v.cur, cat: v.cat, by: (v.by || '').trim() }; if (all.length && w.length < all.length) e.for = w; return e;
}
const payers = e => [...new Set([...mates.l, ...exp.map(x => x.by), e?.by].filter(Boolean))];
const payerHTML = (sel, e) => mates.l.length || payers(e).length ? `<select name="by"><option value="">고르지 않음</option>${payers(e).map(n => `<option ${n === sel ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>` : `<input name="by" type="text" maxlength="20" value="${esc(sel || '')}">`;
const whoHTML = e => mates.l.length < 2 ? `<button type="button" class="btn wide" data-act="mates">${ic('people')}일행 이름 넣고 자동 정산하기</button>` : `<details ${e?.for ? 'open' : ''}><summary class="sub whosum">나눌 사람 고르기 (기본은 모두)</summary><div class="who">${[...new Set([...mates.l, ...(e?.for || [])])].map(n => `<label class="chk"><input type="checkbox" name="who" value="${esc(n)}" ${!e?.for || e.for.includes(n) ? 'checked' : ''}><span>${esc(n)}</span></label>`).join('')}</div></details>`;
function drawPayers() { const f = $('#expform'); if (!f) return; const old = f.elements.by?.value || db.get('payer', ''); $('#payer').innerHTML = payerHTML(old); $('#who').innerHTML = whoHTML(); }
ACT.editexp = b => {
  const e = exp.find(x => x.id === b.dataset.id); if (!e) return;
  openSheet('지출 수정', `<form id="expedit" data-id="${esc(e.id)}" class="stack"><div class="grid2"><label class="f">금액<input name="amt" type="number" inputmode="decimal" min="0" step="any" value="${e.amt}"></label><label class="f">통화<select name="cur"><option value="CNY">위안 (元)</option><option value="KRW" ${e.cur === 'KRW' ? 'selected' : ''}>원 (₩)</option></select></label></div><div class="grid2"><label class="f">분류<select name="cat">${CATS.map(c => `<option ${c === e.cat ? 'selected' : ''}>${c}</option>`).join('')}</select></label><label class="f">낸 사람${payerHTML(e.by, e)}</label></div><label class="f">내용<input name="name" type="text" maxlength="40" value="${esc(e.name)}"></label>${mates.l.length > 1 ? whoHTML(e) : ''}<button class="btn main wide">저장</button><button type="button" class="btn warn wide" data-act="delexp" data-id="${esc(e.id)}">지출 삭제</button></form>`);
};

/* ───────── 주문 카드 ───────── */
const SHOPS = (() => {
  const m = new Map(), add = (k, z, l) => { const c = z.replace(/\(.*/, ''), o = m.get(c) || { ko: k, zh: z, menu: [] }; l.forEach(([a, b]) => { if (!o.menu.some(x => x[1] === b)) o.menu.push([a, b]); }); m.set(c, o); };
  Object.values(PLACES).filter(p => p.menu).forEach(p => add(p.ko, p.zh, p.menu)); DELIVERY.forEach(g => g.rows.forEach(([k, z, , l]) => add(k, z, l.map(x => [FOOD[x][0], x])))); return [...m.values()];
})();
const REQ = [['고수 빼기', '不要放香菜。'], ['안 맵게', '不要放辣。'], ['약간만 맵게', '微辣。'], ['따뜻하게', '饮料要热的。'], ['당도 적게', '饮料少糖。'], ['앞접시 5개', '请给我们五个小碟子。'], ['포장', '请打包。']];
const ALG = [['새우·게', '虾和蟹', /虾|蟹|红米肠|干蒸烧卖|艇仔粥/], ['땅콩', '花生', /艇仔粥|麻辣拌/], ['견과류', '坚果', null], ['우유', '牛奶', /芝|奶|熔岩|披风卷|拿铁|蛋挞|披萨|绝弦|霸霸茶|东方美人/], ['달걀', '鸡蛋', /蛋|半熟芝士|披风卷|流沙包|煎饼|炒饭/], ['밀', '小麦', /面|包|挞|饺|煎|卷|酥|馄饨|烧卖|饼|汉堡|猪排|鸭/]];
let ord = { s: 0, q: {}, r: [], a: [], x: '' };
function orderText() {
  const m = SHOPS[ord.s].menu, l = m.filter(x => ord.q[x[1]]).map(x => `${x[1]}  ${ord.q[x[1]]}份`), t = [];
  if (ord.x.trim()) l.push(ord.x.trim()); if (l.length) t.push('你好，我们要点：', ...l); if (ord.r.length) t.push((l.length ? '\n' : '') + ord.r.map(i => REQ[i][1]).join('\n'));
  if (ord.a.length) t.push((t.length ? '\n' : '') + `我对${ord.a.map(i => ALG[i][1]).join('、')}过敏。请问这些菜里有吗？请不要放。`); return t.join('\n');
}
function orderSub() { const m = SHOPS[ord.s].menu; return [...m.filter(x => ord.q[x[1]]).map(x => `${x[0]} ${ord.q[x[1]]}개`), ...ord.r.map(i => REQ[i][0]), ...(ord.a.length ? [`${ord.a.map(i => ALG[i][0]).join('·')} 알레르기`] : [])].join(', '); }
function drawOrder(keep) {
  const y = sheet.scrollTop, m = SHOPS[ord.s].menu, bad = m.filter(x => ord.q[x[1]] && ord.a.some(i => ALG[i][2]?.test(x[1]))), chip = (g, i, t, on) => `<button data-act="ordt" data-g="${g}" data-i="${i}" aria-pressed="${on}">${t}</button>`, has = !!orderText();
  openSheet('주문 카드', `<label class="f">가게<select id="or-s">${SHOPS.map((s, i) => `<option value="${i}" ${i === ord.s ? 'selected' : ''}>${esc(s.ko)} ${esc(s.zh)}</option>`).join('')}</select></label>
  <div class="list">${m.map(x => `<div class="row">${pic(x[1], x[0], 'mini')}<div><b>${esc(x[0])}</b><br>${zh(x[1])}</div><div class="step"><button data-act="ordq" data-m="${esc(x[1])}" data-d="-1" aria-label="${esc(x[0])} 하나 빼기" ${ord.q[x[1]] ? '' : 'disabled'}>−</button><b class="num" aria-live="polite">${ord.q[x[1]] || 0}</b><button data-act="ordq" data-m="${esc(x[1])}" data-d="1" aria-label="${esc(x[0])} 하나 더하기">+</button></div></div>`).join('')}</div>
  <label class="f">목록에 없는 메뉴 (중국어)<input type="text" id="or-x" maxlength="60" lang="zh-CN" value="${esc(ord.x)}" placeholder="메뉴판에서 복사한 이름"></label>
  <div><h3>요청</h3><div class="wrap">${REQ.map((r, i) => chip('r', i, r[0], ord.r.includes(i))).join('')}</div></div><div><h3>알레르기</h3><div class="wrap">${ALG.map((r, i) => chip('a', i, r[0], ord.a.includes(i))).join('')}</div></div>
  ${bad.length ? `<p class="note"><b>확인이 필요한 메뉴:</b> ${bad.map(x => esc(x[0])).join(', ')}. 고른 알레르기 재료가 들어갈 가능성이 높습니다.</p>` : ''}${ord.a.length ? '<p class="sub">재료 안내는 메뉴 이름으로 추정한 것이라 완전하지 않습니다. 표시가 없는 메뉴도 꼭 직원에게 확인하세요.</p>' : ''}
  <button class="btn main wide" data-act="ordshow" ${has ? '' : 'disabled'}>${ic('grid')}직원에게 크게 보여주기</button><div class="btns"><button class="btn" data-act="ordcopy" ${has ? '' : 'disabled'}>${ic('copy')}중국어 복사</button><button class="btn" data-act="ordclear">처음부터</button></div>`);
  if (keep) sheet.scrollTop = y;
}
ACT.order = b => { if (b?.dataset.p) { const z = PLACES[b.dataset.p].zh.replace(/\(.*/, ''), i = SHOPS.findIndex(s => s.zh.replace(/\(.*/, '') === z); if (i >= 0 && i !== ord.s) { ord.s = i; ord.q = {}; ord.x = ''; } } drawOrder(); };
ACT.ordq = b => { const m = b.dataset.m, n = Math.max(0, Math.min(20, (ord.q[m] || 0) + +b.dataset.d)), d = b.dataset.d; n ? ord.q[m] = n : delete ord.q[m]; drawOrder(true); [...document.querySelectorAll('[data-act=ordq]')].find(x => x.dataset.m === m && x.dataset.d === (n ? d : '1'))?.focus({ preventScroll: true }); };
ACT.ordt = b => { const g = b.dataset.g, i = +b.dataset.i; let a = ord[g]; a = a.includes(i) ? a.filter(x => x !== i) : [...a, i]; if (g === 'r' && a.includes(1) && a.includes(2)) a = a.filter(x => x !== (i === 1 ? 2 : 1)); ord[g] = a.sort((x, y) => x - y); drawOrder(true); };
ACT.ordshow = () => showBig(orderText(), orderSub()); ACT.ordcopy = () => copy(orderText()); ACT.ordclear = () => { ord = { s: ord.s, q: {}, r: [], a: [], x: '' }; drawOrder(true); };

/* ───────── 집합 장소 ───────── */
const okMeet = o => o && typeof o.n === 'string' && o.n && Number.isFinite(o.y) && Math.abs(o.y) <= 90 && Number.isFinite(o.x) && Math.abs(o.x) <= 180 && Number.isFinite(o.t) && Math.abs(o.t - Date.now()) < 30 * 864e5 && okT(o.c);
const cleanMeet = o => ({ n: o.n.slice(0, 30), z: str(o.z, 40), y: o.y, x: o.x, t: o.t, m: str(o.m, 60), b: str(o.b, 12) || '일행', c: o.c });
let meet = (() => { const m = db.get('meet', null); return okMeet(m) ? cleanMeet(m) : null; })();
const meetNow = () => meet && Date.now() - meet.t < 72e5 ? meet : null;
const meetPlace = m => ({ lat: m.y, lng: m.x, ko: m.n, zh: m.z || '' }), meetMin = m => { const d = new Date(m.t + TRIP.tz * 36e5); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
function setMeet(o, fit) { meet = o; o ? db.set('meet', o) : db.del('meet'); drawMeet(); drawPeople(fit); drawNow(); }
function drawMeet() {
  const m = meetNow();
  $('#meet').innerHTML = m ? `<div class="result"><div class="row"><div><span class="sub">${esc(m.b)}님이 정한 집합 장소</span><div class="big-num num" style="font-size:22px">${hm(meetMin(m))} ${esc(m.n)}</div>${m.z ? zh(m.z) : ''}${m.m ? `<p class="sub">${esc(m.m)}</p>` : ''}</div></div><div class="btns">${A(links.nav(null, meetPlace(m), 'walk'), 'btn main', ic('route') + '길찾기')}<button class="btn" data-act="meetsend">${ic('send')}일행에게 보내기</button><button class="btn" data-act="mkmeet">새로 정하기</button><button class="btn warn" data-act="delmeet">지우기</button></div></div>` : `<button class="btn wide" data-act="mkmeet">${ic('flag')}집합 장소 정하기</button>`;
}
ACT.mkmeet = () => { const t = shMin() + 60; openSheet('집합 장소 정하기', `<form id="meetform" class="stack"><label class="f">어디서<select name="p"><option value="me">지금 내가 있는 곳</option>${Object.entries(PLACES).map(([k, p]) => `<option value="${k}">${p.ko} ${p.zh}</option>`).join('')}</select></label><label class="f">자세한 위치<input type="text" name="m" maxlength="60" placeholder="예: 2번 출구 앞 스타벅스"></label><label class="f">몇 시에 (상하이 시각)<input type="time" name="t" required value="${hm(Math.ceil(t / 10) * 10)}"></label><p class="sub">이미 지난 시각을 고르면 내일로 정해집니다.</p><button class="btn main wide">정하기</button></form>`); };
let meetBusy = false;
async function saveMeet(v) {
  if (meetBusy) return; const n = db.get('me', '') || '일행'; let p; meetBusy = true;
  try { p = v.p === 'me' ? { ...await getPos(), ko: `${n}님이 있던 곳`, zh: '' } : PLACES[v.p]; } catch (e) { return toast(e.message); } finally { meetBusy = false; }
  const [h, mi] = v.t.split(':').map(Number), s = shNow(); let t = Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate(), h, mi) - TRIP.tz * 36e5; if (t < Date.now() - 6e4) t += 864e5;
  setMeet({ n: p.ko.slice(0, 30), z: p.zh || '', y: +p.lat.toFixed(5), x: +p.lng.toFixed(5), t, m: v.m.trim(), b: n, c: Date.now() }, true); ACT.meetsend();
}
const meetText = () => `집합 ${hm(meetMin(meet))} (상하이 시각)\n${meet.n}${meet.z ? ' ' + meet.z : ''}${meet.m ? '\n' + meet.m : ''}\n고덕지도: ${links.amap(meetPlace(meet))}\n여행 앱에서 보기: ${baseURL()}#meet=${b64(meet)}`;
ACT.meetsend = () => { if (!meetNow()) return; openSheet('집합 장소 보내기', `<p><b class="num">${hm(meetMin(meet))} ${esc(meet.n)}</b> ${meet.z ? zh(meet.z) : ''}${meet.m ? `<br>${esc(meet.m)}` : ''}</p><div class="btns">${navigator.share ? `<button class="btn main" data-act="meetshare">${ic('send')}메신저로 보내기</button>` : ''}<button class="btn" data-act="meetcopy">${ic('copy')}링크 복사</button><button class="btn" data-act="meetgroup">${ic('people')}그룹 방에 보내기</button></div>`); };
ACT.meetshare = async () => { try { await navigator.share({ title: '집합 장소', text: meetText() }); closeSheet(); } catch (e) { if (e.name !== 'AbortError') copy(meetText(), '공유 창을 열지 못해 링크를 복사했습니다'); } };
ACT.meetcopy = () => copy(meetText(), '링크를 복사했습니다');
ACT.meetgroup = async () => { if (!live.on) return toast('먼저 "위치"에서 그룹 방에 들어가 주세요.'); if (await sendGroup('meet', { k: 'meet', ...meet })) { closeSheet(); toast('그룹 방에 집합 장소를 올렸습니다'); } };
ACT.delmeet = () => { setMeet(null); toast('집합 장소를 지웠습니다'); };
function readMeet(s) { const m = /#meet=([\w-]+)/.exec(s); try { const o = unb64(m[1]); if (!okMeet(o)) throw 0; setMeet(cleanMeet(o), true); go('share'); toast(`${meet.b}님이 정한 집합 장소입니다`); return true; } catch { toast('집합 장소 링크가 올바르지 않습니다.'); return false; } }
function readAny(s) { if (/#sync=/.test(s)) return readSync(s); if (/#meet=/.test(s)) return readMeet(s); if (readLoc(s)) { go('share'); return true; } toast('받은 링크를 읽지 못했습니다. 메시지 전체를 붙여넣어 주세요.'); return false; }

/* ───────── 오프라인 점검 ───────── */
const OCRF = [['tesseract.min.js', 62920], ['worker.min.js', 111269], ['tesseract-core-simd-lstm.wasm.js', 3899472], ['chi_sim.traineddata.gz', 1718768]], ocrURL = f => new URL('ocr/' + f, baseURL()).href;
let dl = false;
async function offState() {
  const s = { core: false, ocr: 0, ok: 'caches' in window }; if (!s.ok) return s;
  try { for (const k of await caches.keys()) if (/^sh-v/.test(k) && await (await caches.open(k)).match(new URL('app.js', baseURL()).href)) s.core = true; const c = await caches.open('sh-ocr'); for (const [f] of OCRF) if (await c.match(ocrURL(f))) s.ocr++; } catch { s.ok = false; } return s;
}
async function drawOff() {
  const s = await offState(), fc = await foodCount(), fa = Object.keys(PHOTOS).length, w = wx?.at, st = (ok, t, d) => `<div class="row"><div><b>${t}</b><div class="sub">${d}</div></div><span class="${ok ? 'good' : 'wait'}">${ok ? ic('check') + '준비됨' : '필요'}</span></div>`; if (!$('#off')) return;
  $('#off').innerHTML = `<div class="list">${st(s.core, '일정·장소·회화·주문 카드', s.core ? '인터넷 없이 열립니다.' : '인터넷이 연결된 상태로 앱을 다시 한 번 열어 주세요.')}${st(fc === fa, '음식 사진', fc === fa ? '인터넷 없이 볼 수 있습니다.' : `${fa}장 중 ${fc}장을 받았습니다. 인터넷이 될 때 앱을 열어 두면 나머지를 자동으로 받습니다.`)}${st(s.ocr === OCRF.length, '사진 속 중국어 읽기', '읽기만 됩니다. 한국어 번역에는 인터넷이 필요합니다.')}${st(!!w, '날씨', w ? `${ago(w)}에 받은 정보를 보여 줍니다.` : '받은 날씨가 없습니다.')}${st(!!rate.got, '환율', `1元 = ${rate.v.toFixed(2)}원으로 계산합니다.`)}</div>${s.ocr < OCRF.length ? `<button class="btn main wide" data-act="offget" ${dl ? 'disabled' : ''}>${ic('install')}사진 인식 파일 받기 (약 6MB)</button><p class="sub num" id="off-p" role="status"></p>` : s.core && fc === fa ? '<p class="note">출국 준비가 끝났습니다. 비행기 모드로 바꾼 뒤 앱을 한 번 열어 직접 확인해 보세요.</p>' : ''}`;
}
ACT.offline = () => { saveFoods(); openSheet('오프라인 준비 점검', `<div id="off" class="stack"><p class="sub">확인하는 중입니다.</p></div><div><h3>인터넷이 꼭 필요한 기능</h3><p class="sub">지도 그림, 고덕지도 길찾기, 문장 번역, 음성 인식, 위치 공유, 새 날씨와 환율입니다. 자주 쓰는 표현과 숫자 계산은 인터넷 없이도 됩니다.</p></div>`); drawOff(); };
ACT.offget = async b => {
  if (dl) return; dl = true; b.disabled = true; const tot = OCRF.reduce((a, f) => a + f[1], 0); let got = 0; const say = t => { const e = $('#off-p'); if (e) e.textContent = t; };
  try {
    navigator.storage?.persist?.().catch(() => {}); const c = await caches.open('sh-ocr');
    for (const [f, n] of OCRF) {
      const u = ocrURL(f); if (await c.match(u)) { got += n; continue; }
      const r = await fetch(u); if (!r.ok) throw 0; const rd = r.body.getReader(), parts = []; let k = 0;
      for (;;) { const { done: fin, value } = await rd.read(); if (fin) break; parts.push(value); k += value.length; say(`받는 중 ${Math.min(99, Math.round((got + Math.min(k, n)) / tot * 100))}%`); }
      if (k !== n) throw 0; got += n; await c.put(u, new Response(new Blob(parts), { headers: { 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream' } }));
    }
    dl = false; toast('사진 인식 파일을 받았습니다'); drawOff();
  } catch { dl = false; b.disabled = false; say('받지 못했습니다. 와이파이를 확인하고 다시 눌러 주세요.'); }
};

/* ───────── 설치·테마·이벤트 ───────── */
let bip = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); bip = e; });
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
ACT.install = async () => {
  if (standalone()) return openSheet('앱 설치', '<p>이미 설치된 앱으로 보고 계십니다. 인터넷이 끊겨도 일정과 회화 표현을 볼 수 있습니다.</p>');
  if (bip) { const p = bip; bip = null; p.prompt(); return; }
  openSheet('앱 설치 방법', `<h3>아이폰 (Safari)</h3><ol class="steps"><li>이 페이지를 Safari에서 엽니다. 카카오톡 안에서 열렸다면 "Safari로 열기"를 먼저 누르세요.</li><li>공유 버튼 ${ic('send')}을 누릅니다. 보이지 않으면 ··· 메뉴 안에 있습니다.</li><li>"홈 화면에 추가"를 누릅니다.</li><li>"웹 앱으로 열기"가 보이면 켜 둔 채 "추가"를 누릅니다.</li></ol><h3>안드로이드 (Chrome)</h3><ol class="steps"><li>오른쪽 위 ⋮ 메뉴를 누릅니다.</li><li>"홈 화면에 추가" 또는 "앱 설치"를 누릅니다.</li></ol><p class="note">출국 전에 설치하고 인터넷이 될 때 한 번 열어 두세요. 입력한 내용은 Safari와 설치된 앱에 따로 저장되니 설치한 뒤 입력하는 편이 좋습니다.</p>`);
};
/* 강력 새로 고침: 서버에서 앱 파일을 전부 새로 받은 뒤에만 저장본을 바꿉니다. 입력한 내용은 건드리지 않습니다. */
const APP_FILES = ['', 'index.html', 'style.css', 'data.js', 'photos.js', 'app.js', 'sw.js', 'manifest.webmanifest', 'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/mqtt.min.js'];
let refreshing = false;
ACT.refresh = async b => {
  if (refreshing) return; refreshing = true; b.classList.add('spin'); stopListen(false); toast('최신 버전을 받는 중입니다');
  const wait = (p, ms) => Promise.race([p, new Promise(ok => setTimeout(ok, ms))]);
  try {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 25000), stamp = Date.now(); let files;
    try { files = await Promise.all(APP_FILES.map(async f => { const u = new URL(f, baseURL()).href, r = await fetch(`${u}?fresh=${stamp}`, { cache: 'no-store', signal: c.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return { u, body: await r.blob(), type: r.headers.get('Content-Type') || '' }; })); } finally { clearTimeout(t); }
    if ('serviceWorker' in navigator) {
      const g = await wait(navigator.serviceWorker.getRegistration().catch(() => null), 3000);
      if (g) { await wait(g.update().catch(() => {}), 10000); const w = g.installing || g.waiting; if (w && w.state !== 'activated') await wait(new Promise(ok => w.addEventListener('statechange', () => { if (w.state === 'activated' || w.state === 'redundant') ok(); })), 15000); }
    }
    if ('caches' in window) for (const k of await caches.keys()) if (/^sh-v/.test(k)) { const s = await caches.open(k); await Promise.all(files.map(f => s.put(f.u, new Response(f.body, { headers: { 'Content-Type': f.type } })))); }
    try { sessionStorage.setItem('sh.fresh', '1'); } catch { /* 저장소 사용 불가 */ }
    location.reload();
  } catch { refreshing = false; b.classList.remove('spin'); toast('새로 받지 못했습니다. 인터넷 연결을 확인해 주세요. 지금 화면은 그대로 쓸 수 있습니다.'); }
};
ACT.theme = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; db.set('theme', t); toast(t === 'dark' ? '어두운 테마' : '밝은 테마'); };
ACT.top = () => tab === 'home' ? scrollTo({ top: 0 }) : showTab('home', true);
ACT.wxcity = () => { wxMode = 'city'; db.set('wxMode', wxMode); loadWx(); };
ACT.wxme = () => { wxMode = 'me'; db.set('wxMode', wxMode); loadWx(); };
ACT.wxh = () => { db.set('wxh', !db.get('wxh', false)); drawWx(); };
ACT.wxretry = () => loadWx(true);
document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]'); if (g) return g.dataset.go === tab ? scrollTo({ top: 0 }) : showTab(g.dataset.go);
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return; const r = ACT[b.dataset.act]?.(b); if (b.tagName === 'A' && r !== true) e.preventDefault();
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'or-x') { ord.x = t.value; const h = !!orderText(); document.querySelectorAll('[data-act=ordshow],[data-act=ordcopy]').forEach(b => { b.disabled = !h; }); }
  else if (t.id === 'sy-me') { db.set('me', t.value.trim()); $('#me-name').value = t.value.trim(); prepSync(); }
  else if (t.dataset.room) db.set('room', { ...db.get('room', {}), [t.dataset.room]: t.value });
  else if (t.dataset.phone) { const v = t.value.replace(/[^\d+]/g, ''); v ? phones[t.dataset.phone] = v : delete phones[t.dataset.phone]; db.set('phones', phones); drawPlan(); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'mv-a') { mvA = t.value; drawOpts(); } else if (t.id === 'mv-b') { mvB = t.value; drawOpts(); }
  else if (false) { /* 예산은 저장 버튼으로 */ }
  else if (t.id === 'sh-from') { sh.id = t.value; drawShift(); } else if (t.id === 'sh-all') { sh.all = t.checked; drawShift(); }
  else if (t.id === 'sy-plan' || t.id === 'sy-money') prepSync(); else if (t.id === 'ics-al') makeIcs();
  else if (t.id === 'fd-s') { fs = +t.value; drawFoods(); } else if (t.id === 'or-s') { ord.s = +t.value; ord.q = {}; ord.x = ''; drawOrder(true); }
  else if (t.id === 'me-name') db.set('me', t.value.trim());
  else if (t.dataset.check) { const c = db.get('checks', {}); t.checked ? c[t.dataset.check] = 1 : delete c[t.dataset.check]; db.set('checks', c); }
  else if (t.dataset.show) { const h = new Set(db.get('hidden', [])); t.checked ? h.delete(t.dataset.show) : h.add(t.dataset.show); db.set('hidden', [...h]); applyLayout(); }
});
/* ───────── 시작 ───────── */
initMove(); drawPayers(); drawNow(); drawPlan();
if (window.L) { dayMap = makeMap($('#daymap')); dayLayer = L.layerGroup().addTo(dayMap); shareMap = makeMap($('#sharemap')); shareLayer = L.layerGroup().addTo(shareMap); shareMap.setView([PLACES.hotel.lat, PLACES.hotel.lng], 14); }
drawMove(); fxInfo(); fxSync('c'); drawMoney(); drawMeet(); drawPeople(true); drawGroup(); drawDir(); drawPh(); applyLayout();
const fresh = (() => { try { const f = sessionStorage.getItem('sh.fresh'); sessionStorage.removeItem('sh.fresh'); return !!f; } catch { return false; } })();
loadWx(fresh); loadRate(fresh && rate.auto); readHash(); if (fresh) toast('최신 상태로 새로 고쳤습니다');
if (group) join();
setTimeout(saveFoods, 5000);
let hot = nextStop().next?.it.id;
setInterval(() => { const h = nextStop(), k = h.next?.it.id; if (k !== hot) { hot = k; drawPlan(); } }, 6e4);
setInterval(() => { if (!document.hidden && !sec('now').contains(document.activeElement)) drawNow(); }, 3e4);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { loadWx(); loadRate(); drawPlan(); drawMeet(); drawPeople(); drawNow(); } });
addEventListener('online', () => { saveFoods(); loadWx(true); loadRate(); });
if ('serviceWorker' in navigator && window.isSecureContext) {
  const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had || refreshing) return; if (performance.now() < 15000 && !sheet.open && !big.open && !pbox.open && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) location.reload(); else toast('새 버전을 받았습니다. 앱을 다시 열면 적용됩니다.'); });
}
