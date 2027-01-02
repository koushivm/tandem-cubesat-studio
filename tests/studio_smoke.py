"""Offline integration tests for mission operations, training and design tools."""
import csv
import io
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def check(page, file):
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(9000)
    page.goto(file.as_uri() + "#deck")
    click, find, select = page.click, page.locator, page.select_option

    def tab(name):
        if page.locator("#toolNav").is_hidden():
            click("#openRail")
        click(f"nav [data-tab={name}]")
        assert find("#" + name).is_visible()

    def download(button):
        with page.expect_download() as result:
            click("#" + button)
        content = result.value.path().read_text()
        if result.value.suggested_filename.endswith(".csv"):
            return list(csv.DictReader(io.StringIO(content)))
        return json.loads(content)

    def scrub(element, t):
        find("#" + element).evaluate("""(el, t)=>{
           el.value=t; el.dispatchEvent(new Event('input'))
        }""", t)

    def wait_for_text(element, text):
        page.wait_for_function("([el,t])=>document.getElementById(el).textContent.includes(t)",
                               arg=[element, text], timeout=25000)

    # Exercise every preset through the real app, including early terminations.
    options = find("#presets option").all_text_contents()
    assert len(options) == 17
    for name in options:
        select("#presets", name)
        scrub("seek", 3600)
        assert "undefined" not in find("#ribbon").inner_text()
        assert find("#verifications > div").count() == 8
        assert find("#seek").input_value() == find("#seek").get_attribute("max")
    print("All preset replays passed", flush=True)
    click("#archive")
    click("#exercises summary")
    assert find("[data-start]").count() == 6
    click('[data-start="0"]')
    assert find("#exercise").is_visible()
    click("#hintTask")
    assert find("#taskHint").is_visible()
    scrub("seek", 710)
    assert "Jammed" in find("#ribbon").inner_text()
    click("#inject")
    page.fill("#cmdAt", "930")
    click("#schedule [type=submit]")
    assert "before" in find("#cmdError").inner_text()
    page.fill("#cmdAt", "710")
    select("#cmdId", "1")
    select("#cmd", "restore")
    click("#schedule [type=submit]")
    assert find("#seek").get_attribute("max") == "715"
    scrub("seek", 715)
    assert "2/2" in find("#collection").inner_text()
    assert "Completed" in find("#assignment").text_content()
    click("#endTask")
    tab("review")
    report = download("dossier")
    assert len(report["checks"]) == 8 and report["summary"]["success"]
    assert report["plan"]["ops"][-1]["action"] == "restore"
    click("#archive")
    name = '<img src=x onerror="window.broken=true">'
    page.fill("#caseName", name)
    click("#saveFlight button")
    assert find("#saves img").count() == 0
    click("[data-use=pin]")
    assert name in find("#compare").inner_text()
    assert find("#compare img").count() == 0
    page.reload()
    click("#archive")
    assert "1 / 6" in find("#challengeCount").text_content()
    click("[data-use=open]")
    assert download("export")["plan"] == report["plan"]
    click("#inject")
    click('[data-remove="1"]')
    assert find("#seek").get_attribute("max") == "850"
    click("#inject")
    click("#clearOps")
    assert not download("export")["plan"]["ops"]
    click("#archive")
    click("[data-use=delete]")
    click("[data-use=delete]")
    assert find("#saves button").count() == 0
    click("[data-close=saved]")
    print("Recovery, local storage, reports and command editing passed", flush=True)
    select("#presets", "Stereo survey")
    tab("systems")
    for field in ("temp", "charge", "attitude", "spin", "effort", "dv", "error", "queue", "net"):
        select("#sysMetric", field)
        assert find("#sysCharts svg").count() == 1
        assert "NaN" not in find("#sysCharts").inner_html()
    click("#nextRows")
    assert "41–80" in find("#rowCount").inner_text()
    click("#prevRows")
    select("#filterWho", "Nova")
    select("#filterMode", "Approach")
    data = download("filtered")
    assert len(data) == 90 and all(r["vehicle"] == "Nova" and r["mode"] == "Approach" for r in data)
    click("#records button >> nth=0")
    assert find("#sysRange").input_value() == "615"
    scrub("sysRange", 345)
    click("#sysCommand")
    assert find("#cmdAt").input_value() == "345"
    click("[data-close=commands]")
    click("#sysJump")
    assert find("#seek").input_value() == "345"
    tab("ground")
    select("#hours", "24")
    rows = download("passCSV")
    assert len(rows) > 10
    click('[data-peak="0"]')
    assert int(find("#groundTime").input_value()) == int(rows[0]["peak_s"])
    click("#mapToggle")
    assert find("#mapToggle").inner_text() == "Globe"
    click("#tracking")
    click("#orbitPlay")
    click("#help")
    assert find("#orbitPlay").inner_text() == "Play"
    click("#dismiss")
    scrub("groundTime", 85000)
    assert "forecast" in find("#groundHint").inner_text()
    click("#sync")
    assert find("#groundTime").input_value() == "345"
    links = download("linkCSV")
    assert len(links) == 706 and abs(float(links[-1]["delivered_MB"]) - 112.5) < 1e-9
    select("#sites", "1")
    click("#useFleet")
    assert download("export")["plan"]["latitude"] == 78.2
    select("#sites", "0")
    click("#applySite")
    assert download("export")["plan"]["network"] == 0
    print("Systems, telemetry, ground clock and station passes passed", flush=True)
    select("#presets", "Thermal limit")
    tab("pilot")
    select("#lesson", "flight")
    assert find("#fly").is_disabled()
    select("#presets", "Stereo survey")
    tab("pilot")
    select("#pilotWho", "1")
    select("#trainingView", "external")
    select("#pSpeed", "10")
    click("#fly")
    wait_for_text("pilotStatus", "Docked")
    assert "Nova at port B · Docked" in find("#exterior").get_attribute("aria-label")
    assert download("flightCSV")[-1]["status"] == "Docked"
    select("#lesson", "drift")
    select("#trainingView", "top")
    select("#steering", "manual")
    select("#pSpeed", "1")
    click("#fly")
    page.keyboard.down("q")
    page.wait_for_timeout(350)
    page.keyboard.up("q")
    page.keyboard.press("Space")
    assert find("#steering").input_value() == "brake"
    click("#pAbort")
    assert "Aborted" in find("#pilotStatus").text_content()
    assert any(float(r["input_out"]) < 0 for r in download("flightCSV"))
    click("#newAttempt")
    select("#trainingView", "scope")
    select("#steering", "assist")
    click("#fly")
    page.locator("[data-key=d]").hover()
    page.mouse.down()
    page.wait_for_timeout(350)
    page.mouse.up()
    click("#fly")
    assert any(float(r["input_R"]) > 0 for r in download("flightCSV"))
    tab("deck")
    assert find("#seek").input_value() == "0"
    print("Practice cameras, autopilot, manual, keyboard and pointer checks passed", flush=True)
    tab("design")
    select("#axisY", "span")
    assert find("#tradeRun").is_disabled()
    select("#axisY", "thrust")
    select("#dimension", "7")
    click("#tradeRun")
    click("#tradeRun")
    assert "stopped" in find("#studyStatus").inner_text()
    select("#dimension", "3")
    select("#repeats", "3")
    click("#tradeRun")
    find("#applyDesign").wait_for(timeout=30000)
    assert len(download("tradeExport")) == 9
    for metric in ("dv", "time", "science", "rate"):
        select("#target", metric)
        assert find("[data-cell]").count() == 9
    click('[data-cell="0"]')
    click("#applyDesign")
    assert "→" in find("#compare").inner_text()
    click("#pinBase")
    assert "inputs match" in find("#compare").inner_text()
    tab("plan")
    assert find("#groups input").count() == 37
    page.fill("#p-settle", "7")
    page.fill("#p-storage", "38")
    click("#editor button[type=submit] >> nth=0")
    assert download("export")["plan"]["settle"] == 7
    for width in (320, 375, 390, 540, 740, 895, 1024, 1440):
        page.set_viewport_size(dict(width=width, height=890))
        for name in ("pilot", "ground", "systems", "design"):
            tab(name)
            overflow = page.evaluate("document.documentElement.scrollWidth-innerWidth")
            assert overflow <= 1, (width, name, overflow)
    assert not errors, errors
    print("Studio checks passed for", file, flush=True)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        for file in (ROOT / "index.html", ROOT / "dist/Tandem.html"):
            page = browser.new_page(offline=True, viewport={"width": 1440, "height": 960})
            check(page, file)
            page.close()
        browser.close()
