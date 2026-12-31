"""Exercise the real, model-free Studio using the running API and Vite servers."""

import argparse
from zipfile import ZipFile
from xml.etree import ElementTree as ET
from io import BytesIO
from PIL import Image, ImageStat
from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("file", nargs="?", type=Path, default=Path("samples/Sales.xlsx"))
parser.add_argument("--records", type=int)
parser.add_argument("--slides", type=int)
parser.add_argument("--url", default="http://127.0.0.1:5173/")
args = parser.parse_args()
with sync_playwright() as runtime:
    browser = runtime.chromium.launch()
    page = browser.new_page(viewport=dict(width=1440, height=920))
    errors = []
    calls = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: calls.append(r.url) if "/studio/" in r.url else None)
    page.goto(args.url)

    def click(name):
        page.get_by_role("button", name=name, exact=True).click()

    click("Templates")
    assert page.locator(".gallery > button").count() == 42
    assert not page.locator(".deck-poster").count()
    click("Preview Forma")
    page.get_by_title("Use automatic design").click()
    page.locator("input[type=file]").set_input_files(args.file)
    if args.slides:
        click("Presentation settings")
        page.get_by_label("Slide count", exact=True).fill(str(args.slides))
        click("Done")
    click("Plan presentation")
    page.wait_for_selector(".story")
    if args.records is not None:
        assert (
            f"{args.records:,} records analyzed"
            in page.locator(".analysis-badge").inner_text()
        )
    if page.evaluate("document.documentElement.scrollHeight > innerHeight"):
        page.mouse.move(70, 350)
        page.mouse.wheel(0, 800)
        page.wait_for_function("scrollY > 0")
    page.locator(".story .primary").click()
    page.wait_for_selector(".stage .editorial")
    assert page.locator(".qa-pass").count(), page.locator("body").inner_text()[:500]
    count = page.locator(".rail .thumb").count()
    if args.slides:
        assert count == args.slides
        if count > 3:
            before = page.locator(".rail .thumb .num").all_inner_texts()
            for target in (count // 2, count):
                click("Arrange & resize")
                page.get_by_label("New slide count").fill(str(target))
                click("Resize")
                page.wait_for_function(
                    "n=>document.querySelectorAll('.plan-entry').length===n", arg=target
                )
                click("Apply plan")
                page.wait_for_function(
                    "n=>document.querySelectorAll('.rail .thumb').length===n",
                    arg=target,
                )
            assert before == page.locator(".rail .thumb .num").all_inner_texts()
    assert count >= 2
    title = page.locator(".stage .ed-lead h2").text_content()
    click("Templates")
    assert page.locator(".design-card").count() == 44
    click("Preview Column")
    assert page.locator(".design-proof h2").text_content() == title
    click("Next preview")
    click("Previous preview")
    click("Apply to deck")
    page.wait_for_selector(".stage .cover.split, .stage .form-split")
    if page.locator(".stage .cover.split").count():
        page.wait_for_selector('.stage .scene[src="/art/desert.jpg"]')
    page.get_by_label("Ask for a slide change").fill("Set title to A temporary edit")
    click("Preview change")
    click("Apply change")
    assert page.locator(".stage .ed-lead h2").text_content() == "A temporary edit"
    click("Undo")
    assert page.locator(".stage .ed-lead h2").text_content() == title
    click("Edit")
    click("Source index")
    page.get_by_placeholder("Search by file, location or text").fill(args.file.name)
    assert page.locator(".evidence-view .passages p").count()
    page.keyboard.press("Escape")
    click("Present")
    page.keyboard.press("ArrowRight")
    page.get_by_text("Replay", exact=True).click()
    page.keyboard.press("Escape")
    click("Export")
    for name in ("Editable PowerPoint", "PPTX", "PDF"):
        with page.expect_download(timeout=90000) as dl:
            click(name)
        assert dl.value.path().stat().st_size > 1000
        if name != "PDF":
            with ZipFile(dl.value.path()) as package:
                assert package.testzip() is None
                manifest = ET.fromstring(package.read("ppt/presentation.xml"))
                assert len(manifest.findall(".//{*}sldId")) == count
                first_slide = ET.fromstring(package.read("ppt/slides/slide1.xml"))
                assert first_slide.find(".//{*}pic") is not None
                for n in range(1, count + 1):
                    slide = ET.fromstring(package.read(f"ppt/slides/slide{n}.xml"))
                    if name == "Editable PowerPoint":
                        assert any(
                            (node.text or "").strip()
                            for node in slide.findall(".//{*}t")
                        )
                    else:
                        assert slide.find(".//{*}pic") is not None
                if name == "PPTX":
                    images = [
                        p
                        for p in package.namelist()
                        if p.startswith("ppt/media/") and p.endswith(".png")
                    ]
                    assert len(images) == count
                    for path in images:
                        with Image.open(BytesIO(package.read(path))) as picture:
                            assert (
                                max(ImageStat.Stat(picture.convert("RGB")).stddev) > 2
                            )
    click("Close")
    click("Review")
    click("Restore & recompose slide")
    page.wait_for_selector(".stage .editorial")
    click("Regenerate deck")
    page.wait_for_selector(".stage .editorial")
    click("Edit")
    page.locator(".inspector textarea").first.fill("Unverified 99123456")
    page.locator(".tabs").get_by_text("Review", exact=True).click()
    click("Recheck deck")
    page.wait_for_selector(".qa-flag")
    assert "Content changed" in page.locator(".inspector").inner_text()
    click("Back to decks")
    page.wait_for_selector(".deck-poster .editorial")
    assert page.locator(".deck-poster h2").first.text_content() == "Unverified 99123456"
    assert not errors, errors
    allowed = (
        ("/create", "/replan", "/resize") if args.slides else ("/create", "/replan")
    )
    assert all(url.endswith(allowed) for url in calls), calls
    print(f"Passed {count} slides. Model-free requests", calls)
    browser.close()
