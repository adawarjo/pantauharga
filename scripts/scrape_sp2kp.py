"""
Scraper awal SP2KP.
SP2KP tidak menyediakan API publik terdokumentasi. Selector halaman dapat berubah.
Script sengaja gagal tertutup bila struktur halaman tidak terbaca; tidak membuat harga contoh.
"""
import asyncio, json, re
from datetime import datetime, timezone
from pathlib import Path
from playwright.async_api import async_playwright

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'data'/'latest.json'
URL='https://sp2kp.kemendag.go.id/'
TARGETS=('kabupaten pekalongan','kab. pekalongan')

def num(s):
    s=re.sub(r'[^0-9,.-]','',s.strip()).replace('.','').replace(',','.')
    try: return float(s)
    except: return None

async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True)
        page=await browser.new_page(locale='id-ID')
        await page.goto(URL,wait_until='domcontentloaded',timeout=90000)
        await page.wait_for_timeout(12000)
        selects=page.locator('select')
        found=False
        for i in range(await selects.count()):
            sel=selects.nth(i)
            opts=await sel.locator('option').all_text_contents()
            match=next((x.strip() for x in opts if x.strip().lower() in TARGETS),None)
            if match:
                await sel.select_option(label=match); found=True
                await page.wait_for_timeout(5000)
        if not found:
            await page.screenshot(path=str(ROOT/'sp2kp-debug.png'),full_page=True)
            await browser.close()
            raise RuntimeError('Pilihan Kabupaten Pekalongan tidak ditemukan. Screenshot sp2kp-debug.png dibuat untuk pemeriksaan.')
        tables=page.locator('table')
        rows=[]
        for ti in range(await tables.count()):
            trs=tables.nth(ti).locator('tr')
            for ri in range(await trs.count()):
                cells=await trs.nth(ri).locator('th,td').all_text_contents()
                cells=[re.sub(r'\\s+',' ',x).strip() for x in cells]
                if len(cells)>=2: rows.append(cells)
        await page.screenshot(path=str(ROOT/'sp2kp-debug.png'),full_page=True)
        await browser.close()
    parsed=[]
    for row in rows:
        price=next((x for x in (num(v) for v in row[1:]) if x is not None and x>=100),None)
        name=row[0]
        if price is not None and len(name)>2 and not re.search(r'total|rata.?rata|tanggal|komoditas',name,re.I):
            parsed.append({"komoditas":name,"harga":price,"satuan":""})
    if not parsed: raise RuntimeError('Tabel terbuka, tetapi format harga belum dikenali. Periksa sp2kp-debug.png.')
    today=datetime.now().astimezone().date().isoformat()
    now=datetime.now(timezone.utc).isoformat()
    old={}
    if OUT.exists():
        try: old=json.loads(OUT.read_text(encoding='utf-8'))
        except: pass
    previous={x['komoditas']:x for x in old.get('data',[])}
    data=[]
    for x in parsed:
        prev=previous.get(x['komoditas'])
        x.update({"tanggal":today,"kabupaten":"Kabupaten Pekalongan",
                  "harga_sebelumnya":prev.get('harga') if prev else None,
                  "perubahan":round(x['harga']-prev['harga'],2) if prev else None})
        data.append(x)
    history=old.get('history',{})
    for x in data:
        h=history.setdefault(x['komoditas'],[])
        h=[z for z in h if z.get('tanggal')!=today]
        h.append({"tanggal":today,"harga":x['harga']})
        history[x['komoditas']]=sorted(h,key=lambda z:z['tanggal'])[-90:]
    payload={"status":"ok","sumber":"SP2KP Kementerian Perdagangan",
             "wilayah":"Kabupaten Pekalongan","tanggal_data":today,
             "diambil_pada":now,"data":data,"history":history,
             "catatan":"Data hasil pembacaan otomatis. Verifikasi tanggal dan pasar pada sumber resmi."}
    OUT.write_text(json.dumps(payload,ensure_ascii=False,indent=2),encoding='utf-8')
    print(f'Berhasil menyimpan {len(data)} baris untuk Kabupaten Pekalongan.')

if __name__=='__main__': asyncio.run(main())
