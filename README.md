# Prishtina Open World — vertical slice

Browser game (three.js r180, ES modules from jsDelivr). `dist/index.html` is the whole game in one file; `src/` holds the modules it is concatenated from.

```
./build.sh                    # concatenates src/* -> dist/index.html and syntax-checks it
python3 test/smoke.py med     # headless gameplay smoke test (three.js stubbed; needs Playwright)
python3 test/smoke.py med export.json   # same, using an Overpass OSM export
```

## Module map
| File | Responsibility |
|---|---|
| `01_core.js` | Geo projection (local tangent plane at Skanderbeg Sq, 1 unit = 1 m), analytic terrain, input actions (kb + gamepad, radial deadzone, jump buffer), static/dynamic spatial grids, 2D collision helpers |
| `02_data.js` | **Geospatial pipeline.** One `WorldData` schema fed by the baked Prishtina dataset or an OSM Overpass export (`osmToWorldData`). Real landmark coordinates. |
| `03_world.js` | Planarized road graph, road/sidewalk/curb meshes, instanced or extruded buildings with a window/night shader, landmark models, vegetation, street furniture, colliders and gameplay queries (`groundAt`, `collide`, `rayFraction`, `roadAt`) |
| `04_env.js` | Sky, sun/moon cycle, PMREM environment, fog, 5 weather states, rain, pooled particles |
| `05_rigs.js` | Primitive-built rigs with procedural animation: human ×2, cat, pelican, bike, dog-on-bike |
| `06_controllers.js` | Footed controller (run/sprint/jump/double-jump/roll/vault/climb, cat charge-leap + ledge mount + stealth), pelican flight model, bicycle physics |
| `07_vehicles.js` | Car pool (instanced), arcade drift physics, damage/smoke/fire, suspension, traffic AI with signals and following, parked cars, bike racks |
| `08_npcs.js` | Pedestrian pool with AI LOD tiers + reactions, dogs/cats, pigeon flocks (boids) |
| `09_camera_hud.js` | Orbit camera with spring arm + lift-and-drop switch transitions, HUD, minimap, city map fast-travel, procedural WebAudio |
| `10_main.js` | Game state, character switching, vehicle entry/exit, fixed-step loop, boot |

## Next steps for real data
1. Replace the baked arteries with a full OSM bake (already supported at runtime; bake to a compact binary tile set for streaming).
2. Elevation: swap `terrainH` for a DEM tile sampler (Copernicus GLO-30 / SRTM), keeping the same function signature.
3. Google Photorealistic 3D Tiles: stream as a visual layer via 3DTilesRendererJS + an API key. Their terms don't allow pre-baking/caching the tiles, so collision keeps coming from OSM.
4. Art: swap rigs for skinned glTF + AnimationMixer (`threejs-gltf-loading` skill), keeping the controller → `anim` state contract.
