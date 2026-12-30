# Roblox script packages

The Roblox tab renders "In this town…" stories: blocky characters in a 3D suburban town or one of six rooms.
A package is plain JSON, with no code. `kit.js` stages and films every shot, and `roblox.py` checks the names.

```json
{
  "kind": "roblox",
  "title": "In This Town, Every Kid Gets One Wish",
  "script": "In this town, every kid gets one wish. …",
  "voice": "Mako", "voiceStyle": "…", "musicPrompt": "Instrumental only, no vocals. …",
  "time": "day",
  "cast": { "Leo": "kid", "Mom": { "look": "woman", "shirt": "#2a9d8f" } },
  "shots": [
    { "cue": "In this town", "set": "town", "cam": "aerial" },
    { "cue": "every kid gets", "set": "street", "cam": "push", "who": ["Leo"], "acts": { "Leo": "runin" } },
    { "cue": "Leo wished", "set": "bedroom", "cam": "close", "who": ["Leo"], "talk": "Leo", "faces": { "Leo": "happy" } }
  ]
}
```

## Top-level fields

- **time:** `day` | `dusk` | `night`, one for the whole video.
- **cast:** a map of names. Each value is a look name, or `{look, shirt, pants, skin, hair ("#rrggbb"), style, outfit, face, glasses, mustache, mask, band, extra, beard, snorkel, backpack (colour `pack`), bonnet, scale, shadow (a black shadow person)}`.

## Shot fields

- **cue:** the first words of the shot, exactly as they appear in the script. The shots are found in order.
- **who:** up to 4 cast names, standing in a row in front of the camera.
- **focus:** the person the camera aims at. By default this is the `talk` person, otherwise the first person in `who`.
- **acts:** `{name: act}`. Anyone not listed stands `idle`, except the `talk` person, who uses `talk`.
- **talk:** the person whose mouth moves on the narration's words.
- **faces:** `{name: face}`. By default each act has its own face (cheer → happy, shock → shock, and so on).
- **hold:** `{name: hand prop}`, shown in the right hand.
- **props:** scene props, placed around the stage.
- **sign:** the text on the `sign` prop.
- **from:** `left` or `right`. This is the side for `walkin`, `walkout`, `run` and `chase`.
- **spot:** a number that picks a different house or street for the street, house and road sets. By default it is the shot number.
- **extras:** 0–6 townsfolk walking past in the background.
- **time:** `day`, `dusk` or `night` for this shot (default: the package's `time`). Match the line: "one night", "at midnight" → night; "the next morning" → day.
- **weather:** `rain` (grey sky, falling rain), `storm` (rain with lightning flashes) or `snow`, outdoors.
- **shop / sign:** in the shop room, `shop` picks `market` (groceries, default) or `memory` (glowing jars); `sign` sets the shop sign (and the text of the `sign` prop).
- **clock:** `"11:59"`, the time on the `clock` / `streetclock` props. **note:** the handwritten text on the `notebook` prop.
- **paper:** text on the `paper` prop, `|` breaks lines; a short number ("99") is drawn big and circled. **ink:** `red` (default), `blue` (a kid's handwriting) or `old` (yellowed page).
- **board:** the classroom chalkboard text, `|` breaks lines. **stores:** two names for the middle downtown shop signs, e.g. `["BANK", "SHOP"]`.
- **plaque:** a small sign on the `machine` under its red button. **fx:** `rewind` (VHS rewind overlay, "-10s").
- **screenFace:** with the `screen` prop and no `screen` text: `girl`, `boy` or `mayor` (a LIVE face on the TV). Screen text can hold emoji.
- **leash:** a cast name; the `dog` prop walks beside that person on a leash.
- **screen:** the text on the `screen` prop (no text: a giant girl's face).
- **place:** `{name: [x, z, turn]}` overrides where a person or a scene prop stands, in stage units. x is to the right and z is toward the camera.
- **fantasy cities** (sets below): **sky** (`sea`, `space`, `robot`, `ice`, `room`, or `null`) overrides the sky; **move** (number or `[from, to]`) sinks (-) or lifts (+) the float town's house against the world; **crack** (0–1) the dome crack and leak; **eye** (`open`), **wings**, **fly**, **friend** for the dragon; **speed** of the train; **brake** pulls the cab lever; **drip** melting ice; **fade** (0–0.95) darkens the mirror lake; **ring** swings the bell; **drawer** labels the workshop drawer.
- **giant:** a cast name drawn huge behind the stage (**giantAt** `[x, y, z]`, **giantScale**, **giantFace**, **giantAct**). Some sets have a default spot (globe, globeedge, porch, sill).
- **several giants:** `giant: ["Big", "Little"]` with **giantAt** / **giantScale** / **giantAct** / **giantFace** as lists, one entry each. **pace:** 0 freezes the poses (statues), below 1 slows them, above 1 speeds them up.
- **rise:** `{name: height}` lifts a person over the shot. **under:** `{Reflection: "Me"}` puts an `upside` cast member under another one (mirror lake). **fx:** also `flip` (the world turns over) and `shake`.
- **cities 31–40:** **snap** (bed belt snaps), **sea** / **bow** / **cry** / **friend** (0–1 or `[from, to]`, the second turtle swims in) / **baby** (`true` or `rise`) for the turtle; **lamps** (`off`) and **stretch** (shadow height) for the lamp town; **green** (desert turns green), **burst** (tear pipes burst), **lever** for the desert; **world** (`beach`, `shelf`), **tilt**, **carve** (text on the cork, `|` breaks lines) for the bottle; **dim**, **sunUp**, **wake** for the polar night; **fly**, **walk**, **stand**, **clearStand**, **houseMode** (`walk`, `stand`, `sit`; the `leghouse` prop) for the walking houses; **melt** / **meltGrow**, **blown** / **blowAt**, **wind**, **knife**, **cut** for the cake town; **drain** (0 dry – 1 full), **ring**, **duck** / **duckAt** for the bathtub town. **riseCam** makes the camera follow a `rise` (works with medium, close, dutch, zoom, push, low; not wide or orbit).
- **cities 41–50:** moon: **hatch** (0–1 or `[from, to]`), **crack**, **baby** (owl chick on the roof), **knock**, **owl** (`perch`, `land`, `fly`), **eyes**, **beam** (flashlight from the tower), **lamps** (old lamps) · chess: **hands** (`down`, `lift`), **losing** (white pieces in the box), **finger** (`true`, `ouch`) · stars: **left** (stars in the sky, default 60), **fall**, **wink**, **empty**, **pull**, **shoot** (bed slingshot) · seeds: **grow**, **sprout**, **wilt**, **stairs**, **empty** (seed shop), **dry**, **water**, **bloom** · music box: **music** (speed, 0 stops), **wind** (key turns) · pop-up book: **page** (`town`, `jungle`, `pirate`, `castle`), **turn**, **flat**, **pop**, **light** (reader's flashlight) · beanstalk: **sway**, **chop**, **tilt**, **petals** · hamster ball: **roll** (speed), **ham** (`push`, `lick`, `run`, `off`), **cat**, **home** (back in the cage), **wheel** · painting: **erase** (1 sky, 2 + mountains, 3 + lake), **hi**, **sunset** · sandcastle: **bucket** (`true`/`red`, `blue`, `huge`, **bucketAt** `[x, z]`), **tide** (0–1 or `[from, to]`).
- **note / msgColor / msgSize:** big letters for the `msg` prop (ground, snow or water), `|` breaks lines.

## Names

- **sets:**
  - outdoors: street (sidewalk, house behind), house (front yard), road (middle of the street), crime (police car, tape, graffiti), town (no people; aerial cameras only)
  - outdoor places: park (fountain, benches, playground), school (brick school, clock tower, yard), downtown (row of shops: bakery, cafe, toys…), townhall (columns, dome, steps), forest (dirt path, tall pines), lake (sand, dock, boat), mansion (big house, pool, hedges), farm (edge of town: dirt road, barn, fields, TOWN LIMIT sign)
  - street, house and road houses come in four styles (classic, modern, cottage, ranch) and three fences; `spot` picks one
  - rooms: office (bookshelves, desk, evidence board), bedroom, living, classroom, bank (vault, counter), shop, kitchen (counters, stove, fridge, dining table), station (police desk, wanted posters, jail cell), basement (pipes, boiler, crates, dim), garage (roll-up door, workbench, tools, tyres)
  - fantasy cities (own skies, aerial / flyover / drone orbit the city): float, floathigh (rich island), space (house past the moon) · clocksquare, goldtower, fair · dome, domeschool, seafloor (under the sea), surface (boat deck), seasurface · globe, globeedge, globeroof (snow globe on a desk) · garden, lawn, porch, porchtop, sill (tiny town in a giant's garden) · dragon, dragonhead · train, trainpark, traingap, beach · ice, icehouse, icecastle, summer, summerhouse · mirror (dock end), lakeside, belltower · gear, charge (robot city)
  - cities 31–40: chain, chainhouse, skytop, skyunder (upside down, under the cloud), skymid (party cloud) · shell, shellbeach, shellcoast (looks out to sea), shellschool, shellplaza, babyturtle, turtlehead (underwater) · lamptown, lampshop, shadowtown · desert, desertriver, mayorhouse, tearmachine · bottle, bottlefield, bottleneck (the cork), bottleglass (looks out through the glass) · polar, polarbakery, polarhill, frozenlake, lastfarm, edge (the firefly sun) · hourtown, hourgarden, hourwall, hourtop, hourplaza · legtown, legfield, legriver, clearing · candy, chocoriver, candybakery, candletop, cakeedge, slice · harbor, seabed, shipwreck, plughole, duckride
  - cities 41–50: moontown, moonbakery, moonroof, moontop (on the moon), churchtower · chessboard, chesshome, chesscastle, chessking, chessedge (giant brothers), chessbox (taken pieces), chessfinger · startown, starporch, starhill (bed slingshot) · seedtown, seedplot, seedshop, seedtower, seedroots (underground), oldtree · musictown, musicplaza, musicedge, musicgears, musicdrum, musickey, musickeynear · popuptown, popupnight (bedroom sky, giant reader), popedge · beanleaf, beanschool, beanclimb, beanbottom (tiny village) · balltown, balledge (looks out at the cage, hamster, cat) · painttown, painthill, paintedge (the frame, old painter) · sandtown, sandwall, sandtop, sandbeach (giant girl), sandpost, sandeastview (the sea), sandsill (box on a windowsill)
  - fantasy rooms: vault (glowing clocks), cab (train engine, brake), workshop (robot parts, drawer)
- **cams:**
  - for people: wide, medium, close, zoom (crash zoom), low, high, top, orbit, dutch, behind, push (in), pull (out), crane (up and away), track, ots (over the shoulder, needs 2 people)
  - for the `town` set: aerial, flyover, drone
- **acts:**
  - still: idle, climb, talk, point, cheer, shock, think, wave, shrug, sit, type, lie, fall, cry, give, hold, dance, jump, kneel, angry, facepalm, hug, scared, laugh, phone, search, sleep
  - moving: walkin, walkout, walk, run, runin, runout, chase, swim
- **faces:** smile, happy, o, open, flat, smirk, frown, sad, cry, angry, shock, sleep, wink, sweat
- **looks:** kid, boy, girl, man, woman, detective, police, grandma, grandpa, boss, rich, robber, doctor, teacher, mailman, chef, baker, mayor, judge, clown (red nose), robot, iceguard, queen, diver. Options: `helmet` (diving glass), `crown`, `robot`, `frozen` (grey statue), `upside`
- **styles:** spiky, wavy, long, ponytail, short, bun, bald, cap, beanie, police, chef
- **outfits:** plain, suit, tie, police, hoodie, coat, apron, letter (`extra`: one letter), dollar
- **hand props:** phone, letter, money, moneybag, key, gift, magnifier, cup, book, trophy, ticket, pizza, hammer, umbrella, icecream, flower, coin, jar (glowing), cards, camera, rod (fishing), sponge, bowl, gavel, spoon, sock, cookiejar, bag, box (moving box), pan (with an egg), teddy, watch, trumpet, drum, milk, shovel, flashlight, wristlight, sandwich, wrench, photo, wateringcan, onion, goldbottle, lantern, cane, skateboard, broom · cities 41–50: moonslice, star (a crying star), starjar, starknit, pail, axe, brush, flag, lidbowl, walker
- **scene props:** police, car, cashpile, gifts, sign, moneyrain, confetti, truck (drives toward the camera), bus, bench, bike, balloons, table (dinner), machine (console with a red button), door (freestanding red door), globe (snow globe), statue (gold), cake, screen (big screen), clock (grandfather clock), streetclock, dog, jail (cell bars in front of the camera), flood (street under water, also from the air), fireworks, brokenwindow (house front with a cracked window), cardtable, bucket (soapy), notebook (open, with `note`), trashcan (someone can hide in it), trap (box on a stick), seccam (security camera), loot (bench with a spoon, a sock and a cookie), junkstatue (the detective made of spoons, socks and jars), splat (dropped ice cream), chess, pizzaoven, stink (smelly cheese), toys, paper (easel sheet with `paper`), longtable (very long dinner table), parts (robot spare parts), msg (big letters, `note`), cat (giant), mower (giant), ferris, bedbelt, fishjar, tractor, piano, tearpipe, frogs, crib, sprouts, tent, oldpizza, candyjail, jellycar, teeth, leghouse · cities 41–50: starsoup, wheelbed, paperdog, paintdog (wobbly), pond, steerrope

## Check before sending

```
.venv\Scripts\python.exe roblox.py check <package.json> <grid.jpg>
```

This draws one frame per shot on an even reading pace. Look at the grid before sending the package.
