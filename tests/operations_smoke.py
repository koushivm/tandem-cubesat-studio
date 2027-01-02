"""Offline end-to-end trials for the constellation, recovery and verification workspaces."""
import json
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def exercise(page, source):
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.set_default_timeout(15000)
    page.goto(source.as_uri() + "#deck")
    click, select, find = page.click, page.select_option, page.locator

    def tab(name):
        if page.locator("#toolNav").is_hidden():
            click("#openRail")
        click(f'[data-tab="{name}"]')
        assert find('#' + name).is_visible()

    def download(button):
        with page.expect_download() as event:
            click(button)
        return event.value.path().read_bytes()

    def upload(data):
        find("#fFile").set_input_files({"name": "study.json", "mimeType": "application/json", "buffer": data})

    def setup(values):
        click("#fConfigure")
        for key, value in values.items():
            node = find(f'#fSetup [name="{key}"]')
            if node.evaluate("e => e.tagName") == "SELECT":
                node.select_option(str(value))
            else:
                node.fill(str(value))
        click("#fSetup .primary")

    tab("fleet")
    assert "12/12" in find("#fNote").inner_text()
    assert find("#fTracks button").count() == 6
    click("#fPlay")
    page.wait_for_function("document.getElementById('fSeek').value > 20")
    click("#fPlay")
    click('[data-map="flat"]')
    click("#fMoment")
    click('[data-map="globe"]')
    click("#fPlus")
    click("#fMinus")
    select("#fCraft", "4")
    assert "K05" in find("#fTag").inner_text()
    click('[data-page="compare"]')
    assert find("#fResults tbody tr").count() == 7
    assert "12640 s" in find("#fResults tbody tr").nth(0).inner_text()
    assert "13090 s" in find("#fResults tbody tr").nth(2).inner_text()
    click('[data-page="ledger"]')
    assert "90.00 MB" in find("#fResults").inner_text()
    click('[data-page="network"]')
    assert find("#fResults tbody tr").count() == 8
    click('[data-page="targets"]')
    assert len(download("#fCSV").decode().splitlines()) == 13
    assert b"Downlink" in download("#fLog")
    assert download("#fPhoto").startswith(b"\x89PNG")
    original = download("#fSave")
    assert json.loads(original)["type"] == "Tandem fleet"
    select("#fFilter", "Forward")
    click('#fEvents button >> nth=0')
    assert "FORWARD" in find("#fTag").inner_text()
    setup({"planes": 4, "perPlane": 4})
    assert "12" in find("#fError").inner_text()
    page.fill('#fSetup [name=planes]', "2")
    page.fill('#fSetup [name=length]', "45")
    select('#fSetup [name=outage]', "0")
    click("#fSites input >> nth=1")
    click("#fSetup .primary")
    assert find("#fTracks button").count() == 8
    cfg = json.loads(download("#fSave"))["config"]
    assert (cfg["outage"], cfg["length"], cfg["disabled"]) == (0, 45, [1])
    select("#fPreset", "River deltas")
    click("#fAdd")
    page.fill("#fTarget [name=name]", "Gulf test")
    click("#fPick")
    box = find("#fCanvas").bounding_box()
    page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    click("#fTarget .primary")
    assert "Gulf test" in find("#fResults").inner_text()
    click('[data-edit="9"]')
    page.fill("#fTarget [name=name]", "Shore test")
    click("#fTarget .primary")
    assert "Shore test" in find("#fResults").inner_text()
    click('[data-remove="9"]')
    assert "Shore test" not in find("#fResults").inner_text()
    upload(b'{"type":"other"}')
    page.wait_for_function("document.getElementById('fNote').textContent.includes('Could not open')")
    upload(original)
    page.wait_for_function("document.getElementById('fNote').textContent.includes('Imported fleet')")
    assert json.loads(download("#fSave")) == json.loads(original)
    print(source.name, "globe, filters, scheduling, target editor and exchange passed", flush=True)

    tab("recovery")
    select("#rCase", "Jammed collar")
    assert "1/2" in find("#rBase").inner_text()
    assert "2/2" in find("#rAlt").inner_text()
    click("#rFault")
    click("#rPlay")
    page.wait_for_function("document.getElementById('rSeek').value>684")
    click("#rPlay")
    click("#rReturn")
    select("#rCamera", "profile")
    select("#rFilter", "Command")
    page.fill("#rAt", "751")
    click("#rReset button")
    assert "1/2" in find("#rAlt").inner_text()
    page.fill("#rAt", "710")
    click("#rReset button")
    assert "2/2" in find("#rAlt").inner_text()
    select("#rN", "10")
    click("#rRun")
    find('[data-pair="9"]').wait_for()
    assert len(download("#rCSV").splitlines()) == 11
    click('[data-pair="3"]')
    report = json.loads(download("#rJson"))
    assert report["validation"]["summary"]["n"] == 10
    assert report["reference"]["plan"]["seed"] == 42 + 4 * 7919
    assert report["alternative"]["plan"] == json.loads(download("#rDownload"))["plan"]
    click('[data-case="0"]')
    assert json.loads(download("#rDownload"))["plan"]["seed"] == 42
    click("#rApply")
    assert "Recovery plan" in find("#presets option:checked").inner_text()
    tab("methods")
    click("#mAgain")
    assert "15/15" in find("#mSummary").inner_text()
    assert "1.2e-1" in find("#mChecks").inner_text()
    evidence = json.loads(download("#mSave"))
    assert len(download("#mGravity").splitlines()) == 716
    assert evidence["verification"]["pass"]
    assert evidence["flight"]["summary"]["duration"] == 715
    assert len(download("#mCSV").splitlines()) == 16
    click("#mChecks button >> nth=0")
    assert find("#deck").is_visible()
    for width in (320, 375, 390, 540, 740, 895, 1024, 1291, 1440, 1531, 1650):
        page.set_viewport_size({"width": width, "height": 860})
        for name in ("fleet", "recovery", "methods"):
            tab(name)
            assert page.evaluate("document.documentElement.scrollWidth-innerWidth") <= 1, (name, width)
    assert not errors, errors
    print(source.name, "matched replays, exports, numerical checks and 11 viewport widths passed", flush=True)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        for path in (ROOT / "index.html", ROOT / "dist/Tandem.html"):
            tab = browser.new_page(offline=True, viewport={"width": 1440, "height": 960})
            exercise(tab, path)
            tab.close()
        browser.close()
