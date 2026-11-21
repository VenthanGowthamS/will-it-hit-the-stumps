# Credits

Every third-party file in this repo is listed here with its source and licence.

| File | Source | Author | Licence |
| --- | --- | --- | --- |
| three.js 0.170.0 (loaded from cdn.jsdelivr.net, not vendored) | https://threejs.org | three.js authors | MIT |
| `static/assets/characters/Superhero_Male_FullBody.gltf` + `.bin`, `T_Superhero_Male_*.jpg`, `T_Eye_*.jpg` (bowler and batter body) | [Universal Base Characters](https://quaternius.itch.io/universal-base-characters), Standard pack | Quaternius | CC0 1.0 |
| `static/assets/characters/Hair_SimpleParted.gltf` + `.bin`, `T_Hair_1_*.jpg` (bowler's hair) | same pack | Quaternius | CC0 1.0 |

Planned sources (see `docs/PLAN.md` section 5): Poly Haven (CC0), Quaternius (CC0), LP Cricket Model Pack by nrgs (CC0), three.js (MIT).

The character files were cut down from the pack with `scripts/prepare_characters.py` (textures shrunk to 1024 px JPEG, roughness map dropped); the pack's licence text is in `static/assets/characters/LICENSE-Quaternius.txt`. The cricket whites, pads, helmet, bat and all poses are made in code (`static/characters.js`), as are the grass, pitch, stumps and ball (`static/app.js`).
