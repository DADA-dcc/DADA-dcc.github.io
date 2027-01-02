# Refactor delivery report

## Before/after evidence

| Map | DOMContentLoaded before → repeat | FPS before → repeat | CPU before → repeat | GPU before → repeat | P95 before → repeat | Draw calls before → repeat | Triangles before → repeat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Harbor | 3738.8 → 1007.5 ms | 200 → 200 | 10.3 → 11.4 ms | 4.9 → 4.9 ms | 7.4 → 6.7 ms | 619 → 601 | 168.0 → 164.9 万 |
| Urban | 867.7 → 747.7 ms | 185 → 180 | 3.0 → 2.4 ms | 4.7 → 4.8 ms | 7.0 → 6.5 ms | 615 → 615 | 67.3 → 67.4 万 |
| Triad | 841.5 → 776.8 ms | 95 → 107 | 7.0 → 5.4 ms | 20.8 → 6.1 ms | 10.6 → 10.1 ms | 467 → 442 | 110.5 → 102.9 万 |
| Foundry | 728.9 → 675.5 ms | 192 → 194 | 2.8 → 2.7 ms | 4.9 → 4.9 ms | 7.1 → 6.6 ms | 483 → 476 | 109.1 → 107.1 万 |

The baseline is one frozen run and the after values are one repeat run. Browser scheduling and cache state affect these values. The machine-readable source is `evidence/refactor-round1-repeat/comparison.json`.

## UI comparison

- Harbor menu before: `evidence/refactor-round0-20270102/harbor-menu.png`
- Harbor menu after: `evidence/refactor-round1-repeat/harbor-menu.png`
- Triad play before: `evidence/refactor-round0-20270102/triad-play.png`
- Triad play after: `evidence/refactor-round1-repeat/triad-play.png`

The menu composition and Triad gameplay composition remain visually consistent. Weapon cards remain selectable and the existing HUD/performance panel remains present.

## Functional completeness

- `npm run test:front`: passed.
- Four maps: HTTP 200, page errors 0, request failures 0, HTTP errors 0 in the benchmark.
- Existing game modes, networking, performance panel and weapon preview contracts were preserved.

## Targets and limitations

- Menu preview pixel allocation improved 55.5% for that component.
- Whole-process memory reduction of 70% was not measured.
- Startup reduction of 90% was not demonstrated. Harbor improved in this sample, but cache and scheduling prevent attribution to the preview change alone.
- Runtime speed increase of 200% was not demonstrated.
- Chrome does not expose a reliable cross-platform total process-memory number through the page. JS heap and WebGL resource counts are reported instead.
- The second refactor round was deferred because Triad GPU readings varied materially between repeated runs. Geometry deletion or a quality downgrade without a controlled profile would risk visual regression.
