"""
SP2KP scraper Kabupaten Pekalongan.\nRunner target: Ubuntu 24.04 for stable Playwright Chromium support.
Mengikuti alur UI SP2KP publik: pilih provinsi, kabupaten, rentang tanggal,
lalu baca tabel komoditas. Tidak memakai data contoh dan tidak mengisi tanggal kosong.
"""
import asyncio, json, re, os
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo
from playwright.async_api import async_playwright

ROOT=Path(__file__).resolve().parents[1]
LATEST=ROOT/'data'/'latest.json'
HISTORY=ROOT/'data'/'history.json'
URL='https://sp2kp.kemendag.go.id'
PROVINCE='Jawa Tengah'
DISTRICT='Kab. Pekalongan'
WIB=ZoneInfo('Asia/Jakarta')

def parse_price(raw):
    s=(raw or '').strip().replace('Rp','').replace('rp','').replace(' ','')
    if not s or s in ('-','—'): return None
    # SP2KP tampilan Indonesia: 12.500 atau 12.500,50
    s=s.replace('.','').replace(',','.')
    try:
        value=float(re.sub(r'[^0-9.-]','',s))
        return value if value>0 else None
    except ValueError: return None

def load_json(path, default):
    try: return json.loads(path.read_text(encoding='utf-8'))
    except (OSError,ValueError): return default

async def choose_autocomplete(page, selector, value, field_index):
    # ID input Vuetify dapat berubah antar build. Utamakan selector lama,
    # lalu temukan combobox berdasarkan atribut aksesibilitas, lalu input teks.
    field = page.locator(selector)
    try:
        if await field.count() == 0 or not await field.first.is_visible():
            raise RuntimeError('selector lama tidak tersedia')
        field = field.first
    except Exception:
        candidates = page.locator(
            "input[role='combobox']:visible, input[aria-autocomplete]:visible"
        )
        if await candidates.count() <= field_index:
            candidates = page.locator(
                "input[type='text']:visible, input:not([type]):visible"
            )
        if await candidates.count() <= field_index:
            await page.screenshot(path=str(ROOT/'sp2kp-debug.png'), full_page=True)
            (ROOT/'sp2kp-debug.html').write_text(await page.content(), encoding='utf-8')
            raise RuntimeError(
                f'Tidak menemukan field wilayah ke-{field_index + 1}. '
                f'Jumlah input terlihat: {await page.locator("input:visible").count()}. '
                'HTML dan screenshot diagnostik disimpan.'
            )
        field = candidates.nth(field_index)

    await field.click()
    await field.fill(value)
    await page.wait_for_timeout(1000)
    options = page.locator(
        "[role='option']:visible, .v-overlay__content .v-list-item:visible, "
        ".v-overlay-container .v-list-item:visible, .v-list-item:visible"
    )
    count = await options.count()
    wanted = ' '.join(value.split()).casefold()
    for i in range(count):
        opt = options.nth(i)
        try:
            label = ' '.join((await opt.inner_text()).split())
            if label.casefold() == wanted:
                await opt.click()
                await page.wait_for_timeout(800)
                return
        except Exception:
            continue

    await page.screenshot(path=str(ROOT/'sp2kp-debug.png'), full_page=True)
    (ROOT/'sp2kp-debug.html').write_text(await page.content(), encoding='utf-8')
    visible_inputs = []
    for i in range(await page.locator('input:visible').count()):
        item = page.locator('input:visible').nth(i)
        visible_inputs.append({
            'type': await item.get_attribute('type'),
            'role': await item.get_attribute('role'),
            'placeholder': await item.get_attribute('placeholder'),
            'aria-label': await item.get_attribute('aria-label'),
            'value': await item.input_value()
        })
    visible_options = []
    for i in range(min(count, 30)):
        try:
            visible_options.append(' '.join((await options.nth(i).inner_text()).split()))
        except Exception:
            pass
    raise RuntimeError(
        f'Pilihan {value!r} tidak ditemukan. Selector awal={selector}; '
        f'input terlihat={visible_inputs}; opsi terlihat={visible_options}. '
        'HTML dan screenshot diagnostik disimpan.'
    )

async def wait_table(page):
    # Beri waktu bagi request XHR dan tabel Vuetify untuk memperbarui hasil.
    await page.wait_for_timeout(1200)
    await page.locator('table tbody tr').first.wait_for(state='visible',timeout=20000)
    await page.wait_for_timeout(500)

async def scrape_range(start:date,end:date):
    results=[]
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True)
        page=await browser.new_page(locale='id-ID',timezone_id='Asia/Jakarta',
            user_agent='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124 Safari/537.36')
        try:
            await page.goto(URL,wait_until='domcontentloaded',timeout=120000)
            await page.wait_for_timeout(2500)
            await choose_autocomplete(page,'#input-20',PROVINCE,0)
            await choose_autocomplete(page,'#input-23',DISTRICT,1)
            # Pastikan yang dipilih kabupaten, bukan Kota Pekalongan.
            selected=await page.locator('#input-23').input_value()
            if selected.strip().lower() not in (DISTRICT.lower(),'kabupaten pekalongan'):
                raise RuntimeError(f'Wilayah terpilih tidak cocok: {selected!r}')
            dates=page.locator("input[type='date']")
            if await dates.count()<2:
                raise RuntimeError('Input tanggal awal/akhir tidak ditemukan di SP2KP.')
            current=start
            while current<=end:
                iso=current.isoformat()
                await dates.nth(0).fill(iso)
                await dates.nth(1).fill(iso)
                await dates.nth(1).press('Tab')
                try:
                    await wait_table(page)
                    table_rows=page.locator('table tbody tr')
                    n=await table_rows.count()
                    day_rows=[]
                    for i in range(n):
                        row=table_rows.nth(i)
                        cls=(await row.get_attribute('class')) or ''
                        if 'child-row' in cls: continue
                        cells=row.locator('td')
                        if await cells.count()<3: continue
                        commodity=' '.join((await cells.nth(0).inner_text()).split())
                        unit=' '.join((await cells.nth(1).inner_text()).split())
                        raw=' '.join((await cells.nth(2).inner_text()).split())
                        price=parse_price(raw)
                        if not commodity or commodity.lower() in ('komoditas','total'): continue
                        if price is None: continue
                        day_rows.append({'tanggal':iso,'wilayah':'Kabupaten Pekalongan',
                            'provinsi':PROVINCE,'kabupaten':'Kabupaten Pekalongan',
                            'pasar':None,'komoditas':commodity,'harga':price,'satuan':unit,
                            'sumber':'SP2KP Kemendag'})
                    if day_rows:
                        results.extend(day_rows)
                        print(f'{iso}: {len(day_rows)} komoditas berhasil dibaca')
                    else:
                        print(f'{iso}: tidak ada harga yang dilaporkan pada tabel')
                except Exception as e:
                    print(f'{iso}: gagal membaca data: {e}')
                    # Jangan menghentikan tanggal lain; simpan screenshot diagnostik.
                    await page.screenshot(path=str(ROOT/'sp2kp-debug.png'),full_page=True)
                current+=timedelta(days=1)
        finally:
            await browser.close()
    return results

async def main():
    today=datetime.now(WIB).date()
    default_start = '2026-01-01' if os.getenv('GITHUB_EVENT_NAME') in ('push', 'workflow_dispatch') else today.isoformat()\n    start=date.fromisoformat(os.getenv('START_DATE') or default_start)
    end=date.fromisoformat(os.getenv('END_DATE') or today.isoformat())
    if end>today: end=today
    if start>end: raise ValueError(f'Rentang tanggal tidak valid: {start} s.d. {end}')
    rows=await scrape_range(start,end)
    if not rows:
        raise RuntimeError('SP2KP tidak mengembalikan satu pun harga valid. Database tidak diubah.')
    now=datetime.now(WIB).isoformat()
    old=load_json(HISTORY,{'schema_version':1,'records':[]})
    records=old.get('records',[])
    # Upsert per tanggal + pasar + komoditas agar scraping ulang tidak menggandakan data.
    by_key={(r.get('tanggal'),r.get('pasar'),r.get('komoditas')):r for r in records}
    for row in rows:
        by_key[(row['tanggal'],row.get('pasar'),row['komoditas'])]={**row,'diambil_pada':now}
    records=sorted(by_key.values(),key=lambda r:(r['tanggal'],r.get('pasar') or '',r['komoditas']))
    HISTORY.write_text(json.dumps({
        'schema_version':1,'status':'ok','wilayah':'Kabupaten Pekalongan',
        'sumber_utama':URL,'periode_diminta':{'mulai':start.isoformat(),'sampai':end.isoformat()},
        'generated_at':now,'jumlah_catatan':len(records),'records':records,
        'catatan':'Hanya catatan harga yang benar-benar tampil di SP2KP yang disimpan; tanggal kosong tidak diisi.'
    },ensure_ascii=False,indent=2),encoding='utf-8')
    # latest snapshot: tanggal paling baru yang memiliki record.
    latest_date=max(r['tanggal'] for r in rows)
    latest=[r for r in records if r['tanggal']==latest_date]
    previous_date=max((r['tanggal'] for r in records if r['tanggal']<latest_date),default=None)
    prev={(r.get('pasar'),r['komoditas']):r['harga'] for r in records if r['tanggal']==previous_date}
    data=[]
    for r in latest:
        pval=prev.get((r.get('pasar'),r['komoditas']))
        data.append({**r,'harga_sebelumnya':pval,
                     'perubahan':round(r['harga']-pval,2) if pval is not None else None})
    LATEST.write_text(json.dumps({
        'status':'ok','sumber':'SP2KP Kemendag','wilayah':'Kabupaten Pekalongan',
        'tanggal_data':latest_date,'diambil_pada':now,'data':data,
        'catatan':'Harga terbaru berdasarkan tanggal paling akhir yang memiliki laporan.'
    },ensure_ascii=False,indent=2),encoding='utf-8')
    print(f'Selesai: {len(rows)} record diambil; {len(records)} record tersimpan; tanggal terbaru {latest_date}.')

if __name__=='__main__':
    asyncio.run(main())
