// ============================================================================
// Professional panel layout
// ============================================================================
// Each feature builds its controls where its code lives; this file, which runs after all of them, regroups the
// professional panel around the way it is used: set up the scenario, then the environment, the people, the view,
// the sensors, the mission and recording, and the display. Controls are moved, never rebuilt, so every handler,
// .listen() and the simple panel's mirrors keep working. A moved control remembers the folder it came from
// (c._ctx), which the translation uses for its 'Folder>Label' keys. Labels get units, and terms that need it a
// tooltip, in both languages.
{
  const all = gui.controllersRecursive();
  const folderOf = t => gui.foldersRecursive().find(f => f._title === t);
  // a control by property, optionally only inside the folder with that (original) title
  const C = (prop, from) => {
    const c = all.find(c => c.property === prop && (!from || c.parent._title === from));
    if (!c) console.warn('layout: no control', prop, from);
    return c;
  };
  const detach = (o, list) => { const p = o.parent, i = p[list].indexOf(o), j = p.children.indexOf(o); if (i >= 0) p[list].splice(i, 1); if (j >= 0) p.children.splice(j, 1); };
  const moveCtl = (c, to, name) => {
    if (!c) return null;
    if (c._ctx === undefined) c._ctx = c.parent._title;
    detach(c, 'controllers');
    to.children.push(c); to.controllers.push(c); to.$children.appendChild(c.domElement); c.parent = to;
    if (name) c.name(name);
    return c;
  };
  const moveFolder = (f, to, title) => {
    if (!f) return null;
    detach(f, 'folders');
    to.children.push(f); to.folders.push(f); to.$children.appendChild(f.domElement); f.parent = to;
    if (title) f.title(title);
    return f;
  };
  const sub = (parent, title) => parent.addFolder(title);
  const old = gui.folders.slice();                     // the feature folders, emptied and removed at the end

  // ---- 1. Scenario: where and when, live data and the clocks
  const fScen = gui.addFolder('Scenario');
  moveCtl(C('geoLat'), fScen);
  moveCtl(C('geoLon'), fScen);
  moveCtl(C('geoTime'), fScen);
  moveCtl(C('fetch'), fScen);
  const st = document.querySelector('.drift-status');
  if (st) fScen.$children.appendChild(st);
  moveCtl(C('timeOfDay'), fScen);
  moveCtl(C('sunFollows'), fScen, 'Sun follows drift clock');
  moveCtl(C('driftAccel'), fScen, 'Time-lapse');
  moveCtl(C('paused'), fScen);

  // ---- 2. Environment
  const fEnv = gui.addFolder('Environment');
  moveFolder(folderOf('Wind & waves'), fEnv, 'Sea & wind');        // with the sea-condition card
  const fCur = sub(fEnv, 'Current & drift');
  moveCtl(C('driftOn'), fCur);
  moveCtl(C('curSpeed'), fCur);
  moveCtl(C('curToward'), fCur);
  const fWx = sub(fEnv, 'Weather & sky');
  moveCtl(C('weather', 'Weather'), fWx, 'Weather preset');
  moveCtl(C('weatherBlend'), fWx, 'Weather transition (s)');
  moveCtl(C('rain'), fWx, 'Rain (0–1)');
  moveCtl(C('lightning'), fWx, 'Lightning rate ×');
  moveCtl(C('flash'), fWx);
  moveCtl(C('seaFogKm'), fWx);
  moveCtl(C('clouds', 'Sky & light'), fWx, 'Cloud cover (0–1)');
  moveCtl(C('veil'), fWx, 'High cloud veil (0–1)');
  moveCtl(C('haze'), fWx, 'Haze (aerosol turbidity)');
  moveCtl(C('fog', 'Sky & light'), fWx, 'Distance haze ×');
  const fCl = moveFolder(folderOf('Volumetric clouds'), fWx);
  if (fCl) { const dup = fCl.controllers.find(c => c.property === 'clouds'); if (dup) dup.hide(); }   // same as Cloud cover
  moveFolder(folderOf('God rays'), fWx);
  const fWat = sub(fEnv, 'Water & temperatures');
  moveCtl(C('waterColor'), fWat);
  moveCtl(C('scatterColor'), fWat);
  moveCtl(C('turbidity'), fWat, 'Water turbidity ×');
  moveCtl(C('waterTempC'), fWat);
  moveCtl(C('airTempC'), fWat);
  moveCtl(C('humidity'), fWat, 'Relative humidity (0–1)');

  // ---- 3. People and objects
  const fPpl = gui.addFolder('People & objects');
  moveCtl(C('people'), fPpl, 'People in water');
  moveCtl(C('piwType'), fPpl, 'Person category (leeway, posture)');
  moveCtl(C('respawn'), fPpl);
  moveCtl(C('reset', 'Drift & position'), fPpl);
  const fGear = sub(fPpl, 'Rescue gear');
  const uwF = folderOf('Underwater & SAR gear');
  const uwBtn = name => uwF && uwF.controllers.find(c => c._name === name);
  for (const p of ['uwBuoy', 'uwRaft', 'uwDebris', 'uwVessel', 'uwDye']) moveCtl(C(p), fGear);
  moveCtl(uwBtn('Release new dye'), fGear);
  moveCtl(uwBtn('Regroup gear near people'), fGear);

  // ---- 4. Camera and view
  const fCam = gui.addFolder('Camera & view');
  moveCtl(C('followGroup'), fCam);
  moveCtl(C('autoRotate'), fCam);
  moveCtl(C('reset', 'Simulation & camera'), fCam);
  moveCtl(C('driftTracks'), fCam, 'Show drift tracks');
  moveCtl(C('driftArrows'), fCam, 'Show drift arrows');
  const cineCam = folderOf('Cinematic') && folderOf('Cinematic').folders.find(f => f._title === 'Camera');
  moveFolder(cineCam, fCam, 'Cinematic camera');
  const fUw = sub(fCam, 'Underwater view');
  moveCtl(C('uwAllowUnder'), fUw);
  moveCtl(C('uwSplit'), fUw);
  moveCtl(uwBtn('View from below'), fUw);
  moveCtl(uwBtn('Half over / half under'), fUw);
  moveCtl(C('uwClarity'), fUw);
  moveCtl(C('uwGodRays'), fUw, 'Underwater light shafts ×');
  moveCtl(C('uwCaustics'), fUw, 'Caustics on bodies ×');
  moveCtl(C('uwSnow'), fUw);
  moveCtl(C('uwBubbles'), fUw);

  // ---- 5. Sensors
  const fSen = gui.addFolder('Sensors');
  moveFolder(folderOf('Drone EO / IR cameras'), fSen, 'EO / IR cameras (drone)');
  const fLi = moveFolder(folderOf('LiDAR'), fSen);
  if (fLi) {                                            // split the long LiDAR list: main, sensor model, export
    const fModel = sub(fLi, 'Sensor model');
    for (const p of ['lidarInteg', 'lidarHz', 'lidarLevel', 'lidarTilt', 'lidarR10', 'lidarRmax', 'lidarNoise', 'lidarClutter', 'lidarBloom'])
      moveCtl(C(p, 'LiDAR'), fModel);
    const fExp = sub(fLi, 'Export');
    for (const p of ['lidarFrame', 'lidarExportFmt']) moveCtl(C(p, 'LiDAR'), fExp);
    moveCtl(fLi.controllers.find(c => c.property === 'f'), fExp);
  }

  // ---- 6. Mission and recording (the flight-route planner is the button at the top)
  const fMis = gui.addFolder('Mission & recording');
  moveFolder(folderOf('Data recording'), fMis);

  // ---- 7. Display and performance
  const fDisp = gui.addFolder('Display & performance');
  for (const p of ['quality', 'autoResolution', 'renderScale']) moveCtl(C(p), fDisp);
  const cine = folderOf('Cinematic');
  const fExpo = cine && cine.folders.find(f => f._title === 'Exposure & anti-aliasing');
  const fBloom = cine && cine.folders.find(f => f._title === 'Bloom & lens');
  moveFolder(fExpo, fDisp);
  if (fExpo) {
    const mode = fExpo.controllers.find(c => c.property === 'cineAutoExp');
    if (mode) mode.name('Exposure mode');
    const ex = moveCtl(C('exposure', 'Sky & light'), fExpo, 'Exposure ×');
    if (ex) fExpo.$children.insertBefore(ex.domElement, fExpo.$children.firstChild);
    // keep the list order consistent with the DOM
    fExpo.controllers.splice(fExpo.controllers.indexOf(ex), 1); fExpo.controllers.unshift(ex);
  }
  moveFolder(fBloom, fDisp);
  if (fBloom) {
    const tog = fBloom.controllers.find(c => c.property === 'cineBloom');
    if (tog) tog.name('Bloom');
    const amt = moveCtl(C('bloom', 'Sky & light'), fBloom, 'Bloom amount');
    if (tog && amt) tog.domElement.after(amt.domElement);
  }
  if (cine) for (const f of cine.folders.slice()) moveFolder(f, fDisp);   // depth of field, colour grade
  moveFolder(folderOf('Reflections & shadows'), fDisp);
  moveFolder(folderOf('Interactive water & spray'), fDisp, 'Water effects (ripples, spray)');

  // ---- 8. Advanced: rarely changed
  const fAdv = gui.addFolder('Advanced');
  moveCtl(C('timeScale'), fAdv, 'Physics speed × (real time = 1)');
  moveCtl(C('showProbes'), fAdv);
  moveCtl(C('curHasStokes'), fAdv);

  // anything left behind (a control added later in a feature) goes to Advanced rather than being lost
  // (folders moved whole now sit inside the new ones; only those still at the top level are emptied and removed)
  for (const f of old) {
    if (f.parent !== gui) continue;
    for (const c of f.controllersRecursive()) moveCtl(c, fAdv);
    f.destroy();
  }

  // ---- open / closed on first load: only the scenario is open; every sub-folder starts closed
  for (const f of gui.foldersRecursive()) f.close();
  fScen.open();

  // ---- tooltips (hover) for the terms that are not obvious
  const TIPS = {
    geoTime: 'UTC time for the conditions, e.g. 2026-11-27T09:00 (rounded to the hour). Blank fetches the conditions now.',
    fetch: 'Wind, waves, current, temperatures and weather for the latitude and longitude above (Open-Meteo).',
    driftAccel: 'Time-lapse of the whole sea: waves, foam, people and gear all run this many times faster.',
    sunFollows: 'Move the sun with the drift clock, so a time-lapse also runs the time of day.',
    fetchKm: 'Fetch: the distance the wind has blown over open water. A longer fetch gives higher, longer waves.',
    steepness: 'Horizontal (choppy) displacement of the crests; higher values give sharper peaks.',
    choppiness: 'Directional spread of the wind sea: low = long-crested, high = short-crested and confused.',
    foam: 'Amount of breaking foam (whitecaps) on the crests.',
    driftOn: 'Drift = ocean current + Stokes drift (net transport by the waves) + leeway (wind drift of the person).',
    curSpeed: 'Eulerian current; a fetched value includes Stokes drift (see Advanced).',
    curToward: 'Direction the current flows toward, clockwise from north.',
    piwType: 'Leeway: the wind drift of a person relative to the water (US Coast Guard categories). It also sets how the person floats.',
    curHasStokes: 'Open-Meteo currents (MeteoFrance SMOC) already contain the Stokes drift; the model\'s own Stokes drift is then subtracted so it is not counted twice.',
    haze: 'Aerosol turbidity of the air: higher is milkier sky and a hazier horizon.',
    fog: 'Extra attenuation with distance (aerial perspective).',
    turbidity: 'Suspended matter in the water: brighter, greener and less clear when higher.',
    humidity: 'Relative humidity; affects atmospheric transmission for the thermal camera.',
    irNoise: 'Scales the thermal camera noise (NETD, the temperature difference equal to the noise).',
    sensorFov: 'Vertical field of view of the drone cameras; smaller is more zoom.',
    lidarR10: 'Range at which a target of 10 % reflectivity is still detected.',
    lidarInteg: 'Time over which points are accumulated into one frame (solid-state scanners).',
    lidarFrame: 'Coordinate frame of exported points: the sensor\'s own, or world east/north/up.',
    cineFocal: 'Full-frame equivalent focal length.',
    cineShutter: 'Shutter angle: 180° is the film standard; larger gives longer motion blur.',
    timeScale: 'Slow motion or fast forward of the real-time physics (not the time-lapse).',
    showProbes: 'Show the buoyancy spheres used to compute how each person floats.',
    recNoDrop: 'Wait for every frame to be written; the simulation slows down instead of skipping frames.',
    renderScale: 'Fraction of the screen resolution that is rendered.',
  };
  const applyTips = () => {
    for (const c of gui.controllersRecursive()) {
      const t = TIPS[c.property];
      if (t && (c.property !== 'reset' && c.property !== 'f')) c.domElement.title = i18n(t);
    }
  };
  applyTips();
  LANG_HOOKS.push(applyTips);

  Object.assign(ZH, {
    // folders
    'Scenario': '场景', 'Environment': '环境', 'Sea & wind': '海况与风', 'Current & drift': '海流与漂移',
    'Weather & sky': '天气与天空', 'Water & temperatures': '水体与温度', 'People & objects': '人员与物体',
    'Rescue gear': '救援装备', 'Camera & view': '视角与显示叠加', 'Cinematic camera': '电影镜头', 'Underwater view': '水下视角',
    'Sensors': '传感器', 'EO / IR cameras (drone)': '光电 / 红外相机（无人机）', 'Sensor model': '传感器模型', 'Export': '导出',
    'Mission & recording': '任务与录制', 'Display & performance': '画面与性能', 'Water effects (ripples, spray)': '水面效果（涟漪、浪花）',
    'Advanced': '高级',
    // renamed controls
    'Time-lapse': '延时倍率',
    'Sun follows drift clock': '太阳随漂移时钟移动',
    'Weather preset': '天气预设', 'Weather transition (s)': '天气过渡时间（s）', 'Rain (0–1)': '降雨强度（0–1）',
    'Lightning rate ×': '闪电频率 ×', 'Cloud cover (0–1)': '云量（0–1）', 'High cloud veil (0–1)': '高空薄云（0–1）',
    'Haze (aerosol turbidity)': '霾（气溶胶浑浊度）', 'Distance haze ×': '远景雾化 ×', 'Water turbidity ×': '水体浑浊度 ×',
    'Relative humidity (0–1)': '相对湿度（0–1）', 'People in water': '落水人数', 'Person category (leeway, posture)': '落水者类别（风致漂移、姿态）',
    'Show drift tracks': '显示漂移轨迹', 'Show drift arrows': '显示漂移箭头',
    'Underwater light shafts ×': '水下光束 ×', 'Caustics on bodies ×': '人体焦散 ×',
    'Exposure mode': '曝光模式', 'Exposure ×': '曝光 ×', 'Bloom': '泛光', 'Bloom amount': '泛光强度',
    'Physics speed × (real time = 1)': '物理速度 ×（实时 = 1）',
    // dropdown options
    '×1 (real time)': '×1（实时）', '×60 (1 min/s)': '×60（1 分钟/秒）', '×300 (5 min/s)': '×300（5 分钟/秒）',
    '×600 (10 min/s)': '×600（10 分钟/秒）', '×3600 (1 h/s)': '×3600（1 小时/秒）', 'opt:Weather preset>Rain': '雨天',
    'PIW-1 · Person in water, unknown state (mean values)': 'PIW-1 · 落水者，状态未知（平均值）',
    'PIW-2 · Vertical, PFD type III, conscious': 'PIW-2 · 直立，III 型浮力背心，清醒',
    'PIW-3 · Sitting, PFD type I or II': 'PIW-3 · 坐姿，I 或 II 型救生衣',
    'PIW-4 · Survival suit, face up': 'PIW-4 · 救生服，面朝上',
    'PIW-5 · Scuba suit, face up': 'PIW-5 · 潜水服，面朝上',
    'PIW-6 · Deceased, face down': 'PIW-6 · 遇难者，面朝下',
    // tooltips
    'UTC time for the conditions, e.g. 2026-11-27T09:00 (rounded to the hour). Blank fetches the conditions now.': '海况对应的 UTC 时间，例如 2026-11-27T09:00（取整到小时）；留空则获取当前海况。',
    'Wind, waves, current, temperatures and weather for the latitude and longitude above (Open-Meteo).': '获取上方经纬度处的风、浪、海流、温度与天气（Open-Meteo）。',
    'Time-lapse of the whole sea: waves, foam, people and gear all run this many times faster.': '整个海面的延时：波浪、泡沫、人员与装备都按此倍率加速。',
    'Move the sun with the drift clock, so a time-lapse also runs the time of day.': '太阳随漂移时钟移动，延时播放时一天中的时间也随之推进。',
    'Fetch: the distance the wind has blown over open water. A longer fetch gives higher, longer waves.': '风区长度：风在开阔水面上吹过的距离；风区越长，波浪越高越长。',
    'Horizontal (choppy) displacement of the crests; higher values give sharper peaks.': '波峰的水平（尖峰）位移；数值越大，波峰越尖。',
    'Directional spread of the wind sea: low = long-crested, high = short-crested and confused.': '风浪的方向分布：低 = 长峰浪，高 = 短峰、杂乱的浪。',
    'Amount of breaking foam (whitecaps) on the crests.': '波峰上破碎浪花（白浪）的数量。',
    'Drift = ocean current + Stokes drift (net transport by the waves) + leeway (wind drift of the person).': '漂移 = 海流 + 斯托克斯漂移（波浪引起的净输运）+ 风致漂移（人员受风的漂移）。',
    'Eulerian current; a fetched value includes Stokes drift (see Advanced).': '欧拉海流；获取的数值已含斯托克斯漂移（见“高级”）。',
    'Direction the current flows toward, clockwise from north.': '海流的去向，自正北顺时针计。',
    'Leeway: the wind drift of a person relative to the water (US Coast Guard categories). It also sets how the person floats.': '风致漂移：人员相对水体的受风漂移（美国海岸警卫队分类），同时决定人员的漂浮姿态。',
    'Open-Meteo currents (MeteoFrance SMOC) already contain the Stokes drift; the model\'s own Stokes drift is then subtracted so it is not counted twice.': 'Open-Meteo 海流（MeteoFrance SMOC）已含斯托克斯漂移；此时减去模型自身的斯托克斯漂移，避免重复计算。',
    'Aerosol turbidity of the air: higher is milkier sky and a hazier horizon.': '大气气溶胶浑浊度：数值越高，天空越发白、海天线越朦胧。',
    'Extra attenuation with distance (aerial perspective).': '随距离增加的额外衰减（空气透视）。',
    'Suspended matter in the water: brighter, greener and less clear when higher.': '水中悬浮物：数值越高，水色越亮越绿、越不清澈。',
    'Relative humidity; affects atmospheric transmission for the thermal camera.': '相对湿度；影响热像仪的大气透过率。',
    'Scales the thermal camera noise (NETD, the temperature difference equal to the noise).': '热像仪噪声倍率（NETD：与噪声相当的温差）。',
    'Vertical field of view of the drone cameras; smaller is more zoom.': '无人机相机的垂直视场角；越小放大倍数越高。',
    'Range at which a target of 10 % reflectivity is still detected.': '仍能探测到 10% 反射率目标的距离。',
    'Time over which points are accumulated into one frame (solid-state scanners).': '点云累积成一帧的时间（固态扫描型）。',
    'Coordinate frame of exported points: the sensor\'s own, or world east/north/up.': '导出点云的坐标系：传感器自身坐标，或世界东-北-天坐标。',
    'Full-frame equivalent focal length.': '全画幅等效焦距。',
    'Shutter angle: 180° is the film standard; larger gives longer motion blur.': '快门角：180° 为电影标准；越大运动模糊越长。',
    'Slow motion or fast forward of the real-time physics (not the time-lapse).': '实时物理的慢放或快放（不是延时）。',
    'Show the buoyancy spheres used to compute how each person floats.': '显示用于计算人员漂浮的浮力球。',
    'Wait for every frame to be written; the simulation slows down instead of skipping frames.': '等待每一帧写入完成；仿真会变慢而不是跳帧。',
    'Fraction of the screen resolution that is rendered.': '实际渲染的屏幕分辨率比例。',
  });
}
