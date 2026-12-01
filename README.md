# Ocean MOB Simulator / 海洋落水人员（MOB）仿真器

[English](#english) | [中文（简体）](#中文简体)

Author / 作者: Yit Hong Wong ([@yithong1216](https://github.com/yithong1216))

![Ocean MOB Simulator UI](screenshots/ui_drift_overview.png)

---

<a id="english"></a>

## English

A real-time, physically based open-ocean simulator with people overboard (MOB), built with three.js / WebGL2. Runs directly in the browser as a single file (`ocean_mob_sim.html`, ~650 KB) with nothing to install.

### Physical Realism: How Water Current Affects the Man Overboard

The core focus of this simulator is accurately modelling how **ocean currents, waves, and wind** drive a person in the water (PIW)—both wave-by-wave and over hours of search-and-rescue (SAR) drift.

```math
\mathbf{u}_{\mathrm{drift}} = \mathbf{U}_{\mathrm{cur}} + \bar{\mathbf{u}}_S + \mathbf{L}
```

- **Ambient ocean current** ($\mathbf{U}_{\mathrm{cur}}$): Set manually or fetched live via Open-Meteo Marine (Copernicus / Météo-France SMOC). Because SMOC includes wave-induced drift, the simulated surface Stokes drift is subtracted by default to avoid double-counting.
- **Depth-averaged Stokes drift** ($\bar{\mathbf{u}}_S$): Integrated directly from the same JONSWAP + Donelan–Banner wind-sea and swell spectrum driving the FFT ocean, averaged over the body's submerged draught ($d = 0.6\ \mathrm{m}$). Because the linear wave orbital velocity has zero mean (residual < 2 cm/s), adding Stokes drift introduces no double-counting.
- **US Coast Guard leeway** ($\mathbf{L}$) **& postures:** Downwind and crosswind wind-drift relative to the water using USCG field coefficients (`OBJECTPROP.DAT`, categories **PIW-1 to PIW-6**) with per-person scatter and 4%/hr jibing so groups spread naturally. Switching category immediately updates each person's 3D posture, buoyancy, and waterline (direct windage is disabled when active).
- **Hydrodynamic coupling:** Each body relaxes toward $\mathbf{u}_{\mathrm{drift}}$ via per-probe Archimedes buoyancy, added mass, and quadratic + linear drag ($\tau \approx 0.5\ \mathrm{s}$), preserving full 6-DOF heave, pitch, roll, and wave orbital surge.
- **Current-advected wave field:** All FFT wave, foam, probe, spray, and underwater shaders shift by $\int \mathbf{U}_{\mathrm{cur}}\,\mathrm{d}t$. Relative to the waves, people move only by $\bar{\mathbf{u}}_S + \mathbf{L}$, while waves and people drift together over the ground at $\mathbf{U}_{\mathrm{cur}}$—including realistic upstream-through-water motion when wind opposes the current.
- **Time-lapse & diagnostics:** Accelerate from ×1 to ×3600 (using quasi-static buoyancy equilibrium) with WGS-84 tracking, live Open-Meteo conditions, Earth-fixed breadcrumb trails, LKP markers, and vector arrows (**blue** = water, **orange** = leeway, **white** = drift over ground). Validated within 1–3 mm/s against analytical expectations across PIW-1..6 and live East China Sea SMOC data (see `TECHNICAL_BOOK.md` §8.5).

### Other Features

- **Ocean & atmosphere:** Multi-cascade FFT waves/swell, physical sky, volumetric clouds, god rays, weather presets (clear, cumulus, overcast, storm/lightning, sea fog, rain), wakes, spray, underwater view, and rescue gear.
- **Multi-modal sensors:** Co-registered **RGB**, **LWIR thermal (8–14 µm)**, and physically based **LiDAR** (rosette, DJI L2-type up to 5 returns/pulse, 32/64/128-beam spinning; exports **PCD**, **LAS 1.2**, **LAZ**).
- **Mission & recording:** DJI Pilot 2–style **✈ Flight route** planner and frame-accurate dataset recorder (RGB, IR, 16-bit radiometric PGM, LiDAR, YOLO labels, and WGS-84/drift metadata).

### Quick Start & Build

- **Run:** Double-click `ocean_mob_sim.html` in Chrome/Edge (needs internet for CDN assets), or serve locally:
  ```bash
  python -m http.server 8000
  ```
- **UI:** Switch **Simple / Professional** and **EN / 中文** at top right; drag to orbit, wheel to zoom, right-drag to pan.
- **Rebuild from `src/`** (Node 18+, no packages): `node build.mjs`. Full physics and architecture are documented in `TECHNICAL_BOOK.md`.

### Credits

Adapted from **web-ocean** (Maksymilian Dendura, MIT) with a JS port of **LASzip** (Martin Isenburg / rapidlasso, Apache 2.0), **three.js** & **lil-gui** (MIT), live marine/weather data from [Open-Meteo](https://open-meteo.com/) / Copernicus SMOC, USCG leeway coefficients (Allen & Plourde 1999; Allen 2005 / OpenDrift), and `mrdoob/three.js` glTF human models.

---

<a id="中文简体"></a>

## 中文（简体）

基于 three.js / WebGL2 的实时物理海洋落水人员（MOB）仿真器。单文件（`ocean_mob_sim.html`，约 650 KB），无需安装，在浏览器中即可直接运行。

### 物理真实感：海流如何作用于落水人员

本仿真器的核心目标是高保真还原**海流、波浪与风对落水人员（PIW）的物理作用**，兼顾每个波浪周期的瞬时水动力响应与数小时海上搜救（SAR）尺度的漂移轨迹。

```math
\mathbf{u}_{\mathrm{drift}} = \mathbf{U}_{\mathrm{cur}} + \bar{\mathbf{u}}_S + \mathbf{L}
```

- **背景海流** ($\mathbf{U}_{\mathrm{cur}}$)：支持手动设定，或通过 Open-Meteo Marine 获取实时/历史哥白尼海流数据（Météo-France SMOC）。由于 SMOC 已包含波致漂移，系统默认扣除当前波谱算出的表层斯托克斯漂移，避免重复计算。
- **吃水深度平均斯托克斯漂移** ($\bar{\mathbf{u}}_S$)：直接对驱动 FFT 海面的 JONSWAP + Donelan–Banner 风浪与涌浪方向谱积分，并在人体吃水深度范围 ($d = 0.6\ \mathrm{m}$) 取平均。因线性波浪轨道速度均值为零（实测残差 < 2 cm/s），显式叠加不会重复计算。
- **美国海岸警卫队风压差** ($\mathbf{L}$) **与姿态联动：** 采用 USCG 海上实测系数（`OBJECTPROP.DAT`，涵盖 **PIW-1 至 PIW-6** 六类人员），包含个体随机偏差与每小时 4% 的换舷概率（jibing），自然呈现群组扩散。切换类别会立即更新三维漂浮姿态、浮力分布与水线（同时关闭直接受风项避免重复计算）。
- **水动力耦合：** 人体通过多探针阿基米德浮力、附加质量及二次+线性阻力趋近 $\mathbf{u}_{\mathrm{drift}}$（弛豫时间约 0.5 s），同时保留完整的六自由度升沉、摇摆与波浪轨道涌动。
- **海流携带波场同步平流：** 所有 FFT 波浪、泡沫、浮力探针、浪花与水下着色器均随 $\int \mathbf{U}_{\mathrm{cur}}\,\mathrm{d}t$ 平移。相对可见波浪，人员仅以 $\bar{\mathbf{u}}_S + \mathbf{L}$ 缓慢移动，而波浪与人整体以 $\mathbf{U}_{\mathrm{cur}}$ 对地漂移；逆风顶流时会真实呈现出“相对水体逆流、对地仍随流”的现象。
- **时间加速与诊断验证：** 支持 ×1 至 ×3600 时间加速（采用准静态浮力平衡保持稳定）、WGS-84 经纬度追踪、Open-Meteo 实况接入、大地固定轨迹点、LKP 标记及矢量箭头（**蓝** = 水体、**橙** = 风压差、**白** = 对地合漂移）。全类别及东海 SMOC 实况校验误差均在 1–3 mm/s 以内（详见 `TECHNICAL_BOOK.md` 第 8.5 节）。

### 其他功能

- **海洋与大气：** 多级联 FFT 风浪/涌浪、物理天空、体积云、丁达尔光束、多种天气预设（晴、积云、阴、雷暴、海雾、降雨）、尾迹、浪花、水下视角及救生装备。
- **多模态传感器：** 共视场同步 **RGB 可见光**、**LWIR 热红外（8–14 µm）** 与物理 **LiDAR 激光雷达**（固态花瓣、DJI L2 型最多 5 回波、32/64/128 线旋转扫描；支持导出 **PCD**、**LAS 1.2**、**LAZ**）。
- **航线与录制：** 类 DJI Pilot 2 的 **✈ 航线规划** 及逐帧数据集录制（RGB、IR、16 位测温 PGM、LiDAR、YOLO 标注及 WGS-84/漂移元数据）。

### 快速运行与构建

- **运行：** 使用 Chrome / Edge 直接双击 `ocean_mob_sim.html`（需联网加载 CDN 资源），或启动本地服务：
  ```bash
  python -m http.server 8000
  ```
- **操作：** 右上角切换 **简易 / 专业** 面板与 **EN / 中文**；左键旋转、滚轮缩放、右键平移。
- **从源码构建**（Node 18+，零依赖）：`node build.mjs`。完整数学推导与架构见 `TECHNICAL_BOOK.md`。

### 致谢

改编自 **web-ocean**（Maksymilian Dendura，MIT），集成 **LASzip** JS 移植版（Martin Isenburg / rapidlasso，Apache 2.0）、**three.js** 与 **lil-gui**（MIT），实况数据来自 [Open-Meteo](https://open-meteo.com/) / Copernicus SMOC，风压差系数源自美国海岸警卫队研究（Allen & Plourde 1999；Allen 2005 / OpenDrift），人体模型来自 `mrdoob/three.js` 示例库。
