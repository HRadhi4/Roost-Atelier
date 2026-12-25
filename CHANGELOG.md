# Changelog

Every version of Roost Atelier, newest first. Update from HACS, then restart Home Assistant.

## 0.30.1 — 2026-12-25

**Made for a phone**
- **The home fills a tall screen:** it is turned and seen from the side that fits best, above the dock.
- **All rooms and scenes in sight,** in rows instead of off the side.
- **One panel at a time.** What you press opens at the bottom, in place of the list, and closes again with one tap.
- **Every button is big enough for a finger,** and the buttons of things close together step aside.
- **The page scrolls** when a finger moves up or down over the home; sideways turns the home, two fingers zoom. In the card's editor you can give every movement to the home instead.
- A phone held sideways gets the dock at the side.

**Roost Aerie looks like the rest of your Roost Cards**
- The same colours, corners, type and glow: purple room tiles, coloured scene buttons with their picture, device tiles, brightness bar and pop-ups.
- The ring is now a dial with marks round it, with minus, plus and an on/off button.
- The colour tiles, dots and words for scenes are still there to choose.

**The Atelier on a phone**
- With a panel open, only the plan stays above it, so there is room to work. In settings and Try it you see the 3D home.
- Pieces show their names. Tap one to add it, or hold it and drag it to its place; a swipe scrolls the list.
- The first-time guide and the tool bar fit the screen.

**Fixed**
- The lawn was almost black until its real picture had loaded.
- The entity lists in the Atelier showed their text cut at the top.

## 0.30.0 — 2026-12-25

**Roost Aerie, a new dashboard card**
- **Your living 3D home as one card.** Tap a room to fly into it, press the real things in it, tap beside the home to fly back out. Add it from the card picker.
- **The dock:** one bar with Rooms, Scenes, Sun, Walk and More. Rooms show how brightly each one is lit and switch from there.
- **The ring:** press a lamp, a curtain, a fan, the AC or a speaker and a ring opens round it. Turn it to set it. A lock opens only when you hold its ring.
- **Drag the sun** from dawn to night; the shadows sweep round and the sky changes with it.
- **Make it yours in the card's editor:** where the dock sits, what is on it, glass or solid, dark, light or like the sky, colour, size, corners, how scenes look, and what a press does. Every card can be different.

**Light scenes**
- Twelve ready-made scenes for one room or the whole home. They look at what each lamp is and where it stands. Keep your own as well.

**A nicer home to look at**
- **A garden to choose:** green garden, desert courtyard, stone patio or Nordic meadow, with a path, plants, hedge, fence or wall, trees, a drive for the car, and small lights after sunset. Each part can be left out, and **Simple lawn** is the garden as it was.
- **The back walls stand tall**, with their pictures, windows and air conditioners, and change over as you turn the home.
- **The rest of the home steps into the shade** while you look at one room.
- **New finishes for the picture:** Natural, Warm, Cinema, Crisp, Soft and Vivid, with warmth, contrast and colour to fine-tune.
- Softer dusk, a real blue hour, sunbeams through the windows, rain and snow from your weather, and air you can see from the AC (cool or warm, and which way it blows).
- **Pixel art drawn from scratch:** its own colours, planks, cladding, outlines and shadows, lamp light in steps, and the home on a floating island under a moving sky.

**Small things**
- What you point at gets an outline and its name. The mouse wheel over a lamp dims it.
- Fuller controls: whites and colours, volume, fan speed, air direction, camera picture, battery, lock and cleaning progress, and a plain word when a device is not reachable.
- New lights: wall lantern, spike light and string lights.
- The home can turn slowly when left alone, and presses can have a soft sound. Both are off until you ask for them.
- Bigger buttons and words on wide screens such as wall tablets.

**Fixed**
- "Changed on another screen" no longer shows when it was your own save whose answer got lost.
- Walking from a bright room into a darker one by day no longer jumps in brightness.
- Changing the time of day glides instead of jumping.

## 0.29.1 — 2026-12-23

**Privacy**
- When Home Assistant's own AI reads a room photo, the copy made for it in your media folder is removed right after. Copies left by earlier versions are tidied away within a day.

## 0.29.0 — 2026-12-23

**Flat pictures that look 3D**
- **Drawn** and **Pixel art**: your home, or one room, as an illustration or like an old video game, seen from a corner. Lamps light up in them.
- **Pictures for the dashboard in any of these looks**, made in one go: press **Look**, then **Make pictures for my dashboard**. A whole home is about 2 MB, so a small server has nothing to do but keep them.

**Clear buttons**
- **Section is now two buttons:** **Rooms** (what to see) and **Look** (how it looks, picked from small pictures).
- **While you see one room**, its name stays on top with the next room, a turn, and the way back to the whole home. Each room turns to the corner it is seen best from.
- **The left bar has six buttons instead of fourteen:** Doors holds doors, windows, sliders, arches and openings, each with a short explanation. Stairs, Check, Import, Measure and Note are under More.
- **On a phone and beside the plan**, the buttons under the 3D view show their names.
- One press is enough to go from one open menu to another.

**Tidier in 3D**
- Pictures, mirrors and wall shelves no longer float where a wall is cut low, and hidden ceiling strips no longer draw lines in the air.
- Trees have real leaves and branches on phones too, instead of cones.
- A lamp no longer leaves a white blot on the floor of a room model.

**Moving around**
- **The picture stays the same while you move.** Colours, light and sharpness no longer change when you start or stop. A slow screen picks a sharpness it can keep up with and stays there.
- **Walk past furniture.** In Walk, furniture no longer stops you; only walls do, and something tall steps aside while you are inside it.
- **You always stay inside the home**, on its balconies and on its terraces.
- **Doors open for you** as you come near, and you can open or close any door yourself with a tap. A door that Home Assistant can move still follows Home Assistant.

**More like a photo, at no extra work for the server**
- **Thin things are drawn whole:** the gaps round cabinet doors, handles, legs and slats no longer break into dots or crawl when you move.
- **A photographer's finish:** brighter rooms with deep corners, white walls that keep their shading, a natural green in the garden, and no bands on plain walls. Photo mode has the same finish.

The light of your home is worked out once more after this update, on a computer that opens it.

**What it needs**
- The README now lists the smallest server, computer and screen.

**Behind the scenes**
- The automatic checks give slower computers more time, so a release is not held back by a slow test.

## 0.28.0

**Furniture**
- **No more plain shapes.** Over 75 pieces are built again the way the real ones are: turned and tapered legs, woven baskets, clothes that hang in folds, towels over their rail, real controls on the machines, office chairs on wheels, shelves with books and plants. They keep their sizes, colours and places in your plan.
- **Nothing cuts through anything else.** The throw and the turned-back sheet follow the comforter under them, and the comforter turns the corner of the bed in one piece. Drawer handles no longer stick through an oven, the bunk bed's ladder stands outside its frame, and every piece is now checked for surfaces that share the same place (they flickered).

**Curtains**
- **Real cloth.** Curtains hang in soft folds that gather and deepen as they are drawn, from rings, eyelets, gliders or a motorised track. They always hang inside the room (some hung outside the window).
- **Every choice the Roost curtain card has**: two curtains or one to either side, pinch pleats, soft waves or ripple folds with a band (its colour, height and wavy edge), how many folds, six rod finishes, and a gypsum box, cornice, hidden light, fabric or wooden pelmet above. Also: to the floor, resting on it, or just below the window.
- Roller blinds roll up on their tube, roman blinds fold, and slatted blinds stack and follow the tilt from Home Assistant.

**Walls and windows**
- Rooms have a moulded skirting board (the floor's own tile in kitchens and bathrooms); choose None to leave it out.
- Window frames are slim and sit inside the wall, so the plastered sides of the opening show.

**Photo mode and Renders**
- **Photos no longer come out black on built-in graphics.** The pictures of all the materials together needed more memory than such a chip has; they are now sized to fit.
- **Much less grain:** strips of small lights are joined into soft ones and the sun gets its share of the light samples. In Renders, each lamp's own picture only looks at that lamp.
- The live view stays on screen until the photo is ready, and it says so when the first one needs a few minutes to prepare.
- The buttons down the side of the editor no longer get scroll bars on Windows.

## 0.27.0

**Languages**
- **French**, beside English, Arabic, Spanish, Russian and Chinese. Adding Roost Atelier in Home Assistant now speaks all six too.
- Long tool names in Spanish and Russian no longer break in the middle of a word, and the buttons under the 3D view fit when the view is narrow.

**Live map**
- A new **Live map** button colours every room by its sensors: temperature, humidity, CO₂, movement (it fades over half an hour), power use, and open doors and windows. Sensors are found by themselves through your Home Assistant areas; each room can also be given its area by hand.
- With an energy meter on the plan, **Power use** also shows the energy on its way: from the solar panels, to the car charger and to every room, faster when it is more.
- **My Home Assistant rooms**: start a new home from your areas and floors, one room for each, and drag the walls to where they are.
- A **car** that stands in the drive while it is home, drives off when it leaves, and shows its battery.

**Colours, materials and styles**
- Every piece of furniture has its parts: the comforter, sheet, pillows, headboard and legs of a bed, the cabinets, worktop, tiles and handles of a kitchen, and so on. Each takes any colour, wood, metal or marble.
- Cloths: velvet, leather, bouclé, quilted, stripes, checks, herringbone and dots, with a second colour.
- Beds: five headboards, tucked in or with a comforter, and a throw. Kitchens, wardrobes and bedside tables: framed, flat or fluted doors, with or without handles. Rugs: fringed, straight or round.
- Windows: side-hung, sliding or fixed, up to six panes, glazing bars, clear, tinted or frosted glass, and an arched top. Doors: panelled, flat, glass, half glass or louvred, with a choice of handle.
- Curtains in any colour and cloth, sheers, both together, and roller, roman and slatted blinds.
- Any colour for walls, frames and doors.

**Moving about**
- Walking feels like walking: you gather speed, slow down, slide along walls and round furniture. Tap a spot and you walk there, through the doors.
- Doors open for you with their handle pressed first, and click shut behind you.
- Everything that works moves with weight: the garage door, blinds, fans, the AC flap, the washing machine's drum. Mist, smoke and air come and go softly, and what you press gives a little.

**Closer to a photo**
- Small lived-in things on tables and shelves (can be switched off), real stone, tile and rug surfaces, more scanned furniture, and finer light round the furniture.

- **Light and colour**: daylight now looks like daylight (colours were converted twice, which made day rooms nearly black and night rooms pale). No more light leaking along ceilings, windows show the sky and garden, and very bright places keep their detail
- **Reflections** that line up with the room: windows in the floor, the room in mirrors, the TV and steel
- **Hidden light**: a cove all round the room, under cabinets and kitchen units, behind the TV or a mirror, under the bed or a shelf, above curtains, along the skirting, in a handrail
- **28 more devices as real objects**: thermostat, radiator, air purifier, humidifier, water heater, motion, window and door sensors, smoke alarm, leak sensor, camera, doorbell, alarm keypad, siren, socket, scene button, energy meter, solar panels, home battery, car charger, garage door, water valve, sprinkler, water tank, plant sensor, robot mower, projector, washer, and a wall display for any reading
- **Movement**: doors, windows and curtains move with weight; curtains, grass and trees move in a gentle breeze (can be switched off); the robot vacuum drives round the furniture
- **Furniture and garden**: new kitchen, island, fridge, washer, shower, wardrobe, air conditioner, bed and curtains; brushed steel, stone and tiles; grass, shrubs and flowers
- **A better air conditioner.** A rounded body with a smooth front panel, the slotted air intake on top, a dark outlet along the bottom, a flap that swings open when it runs, and a small display that lights up.
- **A better robot vacuum,** with its bumper, laser turret and light.
- **Room pictures know more about the room.** Each picture now carries the shape of every device (a TV's screen, the front of an AC, a fan's circle) and a map of the free floor. The Roost Atelier Rooms cards use it for motion that fits each device, and to show the robot vacuum driving round the furniture. Press **Make room pictures** again to get it.

## 0.26.0 — 2026-12-07
- **Fixed: the realistic render crawled on a strong graphics card.** Whenever the page was busy for a moment, the render cut its picture into ever smaller pieces and never made them bigger again, so a Best render could not finish. A strong card now works on big pieces, and the size goes back up when things are quick.
- **Honest render times.** The time shown before a render starts is realistic now, and after the first render it is this computer's own speed. The window says plainly that a whole home at Best can take hours.
- **Quick, Good and Best trace fewer samples** (Best 256 instead of 512). The picture is smoothed afterwards, so it looks the same and takes about half the time.
- **Two walls only.** A new switch in **Section**. Room views and the room pictures for your dashboard lose the walls nearest to you, with their doors, windows and curtains, so only the two walls behind the room stand and nothing hides the furniture. Press **Make room pictures** again to make the pictures this way. The room becomes a clean half box on a dark base, like a model on its stand: the cut ends exactly at the room's own walls, and the doors, windows and curtains on the two walls are shown whole.
- **Cleaner room views.** In a room cut out by Section, the walls that stand whole now keep the piece above each door and window, so a wall reads as one wall with openings in it, and the doors, windows and curtains on those walls are no longer cut at waist height. Furniture and devices from the rooms next door no longer reach into the picture.
- **Fixed: arches and plain openings on the plan.** Their small curved mark was drawn wrongly and could be missing.
- **A neater bed.** A padded headboard, plump pillows standing against it with the sleeping pillows in front, the sheet showing at the head, and a thick comforter that hangs over both sides and the foot with its top turned back.

## 0.25.0 — 2026-12-07
- **Section: one tap per room.** The Section panel now has a button for every room. Tap one and the box is cut round that room by itself, shown like a little model: seen from a corner, back walls tall, front walls cut low, on a plain backdrop. Lamps that are on glow warm and the daylight steps back.
- **Room pictures for your dashboard.** A new **Make room pictures** button in Section makes a picture of every room as that little model, by day and in the evening, plus one glow picture for each lamp. The new **Roost Atelier Rooms** card in [Roost Cards](https://github.com/HRadhi4/Roost-card) shows them: the real lamps glow when they are on, the AC blows, the fan turns, and you tap anything to switch it.
- **Soft renders, ready in seconds.** In **Renders → New render**, choose **Soft** for the clean look of the 3D view by day, at golden hour and at night. It needs no strong graphics card. **Realistic** is still there for traced light.
- **Open doors and windows in Walk.** In Try it or on the dashboard, walk into a room and tap a door, a window or a sliding door to open or close it.
- **Furniture with more detail.** Beds are made up with a sheet, pillows, cushions and a quilted comforter. The toilet has a real shape. Doors have panels, the wardrobe has shaker fronts, the chest of drawers has knobs, the basin has a tap, the bath has a mixer, pictures have frames and rugs have a thick edge.
- **Six new pieces:** a fireplace, a radiator, a wall socket, a light switch, a Roman blind and a ceiling fan with a light.
- **Line drawing.** Also in Section: the cut-out part drawn as white lines on black, with the lit lamps glowing. It is off unless you pick it.
- **Renders no longer knock out a laptop's graphics.** Realistic renders now work in small steps the graphics chip can keep up with, prepare the home once per view and pause the live 3D while they run. The window shows an honest time estimate.
- **The page no longer stalls at the end of working out the light.** The finishing steps moved to the background.
- **Comes back by itself after "Offline".** When the browser takes the 3D away for a moment, the Atelier tries again a few times instead of staying on Offline.
- **An empty home shows its lawn,** not a dark slab.
- **Furniture faces the room.** Drop or drag a piece near a wall and it turns its back to the wall and sits against it by itself.
- **Furniture stands in front of curtains.** A sofa or bed no longer pushes through a curtain; it stops just in front of it.
- **A TV device always has a TV.** Adding a TV device also puts a TV on the nearest TV unit, or on the wall, and links the two.
- **A relaxed comforter.** Beds have a loose comforter that hangs over the sides and the foot with soft folds, and a sheet folded back at the top.
- **Plump pillows and cushions,** never flat.
- **Three new materials:** dark oak planks for the floor, soft olive paint and honey pine wood.

## 0.24.0 — 2026-12-05
- **Real sofas, beds and more.** Sofas, corner sofas, double and single beds, wardrobes, chests of drawers, bar stools, office chairs and desks are now real products scanned by Amazon (Amazon Berkeley Objects, CC BY 4.0). A wide wardrobe is made of several real units side by side. New beds, bar stools and office chairs start at the real pieces' size.
- **Real furniture.** Armchairs, lounge chairs, dining chairs, poufs, coffee tables, side tables, dining tables, sideboards, TV units, cube shelves and the outdoor table set are now real scanned pieces (Poly Haven, CC0) with their own leather, wood, marble and metal. Each one is made to the exact size you set: only its middle is stretched, so legs, arms and frames keep their real thickness. Turn *Real piece* off in a piece's settings to go back to the simple one in your own fabric and wood.
- **Soft, filled cushions.** Sofas, corner sofas, beds, the majlis, day beds, chaise longues and outdoor sofas are rebuilt with full, rounded cushions that dome in the middle. Sofas get two scatter cushions in a matching shade; beds get an upholstered headboard with soft channels, a duvet falling over the mattress, a folded-back sheet, sleeping pillows and upright cushions.
- **One run of wood grain across a front.** Doors, drawers and panels side by side carry one continuous run of grain, like a real veneered wardrobe, instead of each repeating the same patch.
- **Chairs at their real size.** New armchairs, lounge chairs and dining chairs start at the size of the real pieces (a little deeper and taller than before).
- **Real trees and plants.** The garden's trees and the pot plants in your rooms are now real scanned models (olive trees, a young broadleaf tree, a money tree, a calathea and other pot plants), with real bark, real leaves and soft leaf shadows. They take the stored light of the room like everything else, so a plant by a lamp at night glows the same way. On *Low* quality the simple shapes are kept.
- **Section: see one part of the home.** A new **Section** button next to Photo. *Cut a box* switches to the view from above; drag over the rooms you want to see and everything outside the box is cut away, then the 3D view comes in close on that part. *Show the whole home* brings it all back.
- **Plan drawing.** Also under Section: the home seen from above like an architect's floor plan, with walls cut and filled dark, white floors, furniture outlines and door swings drawn on the floor.
- **Saved views.** Name and save the view you are looking at (camera, section and plan drawing) from Section. Saved views are listed in the home settings, open from Section on the dashboard, and the Roost 3D Home card can start on one (*Start on a saved view*).
- **Openings in walls.** A new **Opening** tool takes away part of a wall, floor to ceiling, for open-plan rooms. An arch can be switched to *Up to the ceiling* too.
- **Devices that are part of a piece of furniture.** In a device's settings, *Part of a piece of furniture* joins it to the TV, lamp or other piece it belongs to. The piece then lights up with it (a TV's own screen turns on, a floor lamp's own shade glows), tapping the piece switches it, and the dotted outline on the dashboard pictures goes round the piece instead of the small device. Each of these can be turned off, and the outline can stay round the device. Dropping a TV or a light straight onto a TV or a lamp joins them by itself, and a joined device moves with its piece.
- **More natural light.** By day the picture is no longer washed out: walls and floors keep their shading and colour, and the evening and night levels are set apart from the daytime one.
- **A new, detailed light.** Floors, ceilings and both faces of every wall now keep their light as a fine picture (a value every 10 cm, blended smoothly for every pixel) instead of only at points about 30 cm apart. Corners darken softly, light falls off across walls and ceilings, furniture throws soft shadows on the floor, and lamps leave real pools. The stored light is now mixed on the graphics chip, which also makes everything else quicker to draw. Each home lights itself again once after updating (it takes about twice as long as before).
- **Real materials everywhere.** Furniture wood is now scanned real wood (oak, walnut, birch and dark wood veneers), every painted or lacquered surface has a faint real relief and uneven shine, fabrics carry a real weave, and floors use real colour, relief (normal), shine and depth maps. Textures are laid out in real metres on every piece, so grain and weave are the right size on a stool and on a wardrobe.
- **Real depth without extra triangles.** Floors, decking and paving use relief (parallax) mapping from real depth maps: tile joints and board seams really sink in and catch the light at a glancing angle, with no extra geometry.
- **Cleaner soft shadows.** The fine light grid takes more light samples and a light clean-up pass, so lamp and window shadows are soft without grain. Big pot plants no longer throw solid blob shadows or tint the ceiling green.
- **Furniture no longer sinks into walls.** Walls are built half their thickness into each room; a piece placed against a wall is now drawn touching the wall's face instead of sunk into it.
- **No sunlight leaking in under the ceiling.** Ceilings now block the low evening sun, which used to slip in over the tops of the walls and light a strip near the ceiling.
- **A camera-like exposure.** The picture is exposed like a photographer would: real contrast by day, lamp-lit warmth at night.
- **Real sunlight.** The sun is now drawn live in every view, not only when walking through: it comes in through the windows with sharp patches on the floor and crisp shadows of the window frames and furniture, and trees and the house throw real shadows on the lawn. Window glass no longer blocks it. (On Low quality the stored sun is kept.)
- **Renders, made once and shown anywhere.** The Renders button (in place of Photo) opens the renders window. *New render* makes realistic pictures of the whole home and chosen rooms, or a walk-through from room to room, traced like V-Ray on a computer's graphics card. A window shows the picture filling in, a progress bar, the time so far and the time left, and asks you to keep the screen open and not use Home Assistant on that computer until it finishes. Each render is kept as light layers (sky, high sun, low sun, and the lamps of each room), so the same render is shown by day, at sunset, at night or following the real sun (*Live*), with the lamps as they are in Home Assistant, all on or all off, on any screen, without tracing again. A walk-through plays back smoothly. Renders are kept in Home Assistant and can be deleted from the window. The 3D view no longer traces light by itself while it is still (it was slow and didn't look good).
- **No more glowing floors at night.** Shiny floors used to reflect a lamp's bright bulb (or the daylight from earlier) and turn white; their reflections now leave the bulbs out and are taken again whenever the time of day changes.
- **A greener garden.** The scanned lawn is tinted to a watered garden green, and the shade under each tree fades softly at its edge.
- **Real fabric.** Sofas, beds, cushions and rugs carry the weave of real linen.
- **Closer section views.** After cutting a box, the camera comes in as close as the box allows, from a slightly lower angle.
- **Smoother camera moves on slow screens.** Zooms and view changes keep to the clock, so they finish on time even when the screen draws few frames.
- **The 3D buttons fit any card.** Button names show only when the card is wide enough, so they never run past the edge of a narrow card.

## 0.23.0 — 2026-12-05
- **Room names are always readable.** On the plan, each room's name and size sit on a small card, placed where no device covers it, and wall lengths that would sit under a name or a device are left out until you zoom in. Small rooms get a smaller card with their name only, instead of a name broken in the middle.
- **Every tool shows its name** under its icon, so the tools can be found on a phone or tablet too (there is no pointer to rest on them).
- **Fits on a phone.** The levels and the plan / 3D choice are one button each, and Try it shows its icon only, so Help and Settings are always on screen. The plan sits above its own buttons, pinch replaces the zoom buttons, and the tip at the top explains two-finger moves and goes away after a few seconds.
- **The first-time guide stands next to the button it talks about,** and no longer covers the 3D, Top, Walk and Photo buttons.
- **A calmer 3D view.** When several devices sit close together (a whole room seen from far away), they become one button showing how many; tap it to zoom in and they spread out.
- **Easier to see while you design.** With the time of day on *Now*, the 3D view in the Atelier shows the home by day while you design. Try it, the dashboard and the pictures still follow the real time (or the time you choose). Nights are a little less dark, so the garden and the outside of the home can still be seen.
- **Simpler settings.** *Make dashboard pictures* is at the top of the home settings, followed by the name, walls, time of day and your Home Assistant devices. Height, north, brightness, lamp glow, sun and sky, quality, level, language, the view outside, your materials and the room photos are under **More settings**.
- **New tutorials** with pictures, and a shorter README with a quick start.

## 0.22.0 — 2026-11-27
- **Editing feels instant.** Moving, adding, removing or recolouring furniture and devices now changes only those pieces instead of rebuilding the whole home (about 10 times quicker per change), and dragging updates the 3D view more often.
- **The 3D view draws faster.** Inside each piece of furniture, the parts made of the same material are joined, so the graphics chip draws about a quarter as many shapes. This helps most on laptops without a separate graphics card.
- **Opens faster on every screen.** The saved light of a home is now stored about 3 times smaller (a small flat went from 5.7 MB to 2 MB) and squeezed before it is uploaded, so phones and tablets get it much sooner, especially through a remote link. Lights worked out before still open. The Atelier page also starts loading its editor while Home Assistant is still starting.
- **The photo reader is kept by Home Assistant.** The reading model for "Read a photo" is fetched once by Home Assistant and kept there for every screen in the home (it used to be downloaded by each browser). On a computer whose graphics chip can run it, it now runs there, which is quicker.
- **Find a piece by name.** The furniture library has a search box: type "bed", "lamp" or "سرير" to see every match across all groups.
- **Recently used.** The pieces and devices you placed lately are at the top of the library, so placing ten of the same spotlight takes ten drags.
- **Move with the arrow keys.** Arrow keys move what is selected by 5 cm, or 1 cm with Shift. A run of taps is one undo step.
- **25 new pieces and a Fitness group:** sofa bed, recliner, nesting tables, floor cushion, prayer mat, pet bed, table lamp, wall lamp, dining bench, high chair, open kitchen shelves, water dispenser, coffee machine, filing cabinet, corner desk, computer screen, storage bench, wall hooks, ironing board, mirror cabinet, treadmill, exercise bike, weight bench, garden swing and outdoor table set, each with its own icon and in all five languages.
- **A short guide the first time.** Six steps from an empty plan to the dashboard pictures, each pointing at its button. Open it again any time with the new ? button.
- **Better on phones.** The guide sits above the tools, the home's name no longer squeezes into the top bar on small phones, and the Homes button no longer sits on top of Undo.
- **Text is never cut off.** The hint at the top of the plan, device names in their pop-ups and picture names now wrap instead of ending in "…". A test keeps it that way.
- **Sizes read correctly in Arabic.** Lengths on the plan and in the side panel show as "3.50 m" instead of "m 3.50".

## 0.21.2 — 2026-11-26
- **The Atelier page and the dashboard card load again.** 0.21.1 was released without five of its built files, so both failed to open after installing it. Every file is now included.
- **A release can no longer miss files.** The tests now follow every file the panel loads and stop if one is missing or not committed, and the release checks that what is published matches a fresh build.

## 0.21.1 — 2026-11-23
- **Furniture from a photo is safer and never slows Home Assistant.** The photo check and copy now run off Home Assistant's main loop, and only photos the Atelier uploaded itself can be used.
- **Install steps** now lead with searching for Roost Atelier in HACS.

## 0.21.0 — 2026-11-21
- **See-through pictures from above.** The whole-floor dashboard picture is now taken with the walls cut low, like the Atelier's own 3D, so you can see into every room.
- **Fixed: black dashboard pictures on laptops.** On a laptop's built-in graphics chip, tracing a photo in big pieces stalled the chip, which the computer then reset (every picture went black, and the browser could block 3D for the page). Photos are now traced in small pieces, at half size with fewer light bounces on such chips, then cleaned up and enlarged smoothly, so they take minutes instead of stalling. If a chip still stalls, the next try uses smaller pieces, and after a second stall plain 3D pictures are made for a week instead of asking for 3D again.
- **Each room close up from above.** Make dashboard pictures now also makes a close-up of each room from the same angle. Roost Cards 1.28 zooms in to it when you tap a room (choose this in the Home Tour card's settings).

## 0.20.0 — 2026-11-21
- **Draw rooms with lines.** In Rooms, pick Line and tap the plan corner by corner to draw walls. Every space the line closes becomes an area you can name: a line across a room cuts it in two, a line from a wall out and back closes a new area, and a line back to its start is an area of its own. It snaps to walls, corners and straight angles (hold Alt for any angle). Rectangle still works as before.
- **Trace over a drawing.** When a CAD drawing, PDF or picture is not read well, put it under the plan as a guide (Import → Trace over a drawing, or Trace over it instead after reading a plan). Set its size by tapping the two ends of a length you know and typing the real length, move it into place, set how see-through it is, draw the walls over it with Line, then remove it.
- **Pictures outside the windows.** In the home settings, under Outside the windows, choose Pictures and add a photo of the view for each side of the home (top, right, bottom and left of the plan). It is seen through the windows on that side, in 3D and in the dashboard pictures, instead of the 3D trees.
- **More realistic dashboard pictures.** On computers without the AI clean-up, the grain of the traced light is now smoothed away while edges, corners and textures stay sharp. Lamps light from a small glowing area instead of a single point, so their shadows are soft. Plain 3D pictures are drawn twice as big and shrunk, so their edges are smooth.
- **Real sky only in the pictures.** The real sky is no longer shown in the editor. It still lights the rooms in photos and dashboard pictures, and shows past the garden and through the windows there. Turn it on or off in the home settings as before.
- **Device buttons in the 3D view work on every press.** A press that starts on a button always switches the device, once, even if the view moves under your finger.
- **Device outlines in the Home Tour sit right on each device.** Every dashboard picture now carries where each device really is, so Roost Cards can outline it exactly. Make the dashboard pictures again to get them.

## 0.19.3 — 2026-11-21
- The plan's buttons (sizes, print, zoom) and the Ceiling button show their icons in place again, instead of piled on top of each other.

## 0.19.2 — 2026-11-21
- **Dashboard pictures on any computer.** When the graphics chip stops tracing, or the picture comes out black, the photo and the 360° view are drawn the plain 3D way with the home's stored light, on the 3D view's own drawing surface (no new one is asked for, which a struggling chip may refuse). Tracing that stops moving is noticed in seconds instead of waiting forever.

## 0.19.1 — 2026-11-21
- **Dashboard pictures are never black.** On computers whose graphics chip gives up on the realistic tracing (some Intel laptops), each picture is drawn the normal 3D way instead, with the home's stored light. A computer where the AI clean-up failed once skips it from then on.

## 0.19.0 — 2026-11-20
- **Tape measure**: measure between any two points on the plan (it snaps to walls and corners; Shift for a straight line) and keep it on the plan as a dimension line.
- **Ceiling height per room**: a lower ceiling for any room; walls, lights and ceiling pieces follow it.
- **Columns and beams**: square and round columns floor to ceiling, beams under the ceiling.
- **Notes**: write notes anywhere on the plan; they print with it.
- **Lock in place**: rooms, doors, windows, furniture, devices and notes can be locked so they can't be moved by accident.
- **Feature walls**: one wall of a room in its own paint, wallpaper, stone, marble, wood slats or classic panels.
- **Gypsum ceilings**: a lowered border round the room, with or without a hidden light, and a cornice.
- **Skirting and frames**: skirting in white, black, wood or the floor's finish; door and window frames and doors in the colour you choose.
- **Your own materials**: upload a photo of a tile, wood, stone or fabric and use it on floors, feature walls and furniture.
- **Fitted joinery**: a built-in wardrobe (up to the ceiling) and a TV wall, and *Fit to the wall* for wardrobes, kitchen runs, TV units and shelves.
- **Finishes per piece**: wood and metal for each piece of furniture, besides its fabric.

## 0.18.3 — 2026-11-20
- **Copy, cut and paste**: pick devices or furniture, then Ctrl+C (copy), Ctrl+X (cut) and Ctrl+V (paste). They are pasted where the mouse is, also on another level.

## 0.18.2 — 2026-11-20
- **Now free and open source (MIT licence)** for everyone, also for commercial use, so it can be listed in the Home Assistant Marketplace.

## 0.18.1 — 2026-11-20
- Arabic (and the other languages) now show in your device's own clear font, the same as Roost Cards.

## 0.18.0 — 2026-11-20
- **Languages**: Arabic, Spanish, Russian and Simplified Chinese, besides English. Pick one in the home settings (Language); Auto follows Home Assistant. Arabic turns the whole page right-to-left.
- **Real sky**: a real sky photo all round the house (noon, afternoon, sunset or night, to match the time of day), downloaded once by Home Assistant. On by default; turn it off in the home settings.
- **An icon for everything**: every piece of furniture, light, device and stairs has its own drawn icon; the name shows when you rest the mouse on it. Sockets are drawn to the UK standard.
- **35 more pieces of furniture** (from the IKEA range): sideboard, display cabinet, cube shelf, bunk bed, cot, dressing table, dishwasher, microwave, tumble dryer, sun lounger, parasol, barbecue and more, with new Hall and Laundry groups.

## 0.17.0 — 2026-11-20
- **Dashboard pictures are no longer black.** On some graphics chips the AI clean-up lost its connection; it now reconnects, and if it still can't, the picture is kept as traced. A black picture is never saved.
- **Time of day**: Now, morning, noon, golden hour or night, in the home settings.
- **A garden round the house**: lawn, a paved terrace, olive trees and cypresses, lit by their own sun so they look right at any hour.
- **Real scanned textures** for oak, walnut, herringbone, porcelain, marble, deck, grass and terrace paving (Poly Haven, free to use), downloaded once by Home Assistant and kept there; walls get a real plaster grain.
- **Softer night**: dark corners and the outside stay readable; no light bleeding into the next room or onto the plinth; softer spotlight edges; window sills no longer flicker into jagged black shadows.
- **Selecting**: Ctrl+A picks every device (Ctrl+Shift+A everything); drag on an empty spot to pick with a box (right-drag or Space + drag moves the plan); *All like this*, *All in this room* and *Everything else*.
- **Groups**: pick several devices and *Group these devices*; in Try it, switching one switches them all.
- **Editing never switches devices**; tapping one picks it. Switching is for Try it.
- Every device can be pressed, also when several sit close together.
- Stair openings are really cut through the floor above, with a solid floor edge, and the flight stays inside the room.
- Buttons always hold their text, and every text box has the Atelier's look.

## 0.16.0 — 2026-11-20
- **Stairs that join two levels.** Pick *Stairs*, choose a style, tap where they start, then tap where they arrive on the level above. The stairs are built between the two, the floor above gets an opening with a railing, and the ceiling below opens too. Six styles: wooden, wrought iron with scrolls, glass, round (spiral), rounded first steps, and palace stairs with a red runner and a curled handrail. A selected staircase can change style or where it arrives.
- **Try it.** A new button in the top bar: tap lights, TVs, ACs, fans, curtains and doors to switch them, without opening anything for editing.
- **Devices switch even without a working entity**, just on the screen, so a home can be tried out before it is linked.
- **The real Roost Home Tour card as the preview**, opening by itself once the dashboard pictures are made (when Roost Cards is installed).
- **Smarter placing of Home Assistant devices**: one TV per room, on the TV drawn on the plan, and one AC for about every 25 m², never on a wall with a window or the TV.
- **No more black photos**: when the AI clean-up returns an empty picture on some graphics chips, the photo is kept as it was traced.
- Dragging the Top view moves the plan; panning the 2D plan is smoother; the ruler button stays clear when on.

## 0.15.0 — 2026-11-20
- **Your devices place themselves.** After you draw the floor plan, the lights, ACs, curtains, fans, TVs, locks and other devices from Home Assistant are put in the matching rooms by their Home Assistant area: lights spread evenly, the AC on a wall without a window, curtains on the windows, the TV facing the sofa, the fan in the middle. Rooms whose names don't match can be matched by hand, and *Place them now* in the home settings runs it again.
- **Several room photos at once.** The photo import takes many pictures in one go and adds the furniture, windows, doors, fans and ACs it sees, leaving out what is already there.
- **Many more light fittings**, grouped like a lighting shop: surface, deep and square downlights, anti-glare spots, aluminium profiles, linear and neon lights, glass and filament pendants, linear pendants, wall lights (up/down, up, down and reading arm), table and desk lamps, wall washers, step lights, garden bollards, ground uplights and floodlights, with style, finish and height choices.
- **Smoother editing.** Dashboard pictures are made only when you press *Make dashboard pictures*, no longer by themselves in the background.
- A picked room no longer shows its wall sizes twice.
- Safer saving: every id in a home is cleaned when it is saved and loaded, and pictures are sent with a safe content type.

## 0.14.0 — 2026-11-20
- **The pictures card moved to Roost Cards.** The Atelier now only designs the home and makes its pictures; the new **Roost Home Tour** card in Roost Cards shows them. Add it from the card picker after updating Roost Cards.
- A new, light message gives dashboard cards just what they need to show the pictures (rooms, doors and devices, and which pictures are made).
- The Atelier no longer adds its own card to the card picker. Dashboards that already use its live 3D card keep working.

## 0.13.0 — 2026-11-20
- **The dashboard card is now made of pictures, not a 3D program.** Design the home in the Atelier, press *Make dashboard pictures* in the home settings, and the card shows the finished photo of the whole floor and a 360° picture of every room. Tap a room to step in, drag to look around, follow the arrows on the doors to the next room, or use the room buttons along the bottom. Every device is a button on the picture with its controls, and lights that are on glow in their own colour and brightness.
- **Much lighter.** The picture card loads about 77 KB and no 3D engine, so it opens fast on phones and wall tablets. New cards use it by default; the live 3D, top and walk views are still there as choices.
- **Preview** in the home settings shows the card as it will look on the dashboard.
- Every photo now carries the camera it was taken with, so device buttons land exactly on the device.

## 0.12.0 — 2026-11-19
- **360° views of every room.** In the home settings, *Make 360° views* goes through each room and makes a realistic all-round picture from the middle of the room, with the real light. It runs on this computer in the background (a few minutes per room) and keeps them in Home Assistant.
- **A room card in 360°.** Set the card's view to *One room in 360°* and pick the room: drag to look around, pinch or scroll to zoom, and every light, AC, curtain and TV of that room sits where it really is. Tap one for its controls.

## 0.11.0 — 2026-11-19
- **Tap a device to control it.** On the dashboard card, tapping a light, AC, curtain, TV, fan or lock opens a small pop-up next to it with what that device needs: on and off, brightness and warmth for lights, temperature and modes for the AC, open, stop, close and how open for curtains, volume, play and source for the TV, speed for fans. *More* opens the full details.
- **Walking in a room shows a side panel** with the device you tapped and everything else in that room, each with its own controls.
- The card's settings have a new choice, *Tapping a device*: show its controls (the new default) or simply turn it on or off as before.

## 0.10.0 — 2026-11-19
- **Reading a room photo works with no setup.** A small AI now runs on your own phone or computer: it finds sofas, beds, tables, chairs, kitchen units, the fridge, bathroom fittings, ceiling lights, curtains, windows, the AC and the TV, counts them and sees where they are. The photo never leaves the device. The first time, it downloads its reading model (about 150 MB) once; after that it starts straight away.
- If an AI provider is connected in Home Assistant (for example Google Gemini) you can pick it instead, for finer detail such as light types and sizes.

## 0.9.0 — 2026-11-19
- **A photo of a room fills the room.** Furniture, ceiling lights, curtains, windows, doors, the air conditioner and the TV are found in the photo, counted and put where they are: tell it which wall you were facing and check the list before adding. Curtains get a window behind them, and lights, the AC, curtains and the TV are linked to the devices in the Home Assistant area with the room's name. Needs an AI provider in Home Assistant (for example Google Gemini).
- **New ceiling lights:** twin recessed spots, square and round LED panels, magnetic slot lights with lit bars, woven basket pendants and candle chandeliers.
- **New furniture:** wall cabinets, tall cabinets, an oven tower, hob with oven, sink cabinet, cooker hood, wall basin, LED mirror, towel rail, extractor fan, lounge chair, a TV on its feet, wall panelling, round and leaning mirrors.
- **Fix:** the plan's buttons (zoom, fit, ceiling, sizes, print) work again in split view on a phone.

## 0.8.1 — 2026-11-19
- **Edits redraw faster:** rooms that did not change keep their floor and ceiling shapes, and preparing the home for its stored light makes far fewer temporary lists.

## 0.8.0 — 2026-11-19
- **Presence radar:** add a *Presence radar* device (Athom, LD2450 and similar), pick its *target 1 x* sensor and turn it to face the room. Each person it sees walks in the right spot in 3D and shows as a dot on the plan; the plan also shows where the radar looks. *Flip left and right* fixes a sensor mounted the other way.
- **Wall lengths on the plan** (the ruler button hides them) and a **printable plan** (printer button): a clean plan on white paper with room names, areas and a scale bar.
- **Stairs** in the new *Building* furniture tab, as tall as the level.
- **Show the levels below in 3D** (Settings): the lower levels are drawn under the one you are on.
- **Several pieces at once:** Shift or Ctrl + tap, or *Select several* on a phone. Move them together, line them up, spread them evenly, copy or delete them.
- Fix: your own save is never mistaken for a change from another screen.

## 0.7.0 — 2026-11-19
- **Editing feels lighter.** Each change used to freeze the page for about half a second while the stored light was matched to the home again; that step is now about three times faster (same light, nothing to recalculate).
- **No rebuild when nothing changed:** a save from another screen that does not touch this level, or the same home loaded again, no longer rebuilds the 3D home.
- **More memory given back:** doors, windows, curtains, lamps and the TV screen made their own copies of materials on every rebuild and never freed them.
- **Automatic browser checks:** every change to the code now opens the dashboard card and the Atelier page in a real browser and checks that the home is drawn, edits are saved, a failed save is tried again, and a change from another screen asks before overwriting.

## 0.6.0 — 2026-11-19
- **Opens faster.** The worked-out light of a home (about 7 MB) was downloaded every time a dashboard or the Atelier opened; screens now keep their copy until the light changes. The Atelier's own files are kept by the browser too.
- **Sky pictures only for photos.** The 1.5 MB sky pictures were downloaded for normal viewing even though only photos use them; now they load only when a photo is made.
- **Stays smooth for hours.** Graphics memory is given back when the home is rebuilt, when a room is removed, and when you leave a dashboard (after a minute away). If the browser drops the 3D view, it rebuilds by itself instead of staying blank.
- **Less work when nothing changes.** The light mix is no longer recalculated 60 times a second while the home is still.
- **Dashboards stay calm while you edit:** they redraw once you pause, not after every save.
- **Storage stops growing:** once a day, uploads no home uses any more and the light and photos of deleted homes are removed.

## 0.5.1 — 2026-11-19
- **Your work is never lost.** If Home Assistant is restarting or the connection drops, the Atelier keeps trying to save, and keeps your changes on this device meanwhile. Closing the page with unsaved changes asks first.
- **Earlier versions:** the last 10 versions of each home are kept. Homes menu → Earlier versions brings one back (Undo takes it away again).
- **Deleted homes** can be brought back from the Homes menu.
- **Save to a file / Load from a file** in the Homes menu, to back a home up or move it to another Home Assistant.
- **Two screens:** if the same home is changed on another screen, you are told and can choose which version to keep. Nothing is overwritten silently.
- Numbered releases with notes from now on.

## 0.5.0 — 2026-11-19
- Recessed spots, track, linear, cove and focus lights; ceiling mode with line-up guides, grids and typed positions; real floor reflections.
- One switch for every light in a room; type the width and length of any room.

## 0.4.0 — 2026-11-19
- Calm, steady lighting: daylight sets the exposure, lamps add a soft capped glow, gentler sun.

## 0.3.1 — 2026-11-19
- Still pictures always sharp, lighter furniture preview, strong Intel graphics get full quality.

## 0.3.0 — 2026-11-19
- Photos of the whole floor and every room made in the background, with a progress bar.

## 0.2.0 – 0.2.9 — 2026-11-19
- Baked real-world light and local AI photos, typed sizes, walking with keys, tap the plan to walk there, smoother on laptops, fixes.

## 0.1.x — 2026-11-18
- First versions: draw rooms, import drawings, furniture, live devices on dashboards.
