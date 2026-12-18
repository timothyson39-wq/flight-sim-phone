# Phone Flight Sim

A browser flight game where your phone is the controller. The game runs on a PC
(Three.js); the phone opens a controller page, reads its tilt sensors
(DeviceOrientation) and streams them to the game peer-to-peer over WebRTC
(PeerJS). Everything is static files, so it can be hosted on GitHub Pages with
no server of our own.

- `index.html` + `js/game.js`: the game (3D plane, world, HUD, QR code / room code)
- `controller.html` + `js/controller.js`: the phone controller (tilt, throttle, center, respawn)
- `js/shared.js`: room code helpers used by both pages

## Controls

Hold the phone sideways like a steering wheel, screen facing you:

| Phone | Plane |
| --- | --- |
| Tilt left / right | Bank and turn left / right |
| Tilt the top away from you | Nose down (dive) |
| Tilt the top towards you | Nose up (climb) |
| Throttle bar (drag up/down) | Speed |
| **Center** | Makes the current way you hold the phone "level" |
| **Respawn** | Restart in the air |

No phone? On the PC: arrows / WASD to steer, Shift / Ctrl for throttle.

Land by touching the ground gently with wings level; hitting the ground hard or
flying into a building is a crash (you respawn after 2 s).

## Enable GitHub Pages

1. On GitHub open the repo → **Settings** → **Pages**.
2. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
3. Pick branch **main** and folder **/ (root)**, then **Save**.
4. After a minute the site is at `https://<your-user>.github.io/flight-sim-phone/`.

## Test on a phone

1. Open the Pages URL on your PC (Chrome, Edge, Firefox or Safari).
2. Scan the QR code with the phone camera (or open `.../controller.html` and type the room code).
3. Tap **Connect & start**. On iPhone, tap **Allow** when Safari asks for motion access.
4. Turn the phone sideways, hold it comfortably, tap **Center**, and fly.

Tips:

- The phone and PC on the **same Wi-Fi** connect most reliably. Some mobile
  data / strict networks block direct WebRTC links (there's no TURN relay yet).
- The pages must be served over **HTTPS** (GitHub Pages does this); phone
  browsers don't give motion sensor data to plain `http://` pages.
- If the iPhone permission was denied, close the tab and open the link again.

## Run locally

```sh
python3 -m http.server 8080
```

Then open `http://localhost:8080` on the PC. For phone testing locally you
need HTTPS (e.g. a tunnel), so GitHub Pages is the easier route.
