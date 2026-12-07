# 6 · Renders: realistic pictures and walk-throughs

A render is light traced bounce by bounce, like V-Ray or Corona. It takes a while, so it is made once, on a computer with a graphics card. After that every screen (phone, tablet, wall panel) shows it straight away.

## Soft or Realistic

**New render** starts with two styles:

- **Soft** is the clean look of the 3D view, made by day, at golden hour and at night. It is ready in seconds and needs no strong graphics card. Start here.
- **Realistic** is traced light, the most lifelike. It takes minutes and wants a computer with a graphics card.

## Make a render

1. On a computer, open the home (the dashboard card or the Atelier) and press **Renders**.
2. Press **New render**.
3. Choose **Pictures** (the whole home from above, then each room at eye level) or **Walk-through** (a film that walks from room to room through the doors).
4. Tick the rooms to include, and pick **Quick**, **Good** or **Best**. The window shows roughly how long it will take.
5. Press **Start rendering**.

A window shows the picture filling in, a progress bar, the time so far and the time left. **Keep this screen open and don't use Home Assistant on this computer until it finishes**: the graphics card is busy. You can press **Cancel** at any time; nothing is saved then.

When it finishes, the render is saved in Home Assistant and opens by itself.

## Look at a render

Press **Renders** on any screen.

- **Live** follows the real sun: day, sunset and night as they happen.
- **Day**, **Sunset** and **Night** show that time of day.
- **Real lights** shows the lamps as they are in Home Assistant right now (a dimmed lamp gives less light). **All on** and **All off** override them.
- Pictures: the arrows go through the rooms. A walk-through: press **Play**, or drag the slider.

Nothing is traced again when you change these: each render is kept as separate layers of light (the sky, the sun high and low, and the lamps of each room), and they are mixed in a moment.

## Delete a render

Open it and press the bin. It is removed for every screen.

## Good to know

- Only someone who can change the home can make renders, and only on a computer (not a phone or tablet).
- A laptop without its own graphics card works, but takes several times longer. **Quick** is a good start.
- Renders are kept per floor of the home. A changed home keeps its old renders until you make new ones.
