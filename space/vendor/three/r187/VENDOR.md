# three r187 vendor（mecha，T206 R3）

- 版本：three@0.187.0（GitHub release r187，2026-10-30）
- 来源：npm tarball https://registry.npmjs.org/three/-/three-0.187.0.tgz
  - npm integrity（sha512）：Qiu7R+Cmh8CstZsY1uJOSWnVlfo7ZtNLV7mF8Jltk3LB3AtDu9cRZlcnRKkAk8Y4z6KKw35z7Y7Urd7jWY8etA==
- 注意：r187 起官方不再发布 *.min.js（PR mrdoob/three.js#33893），
  本目录 vendor 的是未压缩 two-build 组合，二者互为依赖必须成对存在：
  build/three.module.js  → import … from './three.core.js'
  build/three.core.js    ← 被 module.js 引用（不能单独换掉一个）
- 改写命令（相对 space/vendor/three/r187/addons/ 执行）：
  sed -i "s#'three'#'../../build/three.module.js'#g" loaders/*.js controls/*.js postprocessing/*.js shaders/*.js utils/*.js
  sed -i '/@three\_import/d' 同上（删除三方注释，避免 check_refs 误抽）
- 单实例规则：所有 addon 的 import 必须都指向 ./build/three.module.js 这一个文件；
  混用版本/压缩差异会出现 "Multiple instances of Three.js" 警告且 instanceof 失效。
- 与 3d-park 的关系：games/3d-park/vendor/three/（r161 + importmap）保持不变，
  两份副本并存到第 7 项 S2 统一；本目录文件禁止被 3d-park 引用。
- meshopt_decoder.module.js：已收录（R4 引入，GLTFLoader.setMeshoptDecoder 注入）——来源 three@0.187.0 npm tarball（examples/jsm/libs/meshopt_decoder.module.js），MIT，29,256 B，sha256 d428e73a000057c6c94bfcedc3412d0c2dc14ca8800e88553aab05113ad2bf19（未改写，LF）。
- 每文件 sha256（改写后落盘值，见下表；build/ 两个文件未改写，即 npm 原值）。
  addons 15 文件合计 288,016 B（改写前 259,865 B；按上面两条 sed 后实测）。

| 文件 | 字节 | sha256 |
|---|---:|---|
| `build/three.module.js` | 658900 | `104f56145899722094556490d787aae0617cc2fc3382f31df02d724ea1aee341` |
| `build/three.core.js` | 1474799 | `613e370f76638fdef83926642bf256dc9615684922de1ce1f63a8583e5d78578` |
| `LICENSE` | 1081 | `8b378ebe60e2fe500158cb0ac71cb5e8b7d92953c2abcc63a0eb90499653b5bc` |
| `addons/controls/OrbitControls.js` | 40851 | `2c0507236c2c25193073f545ad3b377886848dc4dede85ebf443b6167ee68c1f` |
| `addons/loaders/GLTFLoader.js` | 119801 | `6e9ade354dc296d5e33f8df0d088dfb1826a38667d3fe8459ea4b0c6c668d76a` |
| `addons/postprocessing/EffectComposer.js` | 8426 | `24cfc166b0fb6892929f4cb9eb10ac3763516a60bf4d17b294801fb85481cde6` |
| `addons/postprocessing/MaskPass.js` | 4609 | `4da300a07381fcd7f8a22cf6a438ebfdb18714b2b0d7bfb518469ea536e362b3` |
| `addons/postprocessing/OutputPass.js` | 4117 | `436408d66bd1b928f2ec83d23162094f60a8fb4a58cfe415822bccaa662da5cd` |
| `addons/postprocessing/Pass.js` | 4076 | `c00474b0c72989d8325ef664867f96a36f2791da48832c3ab7b95bdc9f1da7a9` |
| `addons/postprocessing/RenderPass.js` | 4213 | `56e95f030be86fb9acd5e9a9e708e176ede2348a5cd1105299862325db10c0d9` |
| `addons/postprocessing/ShaderPass.js` | 3161 | `d7838c394d08edbda0fa82f788c2a198e7b2e957817fff52b9daddfc686a84bd` |
| `addons/postprocessing/UnrealBloomPass.js` | 15320 | `0d3a4ced757d7fe95428fe281aa865bb49e045beb8f2604010ada0258841ef5e` |
| `addons/shaders/CopyShader.js` | 647 | `38158fa1843eeea918e79dcb3ae96a877cd1c32536da063b80ac8d5555444168` |
| `addons/shaders/LuminosityHighPassShader.js` | 1203 | `db1e066c8db22eddaa67428c5a55629f997b88502c7e6ab1d023340a78868c65` |
| `addons/shaders/OutputShader.js` | 1790 | `a45323f696dba644551eea5165a4ca5a2c6b7a7e4af120905d7936693197cb2b` |
| `addons/utils/BufferGeometryUtils.js` | 39076 | `35bbe1da898f5adf6f92bbbbff7f5cf60d5767876727653ee4aa2eef9ef7d9b0` |
| `addons/utils/SkeletonUtils.js` | 11470 | `cd57067ec63ce42b27d866d7d85f349caee8953689de63c4b34859080182cfa8` |
| `addons/libs/meshopt_decoder.module.js` | 29256 | `d428e73a000057c6c94bfcedc3412d0c2dc14ca8800e88553aab05113ad2bf19` |
