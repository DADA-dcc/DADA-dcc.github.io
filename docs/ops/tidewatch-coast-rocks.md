# Tidewatch Coast Rocks 01 cinematic asset

The cinematic desktop profile uses a derived Coast Rocks 01 package from [Poly Haven](https://polyhaven.com/a/coast_rocks_01). The source is [CC0](https://polyhaven.com/license), and the source scan stays outside the public web build.

The package contains Meshopt-compressed `LOD0` and `LOD1` GLBs, a two-triangle billboard GLB, 1K and 2K JPEG fallbacks, and mipmapped KTX2 maps. The runtime loads the GLBs and the 1K KTX2 material set only when `?cinematic=1` is active on a non-mobile, non-software renderer. The KTX2 loader applies base color, normal and ORM maps after the GLBs decode, with the embedded JPEG maps as a fallback. Existing procedural collision and ordinary game paths stay authoritative.

## Runtime budget

- LOD0 below 74 world units
- LOD1 from 74 to 176 world units
- Billboard from 176 to 356 world units
- No Coast Rocks draw beyond 356 world units
- LOD1 and billboard do not cast or receive shadows

The loader is asynchronous and failure-tolerant. If the derived package cannot be fetched or decoded, the procedural island remains playable and the error is exposed through `window.__tidewatchCoastRocksError` for diagnostics.

## Conversion references

- [glTF-Transform](https://github.com/donmccurdy/glTF-Transform)
- [meshoptimizer](https://github.com/zeux/meshoptimizer)
- [Three.js GLTFLoader](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/loaders/GLTFLoader.js)
- [Three.js instanced billboard example](https://github.com/mrdoob/three.js/blob/dev/examples/webgl_buffergeometry_instancing_billboards.html)
- [babylonpress-ktx2-encoder](https://github.com/eldinor/glb-optimizer-v2)
- [Three.js KTX2Loader](https://github.com/mrdoob/three.js/blob/r161/examples/jsm/loaders/KTX2Loader.js)

The generated file hashes and toolchain are recorded in `games/tidewatch/assets/coast-rocks-01/manifest.json`.

## Open prop pass

The cinematic harbor also uses a small curated subset of [Kenney's CC0 library](https://github.com/shorepine/kenney). The pack contains low-cost rocks, grass, lantern and barrel details, with the source and hashes in `games/tidewatch/assets/open-props/manifest.json`. These props are secondary dressing loaded only in the desktop cinematic profile. Existing procedural collision remains authoritative.
