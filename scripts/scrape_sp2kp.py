"""
Pengambil data SP2KP untuk Kabupaten Pekalongan.
Tidak membuat harga dummy. Arsip historis hanya berisi catatan yang benar-benar
berhasil dibaca dari SP2KP atau diimpor dari ekspor resmi.
"""
import asyncio, csv, json, re
from datetime import datetime, timezone
from pathlib import Path
from playwright.async_api import async_playwright

ROOT=Path(__file__).resolve().parents[1]
LATEST=ROOT/'data'/'latest.json'
HISTORY=ROOT/'data'/'history.json'
URL='https://sp2kp.kemendag.go.id/'
START='2026-11-01'
END=datetime.now().astimezone().date().isoformat()
TARGETS=('kabupaten pekalongan','kab. pekalongan')

def load_json(path, default):
    try: return json.loads(path.read_text(encoding='utf-8'))
    except (OSError, ValueError): return default

def to_number(value):
    s=re.sub(r'[^0-9,.-]','',str(value).strip()).replace('.','').replace(',','.')
    try: return float(s)
    except ValueError: return None

async def scrape():
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True)
        page=await browser.new_page(locale='id-ID')
        await page.goto(URL,wait_until='domcontentloaded',timeout=90000)
        await page.wait_for_timeout(10000)
        found=False
        for i in range(await page.locator('select').count()):
            sel=page.locator('select').nth(i)
            opts=await sel.locator('option').all_text_contents()
            label=next((x.strip() for x in opts if x.strip().lower() in TARGETS),None)
            if label:
                await sel.select_option(label=label)
                found=True
        if not found:
            await page.screenshot(path=str(ROOT/'sp2kp-debug.png'),full_page=True)
            await browser.close()
            raise RuntimeError('Filter Kabupaten Pekalongan tidak ditemukan; periksa sp2kp-debug.png.')
        await page.wait_for_timeout(5000)
        rows=[]
        for ti in range(await page.locator('table').count()):
            table=page.locator('table').nth(ti)
            for ri in range(await table.locator('tr').count()):
                cells=await table.locator('tr').nth(ri).locator('th,td').all_text_contents()
                cells=[re.sub(r'\\s+',' ',v).strip() for v in cells]
                if len(cells)>=2: rows.append(cells)
        await page.screenshot(path=str(ROOT/'sp2kp-debug.png'),full_page=True)
        await browser.close()
    result=[]
    for row in rows:
        price=next((n for n in (to_number(v) for v in row[1:]) if n is not None and n>=100),None)
        name=row[0]
        if price is not None and len(name)>2 and not re.search(r'total|rata.?rata|tanggal|komoditas',name,re.I):
            result.append({"komoditas":name,"harga":price,"satuan":None,"pasar":None})
    if not result:
        raise RuntimeError('Tabel terbaca tetapi format harga tidak dikenali. Tidak ada data yang ditulis.')
    return result

async def main():
    rows=await scrape()
    today=datetime.now().astimezone().date().isoformat()
    now=datetime.now(timezone.utc).isoformat()
    old_latest=load_json(LATEST,{})
    old_history=load_json(HISTORY,{"schema_version":1,"wilayah":"Kabupaten Pekalongan","records":[]})
    records=old_history.get('records',[])
    # Preserve actual existing historical records; replace only today's exact item keys.
    for row in rows:
        key=(today,row.get('pasar'),row['komoditas'])
        records=[r for r in records if (r.get('tanggal'),r.get('pasar'),r.get('komoditas'))!=key]
        records.append({"tanggal":today,"wilayah":"Kabupaten Pekalongan",**row,
                        "sumber":"SP2KP Kemendag","diambil_pada":now})
    records.sort(key=lambda r:(r.get('tanggal',''),r.get('pasar') or '',r.get('komoditas','')))
    history={
        "schema_version":1,"status":"berisi_data_terverifikasi",
        "wilayah":"Kabupaten Pekalongan","sumber_utama":URL,
        "periode_diminta":{"mulai":START,"sampai":END},
        "generated_at":now,"jumlah_catatan":len(records),"records":records,
        "catatan":"Hanya tanggal dengan catatan SP2KP yang berhasil dibaca atau diimpor yang ditampilkan. Tidak ada interpolasi harga."
    }
    previous={}
    for r in old_latest.get('data',[]): previous[r.get('komoditas')]=r
    latest=[]
    for row in rows:
        prev=previous.get(row['komoditas'])
        latest.append({**row,"tanggal":today,"kabupaten":"Kabupaten Pekalongan",
                       "harga_sebelumnya":prev.get('harga') if prev else None,
                       "perubahan":round(row['harga']-prev['harga'],2) if prev and prev.get('harga') is not None else None})
    LATEST.write_text(json.dumps({"status":"ok","sumber":"SP2KP Kemendag","wilayah":"Kabupaten Pekalongan",
        "tanggal_data":today,"diambil_pada":now,"data":latest,"catatan":"Harga berasal dari pembacaan portal SP2KP."},
        ensure_ascii=False,indent=2),encoding='utf-8')
    HISTORY.write_text(json.dumps(history,ensure_ascii=False,indent=2),encoding='utf-8')
    print(f'{len(latest)} harga terbaru; total {len(records)} catatan historis.')

if __name__=='__main__':
    asyncio.run(main())
