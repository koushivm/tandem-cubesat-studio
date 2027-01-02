# Contributing to Tandem

You can contribute a repeatable mission, a failed prediction, a clearer explanation, an accessibility improvement or a change to the simulator. Small experiments are welcome.

## Share a result without writing code

1. Download [Tandem.html](https://github.com/koushivm/tandem-cubesat-studio/raw/refs/heads/main/Tandem.html) and open it locally. Start with **Stereo survey → Fleet** or import [Coastal watch](docs/coastal-watch.json) with **Open fleet**.
2. Write down a prediction. For example, will a one-hour outage in Chennai delay the last delivery? Export a baseline with **Save fleet** and **Targets CSV**.
3. Change one condition in **Configure**, simulate again and save to different files. Keep the flight, horizon and target list fixed. Compare delivery times and unfinished targets. A missing delivery has no measured completion time.
4. [Open an issue](https://github.com/koushivm/tandem-cubesat-studio/issues/new) with the details below. Paste short JSON in a fenced code block or attach a small ZIP. A counterexample or an unchanged outcome can be just as useful as an improvement.

### Suggested experiment record

- **Question and prediction** — What do you expect to change, and why?
- **Environment** — Git commit or download date, browser or Node version, operating system and screen size for visual bugs.
- **Inputs** — Preset, seed, units, saved plan or fleet file, command times, trial count and the one change you made.
- **Procedure** — Exact buttons or terminal commands. Give the mission time if you saw a problem during a replay.
- **Results** — Report both runs, including failures and incomplete deliveries. Attach the relevant CSV, evidence JSON or screenshot.
- **Interpretation** — What might explain the difference? Which assumptions could affect the conclusion?

Use public or fictional coordinates. Remove personal details, private locations, tokens and unrelated files from attachments. For data from another source, identify its origin, license, units, epoch and reference frame.

## Share a scenario or external model

Start with the [automation guide](docs/automation.md). Save a scenario and the script used to calculate a curve. Include the sample count, unit, reference frame and one numerical check. Provide a small repeatable case with expected outputs. Keep session URLs, local file paths and private coordinates out of the contribution. Run `python tests/integration.py` when changing the bridge. The [MATLAB test](tests/test_tandem.m) uses a fresh local session.

## Develop a change

Fork the repository, create a branch from the latest main and keep one reviewable question per pull request. Open `index.html` while working on the source. Node.js 22 or 24 is enough for the build, numerical tests and sample study. There is no npm install step.

```sh
node build.js
cp dist/Tandem.html Tandem.html
node --test
node tests/randomized.js 1000
node study.js > study-output.json
git diff --check
```

Use `Copy-Item dist/Tandem.html Tandem.html` for the copy step in PowerShell. Keep generated study results out of the commit unless they are a deliberate small test fixture. Edit the source modules and regenerate the standalone file. Keep the application name **Tandem** and preserve offline operation.

For interface changes, install Playwright in a Python environment with `python -m pip install playwright` and `python -m playwright install chromium`. Run the [five browser suites](README.md#develop-and-verify) and check narrow screens, keyboard access, imports, downloads and both offline entry points. You can set `CHROMIUM_PATH` to a local Chromium executable.

## Review criteria

- Explain any new equation, frame, unit, sampling rule and approximation. Link to an accessible reference when available. Distinguish design choices from measured quantities.
- Add a test with an independently known answer and a boundary or failure case. For a defect, describe the smallest reproducer. For intentional numerical changes, explain the old and new results before changing expectations.
- Include the commands you ran, any untested paths and a screenshot for visible changes. State how older saved plans behave.
- Open a pull request against `main`. Check the Node matrix and the offline build comparison. Changes should be compatible with the [MIT license](LICENSE). Only submit work you have permission to share.

The [research guide](docs/research.md) includes open questions and expected values. The [module index](README.md#develop-and-verify) identifies where to start.
