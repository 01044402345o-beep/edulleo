// chat-v2 데이터 만들기 (task CV0.2): data-src/*.json → src/data/{line1,routes,shops}.json
// 실행: node scripts/build-data.mjs   (결과 파일은 저장소에 함께 둡니다)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (f) => JSON.parse(readFileSync(`${root}data-src/${f}`, 'utf8'));
const points = read('points.json');
const routes = read('routes.json');
const seg = read('seg.json');
const shops = read('shops.json');
// 번역 초안 (2026-12-11 Claude 작성, 검수 전): 가게 순서·메뉴 순서와 같은 배열
const menusI18n = read('menus.i18n.json');
const shopsI18n = read('shops.i18n.json');
const HANGUL = /[가-힣]/;
const draft = (x, what) => {
  for (const k of ['en', 'ja', 'zh'])
    if (typeof x[k] !== 'string' || !x[k] || HANGUL.test(x[k]))
      throw new Error(`번역 오류: ${what} ${k}`);
  return { en: x.en, ja: x.ja, zh: x.zh };
};
if (shopsI18n.length !== shops.length) throw new Error('가게 번역 개수가 맞지 않음');
let menuAt = 0;
const { stations, segmentSec } = read('stations.json');

/** "중앙로역" → 역 id ("대전역"은 그대로 대전역) */
const idByKoName = new Map();
for (const s of stations) {
  idByKoName.set(s.ko, s.id);
  idByKoName.set(s.ko.endsWith('역') ? s.ko : `${s.ko}역`, s.id);
}
const stationId = (name) => {
  const id = idByKoName.get(name);
  if (!id) throw new Error(`모르는 역: ${name}`);
  return id;
};

if (seg.length !== stations.length - 1) throw new Error('역간 시간 개수가 맞지 않음');

const r5 = (n) => Math.round(n * 1e5) / 1e5;
/** 좌표가 숫자이고 대전 범위인지(아니면 중단) */
const geo = (lat, lng, what) => {
  const a = Number(lat);
  const b = Number(lng);
  if (
    typeof lat === 'boolean' ||
    lat === null ||
    lat === '' ||
    typeof lng === 'boolean' ||
    lng === null ||
    lng === '' ||
    !Number.isFinite(a) ||
    !Number.isFinite(b) ||
    a < 36.2 ||
    a > 36.5 ||
    b < 127.2 ||
    b > 127.6
  )
    throw new Error(`좌표 오류: ${what} (${lat}, ${lng})`);
  return [r5(a), r5(b)];
};

// ---- line1.json
const line1 = {
  stations: stations.map((s) => {
    const p = points[s.ko.endsWith('역') ? s.ko : `${s.ko}역`];
    if (!p) throw new Error(`역 좌표 없음: ${s.ko}`);
    const [lat, lng] = geo(p[0], p[1], s.ko);
    return { id: s.id, name: { ko: s.ko, en: s.en, ja: s.ja, zh: s.zh }, lat, lng };
  }),
  segmentSec: seg,
  segmentSource: segmentSec,
};

// ---- routes.json
const out = {};
for (const [stName, legs] of Object.entries(routes)) {
  const sid = stationId(stName);
  const stops = [];
  const idOf = new Map();
  const addStop = (name) => {
    if (idOf.has(name)) return idOf.get(name);
    const p = points[name];
    if (!p) throw new Error(`지점 좌표 없음: ${name}`);
    const isStation = idByKoName.has(name);
    const id = isStation
      ? stationId(name)
      : `${sid}-${stops.filter((s) => !s.isStation).length + 1}`;
    const [lat, lng] = geo(p[0], p[1], name);
    stops.push({
      id,
      nameKo: name,
      lat,
      lng,
      approx: p[2] === 1,
      isStation,
    });
    idOf.set(name, id);
    return id;
  };
  const outLegs = legs.map((l) => ({
    from: addStop(l.from),
    to: addStop(l.to),
    mode: l.mode,
    distM: l.dist ?? null,
    geo: l.geo.map(([a, b]) => geo(a, b, `${stName} 경로`)),
  }));
  out[sid] = { stationId: sid, stops, legs: outLegs };
}

// ---- shops.json
const count = new Map();
const outShops = shops.map((s, i) => {
  const si = shopsI18n[i];
  if (si.shop !== s.name) throw new Error(`가게 번역 순서 오류: ${s.name}`);
  const sid = stationId(s.station);
  const n = (count.get(sid) ?? 0) + 1;
  count.set(sid, n);
  if (!['식당', '카페'].includes(s.type)) throw new Error(`종류 오류: ${s.name}`);
  const [lat, lng] = geo(s.lat, s.lon, s.name);
  return {
    id: `${sid}-shop${n}`,
    stationId: sid,
    kind: s.type === '카페' ? 'cafe' : 'food',
    nameKo: s.name,
    address: s.address,
    lat,
    lng,
    routeM: s.route_m,
    nearKo: s.near ?? null,
    name: draft(si, s.name),
    menus: s.menus.map((m) => {
      const mi = menusI18n[menuAt++];
      if (!mi || mi.menu !== m.name || mi.shop !== s.name)
        throw new Error(`메뉴 번역 순서 오류: ${s.name} ${m.name}`);
      if (!['개', '인분', '공기'].includes(mi.counter)) throw new Error(`단위 오류: ${m.name}`);
      if (!mi.roman || HANGUL.test(mi.roman) || !mi.kana || HANGUL.test(mi.kana))
        throw new Error(`발음 오류: ${m.name}`);
      return {
        ko: m.name,
        priceKo: m.price,
        name: draft(mi, m.name),
        roman: mi.roman,
        kana: mi.kana,
        counter: mi.counter,
      };
    }),
    priceSource: s.price_source ?? null,
    priceDate: s.price_date ?? null,
    snsKo: s.sns ?? null,
    snsUrl: s.sns_url ?? null,
    noteKo: s.note ?? null,
    /** 현장 확인 전 예시 정보 (PRD 3장) */
    verified: false,
  };
});

if (menuAt !== menusI18n.length) throw new Error('메뉴 번역 개수가 맞지 않음');

// ---- courses.json: 공식 자료로 쓴 한국어 원고(courses.ko.json) + 번역 초안(courses.i18n.json)
const coursesKo = read('courses.ko.json');
const coursesI18n = read('courses.i18n.json');
const textOf = (c) => ({
  title: c.title,
  theme: c.theme,
  intro: c.intro,
  stops: c.stops.map((s) => ({ name: s.name, desc: s.desc })),
  tips: c.tips.map((x) => (typeof x === 'string' ? x : x.text)),
  recommended:
    c.recommended == null
      ? null
      : typeof c.recommended === 'string'
        ? c.recommended
        : c.recommended.text,
});
const outCourses = {};
for (const sid of Object.keys(out)) {
  const ko = coursesKo[sid];
  const tr = coursesI18n[sid];
  if (!ko || !tr) throw new Error(`코스 원고 없음: ${sid}`);
  const names = out[sid].stops.map((s) => s.nameKo);
  if (ko.stops.length !== names.length || ko.stops.some((s, i) => s.name !== names[i]))
    throw new Error(`코스 정류장이 경로와 다름: ${sid}`);
  const text = { ko: textOf(ko) };
  for (const lang of ['en', 'ja', 'zh']) {
    const t = textOf(tr[lang]);
    if (t.stops.length !== ko.stops.length || t.tips.length !== ko.tips.length)
      throw new Error(`번역 개수 오류: ${sid} ${lang}`);
    if (HANGUL.test(JSON.stringify(t))) throw new Error(`번역에 한글: ${sid} ${lang}`);
    if ((t.recommended === null) !== (ko.recommended == null))
      throw new Error(`권장 시간 번역 오류: ${sid} ${lang}`);
    text[lang] = t;
  }
  outCourses[sid] = { stationId: sid, checked: ko.checked, sources: ko.sources, text };
}
if (Object.keys(coursesKo).length !== Object.keys(out).length)
  throw new Error('코스 원고 개수 오류');

mkdirSync(`${root}src/data`, { recursive: true });
const write = (f, v) => writeFileSync(`${root}src/data/${f}`, JSON.stringify(v, null, 1) + '\n');
write('line1.json', line1);
write('routes.json', out);
write('shops.json', outShops);
write('courses.json', outCourses);
console.log(
  `역 ${line1.stations.length} · 코스 ${Object.keys(out).length} · 가게 ${outShops.length}`,
);
