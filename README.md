# 🦄 Unicorn Rally

A cartoon racing game for the browser. You steer a rainbow unicorn down a country road. Capy the capybara rides on its back and spits pink bubbles at fruit that pops out of the bushes. Jump the sheep, dodge the rocks and beat three animal rivals to the finish line.

Everything is plain HTML, CSS and JavaScript. There are no libraries and no build step.

![Racing through the meadow while Capy shoots fruit](screenshots/gameplay.png)

## Screenshots

| | |
|---|---|
| ![Start menu](screenshots/menu.png) | ![Jumping over a flock of sheep](screenshots/sheep-jump.png) |
| **Start menu** | **Jump over the sheep!** |
| ![Rainbow Dash boost](screenshots/rainbow-dash.png) | ![Results screen](screenshots/results.png) |
| **Rainbow Dash** | **Results with stars** |

## Play it

**Locally:** open `index.html` in any modern browser (Chrome, Firefox, Edge or Safari).

**Online with GitHub Pages:** in your repo on GitHub, go to **Settings → Pages**. Under *Source*, choose **Deploy from a branch**, then pick `main` and `/ (root)` and click Save. After a minute the game is live at
`https://<your-username>.github.io/unicorn-rally/`

## Controls

| Action | Keyboard / mouse | Touch |
|---|---|---|
| Steer between lanes | ↑ ↓ or W / S | ▲ ▼ buttons |
| Jump | Space | JUMP button |
| Shoot | Click or hold the mouse (or hold F) | Tap where you want to shoot |
| Sound on/off | M | 🔊 button |

## Rules

| Fruit | Points | Note |
|---|---|---|
| 🍎 Apple | 10 | |
| 🍌 Banana | 15 | Disappears fast |
| 🍓 Strawberry | 20 | Comes in groups of 3 |
| 🍉 Watermelon | 30 | Needs 2 hits |
| ⭐ Golden apple | 100 | Rare |
| 🌶️ Chili | −20 | Don't shoot it! Capy sneezes and you slow down |

- **Combo:** hit fruit in a row to raise the multiplier (up to x5). If a fruit gets away, the combo resets.
- **Rainbow Meter:** splatted fruit fills it. When it's full you get a **Rainbow Dash**: a speed boost that smashes through obstacles.
- **Sheep 🐑:** a flock covers the whole road, so you have to jump. A clean jump gives +25.
- **Rocks** make you stumble. **Puddles** slow you down.
- Finish 1st for ⭐⭐⭐, 2nd for ⭐⭐, and 3rd or 4th for ⭐.
- **High score list:** if your score makes the top 10, type your name on the results screen and press Enter. The list is shown on the start menu and results screen, and is saved in your browser (`localStorage`), so it stays on that device and browser only.

## Project files

```
unicorn-rally/
├── index.html   # page layout, menu and results screens
├── style.css    # menu, buttons and layout styles
├── game.js      # the whole game: loop, drawing, sounds, input
├── highscores.js # high score list logic and browser storage
├── tests/       # tests for the high score logic
├── screenshots/ # pictures used in this README
└── README.md
```

Some useful settings at the top of `game.js`:

- `RACE_LEN`: length of the race (22000 ≈ 1100 m)
- `BASE_SPEED` / `BOOST_SPEED`: how fast the unicorn runs
- `JUMP_V` / `GRAV`: jump height and gravity
- `FRUIT`: points, size, hit points and how often each fruit appears

## Running the tests

The tests use Node's built-in test runner (Node 18 or newer), so there is nothing to install:

```
node --test
```

High score settings (list size, name length) are in `CONFIG` at the top of `highscores.js`.

## Ideas for later

- Power-ups: triple shot, giant bubble, fruit magnet
- More tracks: Orchard Forest, Sunset Hills, Candy Valley with a pineapple boss
- Background music
- Choose your rider and unicorn colors
