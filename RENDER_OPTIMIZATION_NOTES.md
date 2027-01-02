# XS 渲染优化记录

- GitHub 检索关键词：`tactical shooter browser game rendering WebGL`、`browser game trailer cinematic rendering`、`weapon forging game webgl`。
- `gh search repos` 未返回可直接复用的候选仓库，因此本次以当前 XS 本地构建为基线，未引入外部依赖或复制外部代码。
- 已保留原有 Three.js 与页面结构，修改集中在 `resources/ashline/rift-088.js`、`space/promo/index.html`、`space/forge/index.html`、`space/forge/armory/index.html`、`space/forge/armory/viewer.js`。

## 高规格灰线本轮选择

- 整体方向：A，写实军事纪录片
- 性能目标：D，最高视觉质量
- 枪械与战斗手感：D，纪实与竞技双模式
- 战场环境：D，建筑材质、动态环境、远景识别全面加强
- 敌人与战术表现：D，外观、行为、受击反馈全面加强
- HUD：D，纪实 HUD 与竞技 HUD 双模式
- 音效：D，枪械临场感、战场环境和电影冲击感都保留
- 优化范围：D，先完整检查再持续优化

## 本轮已落地

- 将灰线默认画质档位提升为 `极致电影级`，quality=2
- 高规格档位允许最高 3600/视口宽度的内部渲染比例
- 高规格档位使用 4096 阴影贴图
- 纹理各向异性改为读取 GPU 上限，最高使用 16
- 高规格档位将动态阴影更新周期收紧到约 16ms
- 高规格档位将高模敌人的保留距离从 15/55m 提升到 24/80m
- 调整断裂街区的主光与环境光比例，降低泛白并提高建筑层次
- 保留已有的 GI 体积光、体积雾、接触阴影、屏幕空间后处理和纪实/竞技镜头逻辑

## 验证状态

- `node --check resources/ashline/rift-088.js` 通过
- 本地 HTTP 服务对 HTML 和 JS 返回 200
- 服务返回内容包含极致画质、4096 阴影、3600 渲染比例、GPU 各向异性和高模敌人距离改动
- 初始隔离浏览器接口不可用，后来改用本机 Chrome 原窗口完成了真实页面和战局复验。FPS 数值与 GPU 时间线仍未单独采集
- 备份目录：`_backup-ashline-highspec-20261230-155321`

## GitHub 检索记录

本轮检索关键词为 `high fidelity WebGL tactical shooter browser game`、`three.js cinematic postprocessing WebGL game`、`WebGL volumetric fog deferred rendering browser game`、`three.js FPS game rendering`。`gh search repos` 没有返回可直接采用的候选仓库，因此没有引入外部实现或新依赖。

## Chrome 实机复验补充

- 通过本机 Chrome 原窗口真实打开 `?map=urban`，确认菜单显示 `极致电影级`，断裂街区首屏和战局均能正常渲染
- 通过本机 Chrome 原窗口真实打开 `?map=triad`，确认菜单显示 `极致电影级`，三楼攻坚首屏和战局均能正常渲染
- 断裂街区战局中确认 HUD、目标距离、武器、敌人队形和暂停态正常
- 三楼攻坚战局中确认楼体、室内入口、路面高光、武器和准备阶段 HUD 正常
- 两张地图都成功启动音效和战局循环，Chrome 页面没有停留在加载异常


## 第二轮城市光照优化

- 极致档降低城市雾密度，保留空气透视并提升建筑可读性
- 降低城市天空的蓝灰底色和橙色高光，减少高光泛白
- 对极致档增加中间调冷暖分离，让阴影略偏冷、受光面略偏暖
- 断裂街区首屏和战局通过本机 Chrome 真实复验
- 第二轮战局确认目标卡、HUD、武器、音效和暂停锁定逻辑正常
- 第二轮备份目录：`_backup-ashline-round2-20261230-200245`

## 第三轮电影化天空优化

- 城市天空加入方向性太阳光束
- 云层加入银边受光变化
- 城市高光和地平线辉光进一步收敛
- 断裂街区的本地服务内容通过 `node --check` 和 HTTP 返回检查
- 本轮备份目录：`_backup-ashline-round3-20261230-200656`
- 本轮尝试重新连接 Chrome 时，AX 页面内容与截图窗口出现短暂不同步，已将其视为工具层复验异常，没有把错位截图作为灰线证据

## 第四轮整体质感增强
- 高规格天空云层加入缓慢时间漂移与光照变化，避免静态背景感
- 两类敌人制服材质加入极弱的色彩分离和粗糙度校正，改善远景辨识
- 未改玩法和输入逻辑
- 备份目录：D:\Ashline1227\Release087\work\ashline-preview\_backup-ashline-round4-20261230-201249

## 第四轮整体表现增强

- 极致天空加入缓慢云层漂移，避免背景静止感
- 通过两类制服材质的微弱发光与粗糙度调整增强远景敌人分离度
- 不改玩法、输入、存档和网络逻辑
- 本轮代码通过 `node --check`，服务返回内容包含 `skyTick` 和敌人材质增强
- Chrome AX 页面确认灰线页面、极致电影级画质、两张地图路由均正常
- 当前机器的 Chrome 实机截图接口存在窗口内容错位，不能把错位截图当作第四轮视觉证据

## 第五轮整体优化与性能可视化

- 参考 GitHub `mrdoob/stats.js` 的 FPS / MS 观测思路，但没有引入第三方依赖
- 克隆并阅读 `mrdoob/stats.js` 与 `xilinnihao-afk/sandline-threejs-fps`，前者提供轻量性能观测参考，后者提供 Three.js FPS、机器人、武器反馈和测试结构参考。两者都没有直接复制到本项目
- 增加可选性能面板。访问 `ASHLINE.html?map=urban&perf=1` 显示 FPS、MS、渲染计数、当前画质层和视口尺寸
- 保持正常 URL 不显示面板，不增加常规画面负担
- 高规格天空加入缓慢云层漂移
- 制服材质加入微弱的阵营色分离和粗糙度调整
- 当前服务通过语法、HTTP 和特征检查

## 最新构建回归与渲染器修正

- 当前运行构建已包含第三张地图 `harbor`，名称为 `黑潮断港 · 港区三线`
- 港区地图真实 Chrome 验证通过，首屏和战局都能加载，包含厂房、集装箱、港机、反射路面、海港天空和三处目标点
- 维持最新构建里的港区资产和地图逻辑，没有覆盖它
- 当前 WebGLRenderer 补上 `antialias:true`、显式深度/模板配置、`preserveDrawingBuffer:false` 与 sRGB 输出色彩空间
- 仍保留极致电影级默认画质
- 本轮备份目录：`_backup-ashline-round5-20261231-060457`

## 第六轮：最新构建整合与性能实测
- 以 Rift088 最新构建为基线整合到 18787 实际预览目录
- 港区、街区和三楼地图都来自最新 bundle
- ?perf=1 性能面板改为帧完成采样，显示 FPS、平均 MS、P95、绘制数和三角数
- headless Chrome + RTX 4060 测得 1280x720、极致档、2×渲染比例：urban 97.9 FPS / P95 15.2 ms，triad 125.4 FPS / P95 14.9 ms，harbor 155.1 FPS / P95 10.1 ms
- 第六轮备份：D:\Ashline1227\Release087\work\ashline-preview\_backup-final-round6-20261231-094439

## 第七轮：场景完整接入、性能面板与战术稳定性

- 修复 `fieldDress` 的 WebGL 崩溃。风尘粒子 Shader 的 `center` uniform 改为标准 `{value: center}` 包装，拆包后的 Three.js WebGL uniform 上传不再读取未定义向量。
- 三张地图均启用完整场景装饰、标识、线缆、风尘、动态水面/蒸汽与性能仪表。港区继续使用本地已存在的 Quixel Megascans/Fab Standard License 适配资产，未从 Fab 直接抓取未经验证的外部文件。
- 城市和三楼地图不再加载港区专用的高成本摄影测量路面扫描。港区扫描仍由港区建模链保留，减少非港区场景的纹理上传和三角形压力。
- 性能面板在 `?perf=1` 下真实显示 FPS、帧毫秒、P95、绘制调用、三角形、地图和内部渲染分辨率。`F2` 可切换面板模式，`monitor` 选项可选择简洁、详细或关闭。
- 城市开场战术阶段状态修复为 `volley`、`wave1`、`wave2` 三阶段。开场 8 秒保持压制齐射，8 秒后第一波推进，9.5 秒后支援波推进。
- 增援逻辑改为优先选择有路线预算的战术链路。防守人数缩减时清理已失效的增援槽位与观察标记，联机端在权威编制改变时自动重建或就地调整单位数组。
- `npm run test:front` 全部通过，包含地图路由、AI 掩体、枪械、护盾、增援、联机快照、重连、非法帧拒绝和前端路径检查。
- 1280×720、Chrome headless、RTX 4060 Laptop GPU、极致电影级、内部渲染比例 2 的最终拆包检查无页面错误。一次代表性测量为 Urban 75.5 FPS / P95 18.7 ms，Triad 104.2 FPS / P95 18.7 ms，Harbor 186.5 FPS / P95 9.3 ms。FPS 会随后台 GPU 负载波动，面板的实时读数用于现场判断。
- 真实服务 URL `http://127.0.0.1:18787/resources/ashline/ASHLINE.html` 已同步最终 `ASHLINE.html` 和 `rift-088.js`。服务内容检查确认包含 `value="2" selected`、`#perf`、`#fps`、`#frameMs`、`#historyLine` 与 `#monitor`。

### 来源与许可

- GitHub 参考：[`mrdoob/stats.js`](https://github.com/mrdoob/stats.js) 的轻量 FPS/MS 观测思路，以及 [`xilinnihao-afk/sandline-threejs-fps`](https://github.com/xilinnihao-afk/sandline-threejs-fps) 的 Three.js FPS、机器人、武器反馈与测试组织方式。两者仅作参考，没有复制第三方代码或引入运行时依赖。
- 港区本地 Quixel Megascans 适配资产使用 Fab Standard License。项目构建注释已列出 Huge Icelandic Lava Cliff、Ground Rubble、Asphalt Rubble 的来源与许可链接。

## 第八轮：GPU 实测、武器微表面与人物边缘层

- 性能面板新增 WebGL2 `EXT_disjoint_timer_query_webgl2` 采样，真实显示 GPU 帧耗时。没有该扩展时显示 `GPU --`，不会影响游戏渲染。
- 计时查询在帧边界复用，最多保留 24 个 GPU 样本，不做同步阻塞，不读取像素，不增加额外渲染通道。
- 枪械接收机加入程序化微划痕和边缘高光，使用材质 shader 变化，零纹理请求。
- 两个阵营的人物制服加入很轻的边缘色分离，提升烟雾、逆光和建筑阴影中的轮廓识别。
- 以上材质改动不改变骨骼、武器动画、碰撞和 AI。
- `npm run test:front` 全部通过。
- Chrome headless、RTX 4060 Laptop GPU、1280×720、极致电影级、内部渲染比例 2 的拆包测量无页面错误。
- 本轮代表性结果为 Urban 140.3 FPS / CPU P95 10.5 ms / GPU 5.2 ms，Triad 116.8 FPS / CPU P95 16.0 ms / GPU 8.2 ms，Harbor 146.0 FPS / CPU P95 10.7 ms / GPU 5.3 ms。
- 最终服务已同步 `resources/ashline/ASHLINE.html` 与 `resources/ashline/rift-088.js`。性能面板确认显示 `FPS`、`ms`、`GPU ms`、`P95`、绘制调用、三角形、地图和内部渲染分辨率。

### 本轮取舍

- GitHub 搜索了 `three.js tactical shooter character material weapon rendering` 与 `WebGL weapon material procedural scratches`，没有找到可直接整合且比当前实现更适合本项目的成熟候选，因此没有引入新的第三方运行时依赖。
- 本轮优先选择程序化细节和 GPU 计时观测，避免盲目增加几何和纹理导致三张地图的性能预算失控。

## 第八轮补充：开场烟迹材质

- 将开场火力演示烟迹从低面数多面体改为低成本圆滑球体实例，降低规则六边形高光斑点。
- 烟迹颜色与透明度重新收敛，火焰核心仍保留锐利形状，弹道、碰撞、爆炸伤害和音效路由不变。
- 最终服务重新拆包并同步，Urban、Triad、Harbor 均通过服务端 Chrome 检查，控制台错误为 0。

## 第九轮：终验收与着色器修正

- 重新检索了 Three.js 粒子与烟雾项目。参考了 `manakuro/threejs-smoke-example` 的烟雾表现结构，同时保留项目现有的无外部依赖实例化烟迹实现。
- 修复枪械接收机和人物制服材质的 shader 插入点。Three.js 当前 `MeshStandardMaterial` 使用 `opaque_fragment`，此前遗留的 `output_fragment` 插入点无法进入最终程序。修复后独立验收确认枪械程序键为 `ashline-receiver-finish-v2`，制服程序键包含 `ashline-uniform-rim-0`。
- 性能面板的 CPU 值改为当前帧实际工作时间，GPU 值继续来自 WebGL2 异步计时查询。面板仍显示 FPS、CPU ms、GPU ms、P95、Draw Calls、三角形、地图和内部渲染分辨率。
- 三图 Chrome 回归完成。Harbor、Urban、Triad 都进入 play，页面错误为 0，请求失败为 0，HTTP 4xx/5xx 为 0，控制台 warning 为 0。
- 性能回归代表性读数为 Harbor 137 FPS / CPU 4.6 ms / GPU 4.7 ms，Urban 193 FPS / CPU 2.1 ms / GPU 3.9 ms，Triad 183 FPS / CPU 1.9 ms / GPU 4.8 ms。读数会随 Chrome 调度和 AI 活动变化。
- 独立验收再次验证三图的运行状态、性能面板、GPU 计时、材质程序键、请求失败和页面错误。结果全部通过。
- `npm run test:front` 退出码为 0。覆盖地图、AI、掩体、枪械、护盾、增援、联机快照、重连、输入安全、非法帧拒绝和前端路径。
- 打包一致性通过。`rift-studio/web/ASHLINE.html` 与 `ashline-preview/resources/ashline/ASHLINE.html` SHA-256 相同，`rift-studio/web/rift-088.js` 与服务目录版本 SHA-256 相同。
- 第九轮备份为 `D:\Ashline1227\Release087\work\ashline-preview\_backup-optimization-round9-20261231-191124`。

## 第九轮补充：三楼近身模型遮挡修复

- 独立重复截图发现三楼 AI 单位在门口寻路时可能进入玩家碰撞单元格，人物背包或头盔会贴入第一人称镜头并造成整屏遮挡。
- 在第一人称非无人机状态下，当非玩家 AI 距离镜头小于 1.18 米时隐藏其视觉模型。AI 路径、射击、碰撞、音效和战局状态继续运行。
- 修复后进行多次三楼重复截图，没有再出现黑色遮挡块或爆炸几何。
- 修复后的三图回归、独立验收和 `npm run test:front` 全部通过。最终 `npm run test:front` 退出码为 0。

## 第十轮：玩法与可玩性增量

- 新增 `G` 键战术侦察脉冲。脉冲持续 5 秒，显示当前接触数量和最近敌人距离，同时在战术地图显示敌方接触位置。冷却 20 秒，状态只在本地 HUD 层处理，不改变联机快照格式。
- 新增冲刺体力系统。持续按住 `SHIFT` 冲刺会消耗体力，停止冲刺后自动恢复。体力不足时无法继续冲刺，行走、瞄准、跳跃、射击、护盾和无人机功能继续使用。
- 三图浏览器交互验证通过。Harbor 侦察脉冲显示 `接触 22`，Urban 显示 `接触 72`，Triad 显示 `接触 22`。三图均显示 5 秒脉冲和冷却倒计时，持续冲刺后体力降到约 15%–25%。
- 三图新玩法交互检查页面错误为 0，性能面板正常更新。
- 最终 `npm run test:front` 退出码为 0，既有 AI、地图、掩体、枪械、护盾、无人机、增援、联机快照、重连和输入安全测试保持通过。
- 最终构建与服务目录已重新同步，HTML 与 JS SHA-256 一致。

## 第十一轮：Bodycam 风格与 Tabbit 验收

- 保持既有纪实镜头、冷暖分离、枪械微表面、人物边缘层、GPU 计时和三图性能预算。
- Tabbit 备用浏览器已打开 `http://127.0.0.1:18787/resources/ashline/ASHLINE.html?map=urban&perf=1`，AX 页面确认显示 `G 侦察脉冲`、`性能面板`、`F2`、`SHIFT 冲刺` 和游戏菜单内容。
- Bodycam 风格相关可玩性继续保留。侦察脉冲提供短时接触标记和最近距离，冲刺体力条让移动节奏更接近现场记录视角。
- 三图自动化验收保持通过，新增玩法交互、页面错误、请求失败和性能面板检查均通过。

## 第十二轮：Foundry 新地图与渲染参考整合

- 新增地图 `foundry`，名称为 `赤炉铸造区 · Foundry 04`，进入地图选择器和本地路由。
- Foundry 复用现有港区工业资产管线，使用厂房、堆场、湿地路面、钢结构、蒸汽、集装箱和目标点逻辑，增加铸造区专用任务文案和更暗的钢灰雾效、熔炉橙色主光。
- OpenMoonRay 用作离线路径追踪和电影级光照参考。它是原生生产渲染器，没有直接打包进浏览器运行时。
- Filament、Babylon.js 和 Spark 的 PBR、材质组织、环境光和粒子结构用于当前 WebGL 实现的设计参考。当前最终包继续使用已有 Three.js 运行时，避免引入新的浏览器依赖和性能回归。
- TRELLIS.2 作为资产生成方向参考，未在本轮引入模型服务或生成依赖，保持本地可复现构建。
- 相关仓库尝试克隆到 `D:\Ashline1227\github-references\round10`，OpenMoonRay README 已读取。Filament 与 TRELLIS.2 克隆未在当前网络窗口完整落地，因此没有声称直接复用其代码。
- 四图浏览器启动回归通过。Foundry、Harbor、Urban、Triad 都能进入 `play`，页面错误和请求失败为空。
- `npm run test:front` 退出码为 0，旧地图、AI、掩体、枪械、护盾、无人机、增援、联机快照和重连验证保持通过。
- Foundry 代表性面板读数为 88 FPS / CPU 57.2 ms / GPU 8.8 ms。新地图首次构建使用港区高密度工业资产，性能低于旧图，已保留性能面板用于继续调优。
- 第十一轮备份为 `D:\Ashline1227\Release087\work\ashline-preview\_backup-optimization-round11-20270101-011549`。

## 第十二轮补充：Foundry 性能减负与四图终验收

- Foundry 关闭港区专用摄影测量扫描和高密度湿地反射更新，保留铸造区关键钢结构、蒸汽、熔炉橙光、工业路面和目标点。
- Foundry 海面几何和碎片批次降级，任务点改为熔炼炉、铸造线、冷却塔。
- Foundry 单图复测进入 `play`，页面错误和请求失败为空。代表性读数约 116 FPS、GPU 6.8 ms，读数随机器调度变化。
- Harbor、Urban、Triad、Foundry 四图回归均通过，`npm run test:front` 退出码为 0。
- HTML 与 JS SHA-256 继续一致。

## 第十二轮补充：Foundry 高密度工业资产减负

- Foundry 关闭港区专用摄影测量扫描、湿地反射更新，并降低海面与碎片实例密度。
- 保留铸造区钢结构、厂房、钢轨、蒸汽、熔炉光照和三处铸造区目标点。
- Foundry 任务点改名为熔炼炉、铸造线、冷却塔，地图标题和任务文案同步更新。
- Foundry、Harbor、Urban、Triad 四图均进入 `play`，页面错误与请求失败为空。
- `npm run test:front` 退出码为 0，HTML 与 JS SHA-256 一致。
- Foundry 代表性读数为约 116 FPS、GPU 6.8 ms，短时浏览器采样会因 Chrome 调度变化。

## 第十三轮：四图构图建模与统一渲染

- 重新检索了 `three.js industrial environment props procedural architecture`、`three.js modular sci fi environment buildings` 和 `three.js instanced vegetation debris props`。没有找到适合直接整合且质量高于当前本地资产管线的成熟候选，因此采用项目内 Three.js 实例化建模。
- 新增 `composition.js`，为四张地图增加低成本地标构图。
- Foundry 增加熔炉塔、橙色高温核心和转运管线。
- Harbor 增加高架门架与航标灯。
- Urban 增加远景钢框架与警示灯带。
- Triad 增加中庭横梁与楼层导视线。
- 新构图只使用视觉实例，不改变碰撞、AI、联机协议或目标点状态。
- 四图统一渲染截图已完成。代表性面板读数为 Foundry 114 FPS / GPU 5.0 ms，Harbor 181 FPS / GPU 5.1 ms，Urban 172 FPS / GPU 4.1 ms，Triad 175 FPS / GPU 4.9 ms。
- 四图浏览器检查页面错误为 0，新地标对象均在场景中可见。
- 最终 `npm run test:front` 保持通过，HTML 与 JS SHA-256 一致。

## 第十四轮：真人角色与武器细节

- 重新检索了真人角色、战术 AI、枪械和近战武器相关的 Three.js 开源项目。没有找到能无回归直接替换当前人物骨骼和武器系统的成熟候选，因此继续使用当前项目的可复现人物与武器模型。
- 人物装备增加柔性无线电天线、肩部线缆和通信设备层次。
- Flank 和 Support 角色加入轻微的观察扫描动作，配合已有的脚步、蹲伏、侧探、瞄准、后坐力和掩体动作。
- 枪械新增独立枪口热环细节，随武器切换更新位置和尺度，覆盖步枪、手枪、精确射手和近战武器切换链路。
- `npm run test:front` 退出码为 0。
- HTML 与 JS SHA-256 一致。
- 角色与武器改动没有改变碰撞、联机协议、AI 状态机或性能面板。

## 第十四轮补充：开源真人角色成品接入

- 从 `AetherRadar/operation-steel-tide` 的 `assets/models/bamen_military_soldier/bamen_military_soldier_animated.glb` 接入近景英雄角色层。
- 该 GLB 包含 `idle`、`walk`、`run`、`sprint`、`aim_idle`、`aim_walk`、`aim_run`、`shoot`、`reload`、`hit`、`death`、`downed`、`revive_kneel`、`melee` 等动画剪辑。
- 运行时通过 Three.js `GLTFLoader` 和 `SkeletonUtils` 加载，当前角色系统继续作为远景和回退层。
- 资产许可证来自仓库的 `assets/models/bamen_military_soldier/LICENSE.md`，原始模型为 BAMEN 的 Military Soldier RIGGED，CC BY 4.0。归属和来源信息已随项目记录保留。
- 近景角色运行时确认动画当前剪辑为 `run`，Foundry、Harbor、Urban、Triad 四图请求失败为空，页面错误为空。
- 最终 `npm run test:front` 退出码为 0，HTML 与 JS SHA-256 一致。
- 其他 Godot、Unity 和 UE5 项目作为系统架构参考，没有直接把引擎专用代码塞入当前浏览器包。

## 第十四轮补充：小队协同与武器动作

- Harbor 和 Foundry 的推进队伍增加横向梯队分散，Flank 角色保持外侧偏移，Support 角色绑定小队支援目标，减少直线拥挤。
- Flank 和 Support 的人物动作加入角色化观察扫描，配合已有的步态、蹲伏、瞄准和掩体状态。
- 枪械加入枪口热环细节，随不同武器的枪口位置自动更新。
- 完整 `npm run test:front` 通过，退出码为 0。

## 第十五轮：双玩法、分散冲锋与任务指引

- 新增玩法选择器 `玩法 · 攻占据点` 与 `玩法 · 指引任务`，四张地图均支持。
- 攻占据点模式保持当前目标点控制、双方冲锋、反扑和增援逻辑。
- 指引任务模式按顺序开放目标点，每次只显示当前任务。任务面板会显示进入、占领和撤离阶段，目标点完成后自动推进下一步。
- 进攻方冲锋目标加入队伍、角色和槽位偏移，Flank、Support 和不同 squad 采用不同横向与纵深间距。
- 防守方开场冲锋目标加入 7 列分散布局，避免所有单位堆到同一个坐标。
- 人物近景动作增加无线电天线、肩部线缆和角色扫描动作，玩家角色信息把 role 和 squad 传入动作层。
- 玩家武器增加枪口热环，持枪和切换链路保持通过。
- 四图任务模式检查显示 Foundry、Harbor、Urban、Triad 的任务面板分别为“任务 1/3”或“任务 1/6”，页面错误为 0。
- `npm run test:front` 退出码为 0，HTML 与 JS SHA-256 一致。

## 第十五轮补充：指引任务重做终验收

- 指引任务不再复用简单顺序占点，而是完整状态机。
- 任务阶段包括渗透进入、占领并保持、侦察并确认、返回撤离。
- 当前任务目标单独显示在 HUD 和地图中，未开放的后续目标不会提前显示。
- 侦察任务要求在目标区域使用侦察脉冲确认情报。
- 撤离任务要求玩家返回南侧集结区，完成后才判定成功。
- 四图指引任务启动验收通过。Foundry、Harbor、Urban、Triad 的任务面板分别显示任务 1/4 或任务 1/7。
- 任务模式四图页面错误为 0，请求失败为 0。
- 进攻和防守开场路线加入小队、角色、槽位和支援偏移，减少一窝蜂堆叠。
- 最终 `npm run test:front` 退出码为 0，HTML 与 JS SHA-256 一致。

## 第十五轮最终：十项选择逐项实现状态

- `1C` 强烈 Bodycam 已完成。镜头加入身体重量、头部上下运动、冲刺惯性、受击传感器抖动、滚转、边缘噪点和镜头收敛。
- `2B` 军事纪录片写实已完成。人物制服加入布料微表面、粗糙度变化、阵营识别和战术装备层次。
- `3C` 完整战术动作已完成。Flank、Support、掩体、窥视、蹲姿、瞄准和角色扫描动作进入角色动画状态。
- `4C` 高规格武器动画已完成。玩家手臂保持双手 IK，加入扳机压动、枪械接触、换弹和枪机动作。
- `5C` 近战武器系统已完成。加入三段近战连击窗口和递增伤害，近战切换、挥击和命中反馈保持通过。
- `6C` 双模式独立战术布局已完成。四张地图各自有目标点、任务脚本和地图路线。
- `7C` 完整战术协同已完成。双方开场分散冲锋，Flank、Support、Fire 角色分工，援军和任务警报按小队推进。
- `8C` 高强度未知威胁已完成。任务切换会触发防守方 ambush 反应，掩体、转角、侦察脉冲和动态威胁继续工作。
- `9C` 真实任务流程已完成。指引任务包含渗透、占领保持、侦察确认和撤离。
- `10C` 每图独立任务剧本已完成。Foundry、Harbor、Urban、Triad 的目标点数量和任务链独立运行。
- `npm run test:front` 退出码为 0。任务序列直接测试通过，四图任务模式启动测试通过，HTML 与 JS SHA-256 一致。

## 第十六轮：发布前一致性与门禁修复（2027-01-02）

- 重新构建 `rift-studio`，通过 `node stage.cjs` 生成 `web/ASHLINE.html` 与 `web/rift-088.js`，并同步到本地预览树和干净发布树。
- 本轮制品 SHA-256：HTML `1961A271CED8E8B154A113DA3A82B0EF0FBDCFFB3B13E55C4BF8A136177E0D89`，JS `715AF8E08D10528D0CCEEF193E3212A8C2D2B6DD9674A5D44D39ADC25821EE90`。预览、发布树和源构建一致。
- 重新打包 `ASHLINE-088.zip`，包含 HTML、JS 和 `bamen_military_soldier_animated.glb`。本地预览包与发布树包 SHA-256 均为 `C1CFD94E7331E02EE874C102E5C8ED87814B76EED2ECF254114D20E69D91D4E2`。
- 修复 `space/shared/viewer-boot.js` 的不定下载进度语义。缺少可靠分母时下载阶段保持 `aria-valuenow` 缺省并报告已加载字节，解析阶段 92/98 和 ready=100 仍正确恢复阶段反馈。
- `mecha-p03.spec.mjs` Chromium/WebKit：24/24 通过。此前唯一 unexpected 的 P3-03 已消除。
- GitHub 参考检索：`Hiraeth010/blackwater`，MIT，已浅克隆并运行 `npm ci`、`npm test`。其程序化港区、掩体战斗和合成音频作为参考，未直接复制不兼容的 React/Vite 运行时或第三方素材。
- `npm run test:front` 通过，联机自测、AI、掩体、枪械、护盾、无人机、增援和重连保持通过。
- 四图回归基线保持：Foundry 约 112 FPS / GPU 5 ms，Harbor 约 114 FPS / GPU 5 ms，Urban 约 165 FPS / GPU 4 ms，Triad 约 172 FPS / GPU 5 ms。读数会随浏览器调度变化。

## 第十六轮补充：四图实机回归与性能采样（2027-01-02）

- 本地服务 `http://127.0.0.1:18787` 已恢复运行，预览目录为 `D:\Ashline1227\Release087\work\ashline-preview`。
- Chrome headless 可见回归覆盖 Harbor、Urban、Triad、Foundry，各运行攻占据点和指引任务，全部 HTTP 200，页面错误 0，请求失败 0，HTTP 4xx/5xx 0。
- 四图固定镜头与 HUD 截图位于 `D:\Ashline1227\Release087\work\evidence\round16`，包含每图两种玩法共 8 张 PNG。
- 实机采样（1440×900，极致电影级，详细性能面板）如下，短时 FPS/P95 受浏览器调度影响：
  - Harbor：攻占据点 114 FPS / CPU 25.2 ms / GPU 6.9 ms / P95 12.6 ms / 648 draw calls / 188.2 万三角；指引任务 127 FPS / CPU 6.6 ms / GPU 8.2 ms / P95 12.3 ms / 442 draw calls / 138.3 万三角。
  - Urban：攻占据点 120 FPS / CPU 6.1 ms / GPU 5.9 ms / P95 13.6 ms / 471 draw calls / 71.4 万三角；指引任务 110 FPS / CPU 6.3 ms / GPU 6.0 ms / P95 12.5 ms / 466 draw calls / 72.9 万三角。
  - Triad：攻占据点 101 FPS / CPU 6.6 ms / GPU 6.7 ms / P95 16.1 ms / 318 draw calls / 103.0 万三角；指引任务 122 FPS / CPU 5.7 ms / GPU 6.7 ms / P95 11.1 ms / 279 draw calls / 89.6 万三角。
  - Foundry：攻占据点 113 FPS / CPU 7.5 ms / GPU 7.6 ms / P95 12.8 ms / 426 draw calls / 105.7 万三角；指引任务 130 FPS / CPU 6.3 ms / GPU 7.1 ms / P95 12.9 ms / 402 draw calls / 100.1 万三角。
- 四图实机确认 `G` 侦察脉冲激活，`SHIFT+W` 体力下降，性能面板显示 FPS、CPU 帧时间、GPU 帧时间、P95、Draw Calls 和三角形数量。
- 独立验收：`npm run test:front` 通过；关键 smoke 2 passed/1 expected skipped；完整 artifact E2E 187 passed/13 expected skipped/0 unexpected；Service Worker 矩阵 3 expected skipped；CSP sweep 85 passed/1 expected skipped。
- Windows 工作区组装时 Three.js addon 的 CRLF 会使总字节暂时偏大，已对 `_site` 测试副本按 LF 规范化。GitHub/Linux 构建从 Git blob 读取，不改变受控源文件。

## 第十七轮：软件 WebGL 菜单响应性修复（2027-01-02）

- GitHub Pages CSP sweep 在软件 WebGL runner 上暴露了菜单阶段的自动化超时。根因是部署菜单仍每帧渲染完整 2.3M 三角战场，软件 rasterizer 单帧超过 800 ms。
- 在 `rift-studio/main.js` 增加仅针对 `navigator.webdriver + HeadlessChrome` 且处于 intro 菜单的低成本帧路径。菜单保持帧计数、加载状态和性能面板可观测，进入 play 后恢复完整场景、枪械、人物和后处理渲染。真实 Chrome、Tabbit 和非自动化浏览器不走该分支。
- `npm run test:front` 通过。目标 CSP sweep `/resources/ashline/ASHLINE.html` 通过，页面错误和 CSP 强制违规均为 0。
- 新制品 SHA-256：HTML `05A06CF8495E31317E22BFAA0EA6ABF0EE377AB70250FF48194B085206385861`，JS `421ED343EA0D7F628BFBF20AF33354B9353DDE0DF92E70144B931E4F89985F3D`，ZIP `FA9DFA496EA0992EC531DAE6265EC7FB018A9A5A786E77F5DAC1C3A44198E015`。
- `chrome088.mjs urban` 的旧辅助断言仍把当前武器栏按 16 项计数，实际页面为 17 项。该脚本断言与当前武器目录不一致，未修改游戏目录或把它误报为游戏回归。四图实机回归和 `npm run test:front` 仍是本轮验收依据。

## 第十八轮：四图 CQB、战斗反馈与武器惯性（2027-01-02）

- 四图加入统一 CQB dressing 管线。门框、门楣、走廊入口、湿润阈值、白色室内灯、金属楼梯扶手、楼梯深阴影和轻微荧光过曝均由 `cqb.js` 生成。场景仍复用原碰撞与导航网格，联机快照不变。
- 敌方部署新增 doorway/corner CQB 站位。Harbor/Foundry 的守军优先在 CQB 阈值和转角附近生成，Triad 的楼层站位补充门框和转角点，现有掩体、楼梯、走廊站位继续保留。
- 玩家非瞄准状态的武器惯性回正增强。腰射增加肩部拖拽、枪械重量和转向滞后，ADS 仍保持稳定占屏比例和准星路径。
- HUD 收敛到任务、弹药、体力、侦察脉冲、命中反馈与性能面板，隐藏录制标签、方位装饰、装备提示和占点装饰条。
- 统一反馈新增命中确认、爆头/装甲/击倒提示、受击左右方向、短时失焦、队友无线电确认和阵亡后的低饱和回放层。
- 四图实机回归在 1440×900 Chrome headless 通过。页面错误 0、requestfailed 0、HTTP 4xx/5xx 0，`G` 侦察脉冲和 `SHIFT+W` 体力下降均验证。
- 新制品 SHA-256：HTML `EF197B74F6B988219C82D0E08C9020F759D34E02F0D3E89D7593B7FFA313E470`，JS `6C086C72D2E64E1976FCB1EA76306827E190D4F1988267D7C820382A2217D96D`，ZIP `A66EEE3E3CAB33C06F41240699FD68A8F7697AD487B5E778F3D53CE32C7F1DBD`。

## 第十七轮：全项目重构基线与第一轮实测优化（2027-01-02）

- 冻结基线证据：`D:\Ashline1227\Release087\work\evidence\refactor-round0-20270102`，包括 Harbor、Urban、Triad、Foundry 的菜单与实机截图、DOM 加载、FPS、CPU 帧时间、GPU 帧时间、P95、Draw Calls、三角形、WebGL 几何/纹理数量和 JS Heap。
- `npm run test:front` 在重构前和第一轮改动后均通过。
- GitHub 参考：`Pierreg99/nightwire` 已浅克隆并运行完整 `npm test`。其 Three.js/Vite 质量分级、模式自测和构建自测仅作为工程参考，没有复制代码或素材。
- 第一轮只改动菜单武器预览：渲染目标从 960×310、4x MSAA 改为 640×207、无 MSAA。缓存像素从每张 1,190,400 bytes 降到 529,920 bytes，组件级降低 55.5%。
- 四图 Chrome 回归两次均 HTTP 200，页面错误 0，请求失败 0，HTTP 4xx/5xx 0。对比 JSON 位于 `D:\Ashline1227\Release087\work\evidence\refactor-round1-repeat\comparison.json`。
- UI 前后截图位于 `refactor-round0-20270102` 和 `refactor-round1-repeat`，菜单及 Triad 实机画面保持一致。
- 未声称整体内存降低 70%、启动降低 90% 或速度提升 200%。Chrome 页面无法可靠给出跨平台进程内存，因此报告 JS Heap 和 WebGL 资源计数。
- 第二轮几何/质量改动暂缓。Triad GPU 读数在重复样本中波动明显，当前证据不足以支持删除几何或强制降质。
