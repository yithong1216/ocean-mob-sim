# Ocean MOB Simulator / 海洋落水人员（MOB）仿真器

[English](#english) | [中文（简体）](#中文简体)

Author / 作者: Yit Hong Wong ([@yithong1216](https://github.com/yithong1216))

---

<a id="english"></a>

## English

A real-time, physically based open-ocean simulator with people overboard (man overboard, MOB), written in three.js / WebGL2. It runs directly in a web browser with nothing to install.

### Physical Realism: How Water Current & Drift Affect the Man Overboard

The core focus of this simulator is the **physical realism of how ocean currents, waves, and wind act on a person in the water (PIW)**—both moment-to-moment in the waves and over minutes to hours of search-and-rescue (SAR) drift.

#### 1. Three-Component Drift Velocity
Rather than using a simplified fixed-percentage rule, each person's mean horizontal drift velocity over the ground is decomposed into three physically distinct components:

$$\mathbf{u}_{\text{drift}} = \mathbf{U}_{\text{cur}} + \bar{\mathbf{u}}_S + \mathbf{L}$$

- **Ambient ocean current ($\mathbf{U}_{\text{cur}}$):** Set manually (speed and direction flowing *toward*) or fetched live for any latitude/longitude and UTC time via Open-Meteo Marine (Copernicus Marine Service / Météo-France SMOC). Because SMOC currents already include wave-induced Stokes drift, the simulator subtracts the simulated surface Stokes drift $\mathbf{u}_S(0)$ by default (`Fetched current includes Stokes drift`) to avoid double-counting.
- **Depth-averaged Stokes drift ($\bar{\mathbf{u}}_S$):** Computed directly from the exact directional wave spectrum driving the FFT ocean (JONSWAP wind sea with Donelan–Banner directional spreading plus JONSWAP swell with $\cos^{2s}$ spreading), integrated over 400 log-spaced frequencies and averaged over the person's submerged draught ($d = 0.6\text{ m}$):
  $$\mathbf{u}_S(z) = \frac{2}{g}\int_0^\infty\!\!\int_{-\pi}^{\pi} \omega^3 S(\omega,\theta)\,\hat{\mathbf{k}}(\theta)\,e^{2kz}\,\mathrm{d}\theta\,\mathrm{d}\omega, \qquad \bar{\mathbf{u}}_S = \frac{1}{d}\int_{-d}^{0}\mathbf{u}_S(z)\,\mathrm{d}z$$
  Because the linear wave orbital velocity sampled at the surface has zero mean (verified residual $< 2\text{ cm/s}$), adding $\bar{\mathbf{u}}_S$ explicitly does not double-count wave transport.
- **US Coast Guard leeway ($\mathbf{L}$) & posture coupling:** Wind drift relative to the near-surface water follows USCG field fits (Allen & Plourde 1999; Allen 2005; OpenDrift `OBJECTPROP.DAT`) for categories **PIW-1 to PIW-6**. Each person receives an individual stochastic draw, drifts left or right of the wind, and randomly *jibes* (switches crosswind side at 4 %/hour), reproducing realistic group dispersion over hours. Direct aerodynamic windage is switched off while the drift model is active so wind forcing is never counted twice. Switching category immediately rebuilds each person's 3D floating posture, buoyancy distribution, and waterline:
  - **PIW-1:** Unknown state (mixes all five postures across the group)
  - **PIW-2:** Vertical, Type III PFD, conscious (upright, treading water)
  - **PIW-3 (default):** Sitting back in a Type I/II lifejacket
  - **PIW-4:** Face up in an orange survival suit
  - **PIW-5:** Face up in a black scuba suit & inflated BCD
  - **PIW-6:** Face down without a lifejacket (barely breaking the surface)

#### 2. Hydrodynamic Coupling (Inertia, Drag & Wave Orbital Surge)
People are not simply translated along a kinematic vector. In real-time mode ($\times 1$), each body is coupled to the water through per-probe **Archimedes buoyancy**, **added mass**, and **quadratic + linear hydrodynamic drag** against the local water velocity (depth-attenuated wave orbital velocity plus $\mathbf{u}_{\text{drift}}$). The person therefore relaxes toward $\mathbf{u}_{\text{drift}}$ with realistic inertia ($\tau \approx 0.5\text{ s}$) while continuously heaving, pitching, rolling, and surging with every passing wave.

#### 3. The Current Carries the Wave Field
In a real sea, a uniform current advects the entire wave field with it. Every GPU shader that samples the FFT cascades (ocean surface, normals, foam, buoyancy probes, spray, underwater) evaluates $\mathbf{x} - \mathbf{s}(t)$ where $\mathbf{s}(t) = \int \mathbf{U}_{\text{cur}}\,\mathrm{d}t_{\text{drift}}$ (wrapped modulo each cascade patch size for full floating-point precision).
- **Relative to the visible waves**, a person shifts only by $\bar{\mathbf{u}}_S + \mathbf{L}$ (a few cm/s to a few dm/s), while the waves and the person travel together over the ground at $\mathbf{U}_{\text{cur}}$.
- **Opposing wind and current:** When the wind blows against the current (common in tidal waters), the person visibly moves upstream through the water while still drifting with—or nearly stalling against—the current over the ground; the tracker panel flags this explicitly.
- **Surface water transport:** Ripples, dye markers, floating rescue gear, and underwater particles are advected by $\mathbf{U}_{\text{cur}} + \mathbf{u}_S(0)$.

#### 4. Time-Lapse Drift, Georeferencing & Diagnostics
- **Time acceleration ($\times 1$ to $\times 3600$):** Runs the entire sea (FFT waves, current advection, foam, people, rescue gear, jibing, and optionally the sun) on an accelerated clock so hours of drift can be observed in seconds. In time-lapse, floating bodies switch smoothly to quasi-static buoyancy equilibrium on each frame's wave surface so stability and submerged fraction remain accurate at any speed.
- **WGS-84 georeferencing & live conditions:** Local tangent-plane coordinates map world $(x, z)$ to latitude/longitude. Clicking **⟳ Fetch live conditions** loads real-time or historical wind, weather, sea/air temperature, wind waves, swell, SMOC ocean current, and solar position from Open-Meteo.
- **On-screen drift diagnostics:** Earth-fixed **breadcrumb tracks**, **last-known position (LKP)** markers, and per-person **vector sum arrows** (blue = water current + Stokes at body depth, orange = wind leeway, white = net drift over ground) appear in the main view only (never polluting sensor images or recordings). Switch between **Follow / Group** and **Fixed** camera modes to watch the water and people drift past Earth-fixed references.
- **Model verification:** Measured over-ground and wave-relative drift speeds match the analytical model within 1–3 mm/s across all PIW-1 to PIW-6 categories and live East China Sea SMOC test cases (see `TECHNICAL_BOOK.md` §8.5).

---

### Other Key Features

- **Real-time FFT ocean & atmosphere:** Multi-cascade JONSWAP wind waves and swell, physical sky, volumetric clouds, god rays, and weather presets (clear, fair cumulus, overcast, storm with lightning, marine fog, rain).
- **Water interactions & underwater view:** Ripples, wakes, spray, water reflections, sun shadows, wet skin shading, underwater view (Snell's window, caustics, light shafts), and rescue gear (lifebuoy, raft, debris, vessel, dye marker).
- **Cinematic cameras & post-processing:** Sea level, drone, helicopter, and rescue boat modes; depth of field, lens flare, droplets, and auto exposure.
- **Co-registered EO / LWIR / LiDAR sensors:**
  - Synchronized **RGB (EO)** and **thermal-infrared (LWIR, 8–14 µm)** camera windows.
  - Physically based **LiDAR** (solid-state rosette, DJI L2-type up to 5 returns/pulse at 905 nm / 240k pulses/s, and 32/64/128-beam spinning scanners at 905 or 1550 nm) modelling wave-facet glints, foam, material reflectance (including wet skin at 1550 nm), retroreflective blooming, and fog/rain clutter. Exports **PCD**, **LAS 1.2**, and **LAZ** (sensor or world frame).
- **Flight route planner (✈ Flight route):** DJI Pilot 2–style polygon mission planner with zigzag lines, course angle, side/front overlap, altitude (10–1000 m), speed (5–100 m/s), gimbal pitch, minimap, and synchronized sensor recording.
- **Frame-accurate data recording:** Saves `rgb/`, `ir/`, 16-bit radiometric `ir_raw/` (centi-kelvin PGM), `lidar/` (PCD/LAS/LAZ), YOLO `labels/`, and per-frame `meta/` JSON (including WGS-84 positions, current, Stokes drift, and drift velocity) directly to disk or as a `.zip` archive.

### Sharing & Running

`ocean_mob_sim.html` is the complete application in a single file (~650 KB). It loads three.js, lil-gui, and the two human models from the jsDelivr CDN on open.

| Method | How | Recipient needs |
|---|---|---|
| Send the file | Send `ocean_mob_sim.html` via email, WeChat, or cloud drive; double-click to open | Chrome or Edge, internet connection |
| Share a link | Drop this folder onto **https://app.netlify.com/drop**, or enable GitHub Pages | Just the link |
| Show it live | Open in Chrome and share your screen | Nothing |

If a local file shows a blank page due to browser security policies, run a local HTTP server:

```bash
python -m http.server 8000
```

Then open `http://localhost:8000/ocean_mob_sim.html`.

### Controls Overview

- **Top-right switches:** **Simple / Professional** panel mode, **EN / 中文** bilingual UI switch, and **✈ Flight route** planner.
- **Sea condition (0–9):** Levels 0–9 (Calm to Phenomenal) automatically configure wind, fetch, whitecaps, and swell; manual wind/wave sliders in Professional mode override freely.
- **Mouse:** Drag to orbit, scroll to zoom, right-drag to pan.
- **Professional panel folders:**
  - **Scenario:** latitude, longitude, UTC time, ⟳ Fetch live conditions, time of day, sun follows drift clock, time-lapse, pause
  - **Environment:** *Sea & wind* · *Current & drift* · *Weather & sky* · *Water & temperatures*
  - **People & objects:** count, PIW category (PIW-1..6), respawn, reset LKP · *Rescue gear*
  - **Camera & view:** follow group, auto-orbit, reset camera, drift tracks & arrows · *Cinematic camera* · *Underwater view*
  - **Sensors:** *EO / IR cameras (drone)* · *LiDAR* (model, view, colouring, PCD/LAS/LAZ export)
  - **Mission & recording:** *Data recording* (1–30 Hz, "Never drop frames", disk folder or `.zip`)
  - **Display & performance:** quality presets, auto resolution, post-processing, reflections, water effects
  - **Advanced:** physics speed, buoyancy probes, whether fetched current includes Stokes drift

### Developer Guide

`TECHNICAL_BOOK.md` documents the architecture, equations, and verification results for every subsystem (waves, sky, buoyancy & drift physics, thermal IR, LiDAR, file formats, and route planner).

```text
src/page.html            page shell, styles, import map
src/core/00..09_*.js     engine: renderer, atmosphere, FFT ocean, people, GUI, sensor cameras
src/features/*.js        modular features (sea_drift.js, sensors, route planner, recorder, UI)
src/core/99_main.js      main loop and start-up
build.mjs                bundles everything into ocean_mob_sim.html
```

Rebuild after editing (Node 18+, zero dependencies):

```bash
node build.mjs
```

### Credits & Licences

- Ocean simulation, shading, atmosphere, and post-processing adapted from **web-ocean** by Maksymilian Dendura (MIT Licence).
- LAZ encoder ported from **LASzip** by Martin Isenburg / rapidlasso GmbH (Apache License 2.0; see `src/features/sensor_lidar_las.js`).
- **three.js** (MIT) and **lil-gui** (MIT) loaded from jsDelivr.
- Live weather and marine data from [Open-Meteo](https://open-meteo.com/) (CC BY 4.0), with ocean currents from Copernicus Marine Service (Météo-France SMOC). PIW leeway coefficients from US Coast Guard field studies (Allen & Plourde 1999; Allen 2005) via OpenDrift's `OBJECTPROP.DAT`.
- Human glTF models (`readyplayer.me.glb`, `Michelle.glb`) from `mrdoob/three.js` examples; check their individual licences before commercial use.

---

<a id="中文简体"></a>

## 中文（简体）

一款基于 three.js / WebGL2 编写的实时物理海洋落水人员（Man Overboard, MOB）仿真器，无需安装任何软件，在浏览器中即可直接运行。

### 物理真实感：海流、波浪与风如何作用于落水人员

本仿真器的核心重点在于**高保真还原海流、波浪与风对落水人员（PIW）的物理作用**——既包括每个波浪周期内的瞬时水动力响应，也包括数十分钟至数小时海上搜救（SAR）尺度下的真实漂移轨迹。

#### 1. 三分量物理漂移速度分解
系统不采用简化的“固定风速百分比”经验近似，而是将每位落水人员的对地平均水平漂移速度精确分解为三个物理分量：

$$\mathbf{u}_{\text{drift}} = \mathbf{U}_{\text{cur}} + \bar{\mathbf{u}}_S + \mathbf{L}$$

- **背景海流（$\mathbf{U}_{\text{cur}}$）：** 支持手动设置流速与流向（流去方向），也可输入任意经纬度与 UTC 时间，通过 Open-Meteo Marine 获取实时或历史海洋数据（海流源自哥白尼海洋服务 Copernicus Marine Service / Météo-France SMOC）。由于 SMOC 海流数据本身已包含波致斯托克斯漂移，仿真器默认扣除当前波谱算出的表层斯托克斯漂移 $\mathbf{u}_S(0)$（可在高级设置中切换），避免重复计算。
- **人体吃水深度平均斯托克斯漂移（$\bar{\mathbf{u}}_S$）：** 直接对驱动 FFT 海面的同一方向波浪谱积分计算（风浪采用 JONSWAP 谱 + Donelan–Banner 方向分布，涌浪采用 JONSWAP 谱 + $\cos^{2s}$ 方向分布），在 400 个对数分布频率点上积分，并对落水人员吃水深度范围（$d = 0.6\text{ m}$）取深度平均：
  $$\mathbf{u}_S(z) = \frac{2}{g}\int_0^\infty\!\!\int_{-\pi}^{\pi} \omega^3 S(\omega,\theta)\,\hat{\mathbf{k}}(\theta)\,e^{2kz}\,\mathrm{d}\theta\,\mathrm{d}\omega, \qquad \bar{\mathbf{u}}_S = \frac{1}{d}\int_{-d}^{0}\mathbf{u}_S(z)\,\mathrm{d}z$$
  由于拉格朗日水面处的线性波浪轨道速度均值为零（实测残差 $< 2\text{ cm/s}$），显式叠加 $\bar{\mathbf{u}}_S$ 不会造成波浪输运的重复计算。
- **美国海岸警卫队风压差（Leeway，$\mathbf{L}$）与姿态联动：** 落水人员相对近表层水体的风致漂移采用美国海岸警卫队（USCG）海上实测回归系数（Allen & Plourde 1999；Allen 2005；OpenDrift `OBJECTPROP.DAT`），涵盖 **PIW-1 至 PIW-6** 六类落水人员。每人独立抽取随机偏差、向左或向右偏离顺风方向，并以每小时 4% 的概率随机换舷（jibing），从而自然再现落水人群在数小时内的真实扩散形态。开启漂移模型时会自动关闭人体直接受风力项，防止风力重复计算。切换人员类别会立即重建每位落水人员的三维漂浮姿态、浮力球分布与水线高度：
  - **PIW-1：** 状态未知（群组内混合展示以下五种姿态）
  - **PIW-2：** 竖直踩水、III 型救生衣、意识清醒
  - **PIW-3（默认）：** 穿着 I/II 型救生衣后仰坐姿
  - **PIW-4：** 穿着橙色保温救生服仰卧漂浮
  - **PIW-5：** 穿着黑色潜水服与充气 BCD 仰卧漂浮
  - **PIW-6：** 无救生衣面朝下漂浮（仅背部微露水面）

#### 2. 水动力耦合（惯性、阻力与波浪轨道运动）
落水人员并非简单地按轨迹坐标平移。在实时模式（$\times 1$）下，人体通过多探针**阿基米德浮力**、**附加质量**以及**二次项 + 线性项水动力阻力**与周围水体耦合，局部水速为随深度衰减的波浪轨道速度与 $\mathbf{u}_{\text{drift}}$ 之和。因此人体以真实的物理惯性（弛豫时间约 $0.5\text{ s}$）趋近目标漂移速度，同时在每个波浪上保持完整的六自由度升沉、纵摇、横摇与前后涌动。

#### 3. 海流携带整个波场同步平流
在真实海洋中，均匀海流会携带整个波场一起运动。本仿真器中所有采样 FFT 级联的 GPU 着色器（海面几何、法线、白帽泡沫、浮力探针、浪花飞沫、水下视角）均在 $\mathbf{x} - \mathbf{s}(t)$ 处采样，其中 $\mathbf{s}(t) = \int \mathbf{U}_{\text{cur}}\,\mathrm{d}t_{\text{drift}}$（按各级联贴片尺寸取模以保持浮点精度）：
- **相对可见波浪**，落水人员仅以 $\bar{\mathbf{u}}_S + \mathbf{L}$（几 cm/s 至几 dm/s）缓慢移动，而波浪与人作为一个整体以 $\mathbf{U}_{\text{cur}}$ 对地漂移——与漂浮在海面上的真实观察视角完全一致。
- **逆风顶流场景：** 当风向与海流方向相反时（潮流海域十分常见），落水人员会相对水体逆流移动，但对地仍随海流缓慢前进或几乎停滞；左侧追踪面板会自动提示该物理状态。
- **表层水体输运：** 涟漪网格、染色剂、漂浮救生装备与水下微粒均随表层水速 $\mathbf{U}_{\text{cur}} + \mathbf{u}_S(0)$ 平流。

#### 4. 时间加速、地理坐标与漂移可视化验证
- **时间加速（$\times 1$ 至 $\times 3600$）：** 整片海洋（FFT 波浪、海流平流、泡沫、落水人员、救生装备、换舷概率以及可选的太阳轨迹）按同一加速时钟运行，数秒即可观察数小时漂移演化。加速模式下，漂浮物体平滑切换至每帧波面上的准静态浮力平衡，确保任意倍速下吃水与姿态稳定准确。
- **WGS-84 地理参考与实况接入：** 采用基准点局部切平面将世界坐标 $(x, z)$ 映射为经纬度。点击 **⟳ 获取实时海况** 可从 Open-Meteo 自动加载风、天气、海温/气温、风浪、涌浪、SMOC 海流以及对应地点和时刻的太阳高度角。
- **主视图漂移诊断叠加层：** 仅在主视图绘制（绝不污染传感器图像与录制数据集）：固定于大地的**彩色漂移轨迹**、**最后已知位置（LKP）标记**，以及每人脚下的**矢量合成箭头**（蓝色 = 人体深度处水体速度，橙色 = 风压差，白色 = 对地合漂移速度）。可在**跟随 / 群组**与**固定（Fixed）**相机间切换，直观观察水体与人员相对大地参考的漂移。
- **定量校验：** 在 PIW-1 至 PIW-6 全类别及东海 SMOC 实况算例中，实测对地与相对波浪漂移速度与解析模型偏差均控制在 1–3 mm/s 以内（详见 `TECHNICAL_BOOK.md` 第 8.5 节）。

---

### 其他核心功能

- **实时 FFT 海洋与物理大气：** 多级联 JONSWAP 风浪与涌浪、物理天空散射、体积云、丁达尔光束（上帝之光）及多种天气预设（晴朗、晴天积云、阴天、雷暴闪电、海雾、降雨）。
- **水体交互与水下视角：** 人体周围涟漪、尾迹与浪花、水面反射、太阳阴影、湿润皮肤着色、水下视角（斯涅尔窗、焦散、水下光柱）以及救生装备（救生圈、救生筏、漂浮残骸、救援船、海水染色剂）。
- **电影级视角与后期特效：** 海平面、无人机、直升机、救援艇相机模式，以及景深、镜头光晕、镜头水滴与自动曝光。
- **多模态共视场传感器（EO / LWIR / LiDAR）：**
  - 共视场同步的 **可见光（RGB）** 与 **长波热红外（LWIR，8–14 µm）** 相机窗口。
  - 物理建模 **激光雷达（LiDAR）**，支持固态花瓣扫描、DJI L2 型扫描仪（905 nm、24 万脉冲/秒、单脉冲最多 5 回波）及 32/64/128 线机械旋转雷达（905 / 1550 nm）；模拟波面镜面闪光、泡沫、材质反射率（含 1550 nm 湿润皮肤低反射）、反光条晕光以及雾雨衰减与杂波，支持导出 **PCD**、**LAS 1.2** 与 **LAZ**（传感器坐标系或世界坐标系）。
- **无人机航线规划（✈ 航线规划）：** 类似 DJI Pilot 2 的多边形测绘航线规划器，支持弓字形航线、航向角、旁向/航向重叠率、航高（10–1000 m）、航速（5–100 m/s）、云台俯仰、小地图及航线飞行同步录制。
- **逐帧数据录制：** 支持直接写入本地文件夹或打包下载 `.zip`，输出 `rgb/`、`ir/`、16 位辐射测温 `ir_raw/`（百分之一开尔文 PGM）、`lidar/`（PCD/LAS/LAZ）、YOLO 格式 `labels/` 以及包含 WGS-84 经纬度、海流、斯托克斯漂移和漂移速度的逐帧 `meta/` JSON。

### 分享与运行方式

`ocean_mob_sim.html` 是打包为单文件的完整应用（约 650 KB），打开时通过 jsDelivr CDN 加载 three.js、lil-gui 与人物模型。

| 方式 | 操作方法 | 接收方要求 |
|---|---|---|
| 发送文件 | 通过邮件、微信或网盘发送 `ocean_mob_sim.html`，双击打开 | Chrome 或 Edge，需联网 |
| 分享链接 | 将文件夹拖放至 **https://app.netlify.com/drop**，或开启 GitHub Pages | 仅需链接 |
| 实时演示 | 在 Chrome 中打开并共享屏幕 | 无要求 |

如果本地双击打开因浏览器安全策略出现白屏，可在项目目录运行本地 HTTP 服务：

```bash
python -m http.server 8000
```

随后在浏览器访问 `http://localhost:8000/ocean_mob_sim.html`。

### 界面与操作说明

- **右上角快捷按钮：** **简易 / 专业** 面板切换、**EN / 中文** 双语界面切换以及 **✈ 航线规划**。
- **海况等级（0–9 级）：** 无浪至怒涛自动联动风速、风区、白帽与涌浪；在专业面板中手动调节风浪滑块即可接管控制。
- **鼠标操作：** 左键拖拽旋转视角，滚轮缩放，右键拖拽平移。
- **专业面板分组：**
  - **场景（Scenario）：** 经纬度、UTC 时间、⟳ 获取实时海况、时间、太阳跟随漂移时钟、时间加速、暂停
  - **环境（Environment）：** *海况与风* · *海流与漂移* · *天气与天空* · *水体与温度*
  - **人员与物体（People & objects）：** 人数、人员类别（PIW-1..6）、重新生成、重置 LKP · *救生装备*
  - **相机与视图（Camera & view）：** 跟随群组、自动环绕、重置相机、漂移轨迹与箭头 · *电影相机* · *水下视图*
  - **传感器（Sensors）：** *可见光 / 红外相机（无人机）* · *激光雷达（LiDAR）*
  - **任务与录制（Mission & recording）：** *数据录制*（1–30 Hz、“绝不丢帧”、本地目录或 `.zip`）
  - **显示与性能（Display & performance）：** 画质预设、自动分辨率、后期、反射与水面效果
  - **高级（Advanced）：** 物理步速、浮力探针可视化、获取的海流是否包含斯托克斯漂移

### 开发者说明

`TECHNICAL_BOOK.md` 详细记录了各模块的软件架构、数学物理推导与数值校验结果（波浪、大气、浮力与漂移物理、热红外、激光雷达、点云格式及航线规划）。

```text
src/page.html            页面框架、样式与 import map
src/core/00..09_*.js     核心引擎：渲染器、大气、FFT 海洋、人物动力学、GUI、传感器相机
src/features/*.js        功能模块（sea_drift.js、传感器、航线规划、数据录制、界面等）
src/core/99_main.js      主循环与启动流程
build.mjs                将所有源码打包为单文件 ocean_mob_sim.html
```

修改源码后重新构建（需 Node 18+，无第三方依赖）：

```bash
node build.mjs
```

### 致谢与许可

- 海洋仿真、着色、大气与后期技术改编自 Maksymilian Dendura 的 **web-ocean**（MIT 许可）。
- LAZ 编码器移植自 Martin Isenburg / rapidlasso GmbH 的 **LASzip**（Apache License 2.0，见 `src/features/sensor_lidar_las.js`）。
- **three.js**（MIT）与 **lil-gui**（MIT）通过 jsDelivr 加载。
- 实时气象与海洋数据来自 [Open-Meteo](https://open-meteo.com/)（CC BY 4.0），海流数据来自 Copernicus Marine Service（Météo-France SMOC）。落水人员风压差系数源自美国海岸警卫队实测研究（Allen & Plourde 1999；Allen 2005），取自 OpenDrift 的 `OBJECTPROP.DAT`。
- 人体 glTF 模型（`readyplayer.me.glb`、`Michelle.glb`）来自 `mrdoob/three.js` 示例仓库，商用前请核查各自许可协议。
