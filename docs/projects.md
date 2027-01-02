# Projects in Tandem CubeSat Studio

Open the downloaded [Tandem.html](https://github.com/koushivm/tandem-cubesat-studio/raw/refs/heads/main/Tandem.html) in a modern browser. The interface and simulation run offline. You can also open `index.html` in a clone of the repository.

![Project library with the docking flight, an orbit study, a constellation and a recovery case](projects.png)

## Build a docking project

1. Choose **New project**, enter a name and select **CubeSat docking**. Enter an objective such as “Compare 56 m and 64 m stereo baselines.” Select **Create project**.
2. In **Flight deck**, select **Replay docking**. Watch Aster and Nova return to opposite ends of Kestrel. Select **Port A** or **Port B** for a closer look. Green clamps indicate a simulated latch.
3. Open **Mission plan**, set **Survey baseline** to **64 m** and press **Run mission**. The flight deck now shows the revised baseline. **Design lab** compares the active run with the reference plan.
4. Select **Review** to inspect successful captures, observation time and propellant use. Record your interpretation by clicking the project name in the top bar, editing the notes and choosing **Apply changes**.
5. Press **Save project** or Ctrl+S (Command+S on macOS). Use **All projects** in the sidebar to return. Reopen your card to restore the saved inputs and tool. The sidebar toggle gives the plots more space on a laptop and opens the menu on a phone.

![Flight deck with formation, telemetry, event log and synchronized timelines](flight-deck.png)

## Choose a starting point

Each template opens one tool in the same studio. The sidebar remains available throughout.

| Template | What to try first |
| --- | --- |
| CubeSat docking | Replay a complete flight, rotate the formation and inspect port separation. |
| Indian Ocean survey | Open **Scenario**. Select a ground site, jump to a pass and plot range or Doppler. |
| Coastal watch | Open **Fleet** and compare the time needed to deliver images with and without relays. |
| Jammed collar | Use **Recovery** to compare the failed approach with a simulated reset on Nova at 710 s. |
| Mission design | Edit deployment, geometry, power, sensors or fault settings and run the flight. |
| Precision approach | Choose a deputy and approach condition in **Docking trainer**. Start with autopilot before switching to assisted or manual control. |

**My projects** appears above the examples after your first local save. Search names and notes, switch between list and grid, or star a project. The three-dot menu on each saved project lets you rename, duplicate, download or delete that copy. Duplicate before testing a different design if you want independent histories of your inputs. Example projects remain available after you save a copy.

## What belongs to a project

| Saved input | On reopening |
| --- | --- |
| Name, notes, starting template and selected tool | Restores the project context. |
| Applied flight plan, command timeline, seed and flight time | Simulates the flight again and clamps the playhead to its duration. |
| Pinned comparison plan | Recomputes the reference for Design lab. |
| Trainee and starting condition | Starts a fresh exercise with those choices. |
| Fleet configuration, target list and station constraints | Recalculates the forecast from the applied flight when Fleet opens. |
| Scenario, satellite and site selection, optional external calculation | Rebuilds the orbital study, including the imported curve. |

The orbital study has its own epoch, satellites and sites. Changing flight parameters leaves this study intact. To start an orbital study from the active flight, use **Scenario → Use flight orbit**. This replaces the current study. Save a copy of it first if you want both. See [Python and MATLAB](automation.md) for custom calculations and live sessions.

Apply edits in each tool before saving. Camera preferences, unsent commands, individual piloting traces, temporary recovery candidates, trial tables, recordings and live connection credentials stay outside the project file. Use the tool-specific exports for evidence you want to keep. To retain a recovery candidate as the active plan, choose **Use on flight deck** before saving.

## Storage and exchange

- **Save project** writes to this browser's local storage. Clearing browser data, changing browsers or moving the offline HTML file can make local saves unavailable. The library does not synchronize across computers.
- **Download project** in the top bar writes a portable JSON file. Keep a copy outside the browser. On another device, open Tandem, choose **Open file**, select the JSON and press **Save project** for a new local copy. Projects contain the notes and data you supply. Review them before sharing.
- **Open file** accepts project files up to 2 MiB as well as existing Tandem mission plans, fleets and scenarios. Legacy flight and fleet files retain their 64 KiB limit. A single-tool import supplies the corresponding inputs and uses defaults elsewhere. **Missions** still contains earlier saved flight snapshots and guided challenges.
- If another tab has changed the stored library, download the current project before reloading. If storage is blocked or full, exchange files directly using **Download project** and **Open file**.
- A standalone launch goes to the project library. Append `#deck` or `#scenario` to the page URL to open those examples directly. A private session started by `node connect.js` opens Scenario and keeps the existing publish and pull controls.

Tandem uses educational models. Review the [model assumptions](model.md) and [verification methods](research.md) when interpreting results.
