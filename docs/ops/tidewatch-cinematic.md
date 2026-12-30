# 潮痕 · 白岬来信

[普通入口](https://xs06.is-a.dev/games/tidewatch/) · [桌面电影档](https://xs06.is-a.dev/games/tidewatch/?cinematic=1) · [电影档与帧率记录](https://xs06.is-a.dev/games/tidewatch/?cinematic=1&stats=1)

普通入口保留原来的按设备选择画质逻辑。在电脑端用电影入口，或在设置中选择「电影 · 桌面光影」。手机与软件渲染器仍使用低档回退。电影档默认以 60 FPS 为上限，手选 30 FPS 仍然有效。高负载下会降低渲染分辨率，渲染比例低于 0.7 时用天空反射代替额外的镜面场景绘制。照片导出会强制刷新反射。

## 在岛上

- 选「静观海岛」直接看六个景点，退出回标题。游玩中按 C 自由摄影，可调时间、天气、光圈效果、曝光、视角和画幅。电影档以画面中心的深度自动对焦，其他档位保留旧的导出虚化。相册在存档里保留最近 36 种地点、时段与天气组合。照片由浏览器下载。
- 按 L 查看预报、潮位、当班委托与九封信。沿用旧版三台仪器、塔门和透镜进度。到北屿翻名册后，按值班室的提示巡查，在塔顶按 E 进入值班室发报。灯色、标记、等待晨昏和下塔也从这里操作。七班循环，每班可重访。
- 漫游不消耗体力。设置中可选远足，夜晚和降雨时要注意保暖，屋内、灯塔、海蚀洞或营地都能避风。疲劳时放慢脚步，体温过低时步速下降，进度不会丢失。可单独启用仅凭地标和指南针探索。
- 观测站、听风林、旧航线、观景台、洞中侧廊、北屿和旧桥头均有观察点。通行时间看海图和预报。暴潮在天气序列中持续一段时间，影响风浪和远足体温。海上波浪与缓慢潮位分别计算，安全通行以潮位为准。

## 验证

运行 `node tests/tidewatch/cape.mjs` 与 `node tests/tidewatch/performance.mjs`。浏览器测试使用 Windows 系统 Chrome 与 RTX 4060 Laptop 的独立配置。设置过场、通关和七班交接用定位存档复测。性能读数取主渲染提交的滚动窗口，不能用三角形统计推算镜面离屏绘制的总成本。

## 参考

- [sam-thewise/ThreeJsSimpleOcean](https://github.com/sam-thewise/ThreeJsSimpleOcean/tree/5493272) 的深度着色和自适应思路。检出后运行了 AdaptiveDepthScale 的降级与恢复，依赖版本高于本站 r161。
- [Three.js Reflector](https://github.com/mrdoob/three.js/blob/r161/examples/jsm/objects/Reflector.js) 的镜像相机思路。沿用本地 Three.js 与 MIT 许可。
- [StarKnightt/island](https://github.com/StarKnightt/island) 的观景点与昼夜组织方式、[mehmetkahya0/threejs-ocean](https://github.com/mehmetkahya0/threejs-ocean) 的海面和漂浮物共用波场、[yomotsu/vegetation](https://github.com/yomotsu/vegetation) 的远近景切换。没有引入新的运行时依赖或远端资源。
