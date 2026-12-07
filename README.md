# Prishtina Open World — vertical slice

Browser game, deployed at https://prishtina-open-world.vercel.app. `index.html` is built from the modules in `src/` (`./build.sh`). Engine libraries are vendored in `lib/` (three.js r187, 3DTilesRendererJS v0.5.4, three-mesh-bvh v0.10.0), models in `assets/models/`.

## Google Earth mode (Photorealistic 3D Tiles, 1:1)
Paste a Google Maps Platform API key with the **Map Tiles API** enabled on the start screen (stored only in that browser). The Google mesh then becomes both the visuals and the collision world: player characters, the driven car, the camera and the pelican raycast against it (BVH-accelerated); NPCs and traffic use a ground-height cache sampled from it. Tiles always stream live — Google's terms don't allow pre-downloading them — and the attribution is shown on screen. Restrict the key to HTTP referrer `prishtina-open-world.vercel.app/*`.
`local:<url-to-tileset.json>` in the key field streams any other geo-referenced 3D Tiles set instead (see `test/tiles/`).

## Multiplayer
Online play uses a Supabase Realtime broadcast channel (no database tables). Everyone on the same room (`?room=name`, default `prishtina`) sees each other, their vehicles and shots; the shooter decides hits and the victim applies damage. `test/mock_realtime.mjs` is a local relay for testing (`?netUrl=ws://127.0.0.1:8899/socket`). Free-tier Supabase limits message volume, so very large lobbies need a paid plan or a dedicated game server.

## Gameplay systems
Weapons (pistol, AK, shotgun, knife, hammer, bat, ball) with pickups, inventory, aiming along the camera, NPC deaths and respawns, player health and respawn; jetpack; motorbikes; enterable café, armoury and gallery; street race and Stitch's pigeon hunt; wind-blown grass and a moving cloud layer.

## Real streets
With "Real streets from OpenStreetMap" ticked, the game downloads Prishtina's road network (and building footprints when not in Google mode) from the Overpass API on first load and caches it in the browser.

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

## Credits & licences
- three.js, 3DTilesRendererJS, three-mesh-bvh: MIT / Apache-2.0 (see `lib/*/LICENSE`).
- `Soldier.glb`, `Michelle.glb` (Mixamo characters), `Stork.glb` (ro.me), `ferrari.glb`: sample assets redistributed in the three.js examples. Check each asset's licence before any commercial release, or replace them with purchased/commissioned models (same Mixamo skeleton → animations keep working).
- Map data © OpenStreetMap contributors (ODbL). Google 3D Tiles © Google and its data providers.

## Next steps for real data
1. Replace the baked arteries with a full OSM bake (already supported at runtime; bake to a compact binary tile set for streaming).
2. Elevation: swap `terrainH` for a DEM tile sampler (Copernicus GLO-30 / SRTM), keeping the same function signature.
3. Google Photorealistic 3D Tiles: stream as a visual layer via 3DTilesRendererJS + an API key. Their terms don't allow pre-baking/caching the tiles, so collision keeps coming from OSM.
4. Art: swap rigs for skinned glTF + AnimationMixer (`threejs-gltf-loading` skill), keeping the controller → `anim` state contract.
