# Tidewatch performance matrix

This matrix records browser and device checks for the remastered build. Values are regression evidence.

| Profile | Browser | Viewport | Renderer | FPS | P95 frame interval | Notes |
|---|---|---:|---|---:|---:|---|
| Desktop software baseline | Chromium | 1280x720 | SwiftShader | 15.6 | 83 ms | Auto quality selected low profile |
| Mobile software baseline | Chromium emulation | 390x844 | SwiftShader | 6.1 | 450 ms | Touch layout and joystick passed |
| Desktop GPU | pending physical device | 1280x720 | RTX / Intel / AMD | — | — | Run with ?stats=1 and record window.__tidewatchPerf |
| Android GPU | pending physical device | 390x844 | Chrome Android | — | — | Check fixed 30 FPS pacing |
| iOS GPU | pending physical device | 390x844 | Safari iOS | — | — | Check touch, audio resume and screenshot export |

## Runtime instrumentation

When performance statistics are enabled, the game exposes window.__tidewatchPerf = { fps, frameMs, renderScale, quality, mobile }.

The mobile path caps updates at 30 FPS, lowers renderer pixel ratio, reduces ocean subdivisions, disables shadows in the low profile, switches the lighthouse beam to a billboard plane and uses a point impostor for distant rocks.

## Regression rules

- Keep the desktop software baseline above 12 FPS.
- Keep the mobile software baseline above 5 FPS.
- Verify no page errors or missing game resources.
- Verify the complete task path before comparing visuals.
- Treat physical GPU measurements as separate rows from SwiftShader measurements.
