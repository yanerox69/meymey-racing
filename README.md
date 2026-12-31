# MeyMey Racing

A 3D racing game for children that runs in the browser: plush-toy characters, glossy race cars and a realistic world. Twelve characters race around La Guaira, Venezuela, each in a single-seater built from its own parts. Built for the Ultimate AI Game Hackathon.

- Pick any of the twelve characters. The other eleven race against you as bots.
- Seven tracks floating on the Caribbean Sea, and a Grand Cup on the Caracas – La Guaira highway.
- Swap five parts on every car: nose, front wing, sides, rear wing and topper.
- Free driving around the beaches of the seven tracks with the other eleven beside you, on a map built from real streets, a snack stop in Colonia Tovar with all twelve and a twelve-voice karaoke in Caracas ("Row, Row, Row Your Boat").
- Free to play at home: no account, no ads, no purchases, and nothing is sent anywhere.

**Play it online: https://yanerox69.github.io/meymey-racing/**

## Run it

You need Node.js 24 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000.

```bash
npm test        # rules, races, characters, and a robot that plays all 10 challenges
npm run build   # static site in out/
```

## Judges' guide

Short on time? Press "Quick tour" in the menu. It shows a race finish, all twelve racing up to Caracas with the police behind them, karaoke and the cup in about 5 minutes. "Skip challenge" moves on to the next one.

To win a race, finish in the top three. If you do not, the race starts again by itself.

| Key | Action |
|---|---|
| Arrows or W A S D | Drive or walk |
| Space | Brake; on foot, jump |
| E | Get in or out of the car |
| R | Return to the track |
| Q | Switch to your friend, on foot |
| X | Skip the scene |
| Esc | Pause |

On a tablet or phone, a joystick and buttons appear.

| No. | Challenge | What to do | Robot, in seconds |
|---|---|---|---|
| 1 | Playa Vasito | One lap: long straights | 103 |
| 2 | Playa Candilejas | The longest lap | 133 |
| 3 | Playa Puerto Viejo | Big sweeping corners | 118 |
| 4 | Trip to Colonia Tovar | Strawberries, cream and a hot dog | 14 |
| 5 | Playa Yachting Club | A straight almost 2 km long | 111 |
| 6 | Playa Mare | Short lap, many corners | 94 |
| 7 | Playa Marina Grande | The slowest lap: brake early | 106 |
| 8 | Karaoke in Caracas | All twelve race up the highway against the clock | 108 |
| 9 | Playa Caleta | A very long start straight | 89 |
| 10 | The La Guaira Grand Cup | One lap with U-turns against all eleven | 131 |

The times come from the test robot, which plays the whole tour in about 17 minutes. A first-time player will need longer.

## How AI was used

| Tool | What it did |
|---|---|
| Claude Code (Claude Opus) | Wrote the game code, the map pipeline, the procedural 3D characters, cars and scenery, the karaoke arrangement, the tests and the documentation |
| PakFlow (Google Flow, Nano Banana 2.1) | Drew the character sheets: their faces are the driver portraits, and the 3D figures follow them |
| Kokoro-82M | Spoke the voices mixed into the murmur of the race crowd |
| DiffSinger, voice Chiaki v1.7 | Sang the twelve karaoke voices |

Yanero directed the work: the characters, the places, the challenges and the changes.

AI is used to build the game, not while it runs. The bots follow fixed rules. If the device has its own English voice, the browser reads the subtitles aloud.

## How it is built

The rules never touch the screen, so the tests can play the whole game without a browser. Everything is in `src/components/sites/super-f1/`.

| Part | Files |
|---|---|
| Characters, colours and car parts | `roster.ts` |
| 3D cars and characters | `monoplaza.ts`, `toon.ts`, `toonHeads.ts`, `toonParts.ts`, `sculpt.ts`, `hair.ts`, `fur.ts` |
| Tracks | `tracks.ts`, `trackScene.ts` |
| Races and bots | `race.ts` |
| Challenges, police, traffic and coins | `game.ts` |
| Drawing and camera | `worldScene.ts`, `scene.ts`, `landscape.ts` |
| Engine and game sound | `engine.ts`, `sound.ts` |
| Who says what and when | `voices.ts`, `dialogue.json` |
| Menu, garage and screen | `Menu.tsx`, `garageScene.ts`, `WorldGame.tsx` |

## What was reused

This is a new version of SuperF1, an earlier game by the same author. It keeps its map, landscape, driving physics and race engine. The characters, the parts-based cars, the crowd, the launch effects, the rival engine sounds and the English script are new. The scanned people, the car model, the photos and the films were removed.

Map data, satellite image, surface textures, engine recording, crowd voices and track layouts are listed in [the credits](public/sites/super-f1/CREDITOS.md).

## License

The source code is under the [MIT License](LICENSE). It does not cover the MeyMey characters, their names and their portraits, which belong to the author. Third-party files keep their own licenses, listed in [the credits](public/sites/super-f1/CREDITOS.md).
