"""デジタル野帳 ブラウザでの動作確認

使い方:  python3 tests/e2e_test.py
必要なもの: pip install playwright && playwright install chromium

送信先は模擬（https://example.com/exec）に差し替えて、送られた中身を確認する。
"""
import asyncio
import json
import sys
from pathlib import Path

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[1]
APP = (ROOT / "docs" / "index.html").as_uri()
MOCK = "https://example.com/exec"
failures = []


def check(name, cond, detail=""):
    print(("  OK  " if cond else "  NG  ") + name + (f"  ({detail})" if detail and not cond else ""))
    if not cond:
        failures.append(name)


async def scrub(pg, sel, dx, step=3, wait=20):
    box = await pg.locator(sel).bounding_box()
    y = box["y"] + box["height"] / 2
    x0 = box["x"] + box["width"] / 2
    await pg.mouse.move(x0, y)
    await pg.mouse.down()
    for k in range(max(1, abs(dx) // step)):
        await pg.mouse.move(x0 + (k + 1) * (step if dx > 0 else -step), y)
        await pg.wait_for_timeout(wait)
    await pg.mouse.up()


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        ctx = await browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
        pg = await ctx.new_page()
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
        posts = []

        async def handle(route):
            body = json.loads(route.request.post_data)
            posts.append(body)
            ok = body.get("key") == "kai"
            await route.fulfill(status=200, content_type="application/json",
                                body=json.dumps({"ok": True} if ok else {"ok": False, "error": "auth"}))

        await pg.route(MOCK, handle)
        await pg.goto(APP)

        print("共通事項")
        await pg.click("#beginBtn")
        check("必須項目が空だと始められない", "すべて入れて" in (await pg.text_content("#startMsg")))
        for i, v in [("cSite", "〇〇川"), ("cSpecies", "マツカサガイ"), ("cMeasurer", "田中"), ("cOperator", "ほくほく")]:
            await pg.fill("#" + i, v)
        await pg.click("#itemSel button[data-k=weight]")
        await pg.click("#startGear")
        await pg.fill("#sUrl", MOCK)
        await pg.fill("#sKey", "kai")
        await pg.click("#saveBtn")
        check("設定から戻っても入力が残る", await pg.input_value("#cSite") == "〇〇川")
        await pg.click("#beginBtn")
        await pg.wait_for_timeout(200)
        check("測定画面に入る", await pg.is_visible("#measure"))

        print("測定")
        check("最初は殻長 50.00", await pg.text_content("#val") == "50.00")
        await scrub(pg, "#pad", 100)
        v = float(await pg.text_content("#val"))
        check("ゆっくりこすると少しだけ増える", 50.05 <= v <= 50.6, str(v))
        await pg.click("#ok")
        await pg.wait_for_timeout(800)
        check("次は重さ", await pg.text_content("#valLab") == "重さ")
        await pg.click("#undo")
        check("1つ戻るで殻長へ", await pg.text_content("#valLab") == "殻長")
        await pg.click("#ok")
        await pg.wait_for_timeout(800)
        await pg.click("#ok")
        await pg.wait_for_timeout(1500)
        check("記録してNo.2へ", await pg.text_content("#no") == "2")
        check("次の個体の初期値＝直前の値", float(await pg.text_content("#val")) == v)
        await pg.click("#ok"); await pg.wait_for_timeout(800)
        await pg.click("#ok"); await pg.wait_for_timeout(1500)
        await pg.click("#undo"); await pg.click("#undo"); await pg.wait_for_timeout(1500)
        check("直前の取消でNo.2に戻る", await pg.text_content("#no") == "2")
        sent = [r for b in posts for r in b["records"]]
        check("記録が送信された", len(sent) >= 1 and "length" in sent[0]["values"] and "weight" in sent[0]["values"])

        print("修正・削除")
        await pg.click("#gear")
        await pg.click("#listBtn")
        await pg.click("#recList button >> nth=0")
        await pg.click("#eSteps button[data-k=weight]")
        await scrub(pg, "#ePad", 60)
        await pg.click("#eSave")
        await pg.wait_for_timeout(1500)
        st = await pg.evaluate("JSON.parse(localStorage.getItem('shellLength.v1'))")
        rec = st["records"][-1]
        check("修正前の値と修正日時が残る", rec.get("origValues") and rec.get("editedAt"))
        check("修正が送られた", any(b.get("updates") for b in posts))
        await pg.click("#recList button >> nth=0")
        await pg.click("#eDel")
        await pg.wait_for_timeout(1500)
        check("削除が送られた", any(b.get("deletes") for b in posts))

        print("結果チェック・表示")
        await pg.click("#listBack")
        await pg.click("#resultsBtn")
        await pg.wait_for_timeout(200)
        check("結果チェックが開く", await pg.is_visible("#results"))
        await pg.click("#themeBtn2" if await pg.is_visible("#themeBtn2") else "#resBack")
        if not await pg.evaluate("document.body.classList.contains('clear')"):
            await pg.click("#themeSeg button[data-theme=clear]")
        check("くっきり表示に切り替わる", await pg.evaluate("document.body.classList.contains('clear')"))
        await pg.reload()
        check("表示の選択が保存される", await pg.evaluate("document.body.classList.contains('clear')"))

        print("合言葉違い")
        await pg.click("#startGear")
        await pg.fill("#sKey", "wrong")
        await pg.click("#testBtn")
        await pg.wait_for_timeout(300)
        check("合言葉違いを知らせる", "一致しません" in (await pg.text_content("#setMsg")))

        check("画面のエラーなし", not errors, "; ".join(errors))
        await browser.close()

    print()
    print("すべて OK" if not failures else f"NG {len(failures)}件: " + ", ".join(failures))
    sys.exit(1 if failures else 0)


asyncio.run(main())
