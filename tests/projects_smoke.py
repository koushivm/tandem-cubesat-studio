"""Project navigation, persistence, migration and responsive behavior in a real browser."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def check(page, file):
    errors = []
    page.on("pageerror", lambda problem: errors.append(str(problem)))
    page.set_default_timeout(12000)
    page.goto(file.as_uri())
    click, find = page.click, page.locator

    def upload(value):
        page.set_input_files("#projectFile", {
            "name": "sample.json", "mimeType": "application/json", "buffer": value
        })

    def export():
        with page.expect_download() as item:
            click("#downloadProject")
        return json.loads(item.value.path().read_bytes())

    assert page.title() == "Tandem CubeSat Studio"
    assert find("#projects").is_visible()
    assert find("#exampleGrid .openCard").count() == 3
    click("#starFeature")
    click("[data-hub=starred]")
    assert find("#exampleGrid .openCard").count() == 1
    click("[data-hub=all]")
    click("#previewDock")
    page.wait_for_function("document.querySelector('#seek').value >= 589")
    click("#play")
    click("#backHome")
    click("#seeAll")
    assert find("#exampleGrid .openCard").count() == 6
    click(".trainer .openCard")
    assert find("#template").input_value() == "trainer"
    page.keyboard.press("Escape")
    click("[data-hub=all]")
    click("#newProject")
    page.fill("#projectName", "   ")
    click("#commitProject")
    assert find("#editMessage").is_visible()
    name = 'Kestrel <img src=x onerror="window.broken=true">'
    page.fill("#projectName", name)
    page.fill("#projectNotes", "Thermal case")
    click("#commitProject")
    find("#plan").wait_for(state="visible")
    page.fill("#p-span", "61")
    click("#saveProject")
    assert "Run the mission" in find("#studioToast").inner_text()
    click("#editor button[type=submit]")
    click("[data-tab=pilot]")
    page.select_option("#pilotWho", "1")
    page.select_option("#lesson", "drift")
    click("[data-tab=fleet]")
    page.select_option("#fPreset", "River deltas")
    click("[data-tab=scenario]")
    click("#scConfig")
    page.fill("#scForm [name=name]", "Orbit case")
    click("#scForm .primary")
    click("#backHome")
    assert find("#leaveProject").is_visible()
    click("#saveAndLeave")
    assert find("#myGrid .openCard strong").inner_text() == name
    assert not find("#myGrid img").count()
    page.reload()
    click("#myGrid .openCard")
    find("#scenario").wait_for(state="visible")
    assert find("#scName").inner_text() == "Orbit case"
    data = export()
    assert data["plan"]["span"] == 61 and data["notes"] == "Thermal case"
    assert data["fleet"]["targets"][0]["name"] != "Chennai"
    assert data["pilot"] == "1" and data["lesson"] == "drift"
    click("#editProject")
    page.fill("#projectName", "Discard me")
    click("#commitProject")
    click("#backHome")
    click("#leaveAnyway")
    click("#myGrid .manage")
    click("#copyLocal")
    assert find("#myGrid .openCard").count() == 2
    find("#myGrid .manage").first.click()
    click("#renameLocal")
    page.fill("#projectName", "Nova")
    click("#commitProject")
    page.fill("#findProject", "Nova")
    assert find("#myGrid .openCard").count() == 1
    click("#myGrid .starCard")
    page.fill("#findProject", "unknown query")
    assert find("#emptyProjects").is_visible()
    click("[data-hub=starred]")
    click("#myGrid .manage")
    page.once("dialog", lambda dialog: dialog.accept())
    click("#deleteLocal")
    click("[data-hub=all]")
    assert find("#myGrid .openCard").count() == 1
    click("#exampleGrid .docking .openCard")
    assert export()["plan"]["span"] == 56
    assert find("#pilotWho").input_value() == "0"
    click("#backHome")
    upload(b"{}")
    page.wait_for_function("document.querySelector('#studioToast').textContent.includes('compatible')")
    assert find("#myGrid .openCard").count() == 1
    upload(json.dumps(data).encode())
    find("#scenario").wait_for(state="visible")
    assert export() == data
    click("#saveProject")
    click("#backHome")
    assert find("#myGrid .openCard").count() == 2
    assert not page.evaluate("Boolean(window.broken)")
    for w in (320, 360, 390, 540, 740, 895, 1024, 1151, 1280, 1440, 1920):
        page.set_viewport_size({"width": w, "height": 820})
        for layout in ("grid", "list"):
            click(f"[data-layout={layout}]")
            assert page.evaluate("document.documentElement.scrollWidth - innerWidth") <= 1, w
            assert page.evaluate("""()=>[...document.querySelectorAll('.projectCard,.openCard,.appbar,.libraryHeader')]
                .every(el=>el.scrollWidth<=el.clientWidth+1)"""), w
    page.set_viewport_size({"width": 360, "height": 760})
    click("#openRail")
    page.keyboard.press("Escape")
    assert find("#rail").is_hidden()
    click("#openRail")
    click("[data-start-project=trainer]")
    page.fill("#projectName", "Lateral drift")
    click("#commitProject")
    assert find("#pilot").is_visible()
    assert find("#trainingView").input_value() == "external" and find("#exterior").is_visible()
    click("#openRail")
    click("[data-tab=deck]")
    assert find("#export svg").is_visible()
    click("#openRail")
    click("#backHome")
    assert find("#projects").is_visible()
    assert not errors, errors
    print(file.name, "projects, reloading, separate copies, file round trip and mobile controls passed", flush=True)


def unavailable(page):
    page.add_init_script("""Object.defineProperty(window,'localStorage',{get(){throw Error('blocked')}})""")
    page.goto((ROOT / "Tandem.html").as_uri())
    assert page.is_visible("#storageWarning")
    page.click("#openFeatured")
    page.click("#saveProject")
    assert "unavailable" in page.inner_text("#studioToast")
    with page.expect_download() as item:
        page.click("#downloadProject")
    assert json.loads(item.value.path().read_bytes())["type"] == "Tandem project"
    print("File fallback passed with local storage disabled", flush=True)


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        for source in (ROOT / "index.html", ROOT / "dist/Tandem.html"):
            tab = browser.new_page(offline=True, viewport={"width": 1440, "height": 900})
            check(tab, source)
            tab.close()
        unavailable(browser.new_page(offline=True))
        browser.close()
