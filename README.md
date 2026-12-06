# Roost Atelier

**Build your home in realistic 3D by drag and drop, then watch it live on your Home Assistant dashboards: lights, curtains, ACs, doors and people.**

[![HACS](https://img.shields.io/badge/HACS-Custom-6D4BFF.svg)](https://hacs.xyz)
[![Validate](https://github.com/HRadhi4/Roost-Atelier/actions/workflows/validate.yml/badge.svg)](https://github.com/HRadhi4/Roost-Atelier/actions/workflows/validate.yml)
![Licence](https://img.shields.io/badge/licence-MIT-8B6CFF)
<a href="https://ko-fi.com/hradhi4"><img src="https://img.shields.io/badge/Ko--fi-Buy%20me%20a%20coffee-FF5E5B?logo=kofi&logoColor=white" alt="Support on Ko-fi"></a>

<p align="center"><img src="docs/media/live.gif" width="560" alt="Lights, curtains, the AC and the TV coming on in the 3D home as they are switched in Home Assistant"></p>

Roost Atelier is a home designer inside Home Assistant. Draw your rooms, drop in furniture and your devices, and you get a lifelike 3D model of your home. On your dashboard it comes alive: lamps glow, curtains slide, doors open and the sun moves through the rooms.

No design software, no code. It's part of the **Roost** family, with [Roost Cards](https://github.com/HRadhi4/Roost-card).

▶ **Watch:** [Roost Atelier in one minute](https://youtu.be/Vumk_qYZFKk)

---

## What it does

| | |
|---|---|
| **Draw** | Drag out rooms, tap a wall to add a door or window, type exact sizes. |
| **Furnish** | About 120 pieces with a search box, from sofas and beds to a majlis and a kitchen. Pieces sit against the wall by themselves. |
| **Import** | Start from a CAD drawing, a PDF or a picture of a plan, or let a private AI on your own device find the furniture in a photo of a room. |
| **Light** | Real lamps, real sun and sky, worked out once on your computer, then mixed live everywhere. |
| **See** | Cut a box out of the home to look into a few rooms, draw it as an architect's floor plan, and save your favourite views. Real scanned furniture, trees and pot plants. |
| **Control** | Tap any light, AC, curtain, TV or lock in the 3D home to switch it, or tap the TV or lamp it belongs to. |
| **Dashboard** | One button makes photos and 360° pictures of every room for the **Roost Home Tour** card. |

Works on computers, tablets and phones, in English, Arabic (right to left), Spanish, Russian and Chinese. [Everything it can do →](docs/features.md)

<p align="center"><img src="docs/media/editor.jpg" width="760" alt="The Atelier: tools on the left, the plan in the middle with room names on small cards, the live 3D home next to it, and the settings on the right"></p>

---

## Install

1. Open **HACS**, search for **Roost Atelier**, and install it.
2. Restart Home Assistant.
3. Go to **Settings → Devices & services → Add integration** and add **Roost Atelier**.

**Atelier** now appears in the sidebar (for administrators). You don't need to add anything to your dashboards.

<details><summary>HACS doesn't find it, or you'd rather install by hand</summary>

- **Custom repository:** in HACS, open the menu in the top corner, choose **Custom repositories**, add `https://github.com/HRadhi4/Roost-Atelier` with type **Integration**, then carry on from step 1.
- **By hand:** copy `custom_components/roost_atelier` into your `config/custom_components` folder, restart, and do step 3.
</details>

---

## Quick start

| | |
|---|---|
| **1. Start** | Open **Atelier** in the sidebar. A short guide shows you around (the **?** button opens it again). Tap the home's name to start from a ready-made home, a blank page or a drawing. |
| **2. Rooms** | Pick **Rooms** and drag on the plan. Tap a room to move its walls and corners, and to set its type, floor and paint. |
| **3. Doors and windows** | Pick **Door** or **Window** and tap a wall. |
| **4. Furniture** | Pick **Furniture**, search or open a group, and drag a piece in. |
| **5. Devices** | Pick **Devices**, drag in your lights, ACs and curtains, and choose their Home Assistant device. |
| **6. Try it** | Press **Try it** and tap your devices to switch them. |
| **7. Dashboard** | In **Settings**, press **Make dashboard pictures**, then add **Roost Home Tour** from Roost Cards to a dashboard. |

<p align="center"><img src="docs/media/guide.jpg" width="49%" alt="The first-time guide next to the Rooms tool"> <img src="docs/media/tryit.jpg" width="49%" alt="Try it: tapping devices to switch them"></p>

### Tutorials

1. [Your first home in ten minutes](docs/tutorials/01-first-home.md)
2. [Import a drawing or a photo](docs/tutorials/02-import.md)
3. [Light that looks like your real home](docs/tutorials/03-light.md)
4. [Put your home on a dashboard](docs/tutorials/04-dashboard.md)
5. [Sections, plan drawings and devices joined to furniture](docs/tutorials/05-sections.md)
6. [Renders: realistic pictures and walk-throughs](docs/tutorials/06-renders.md)

---

## Questions

**Does it slow down my tablet or Home Assistant?** No. The heavy work (the light and the pictures) runs once on the computer you design on. Tablets and phones only show the result, and the dashboard card loads a few kilobytes.

**Do my photos or plans leave my home?** No. Everything is kept in your Home Assistant, and the photo AI runs on your own device. Using Home Assistant's own AI Task (such as Gemini) instead is your choice.

**Can I lose my work?** It saves by itself, keeps the last 10 versions of each home (**Homes → Earlier versions**), lets you bring back deleted homes, and can save a home to a file.

**Which devices work?** Lights, ACs, fans, curtains and blinds, TVs and media players, doors, locks, people and presence radars. Lamps that aren't smart can join in too, on a timer or after sunset.

**Something isn't right?** [Open an issue](https://github.com/HRadhi4/Roost-Atelier/issues) with a screenshot.

---

## Support

If Roost Atelier makes your home nicer, you can buy me a coffee on Ko-fi. It helps me keep adding features and fixing problems.

<a href="https://ko-fi.com/hradhi4"><img src="https://img.shields.io/badge/Ko--fi-Buy%20me%20a%20coffee-FF5E5B?logo=kofi&logoColor=white&style=for-the-badge" alt="Support on Ko-fi"></a>

## Licence

Free and open source under the [MIT License](LICENSE).

The bundled open-source libraries keep their own licences. See `custom_components/roost_atelier/frontend/THIRD-PARTY-LICENSES.txt`.

Some furniture models come from the [Amazon Berkeley Objects](https://amazon-berkeley-objects.s3.amazonaws.com/index.html) dataset (credit: Amazon.com, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), made smaller for the web. Trees, plants and other furniture come from [Poly Haven](https://polyhaven.com) (CC0).

## For developers

```bash
npm ci --legacy-peer-deps
npm test          # plan and import checks
npm run build     # builds the frontend into custom_components/roost_atelier/frontend
```
