# 2 · Import a drawing or a photo

Already have a drawing of your home? The Atelier can turn it into rooms for you.

## From CAD, PDF or a picture of a plan

1. Pick **Import** in the tools.
2. Choose a **DXF**, **PDF**, **JPG** or **PNG** file and wait a moment.
3. Check how many rooms were found:
   - If the rooms look too big or too small, move **Drawing width** until a door is about 0.9 m wide.
   - If two rooms were joined through a wide double door, choose **Wide double doors**.
4. Tap **Use this plan**, then name the rooms and press **Check**.

Walls become rooms, and the gaps in them become doors and windows. Named furniture blocks in a DXF become furniture.

**Not read well?** Choose **Trace over it instead**. The drawing then sits under the plan as a guide: set its size by tapping the two ends of a length you know, then draw the rooms over it with **Rooms → Line**.

## Furniture from a photo of a room

1. Pick the room on the plan.
2. Open **Import** and choose **From a photo**.
3. Take or pick a photo of the room, and say which wall you were facing.
4. Untick anything you don't want, then tap **Add**.

It finds the furniture, the ceiling lights, curtains, windows, the AC and the TV, with their colours and sizes. Lights, curtains, the AC and the TV are linked to the devices in the matching Home Assistant area.

- **This device (free, private):** a small AI reads the photo on the screen you're using, and the photo never leaves it. Home Assistant fetches its reading model (about 150 MB) once and keeps it for every screen.
- If you've set up an AI Task in Home Assistant (such as Google Gemini or OpenAI), you can pick it instead for finer detail.

[← Back to the README](../../README.md)
