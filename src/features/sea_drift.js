// ============================================================================
// Drift of the people in the water, geo-referencing, live conditions and the tracker panel
// ============================================================================
// Each person is dragged by the water towards a mean drift velocity (07_people.js, P.drift), on top of the wave
// orbital motion the buoyancy model already follows:
//     u_drift = u_current + u_Stokes + u_leeway
//   - u_current: the ambient surface current (manual, or MeteoFrance SMOC via Open-Meteo Marine);
//   - u_Stokes:  Stokes drift of the simulated wave spectrum (the same JONSWAP + Donelan-Banner wind sea and
//                JONSWAP swell as the FFT ocean), averaged over the depth of the floating body;
//   - u_leeway:  the wind drift of a person in the water relative to the near-surface current, from the US Coast
//                Guard field fits (Allen & Plourde 1999; Allen 2005) as tabulated in OpenDrift's OBJECTPROP.DAT:
//                L = ((slope + eps/20) U10 + offset + eps/2) cm/s, downwind and crosswind, one random eps per
//                person, right or left crosswind (jibing 4 % per hour).
// The leeway already contains the direct wind force on the exposed head and shoulders, so the body's own windage
// force is switched off while this model runs. The linear wave orbital velocity at the body's Lagrangian position
// has no mean, so the resolved waves give no Stokes drift by themselves (measured: < 2 cm/s), and adding u_Stokes
// does not count it twice.
//
// Time acceleration (time-lapse A): the whole sea runs on a clock A times faster than real time (TIMELAPSE.A,
// waveTime): the wave field evolves and is carried by the current over A dt per frame, the foam follows, and the
// people and the floating gear move A dt of mean drift per frame. Their rigid-body dynamics cannot be integrated
// against a surface evolving that fast, so in time-lapse each body is set in its floating equilibrium on the
// frame's surface (07_people floatQuasiStatic, uw_gear uwFloatQuasiStatic). The drift clock counts A dt.
//
// The leeway category also sets the floating posture drawn (07_people POSTURES); PIW-1 (state unknown) mixes them.
//
// Geo-referencing: world (0, 0) is the datum (lat0, lon0), x east and -z north, converted with the WGS-84 radii
// of curvature at lat0 (a local tangent plane: under 1 m error at 10 km).

// ---- leeway categories (OBJECTPROP.DAT rows 1-6): downwind slope [%], offset [cm/s], std [cm/s]; right; left
const PIW_TYPES = {
  'PIW-1': { name: 'Person in water, unknown state (mean values)', dw: [0.96, 0, 12], cr: [0.54, 0, 9.4], cl: [-0.54, 0, 9.4], posture: null },
  'PIW-2': { name: 'Vertical, PFD type III, conscious', dw: [0.48, 0, 8.3], cr: [0.15, 0, 6.7], cl: [-0.15, 0, 6.7], posture: 'vertical' },
  'PIW-3': { name: 'Sitting, PFD type I or II', dw: [1.6, -3.98, 2.42], cr: [0.13, 0.33, 2.11], cl: [-0.13, -0.33, 2.11], posture: 'sit' },
  'PIW-4': { name: 'Survival suit, face up', dw: [1.71, 1.12, 3.93], cr: [1.36, -3.3, 1.71], cl: [-0.13, -2.65, 1.62], posture: 'survival' },
  'PIW-5': { name: 'Scuba suit, face up', dw: [0.63, 0, 5.3], cr: [0.31, 0, 4.5], cl: [-0.31, 0, 4.5], posture: 'scuba' },
  'PIW-6': { name: 'Deceased, face down', dw: [1.117, 10.2, 3.04], cr: [0.04, 3.9, 4.05], cl: [-0.04, -3.9, 4.05], posture: 'facedown' },
};
// the posture drawn for person i: the category's own, or for PIW-1 (state unknown) a mix of all five
const PIW_MIX = ['sit', 'vertical', 'survival', 'facedown', 'scuba'];
personPosture = i => (PIW_TYPES[params.piwType] || PIW_TYPES['PIW-3']).posture ?? PIW_MIX[i % PIW_MIX.length];
const PIW_OPTIONS = Object.fromEntries(Object.entries(PIW_TYPES).map(([k, v]) => [`${k} · ${v.name}`, k]));
const JIBE_RATE = -Math.log(1 - 0.04) / 3600;            // OpenDrift default: 4 % chance per hour
const DRIFT_DRAUGHT = 0.6;                               // depth range of the floating body for the Stokes average (m)
const ACCEL_OPTIONS = { '×1 (real time)': 1, '×10': 10, '×60 (1 min/s)': 60, '×300 (5 min/s)': 300, '×600 (10 min/s)': 600, '×3600 (1 h/s)': 3600 };

Object.assign(params, {
  driftOn: true, piwType: 'PIW-3', curSpeed: 0.15, curToward: 150, curHasStokes: true,
  geoLat: 31.0, geoLon: 123.0, geoTime: '', driftAccel: 1, sunFollows: false,
});

const drift = {
  stokes0: { x: 0, z: 0 }, stokesBody: { x: 0, z: 0 }, key: '',
  ambient: { x: 0, z: 0 },             // Eulerian + tidal current used by the model (m/s)
  clock: 0,                            // drift clock (s)
  focus: null, focusRate: 0,           // followed person (null = group)
  live: null, status: '', statusFn: () => i18n('Manual conditions (offline).'), statusOk: true, busy: false,
  sunAcc: 0,
};

// ---- Stokes drift of the simulated spectrum
//   u_s(z) = (2/g) ∫∫ ω^3 S(ω) D(θ; ω) k̂(θ) e^{2kz} dω dθ,  k = ω²/g (deep water)
// averaged over 0 > z > -d:  e^{2kz} -> (1 - e^{-2kd}) / (2kd).  S is scaled exactly like the FFT spectrum:
// wave-height gain², the finer cascades' gain and the 1.2 mm cut-off.
function driftDBMoment(w, wp, spread) {            // ∫ D(θ) cos θ dθ of the Donelan-Banner sech² spreading
  const r = w / wp;
  let beta = r < 0.95 ? 2.61 * Math.pow(r, 1.3) : r < 1.6 ? 2.28 * Math.pow(r, -1.3) : Math.pow(10, -0.4 + 0.8393 * Math.exp(-0.567 * Math.log(r * r)));
  beta /= spread;
  const n = 180, h = 2 * Math.PI / n;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const th = -Math.PI + (i + 0.5) * h, sh = 1 / Math.cosh(Math.min(20, Math.abs(beta * th)));
    sum += sh * sh * Math.cos(th) * h;
  }
  return beta / (2 * Math.tanh(beta * Math.PI)) * sum;
}
const DRIFT_COS_MOMENT = (() => {                  // ∫ cos^{2s}(θ/2) cos θ dθ normalised, s = 48 (swell)
  const s = 48, q = Math.sqrt(s + 0.25) / (2 * Math.sqrt(Math.PI)), n = 720, h = 2 * Math.PI / n;
  let sum = 0;
  for (let i = 0; i < n; i++) { const th = -Math.PI + (i + 0.5) * h; sum += q * Math.pow(Math.abs(Math.cos(th / 2)), 2 * s) * Math.cos(th) * h; }
  return sum;
})();
function driftStokes(d) {
  const U = Math.max(params.windSpeed, 0.2), F = params.fetchKm * 1000, gain = params.waveHeight ** 2;
  const alpha = 0.076 * Math.pow(U * U / (F * G), 0.22), wp = 22 * Math.pow(G * G / (U * F), 1 / 3);
  const spread = 0.5 + params.choppiness, fine = 0.6 + 0.8 * params.choppiness;
  const ws = Math.sqrt(G * 2 * Math.PI / params.swellLength), hs4 = params.swellHeight * 0.25;
  const alphaS = hs4 * hs4 * 5 * ws ** 4 / (G * G) * (1 - 0.287 * Math.log(6));
  const kc3 = 2 * Math.PI * 6 / CASC_L[3], kc4 = 2 * Math.PI * 6 / CASC_L[4];
  let uw = 0, us = 0;
  const n = 400, a = Math.log(0.05), b = Math.log(25);
  for (let i = 0; i < n; i++) {
    const w = Math.exp(a + (i + 0.5) * (b - a) / n), dw = w * (b - a) / n, k = w * w / G;
    let g = k >= kc4 ? 0.85 * fine : k >= kc3 ? 1 + (fine - 1) * 0.5 : 1;
    const cut = Math.exp(-k * k * 0.0012 * 0.0012) * g * g * gain;
    const depth = d > 0 ? (1 - Math.exp(-2 * k * d)) / (2 * k * d) : 1;
    const c = 2 / G * w ** 3 * depth * cut * dw;
    if (U > 0.1) uw += c * jonswapCPU(w, wp, alpha, 3.3) * driftDBMoment(w, wp, spread);
    if (params.swellHeight > 0.001) us += c * jonswapCPU(w, ws, alphaS, 6) * DRIFT_COS_MOMENT;
  }
  const [tx, tz] = bearingVec(params.windFrom + 180), [sx, sz] = bearingVec(params.swellFrom + 180);
  return { x: uw * tx + us * sx, z: uw * tz + us * sz, wind: uw, swell: us };
}
function driftRefreshStokes() {
  const key = ['windSpeed', 'windFrom', 'fetchKm', 'waveHeight', 'choppiness', 'swellHeight', 'swellFrom', 'swellLength'].map(k => params[k]).join('|');
  if (key === drift.key) return;
  drift.key = key;
  drift.stokes0 = driftStokes(0);
  drift.stokesBody = driftStokes(DRIFT_DRAUGHT);
}

// ---- leeway of one person
function driftInitPerson(P, i) {
  const T = PIW_TYPES[params.piwType] || PIW_TYPES['PIW-3'];
  const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
  let eDW = gauss() * T.dw[2];
  while (T.dw[0] + eDW / 20 < 0) eDW = gauss() * T.dw[2];          // as OpenDrift: no negative downwind slope
  P.dr = {
    type: params.piwType, eDW, eCR: gauss() * T.cr[2], eCL: gauss() * T.cl[2], right: i % 2 === 0,
    lkp: P.dr?.lkp ?? P.pos.clone().setY(0), lkpClock: P.dr?.lkpClock ?? drift.clock,
    hist: [], leeway: { dw: 0, cw: 0 }, v: new THREE.Vector3(),
  };
  P.drift = P.drift || new THREE.Vector3();
}
function driftLeeway(P, U) {
  const T = PIW_TYPES[P.dr.type], D = P.dr;
  const [sl, of] = D.right ? T.cr : T.cl, e = D.right ? D.eCR : D.eCL;
  const dw = Math.max(0, ((T.dw[0] + D.eDW / 20) * U + T.dw[1] + D.eDW / 2) * 0.01);
  const cw = ((sl + e / 20) * U + of + e / 2) * 0.01;
  D.leeway.dw = dw; D.leeway.cw = cw;
  const [tx, tz] = sea.toward;                       // downwind; right of downwind = (-tz, tx)
  return { x: dw * tx - cw * tz, z: dw * tz + cw * tx };
}

// ---- geo-referencing (WGS-84 local tangent plane at the datum)
const WGS_A = 6378137, WGS_E2 = 6.69437999014e-3;
function geoRadii(latDeg) {
  const s = Math.sin(latDeg * D2R), w = 1 - WGS_E2 * s * s;
  return { M: WGS_A * (1 - WGS_E2) / Math.pow(w, 1.5), N: WGS_A / Math.sqrt(w) };
}
function worldToGeo(x, z) {
  const { M, N } = geoRadii(params.geoLat);
  return { lat: params.geoLat + (-z / M) * R2D, lon: params.geoLon + (x / (N * Math.cos(params.geoLat * D2R))) * R2D };
}
const fmtDM = (v, pos, neg) => {
  const t = Math.round(Math.abs(v) * 60000), d = Math.floor(t / 60000), m = (t - d * 60000) / 1000;   // no 60.000′
  return `${d}°${m.toFixed(3).padStart(6, '0')}′${v >= 0 ? pos : neg}`;
};
const bearingOf = (dx, dz) => (Math.atan2(dx, -dz) * R2D + 360) % 360;     // compass bearing of a world xz vector

// ---- sun position from the datum and the date (solar time from UTC + longitude + equation of time)
function geoSunFromDate(date) {
  const n = Math.floor((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - Date.UTC(date.getUTCFullYear(), 0, 0)) / 864e5);
  const B = 2 * Math.PI * (n - 81) / 364;
  const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);          // minutes
  const utcH = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  LAT = params.geoLat * D2R;
  DECL = 23.44 * D2R * Math.sin(2 * Math.PI * (284 + n) / 365);
  params.timeOfDay = ((utcH + params.geoLon / 15 + eot / 60) % 24 + 24) % 24;
  skyDirty = true;
}

// ---- live conditions: Open-Meteo Forecast + Marine (free, no key, CORS enabled)
const WMO_PRESET = c => c == null ? null : c >= 95 ? 'Storm' : (c >= 51 && c <= 67) || (c >= 80 && c <= 82) ? 'Rain'
  : c === 45 || c === 48 ? 'Marine fog' : c === 3 ? 'Overcast' : c === 2 ? 'Fair cumulus' : c <= 1 ? 'Clear' : (c >= 71 && c <= 77) || c === 85 || c === 86 ? 'Overcast' : null;
function driftQueryTime() {
  const s = (params.geoTime || '').trim();
  if (!s) return null;
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s + 'Z');
  if (isNaN(d)) throw new Error('Time not understood; use e.g. 2026-11-27T09:00 (UTC).');
  d.setUTCMinutes(0, 0, 0);
  return d;
}
async function driftFetchJSON(url) {
  const r = await fetch(url);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.reason || `HTTP ${r.status}`);
  return j;
}
// msg: text, or a function that builds it (rebuilt in the current language when the language changes)
function driftSetStatus(msg, ok = true) {
  drift.statusFn = typeof msg === 'function' ? msg : () => msg;
  drift.status = drift.statusFn(); drift.statusOk = ok;
  if (driftStatusEl) { driftStatusEl.textContent = drift.status; driftStatusEl.classList.toggle('bad', !ok); }
}
async function driftFetchLive() {
  if (drift.busy) return;
  const lat = +params.geoLat, lon = +params.geoLon;
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) { driftSetStatus(() => i18n('Latitude/longitude out of range.'), false); return; }
  let when;
  try { when = driftQueryTime(); } catch (e) { driftSetStatus(() => i18n(e.message), false); return; }
  drift.busy = true;
  driftSetStatus(() => i18n('Fetching live conditions…'));
  const FV = 'wind_speed_10m,wind_direction_10m,wind_gusts_10m,weather_code,temperature_2m,relative_humidity_2m,cloud_cover,visibility,precipitation';
  const MV = 'wave_height,wind_wave_height,wind_wave_direction,wind_wave_period,swell_wave_height,swell_wave_direction,swell_wave_period,swell_wave_peak_period,ocean_current_velocity,ocean_current_direction,sea_surface_temperature';
  const sel = (vars) => when ? `hourly=${vars}&start_hour=${when.toISOString().slice(0, 13)}:00&end_hour=${when.toISOString().slice(0, 13)}:00` : `current=${vars}`;
  const pick = (j, vars) => {
    const o = {}, src = when ? j.hourly : j.current;
    if (!src) return o;
    for (const v of vars.split(',')) o[v] = when ? (src[v] ? src[v][0] : null) : src[v];
    o.time = when ? (src.time ? src.time[0] : null) : src.time;
    return o;
  };
  try {
    const q = `latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&timezone=GMT`;
    const [fj, mj] = await Promise.all([
      driftFetchJSON(`https://api.open-meteo.com/v1/forecast?${q}&wind_speed_unit=ms&${sel(FV)}`),
      driftFetchJSON(`https://marine-api.open-meteo.com/v1/marine?${q}&cell_selection=sea&${sel(MV)}`).catch(e => ({ error: e })),
    ]);
    const f = pick(fj, FV);
    if (f.wind_speed_10m == null) throw new Error('No weather data for this point and time.');
    let m = mj.error ? null : pick(mj, MV);
    let note = '';
    if (m) {
      const off = Math.hypot((mj.latitude - lat) * 111e3, (mj.longitude - lon) * 111e3 * Math.cos(lat * D2R));
      if (m.wave_height == null && m.ocean_current_velocity == null) throw new Error('no sea data at this point (on land?); nothing was changed');
      else if (off > 15e3) note = () => i18n('nearest sea cell') + ` ${(off / 1000).toFixed(0)} km`;
    } else note = () => i18n('marine request failed');
    driftApplyLive(f, m);
    drift.live = { f, m, time: f.time, lat, lon };
    const bad = !!note && !m;
    driftSetStatus(() => `${i18n(when ? 'Conditions at' : 'Live')} ${f.time} UTC · ${i18n('wind')} ${f.wind_speed_10m.toFixed(1)} m/s ${i18n('from')} ${f.wind_direction_10m}°` +
      (m && m.ocean_current_velocity != null ? ` · ${i18n('current')} ${(m.ocean_current_velocity / 3.6).toFixed(2)} m/s → ${m.ocean_current_direction}°` : '') +
      (m && m.wave_height != null ? ` · Hs ${m.wave_height.toFixed(2)} m` : '') + (note ? ` · ${note()}` : ''), !bad);
  } catch (e) {
    const msg = e.message || String(e);
    driftSetStatus(() => i18n('Fetch failed, keeping the current conditions:') + ' ' + i18n(msg), false);
  } finally {
    drift.busy = false;
  }
}
function driftApplyLive(f, m) {
  const U = clamp(f.wind_speed_10m, 0.5, 40);
  // weather preset first (it blends the sky); then pin the measured values in its target
  const preset = WMO_PRESET(f.weather_code);
  if (preset && typeof skySetWeather === 'function') { params.weather = preset; skySetWeather(preset); }
  params.seaLock = true;                          // the sea comes from the measurements, not the preset
  params.windSpeed = U; params.windFrom = (f.wind_direction_10m + 360) % 360;
  if (f.temperature_2m != null) params.airTempC = f.temperature_2m;
  if (f.relative_humidity_2m != null) params.humidity = clamp(f.relative_humidity_2m / 100, 0.05, 1);
  if (typeof skyWx !== 'undefined' && skyWx.to) {
    if (f.cloud_cover != null) skyWx.to.clouds = clamp(f.cloud_cover / 100, 0, 1);
    if (f.relative_humidity_2m != null) skyWx.to.humidity = params.humidity;
    const vis = f.visibility;                     // m
    if (vis != null && vis < 10000) { skyWx.to.seaFogKm = Math.max(vis, 50) / 1000; skyWx.to.sigma = skyFogSigma(skyWx.to.seaFogKm); }
    else { skyWx.to.seaFogKm = 0; skyWx.to.sigma = 0; }
    skyWx.to.windSpeed = U;
  }
  if (m) {
    // wind sea: the fetch at which this simulator's JONSWAP gives the measured wind-wave height
    const hw = m.wind_wave_height ?? m.wave_height;
    if (hw != null && typeof seaWindHs === 'function') {
      let lo = 1, hi = 2000, gainH = 1;
      if (seaWindHs(U, hi) < hw) { gainH = hw / Math.max(seaWindHs(U, hi), 1e-3); lo = hi; }
      else if (seaWindHs(U, lo) > hw) { gainH = hw / Math.max(seaWindHs(U, lo), 1e-3); hi = lo; }
      else for (let i = 0; i < 50; i++) { const c = Math.sqrt(lo * hi); if (seaWindHs(U, c) < hw) lo = c; else hi = c; }
      params.fetchKm = Math.round(Math.sqrt(lo * hi)); params.waveHeight = clamp(gainH, 0, 2.5);
    }
    if (m.swell_wave_height != null) {
      params.swellHeight = clamp(m.swell_wave_height, 0, 4);
      if (m.swell_wave_direction != null) params.swellFrom = (m.swell_wave_direction + 360) % 360;
      const Tp = m.swell_wave_peak_period ?? (m.swell_wave_period != null ? m.swell_wave_period * 1.2 : null);
      if (Tp) params.swellLength = clamp(Math.round(G * Tp * Tp / (2 * Math.PI)), 30, 300);
    }
    if (m.sea_surface_temperature != null) params.waterTempC = m.sea_surface_temperature;
    if (m.ocean_current_velocity != null) {
      params.curSpeed = Math.round(m.ocean_current_velocity / 3.6 * 1000) / 1000;
      params.curToward = m.ocean_current_direction ?? 0;
    }
  }
  if (typeof seaLevelOf === 'function') {
    needSpectrum = true; initSpectrum();
    params.seaState = seaLevelOf(sea.HsW);
  }
  needSpectrum = true;
  if (f.time) geoSunFromDate(new Date(f.time + 'Z'));
  gui.controllersRecursive().forEach(c => c.updateDisplay());
  skyDirty = true; lutDirty = true;
}

// ---- per-frame model
const _dv = new THREE.Vector3();
function driftClockText(s) {
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, ss = Math.floor(s) % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}
// runs before the waves, probes and body physics of the frame, so all of them see the same shifted wave field
HOOKS.preUpdate.push((dt) => {
  driftRefreshStokes();
  // ambient current: the manual/fetched current; SMOC already contains the wave (Stokes) drift, which the
  // spectrum provides here, so it is taken out of the fetched value
  const [cx, cz] = bearingVec(params.curToward);
  drift.ambient.x = params.curSpeed * cx; drift.ambient.z = params.curSpeed * cz;
  if (drift.live && drift.live.m && params.curHasStokes) { drift.ambient.x -= drift.stokes0.x; drift.ambient.z -= drift.stokes0.z; }
  const A = params.paused ? 1 : params.driftAccel;
  TIMELAPSE.A = A;                                  // the sea clock (waves, foam, floating bodies) runs A times faster
  const dDrift = dt * A, extra = dt * (A - 1);
  if (params.driftOn) {
    sea.current.x = drift.ambient.x + drift.stokes0.x;              // water at the surface: ripples, dye, gear
    sea.current.z = drift.ambient.z + drift.stokes0.z;
    // the current carries the whole wave field (and its foam) with it: relative to the waves a person moves
    // only by leeway + Stokes drift, while the waves and the person together move over the ground
    moveWaves(drift.ambient.x * dDrift, drift.ambient.z * dDrift);
    waveShift.vx = drift.ambient.x; waveShift.vz = drift.ambient.z;     // velocity of the wave field on the sea clock
    // time-lapse: everything else that floats is carried by the drift of the whole sea-clock step too. The floating
    // gear is then out of its dynamics (quasi-static float), so it moves the whole step; ripples and dye keep their
    // own real-time motion and get the extra part.
    if (extra > 0) {
      const ex = sea.current.x * extra, ez = sea.current.z * extra, fx = sea.current.x * dDrift, fz = sea.current.z * dDrift;
      if (typeof water !== 'undefined' && water.drift) { water.drift.x += ex; water.drift.z += ez; }
      if (typeof uwFloaters !== 'undefined') for (const B of uwFloaters) {
        B.pos.x += fx; B.pos.z += fz;
        // its surface probes were queried last frame: move them along so this frame's samples are under the body
        B.probes.forEach((_, k) => { B.qx[k] += fx; B.qz[k] += fz; queryData[(B.probeBase + k) * 4] += fx; queryData[(B.probeBase + k) * 4 + 1] += fz; });
      }
      if (typeof uwDye !== 'undefined') for (const p of uwDye.puffs) { p.x += ex; p.z += ez; }
    }
  } else { waveShift.vx = 0; waveShift.vz = 0; }
  drift.clock += dDrift;
  const U = params.windSpeed;
  people.forEach((P, i) => {
    if (!P.dr || P.dr.type !== params.piwType) driftInitPerson(P, i);
    const pose = personPosture(i);
    if (P.posture !== pose && typeof rebuildPerson === 'function') rebuildPerson(P, pose);   // the category's posture, at once
    if (!params.driftOn) { P.drift = null; P.windage = 1; return; }
    if (!P.drift) P.drift = new THREE.Vector3();
    if (dDrift > 0 && Math.random() < 1 - Math.exp(-JIBE_RATE * dDrift)) P.dr.right = !P.dr.right;   // jibing
    const L = driftLeeway(P, U);
    P.drift.set(drift.ambient.x + drift.stokesBody.x + L.x, 0, drift.ambient.z + drift.stokesBody.z + L.z);
    P.windage = 0;
    // time-lapse: the body is out of its dynamics (quasi-static float), so it moves the whole step of mean drift
    if (extra > 0) { P.pos.x += P.drift.x * dDrift; P.pos.z += P.drift.z * dDrift; }
    // a jump the drift cannot explain (respawn / regroup): that position becomes the new last-known position
    if (P.dr.prev && Math.hypot(P.pos.x - P.dr.prev.x, P.pos.z - P.dr.prev.z) > 25 + Math.hypot(P.drift.x, P.drift.z) * dDrift * 3) {
      P.dr.lkp.copy(P.pos).setY(0); P.dr.lkpClock = drift.clock; P.dr.hist.length = 0;
    }
    (P.dr.prev = P.dr.prev || new THREE.Vector3()).copy(P.pos);
    // over-ground track for the panel: one fix every 5 s of drift clock, speed from the last ≥ 60 s
    const H = P.dr.hist, last = H[H.length - 1];
    if (!last || drift.clock - last.t >= 5 || drift.clock < last.t) {
      if (last && drift.clock < last.t) H.length = 0;
      H.push({ t: drift.clock, x: P.pos.x, z: P.pos.z });
      while (H.length > 2 && drift.clock - H[1].t >= 60) H.shift();
    }
    const h0 = H[0];
    if (h0 && drift.clock - h0.t >= 20) P.dr.v.set((P.pos.x - h0.x) / (drift.clock - h0.t), 0, (P.pos.z - h0.z) / (drift.clock - h0.t));
    else P.dr.v.copy(P.drift);
  });
  if (drift.focus && !people.includes(drift.focus)) drift.focus = null;
  // the sun can run on the drift clock (time-lapse over hours)
  if (params.sunFollows && dDrift > 0) {
    params.timeOfDay = (params.timeOfDay + dDrift / 3600) % 24;
    drift.sunAcc += dt;
    if (drift.sunAcc > 0.5) { drift.sunAcc = 0; skyDirty = true; }
  }
});

// ---- camera focus: follow one person (the orbit and the drone gimbal keep their offset)
// in time-lapse the people move up to a few hundred m/s over the ground: the camera locks on instead of easing
cameraFollow = out => {
  const lock = TIMELAPSE.A > 1 ? 1e4 : 0;
  if (!drift.focus) { if (!lock) return 0; groupCentroid(out); return lock; }
  out.copy(drift.focus.pos).setY(0);
  return lock || 4;
};
function driftFocus(P) {
  drift.focus = P;
  if (cameraDriver) return;                          // a route flight owns the camera
  params.followGroup = true;
  const c = P ? P.pos.clone().setY(0) : groupCentroid(new THREE.Vector3());
  const off = camera.position.clone().sub(controls.target);
  if (off.length() > 120 || off.y < 1) {             // too far away: a fresh view, back to the sun
    const ang = Math.atan2(lightDir.z, lightDir.x) + Math.PI + 0.45;
    off.set(Math.cos(ang) * 16, 3.2, Math.sin(ang) * 16);
  }
  controls.target.copy(c);
  camera.position.copy(c).add(off);
  controls.update();
  gui.controllersRecursive().forEach(k => { if (k.property === 'followGroup') k.updateDisplay(); });
}
function driftNearest() {
  let best = null, bd = Infinity;
  for (const P of people) { const d = Math.hypot(P.pos.x - camera.position.x, P.pos.z - camera.position.z); if (d < bd) { bd = d; best = P; } }
  return best;
}
function driftResetLKP() {
  drift.clock = 0;
  people.forEach(P => { if (P.dr) { P.dr.lkp.copy(P.pos).setY(0); P.dr.lkpClock = 0; P.dr.hist.length = 0; } });
}

// ---- GUI: professional panel folder
const fDrift = gui.addFolder('Drift & position');
fDrift.add(params, 'driftOn').name('Drift model (current + Stokes + leeway)');
fDrift.add(params, 'geoLat', -89.9, 89.9, 0.0001).name('Latitude (°)').onChange(() => { LAT = params.geoLat * D2R; skyDirty = true; });
fDrift.add(params, 'geoLon', -180, 180, 0.0001).name('Longitude (°)');
fDrift.add(params, 'geoTime').name('Time UTC (blank = now)');
fDrift.add({ fetch: driftFetchLive }, 'fetch').name('⟳ Fetch live conditions');
const driftStatusEl = document.createElement('div');
driftStatusEl.className = 'drift-status';
driftStatusEl.textContent = drift.statusFn();
fDrift.$children.appendChild(driftStatusEl);
fDrift.add(params, 'curSpeed', 0, 3, 0.001).name('Current speed (m/s)').listen();
fDrift.add(params, 'curToward', 0, 360, 1).name('Current toward (°)').listen();
fDrift.add(params, 'curHasStokes').name('Fetched current includes Stokes drift');
fDrift.add(params, 'piwType', PIW_OPTIONS).name('Person category (leeway)');
fDrift.add(params, 'driftAccel', ACCEL_OPTIONS).name('Time acceleration').listen();
fDrift.add(params, 'sunFollows').name('Sun follows drift clock');
fDrift.add({ reset: driftResetLKP }, 'reset').name('Reset last-known positions');
params.driftTracks = true;
fDrift.add(params, 'driftTracks').name('Show drift tracks (overlay)');
params.driftArrows = true;
fDrift.add(params, 'driftArrows').name('Show drift arrows (water + leeway = drift)');

// ---- on-screen overlay (main view only, not the sensor windows or recordings): each person's track over the
// ground as breadcrumbs, a marker at the last-known position and a number label. These are fixed to the Earth,
// so they show the drift even while the camera follows the person and the waves move with the current.
const ovScene = new THREE.Scene();
const ovTex = (draw) => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
};
const OV_DOT = ovTex(g => { g.fillStyle = '#fff'; g.beginPath(); g.arc(32, 32, 26, 0, 7); g.fill(); });
const OV_LKP = ovTex(g => {
  g.strokeStyle = '#fff'; g.lineWidth = 6; g.beginPath(); g.arc(32, 32, 22, 0, 7); g.stroke();
  g.beginPath(); g.moveTo(32, 2); g.lineTo(32, 62); g.moveTo(2, 32); g.lineTo(62, 32); g.stroke();
});
const OV_COLORS = ['#ff6b4a', '#ffd23f', '#3ee0a1', '#4ab8ff', '#c78bff', '#ff8fd0', '#9cff57', '#ffffff'];
const OV_N = 600;
const ovOf = new Map();
function ovLabelTex(text, color) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const g = c.getContext('2d');
  g.font = 'bold 40px Segoe UI, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.strokeText(text, 64, 34);
  g.fillStyle = color; g.fillText(text, 64, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// drift arrows at each person, flat on the sea and fixed to the Earth, drawn as a vector sum: the water at the
// body (current + Stokes drift at the body's depth), then the leeway (the wind drift relative to that water), and
// from the person to the end the resulting drift over the ground. Length = the distance moved in ovArrowS seconds:
// up to OV_ARROW_S, shortened (the same for everyone) so that the longest arrow stays within OV_ARROW_MAX metres.
// The leeway and drift arrows are set off sideways by a few widths, so they stay apart when all three are collinear.
// When the wind blows against the current the leeway points back against the water, and the person moves
// upstream relative to the waves even though, over the ground, it still goes with the current (or nearly stops).
const OV_ARROW_S = 30, OV_ARROW_MAX = 4;
let ovArrowS = OV_ARROW_S;
const OV_ARROW = [['water', '#4ab8ff'], ['leeway', '#ffb020'], ['drift', '#ffffff']];
function ovArrowMesh(color) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9 * 3), 3));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
  m.frustumCulled = false; m.renderOrder = 21;
  return m;
}
// a flat arrow from (ox, oz) along (vx, vz), shaft half-width w, at height y, set off sideways by side
function ovArrowSet(m, ox, oz, vx, vz, w, y, side = 0) {
  const L = Math.hypot(vx, vz);
  m.visible = L > 0.05;
  if (!m.visible) return;
  const ux = vx / L, uz = vz / L, nx = -uz, nz = ux;
  ox += nx * side; oz += nz * side;
  const hl = Math.min(L * 0.45, 6 * w), hw = 2.6 * w, s = L - hl;
  const P = (a, b) => [ox + ux * a + nx * b, y, oz + uz * a + nz * b];
  const v = [P(0, -w), P(s, -w), P(s, w), P(0, -w), P(s, w), P(0, w), P(s, -hw), P(L, 0), P(s, hw)].flat();
  m.geometry.attributes.position.array.set(v);
  m.geometry.attributes.position.needsUpdate = true;
}
function ovMake(P, i) {
  const color = OV_COLORS[i % OV_COLORS.length];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(OV_N * 3), 3));
  geo.setDrawRange(0, 0);
  const mat = { depthTest: false, depthWrite: false, transparent: true };
  const track = new THREE.Points(geo, new THREE.PointsMaterial({ ...mat, map: OV_DOT, color, size: 5, sizeAttenuation: false, opacity: 0.85 }));
  const lkp = new THREE.Sprite(new THREE.SpriteMaterial({ ...mat, map: OV_LKP, color, sizeAttenuation: false }));
  lkp.scale.setScalar(0.03);
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ ...mat, map: ovLabelTex('#' + (i + 1), color), sizeAttenuation: false }));
  label.scale.set(0.05, 0.025, 1);
  for (const o of [track, lkp, label]) { o.frustumCulled = false; o.renderOrder = 20; ovScene.add(o); }
  const arrows = OV_ARROW.map(([, c]) => { const m = ovArrowMesh(c); ovScene.add(m); return m; });
  return { i, track, lkp, label, arrows, n: 0, lkpClock: null };
}
function ovFree(O) {
  for (const m of O.arrows) { ovScene.remove(m); m.geometry.dispose(); m.material.dispose(); }
  for (const o of [O.track, O.lkp, O.label]) {
    ovScene.remove(o);
    if (o.material.map && o.material.map !== OV_DOT && o.material.map !== OV_LKP) o.material.map.dispose();
    o.material.dispose();
  }
  O.track.geometry.dispose();
}
function ovUpdate() {
  for (const [P, O] of ovOf) if (!people.includes(P)) { ovFree(O); ovOf.delete(P); }
  // one time scale for all arrows, so their lengths compare across people
  const wx0 = drift.ambient.x + drift.stokesBody.x, wz0 = drift.ambient.z + drift.stokesBody.z;
  let vmax = Math.hypot(wx0, wz0);
  for (const P of people) if (P.drift) vmax = Math.max(vmax, Math.hypot(P.drift.x, P.drift.z), Math.hypot(P.drift.x - wx0, P.drift.z - wz0));
  ovArrowS = vmax > 0 ? Math.max(1, Math.min(OV_ARROW_S, Math.round(OV_ARROW_MAX / vmax))) : OV_ARROW_S;
  people.forEach((P, i) => {
    if (!P.dr) return;
    let O = ovOf.get(P);
    if (O && O.i !== i) { ovFree(O); O = null; }
    if (!O) { O = ovMake(P, i); ovOf.set(P, O); }
    const pos = O.track.geometry.attributes.position, a = pos.array;
    if (O.lkpClock !== P.dr.lkpClock) { O.n = 0; O.lkpClock = P.dr.lkpClock; }   // new last-known position: new track
    O.lkp.position.set(P.dr.lkp.x, 0.1, P.dr.lkp.z);
    O.label.position.set(P.pos.x, P.pos.y + 1.3, P.pos.z);
    // drift arrows: water at the body + leeway = drift over the ground
    const showA = params.driftArrows && params.driftOn && P.drift;
    O.arrows.forEach(m => { m.visible = !!showA; });
    if (showA) {
      const S = ovArrowS, wx = drift.ambient.x + drift.stokesBody.x, wz = drift.ambient.z + drift.stokesBody.z;
      const w = 0.07 + 0.004 * camera.position.distanceTo(P.pos);       // stays visible from further away
      ovArrowSet(O.arrows[0], P.pos.x, P.pos.z, wx * S, wz * S, w, 0.2);
      ovArrowSet(O.arrows[1], P.pos.x + wx * S, P.pos.z + wz * S, (P.drift.x - wx) * S, (P.drift.z - wz) * S, w * 0.8, 0.21, 3 * w);
      ovArrowSet(O.arrows[2], P.pos.x, P.pos.z, P.drift.x * S, P.drift.z * S, w, 0.22, -3 * w);
    }
    // a crumb every max(0.4 m, distance from LKP / 250); when full, every other crumb is dropped
    const dl = Math.hypot(P.pos.x - P.dr.lkp.x, P.pos.z - P.dr.lkp.z), step = Math.max(0.4, dl / 250);
    const k = O.n - 1;
    if (O.n === 0 || Math.hypot(P.pos.x - a[k * 3], P.pos.z - a[k * 3 + 2]) >= step) {
      if (O.n >= OV_N) {
        for (let j = 0; j < OV_N / 2; j++) { a[j * 3] = a[j * 6]; a[j * 3 + 1] = a[j * 6 + 1]; a[j * 3 + 2] = a[j * 6 + 2]; }
        O.n = OV_N / 2;
      }
      a[O.n * 3] = P.pos.x; a[O.n * 3 + 1] = 0.05; a[O.n * 3 + 2] = P.pos.z;
      O.n++;
      O.track.geometry.setDrawRange(0, O.n);
      pos.needsUpdate = true;
    }
  });
}
HOOKS.update.push(() => { if (params.driftTracks || params.driftArrows) ovUpdate(); });
HOOKS.afterMain.push(() => {
  if (!(params.driftTracks || params.driftArrows) || !ovOf.size) return;
  for (const O of ovOf.values()) for (const o of [O.track, O.lkp]) o.visible = params.driftTracks;
  const ac = renderer.autoClear;
  renderer.autoClear = false;
  renderer.setRenderTarget(null);
  renderer.render(ovScene, camera);
  renderer.autoClear = ac;
});
fDrift.close();

// ---- tracker panel (left, below the HUD): every person's position, drift and a Focus button
const driftCss = document.createElement('style');
driftCss.textContent = `
.drift-status { margin: 2px 6px 6px; padding: 6px 8px; border-radius: 4px; background: rgba(120, 190, 215, 0.1);
  border-left: 3px solid rgba(127, 212, 255, 0.7); color: #dbe9ee; font-size: 11px; line-height: 1.4; }
.drift-status.bad { border-left-color: #ff8a65; color: #ffd8cc; }
#mobPanel { position: fixed; left: 12px; width: 340px; z-index: 5; color: #e6f0f4; background: rgba(5, 14, 22, 0.55);
  backdrop-filter: blur(6px); border-radius: 8px; font: 11px/1.4 "Segoe UI", system-ui, "Microsoft YaHei", "PingFang SC", sans-serif;
  display: flex; flex-direction: column; overflow: hidden; }
#mobPanel .hd { display: flex; align-items: center; gap: 6px; padding: 7px 10px 5px; flex-wrap: wrap; }
#mobPanel .hd b { font-size: 12px; font-weight: 600; margin-right: auto; }
#mobPanel .sub { padding: 0 10px 5px; color: #93aebb; }
#mobPanel .list { overflow-y: auto; padding: 0 6px 6px; }
#mobPanel .row { display: grid; grid-template-columns: 1fr auto; gap: 1px 8px; padding: 5px 5px; border-radius: 5px; }
#mobPanel .row + .row { border-top: 1px solid rgba(190, 215, 225, 0.12); }
#mobPanel .row.on { background: rgba(64, 160, 200, 0.22); }
#mobPanel .pos { font-family: Consolas, "Cascadia Mono", monospace; color: #fff; }
#mobPanel .k { color: #93aebb; }
#mobPanel .warn { color: #ffb020; }
#mobPanel .row .btn { grid-row: 1 / span 3; align-self: center; }
#mobPanel button { all: unset; cursor: pointer; padding: 3px 8px; border-radius: 4px; border: 1px solid rgba(190, 215, 225, 0.4);
  color: #dbe9ee; background: rgba(20, 40, 52, 0.6); font-size: 11px; white-space: nowrap; }
#mobPanel button:hover { background: rgba(64, 160, 200, 0.35); color: #fff; }
#mobPanel button.on { background: rgba(64, 160, 200, 0.7); color: #fff; border-color: transparent; }
#mobPanel button:focus-visible { outline: 2px solid #7fd4ff; outline-offset: 1px; }
#mobPanel .seg { display: inline-flex; }
#mobPanel .seg button { border-radius: 0; margin-left: -1px; padding: 3px 6px; }
#mobPanel .seg button:first-child { border-radius: 4px 0 0 4px; } #mobPanel .seg button:last-child { border-radius: 0 4px 4px 0; }
#mobPanel .tog { margin-left: 4px; }
#mobPanel.min .list, #mobPanel.min .sub { display: none; }`;
document.head.appendChild(driftCss);
const mobPanel = document.createElement('div');
mobPanel.id = 'mobPanel';
mobPanel.innerHTML = `<div class="hd"><b></b><span class="seg"></span><button type="button" class="near"></button><button type="button" class="grp"></button><button type="button" class="fix"></button><button type="button" class="tog">–</button></div>
  <div class="sub"></div><div class="list"></div>`;
document.body.appendChild(mobPanel);
const mobTitle = mobPanel.querySelector('.hd b'), mobSub = mobPanel.querySelector('.sub'), mobList = mobPanel.querySelector('.list');
const mobSeg = mobPanel.querySelector('.seg');
for (const [lab, v] of [['×1', 1], ['×60', 60], ['×600', 600], ['×3600', 3600]]) {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = lab; b.dataset.a = v; mobSeg.appendChild(b);
}
mobSeg.addEventListener('click', e => { const b = e.target.closest('button'); if (b) params.driftAccel = +b.dataset.a; driftPanelUpdate(true); });
mobPanel.querySelector('.near').addEventListener('click', () => { const P = driftNearest(); if (P) driftFocus(P); driftPanelUpdate(true); });
mobPanel.querySelector('.grp').addEventListener('click', () => { driftFocus(null); driftPanelUpdate(true); });
mobPanel.querySelector('.fix').addEventListener('click', () => {     // camera holds still over the ground
  drift.focus = null; params.followGroup = false;
  gui.controllersRecursive().forEach(k => { if (k.property === 'followGroup') k.updateDisplay(); });
  driftPanelUpdate(true);
});
mobPanel.querySelector('.tog').addEventListener('click', () => { mobPanel.classList.toggle('min'); driftPanelUpdate(true); });
mobList.addEventListener('click', e => {
  const b = e.target.closest('button[data-i]');
  if (b) { const P = people[+b.dataset.i]; if (P) driftFocus(P); driftPanelUpdate(true); }
});
let mobRows = [];
function driftPanelLayout() {
  const hud = document.getElementById('hud').getBoundingClientRect();
  const sens = document.getElementById('winRGB');
  const sr = sens ? sens.getBoundingClientRect() : null;
  const sb = sr && sr.height > 0 && getComputedStyle(sens).display !== 'none' && sr.left < 352 ? sr.top : window.innerHeight;
  mobPanel.style.top = Math.round(hud.bottom + 8) + 'px';
  mobPanel.style.maxHeight = Math.max(90, Math.round(sb - hud.bottom - 20)) + 'px';
  mobPanel.style.width = Math.min(340, window.innerWidth - 24) + 'px';
}
function driftPanelUpdate(force) {
  driftPanelLayout();
  const zh = LANG === 'zh';
  mobTitle.textContent = i18n('Persons in water · positions');
  mobPanel.querySelector('.near').textContent = i18n('Focus nearest');
  const grp = mobPanel.querySelector('.grp');
  grp.textContent = i18n('Group');
  grp.classList.toggle('on', !drift.focus && params.followGroup);
  const fix = mobPanel.querySelector('.fix');
  fix.textContent = i18n('Fixed');
  fix.title = i18n('Camera holds still over the ground: watch the people and the water drift past the tracks');
  fix.classList.toggle('on', !params.followGroup);
  mobPanel.querySelector('.tog').textContent = mobPanel.classList.contains('min') ? '+' : '–';
  mobPanel.querySelector('.tog').title = i18n('Collapse / expand');
  mobSeg.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.a === params.driftAccel));
  mobSeg.title = i18n('Time acceleration');
  const g0 = worldToGeo(0, 0);
  const cur = Math.hypot(drift.ambient.x, drift.ambient.z);
  const wBody = [drift.ambient.x + drift.stokesBody.x, drift.ambient.z + drift.stokesBody.z];
  const windVsCur = Math.hypot(...wBody) > 0.02 ? Math.abs((((params.windFrom + 180) - bearingOf(wBody[0], wBody[1])) % 360 + 540) % 360 - 180) : 0;
  mobSub.innerHTML = `${i18n('Datum')} ${fmtDM(g0.lat, 'N', 'S')} ${fmtDM(g0.lon, 'E', 'W')} · ${i18n('drift clock')} ${driftClockText(drift.clock)}` +
    (params.driftOn ? `<br>${i18n('current')} ${cur.toFixed(2)} m/s → ${bearingOf(drift.ambient.x, drift.ambient.z).toFixed(0)}° <span class="k">(${i18n('carries the waves')})</span> · Stokes ${Math.hypot(drift.stokesBody.x, drift.stokesBody.z).toFixed(3)} m/s → ${bearingOf(drift.stokesBody.x, drift.stokesBody.z).toFixed(0)}° · ${params.piwType}` +
      `<br>${i18n('wind')} ${params.windSpeed.toFixed(1)} m/s ${i18n('from')} ${params.windFrom.toFixed(0)}° (${i18n('blows toward')} ${((params.windFrom + 180) % 360).toFixed(0)}°)` +
      (windVsCur > 120 ? ` · <span class="warn">${i18n('wind against current: people move upstream relative to the water')}</span>` : '') +
      (params.driftArrows ? `<br><span class="k">${i18n('arrows')} (${ovArrowS} s):</span> <span style="color:#4ab8ff">■ ${i18n('water')}</span> + <span style="color:#ffb020">■ ${i18n('leeway')}</span> = <span style="color:#fff">■ ${i18n('drift over ground')}</span>` : '')
      : `<br>${i18n('Drift model off')}`) + (drift.live ? `<br>${i18n('Live data')} ${drift.live.time} UTC (Open-Meteo)` : `<br>${i18n('Manual conditions (offline).')}`);
  if (mobRows.length !== people.length || force === 'rebuild') {
    mobList.innerHTML = people.map((_, i) => `<div class="row"><div class="pos"></div><button type="button" class="btn" data-i="${i}"></button><div class="m1"></div><div class="m2"></div></div>`).join('');
    mobRows = [...mobList.querySelectorAll('.row')].map(r => ({ r, pos: r.querySelector('.pos'), m1: r.querySelector('.m1'), m2: r.querySelector('.m2'), b: r.querySelector('button') }));
  }
  people.forEach((P, i) => {
    const R = mobRows[i], g = worldToGeo(P.pos.x, P.pos.z);
    const v = P.dr ? P.dr.v : P.vel, sp = Math.hypot(v.x, v.z);
    const lk = P.dr ? P.dr.lkp : P.pos, dx = P.pos.x - lk.x, dz = P.pos.z - lk.z, dist = Math.hypot(dx, dz);
    R.r.classList.toggle('on', drift.focus === P);
    R.pos.textContent = `#${i + 1}  ${fmtDM(g.lat, 'N', 'S')}  ${fmtDM(g.lon, 'E', 'W')}`;
    R.m1.innerHTML = `<span class="k">${g.lat.toFixed(6)}, ${g.lon.toFixed(6)}</span>`;
    const lw = P.dr ? P.dr.leeway : null;
    R.m2.innerHTML = `${i18n('drift')} ${sp.toFixed(2)} m/s (${(sp * 1.943844).toFixed(2)} kn) → ${bearingOf(v.x, v.z).toFixed(0)}° · ` +
      (P.dr && params.driftOn ? `<span class="k">${i18n('vs waves')} ${Math.hypot(v.x - drift.ambient.x, v.z - drift.ambient.z).toFixed(3)} m/s → ${bearingOf(v.x - drift.ambient.x, v.z - drift.ambient.z).toFixed(0)}° (${i18n('model')} ${Math.hypot(P.drift.x - drift.ambient.x, P.drift.z - drift.ambient.z).toFixed(3)})</span> · ` : '') +
      `${i18n('from LKP')} ${dist < 1000 ? dist.toFixed(0) + ' m' : (dist / 1000).toFixed(2) + ' km'} ${i18n('at')} ${bearingOf(dx, dz).toFixed(0)}°` +
      (lw && params.driftOn ? ` · <span class="k">${i18n('leeway')} ${(lw.dw * 100).toFixed(1)}/${(lw.cw * 100).toFixed(1)} cm/s ${P.dr.right ? 'R' : 'L'}</span>` : '');
    R.b.textContent = i18n('Focus');
    R.b.classList.toggle('on', drift.focus === P);
    R.b.title = zh ? `镜头对准 ${i + 1} 号并跟随` : `Point the camera at #${i + 1} and follow`;
  });
}
let driftPanelT = 0;
HOOKS.lateUpdate.push((dt, dtReal) => {
  driftPanelT -= dtReal;
  if (driftPanelT > 0) return;
  driftPanelT = 0.25;
  driftPanelUpdate();
});
window.addEventListener('resize', () => driftPanelUpdate());
LANG_HOOKS.push(() => { driftPanelUpdate('rebuild'); driftSetStatus(drift.statusFn, drift.statusOk); });

// ---- the recorder's per-frame metadata picks up the geo positions through this (see zz_recorder.js)
function driftGeoMeta() {
  return {
    datum: { lat: params.geoLat, lon: params.geoLon, frame: 'WGS-84 local tangent plane, x east, -z north' },
    driftClock_s: drift.clock, timeAcceleration: params.driftAccel, leewayCategory: params.piwType,
    current_east_north_ms: [drift.ambient.x, -drift.ambient.z], stokes_east_north_ms: [drift.stokesBody.x, -drift.stokesBody.z],
    live: drift.live ? { time: drift.live.time, source: 'Open-Meteo Forecast + Marine (MeteoFrance SMOC currents)' } : null,
    people: people.map((P, i) => { const g = worldToGeo(P.pos.x, P.pos.z); return { id: i + 1, lat: g.lat, lon: g.lon, drift_east_north_ms: P.dr ? [P.dr.v.x, -P.dr.v.z] : null }; }),
  };
}

Object.assign(ZH, {
  'Fixed': '固定', 'Camera holds still over the ground: watch the people and the water drift past the tracks': '镜头相对地面固定：可看到人员与海水一起漂过轨迹',
  'vs waves': '相对波浪', 'model': '模型', 'Show drift tracks (overlay)': '显示漂移轨迹（叠加）',
  'Show drift arrows (water + leeway = drift)': '显示漂移箭头（水流 + 风致漂移 = 漂移）', 'carries the waves': '携带波浪',
  'blows toward': '吹向', 'wind against current: people move upstream relative to the water': '风与海流相反：人相对水体逆流移动',
  'arrows': '箭头', 'water': '水流', 'drift over ground': '对地漂移',
  'Drift & position': '漂移与位置', 'Drift model (current + Stokes + leeway)': '漂移模型（海流 + 斯托克斯 + 风致漂移）',
  'Latitude (°)': '纬度（°）', 'Longitude (°)': '经度（°）', 'Time UTC (blank = now)': '时间 UTC（留空 = 现在）',
  '⟳ Fetch live conditions': '⟳ 获取实时海况', 'Current speed (m/s)': '海流速度（m/s）', 'Current toward (°)': '海流去向（°）',
  'Fetched current includes Stokes drift': '获取的海流已含斯托克斯漂移', 'Person category (leeway)': '落水者类别（风致漂移）',
  'Time acceleration': '时间加速', 'Sun follows drift clock': '太阳随漂移时钟运行', 'Reset last-known positions': '重置最后已知位置',
  'Persons in water · positions': '落水人员 · 位置', 'Focus nearest': '对准最近', 'Group': '整组', 'Focus': '对准',
  'Collapse / expand': '收起 / 展开', 'Datum': '基准点', 'drift clock': '漂移时钟', 'current': '海流', 'from LKP': '距最后已知位置',
  'at': '方位', 'leeway': '风致漂移', 'Drift model off': '漂移模型已关闭', 'Live data': '实时数据', 'Live': '实时', 'wind': '风',
  'Manual conditions (offline).': '手动设定海况（离线）。', 'Fetching live conditions…': '正在获取实时海况…',
  'Fetch failed, keeping the current conditions:': '获取失败，保持当前设置：', 'Latitude/longitude out of range.': '经纬度超出范围。',
  'No weather data for this point and time.': '该地点和时间没有气象数据。', 'no sea data at this point (on land?); nothing was changed': '此处没有海洋数据（陆地？），未做任何改动', 'Conditions at': '海况时间',
  'nearest sea cell': '最近海洋网格', 'marine request failed': '海洋数据请求失败',
  'Time not understood; use e.g. 2026-11-27T09:00 (UTC).': '时间格式无法识别，请用例如 2026-11-27T09:00（UTC）。',
  'opt:Person category (leeway)>PIW-1 · Person in water, unknown state (mean values)': 'PIW-1 · 落水者，状态未知（平均值）',
  'opt:Person category (leeway)>PIW-2 · Vertical, PFD type III, conscious': 'PIW-2 · 直立，III 型救生衣，清醒',
  'opt:Person category (leeway)>PIW-3 · Sitting, PFD type I or II': 'PIW-3 · 坐姿，I 或 II 型救生衣',
  'opt:Person category (leeway)>PIW-4 · Survival suit, face up': 'PIW-4 · 救生服，面朝上',
  'opt:Person category (leeway)>PIW-5 · Scuba suit, face up': 'PIW-5 · 潜水服，面朝上',
  'opt:Person category (leeway)>PIW-6 · Deceased, face down': 'PIW-6 · 遇难者，面朝下',
  'opt:Time acceleration>×1 (real time)': '×1（实时）', 'opt:Time acceleration>×60 (1 min/s)': '×60（1 分钟/秒）',
  'opt:Time acceleration>×300 (5 min/s)': '×300（5 分钟/秒）', 'opt:Time acceleration>×600 (10 min/s)': '×600（10 分钟/秒）',
  'opt:Time acceleration>×3600 (1 h/s)': '×3600（1 小时/秒）',
});

HOOKS.ready.push(() => {
  driftPanelUpdate('rebuild');
  window.sim.drift = { state: drift, focus: driftFocus, fetchLive: driftFetchLive, worldToGeo, stokes: driftStokes, leewayTypes: PIW_TYPES, geoMeta: driftGeoMeta, resetLKP: driftResetLKP, waveShift: () => ({ x: waveShift.x, z: waveShift.z }), overlay: ovOf,
    timelapse: TIMELAPSE, seaClock: () => waveTime, gear: () => (typeof uwFloaters !== 'undefined' ? uwFloaters : []) };
});
