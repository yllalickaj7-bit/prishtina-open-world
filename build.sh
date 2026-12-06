#!/bin/sh
cd "$(dirname "$0")" && cat src/00_page.html src/01_core.js src/02_data.js src/03_world.js src/04_env.js src/05_rigs.js src/06_controllers.js src/07_vehicles.js src/08_npcs.js src/09_camera_hud.js src/10_main.js src/99_end.html > index.html && cat src/0*.js src/10_main.js > /tmp/all.mjs && node --check /tmp/all.mjs && echo BUILD_OK
