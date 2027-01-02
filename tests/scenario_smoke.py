"""Browser and external script round trips, without network access beyond loopback."""
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from tandem import Tandem


def exercise(page, path):
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.goto(path.as_uri() + "#deck")
    page.set_default_timeout(13000)
    click, find = page.click, page.locator

    def download(selector):
        with page.expect_download() as grab:
            click(selector)
        return grab.value.path().read_bytes()

    def upload(payload):
        find("#scFile").set_input_files(dict(name="results.json", mimeType="application/json", buffer=payload))

    click("[data-tab=scenario]")
    assert "11 access windows" in find("#scStatus").inner_text()
    assert find("#scObjects .sc-object").count() == 7
    assert find("#scSession").is_hidden()
    click("#scNext")
    assert "74.44°" in find("#scMetrics").inner_text()
    click("#scPlay")
    page.wait_for_function("Number(document.querySelector('#scSeek').value)>220")
    click("#scPlay")
    for mode in ["follow", "flat", "globe"]:
        click(f"#scViews [data-mode={mode}]")
    for button in ("Plus", "Minus", "Tracks"):
        click("#sc" + button)
    assert download("#scPng").startswith(b"\x89PNG")
    assert len(download("#scPassCsv").splitlines()) == 12
    assert len(download("#scSampleCsv").splitlines()) == 722
    scene = download("#scSave")
    data = json.loads(download("#scReport"))
    assert data["document"] == json.loads(scene)
    assert len(data["windows"]) == 11
    click("#scConfig")
    page.fill("#scForm [name=minutes]", "90")
    page.fill("#scForm [name=name]", "Orbit study")
    click("#scForm .primary")
    assert "90 min" in find("#scStatus").inner_text()
    click("#scObjects [data-add=satellites]")
    page.fill("#scForm [name=perigee_km]", "1200")
    click("#scForm .primary")
    assert "Apogee" in find("#scFormError").inner_text()
    page.fill("#scForm [name=apogee_km]", "2500")
    page.select_option("#scForm [name=model]", "Kepler")
    click("#scForm .primary")
    assert find("#scObjects .sc-object").count() == 8
    click("#scEdit")
    click("#scRemove")
    click("#scObjects [data-add=sites]")
    page.select_option("#scForm [name=kind]", "Target")
    page.fill("#scForm [name=name]", "New target")
    click("#scForm .primary")
    assert "New target" in find("#scPath").inner_text()
    click("#scFlight")
    assert find("#scObjects .sc-object").count() == 2
    click("#scDemo")
    upload(b'{"type":"invalid"}')
    page.wait_for_function("document.querySelector('#scStatus').textContent.includes('Cannot open file')")
    upload(scene)
    page.wait_for_function("document.querySelector('#scStatus').textContent.startsWith('Opened file')")
    # A deliberately delayed file must not replace the newer result.
    page.evaluate("""() => {
        const read = File.prototype.text;
        File.prototype.text = function() {
            File.prototype.text = read;
            return new Promise(resolve => { window.finishOld = async () => resolve(await read.call(this)) });
        };
    }""")
    older = json.loads(scene)
    older["scenario"]["name"] = "Older"
    upload(json.dumps(older).encode())
    newer = json.loads(scene)
    newer["scenario"]["name"] = "Newer"
    upload(json.dumps(newer).encode())
    page.wait_for_function("document.querySelector('#scName').textContent==='Newer'")
    page.evaluate("async () => {await window.finishOld(); await new Promise(requestAnimationFrame)}")
    assert find("#scName").inner_text() == "Newer"
    click('#scTabs [data-page="windows"]')
    click('#scResult [data-window="2"]')
    assert "Lyra" in find("#scPath").inner_text()
    click("#scDemo")
    click("#scCode")
    click("[data-example=matlab]")
    assert "TandemClient" in find("#scSnippet").inner_text()
    assert b"jsonencode" in download("[data-script=matlab]")
    with TemporaryDirectory() as folder:
        script = Path(folder, "tandem_study.py")
        script.write_bytes(download("[data-script=python]"))
        subprocess.run([sys.executable, str(script)], check=True, stdout=subprocess.PIPE)
        upload(Path(folder, "Tandem-python.json").read_bytes())
    page.wait_for_function("document.querySelector('#scField')?.value === 'custom'")
    assert "One way delay" in find("#scStatus").inner_text()
    assert "ms" in find("#scLive").inner_text()
    assert b",external" in download("#scSampleCsv").splitlines()[0]
    page.select_option("#scField", "doppler_hz")
    assert "Hz" in find("#scLive").inner_text()
    for w in (320, 390, 540, 740, 870, 980, 1024, 1171, 1411, 1440, 1650):
        page.set_viewport_size({"width": w, "height": 870})
        for name in ("access", "plot", "model", "windows", "scripts"):
            click(f"#scTabs [data-page={name}]")
            assert page.evaluate("document.documentElement.scrollWidth-innerWidth") <= 1, (name, w)
    assert not errors, errors
    print(path.name, "editing, passes, charts, scripts, exports and 11 viewport widths passed", flush=True)


def live(page):
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    with subprocess.Popen(["node", "connect.js"], cwd=ROOT, text=True, stdout=subprocess.PIPE) as proc:
        try:
            url = proc.stdout.readline().strip()
            p = Tandem(url)
            page.goto(url)
            page.wait_for_function("document.querySelector('#scRevision').textContent === 'LIVE · 0'")
            assert "#tandem" not in page.url
            page.evaluate("""() => {
                const request = window.fetch;
                window.fetch = (url, options) => {
                    if (url !== '/revision') return request(url, options);
                    window.fetch = request;
                    return new Promise(resolve => {window.releasePoll = () => resolve(request(url, options))});
                };
            }""")
            page.wait_for_function("typeof window.releasePoll === 'function'")
            assert page.is_disabled("#scPush") and page.is_disabled("#scPull")
            page.evaluate("window.releasePoll()")
            page.wait_for_function("!document.querySelector('#scPush').disabled")
            p.scenario["name"] = "Python survey"
            p.channel("Delay", "ms", (v["range_km"] / 299.792458 for v in p.analyze()["samples"]))
            p.publish()
            page.wait_for_function("document.querySelector('#scRevision').textContent === 'LIVE · 1'")
            assert page.input_value("#scField") == "custom"
            assert page.inner_text("#scName") == "Python survey"
            page.click("#scObjects [data-group=satellites][data-id='2']")
            page.click("#scPush")
            page.wait_for_function("document.querySelector('#scRevision').textContent === 'LIVE · 2'")
            assert p.pull().document["satellite"] == 2
            assert p.document["channel"] is None
            # Hold the local import open through a real newer server revision.
            page.evaluate("""() => {
                const read = File.prototype.text;
                File.prototype.text = function() {
                    File.prototype.text = read;
                    return new Promise(resolve => {
                        window.finishFile = async () => resolve(await read.call(this));
                    });
                };
            }""")
            p.scenario["name"] = "Local scenario"
            page.locator("#scFile").set_input_files(dict(
                name="local.json", mimeType="application/json", buffer=json.dumps(p.document).encode()))
            page.wait_for_function("typeof window.finishFile === 'function'")
            p.scenario["name"] = "Concurrent edit"
            p.publish()
            page.wait_for_function("document.querySelector('#scSync').textContent.includes('deferred')")
            page.evaluate("window.finishFile()")
            page.wait_for_function("document.querySelector('#scName').textContent === 'Local scenario'")
            page.wait_for_function("document.querySelector('#scSync').textContent.includes('New revision')")
            assert page.inner_text("#scName") == "Local scenario"
            page.once("dialog", lambda dialog: dialog.accept())
            page.click("#scPull")
            page.wait_for_function("document.querySelector('#scName').textContent === 'Concurrent edit'")
            assert not errors, errors
            print("Bidirectional browser and Python session passed", flush=True)
        finally:
            proc.terminate()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        for source in (ROOT / "index.html", ROOT / "dist/Tandem.html"):
            page = browser.new_page(offline=True, viewport={"width": 1440, "height": 960})
            exercise(page, source)
            page.close()
        live(browser.new_page())
        browser.close()
