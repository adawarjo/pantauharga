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
    # Tutup overlay autocomplete sebelumnya agar tidak menutupi field berikutnya.
    await page.keyboard.press('Escape')
    await page.wait_for_timeout(350)
    # Pertahankan selector lama bila masih ada; fallback ke input teks yang terlihat.
    field = page.locator(selector)
    if await field.count() == 0 or not await field.first.is_visible():
        candidates = page.locator("input[type='text']:visible, input:not([type]):visible")
        if await candidates.count() <= field_index:
            await page.screenshot(path=str(ROOT/'sp2kp-debug.png'), full_page=True)
            (ROOT/'sp2kp-debug.html').write_text(await page.content(), encoding='utf-8')
            raise RuntimeError(f'Input wilayah ke-{field_index + 1} tidak ditemukan.')
        field = candidates.nth(field_index)
    else:
        field = field.first

    await field.scroll_into_view_if_needed()
    await field.click(timeout=10000)
    await field.fill(value)
    await page.wait_for_timeout(900)

    # Vuetify autocomplete lazimnya memilih item pertama dengan ArrowDown + Enter.
    # Cara ini menghindari masalah klik pada elemen anak/overlay.
    try:
        await field.press('ArrowDown')
        await field.press('Enter')
        await page.wait_for_timeout(700)
        selected = ' '.join((await field.input_value()).split())
        if selected.casefold() == value.casefold():
            await page.keyboard.press('Escape')
            await page.wait_for_timeout(500)
            print(f'Wilayah dipilih melalui keyboard: {selected}')
            return
    except Exception as exc:
        print(f'Pemilihan keyboard tidak berhasil untuk {value}: {exc}')

    # Fallback: klik opsi yang teksnya sama persis, termasuk jika target berada
    # pada elemen anak di dalam item dropdown.
    options = page.locator(
        "[role='option']:visible, .v-overlay__content .v-list-item:visible, "
        ".v-overlay-container .v-list-item:visible, .v-list-item:visible"
    )
    for i in range(await options.count()):
        opt = options.nth(i)
        label = ' '.join((await opt.inner_text()).split())
        if label.casefold() == value.casefold():
            await opt.click(force=True, timeout=10000)
            await page.wait_for_timeout(700)
            selected = ' '.join((await field.input_value()).split())
            if selected.casefold() == value.casefold():
                await page.keyboard.press('Escape')
                await page.wait_for_timeout(500)
                print(f'Wilayah dipilih melalui opsi dropdown: {selected}')
                return
            raise RuntimeError(
                f'Opsi {value!r} diklik tetapi nilai input menjadi {selected!r}.'
            )

    await page.screenshot(path=str(ROOT/'sp2kp-debug.png'), full_page=True)
    (ROOT/'sp2kp-debug.html').write_text(await page.content(), encoding='utf-8')
    visible_options = []
    for i in range(min(await options.count(), 30)):
        visible_options.append(' '.join((await options.nth(i).inner_text()).split()))
    raise RuntimeError(
        f'Pilihan {value!r} terlihat/tidak terpilih. '
        f'Nilai input saat ini={await field.input_value()!r}; '
        f'opsi terlihat={visible_options}. HTML dan screenshot disimpan.'
    )

async def wait_table(page):
    # Beri waktu bagi request XHR dan tabel Vuetify untuk memperbarui hasil.
    await page.wait_for_timeout(1200)
    await page.locator('table tbody tr').first.wait_for(state='visible',timeout=20000)
    await page.wait_for_timeout(500)

async def scrape_range(start:date,end:date,completed_dates=None):
    results=[]
    checked_dates=[]
    completed_dates=completed_dates or set()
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
                if iso in completed_dates:
                    print(f'{iso}: dilewati, tanggal sudah dinyatakan lengkap')
                    current+=timedelta(days=1)
                    continue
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
                    # Tanggal baru dinyatakan selesai hanya jika tabel berhasil dimuat
                    # dan seluruh barisnya selesai diproses. Hari tanpa laporan juga dicatat.
                    checked_dates.append(iso)
                    if day_rows:
                        results.extend(day_rows)
                        print(f'{iso}: {len(day_rows)} komoditas berhasil dibaca; pemeriksaan lengkap')
                    else:
                        print(f'{iso}: tabel berhasil diperiksa, tidak ada harga yang dilaporkan')
                except Exception as e:
                    print(f'{iso}: gagal membaca data: {e}')
                    # Jangan menghentikan tanggal lain; simpan screenshot diagnostik.
                    await page.screenshot(path=str(ROOT/'sp2kp-debug.png'),full_page=True)
                current+=timedelta(days=1)
        finally:
            await browser.close()
    return results, checked_dates

async def main():
    today=datetime.now(WIB).date()
    # Backfill manual dimulai 1 Jan 2026; push terjadwal/perubahan kode hanya cek hari ini.
    default_start = '2026-01-01' if os.getenv('GITHUB_EVENT_NAME') in ('push', 'workflow_dispatch') else today.isoformat()
    start=date.fromisoformat(os.getenv('START_DATE') or default_start)
    end=date.fromisoformat(os.getenv('END_DATE') or today.isoformat())
    if end>today: end=today
    if start>end: raise ValueError(f'Rentang tanggal tidak valid: {start} s.d. {end}')

    old=load_json(HISTORY,{'schema_version':1,'records':[]})
    records=old.get('records',[])
    # Migrasi kompatibilitas: tanggal lama yang sudah memiliki record dianggap
    # sudah pernah selesai diambil. Tanggal baru memakai penanda completed_dates.
    record_dates={r.get('tanggal') for r in records if r.get('tanggal')}
    completed_dates=set(old.get('completed_dates', [])) | record_dates
    requested_days=(end-start).days+1
    missing_dates=sum(1 for offset in range(requested_days)
                      if (start+timedelta(days=offset)).isoformat() not in completed_dates)
    print(f'Rentang {start} s.d. {end}: {len(completed_dates)} tanggal lengkap; '
          f'{missing_dates} tanggal belum diperiksa sampai tuntas.')
    if missing_dates == 0:
        print('Semua tanggal dalam rentang sudah tersimpan. Tidak ada scraping ulang.')
        return
    rows, checked_dates=await scrape_range(start,end,completed_dates)
    if not rows and not checked_dates:
        print('Tidak ada tanggal yang berhasil diperiksa. JSON lama dipertahankan.')
        return
    now=datetime.now(WIB).isoformat()
    completed_dates.update(checked_dates)
    # Upsert per tanggal + pasar + komoditas agar scraping ulang tidak menggandakan data.
    by_key={(r.get('tanggal'),r.get('pasar'),r.get('komoditas')):r for r in records}
    for row in rows:
        by_key[(row['tanggal'],row.get('pasar'),row['komoditas'])]={**row,'diambil_pada':now}
    records=sorted(by_key.values(),key=lambda r:(r['tanggal'],r.get('pasar') or '',r['komoditas']))
    HISTORY.write_text(json.dumps({
        'schema_version':1,'status':'ok','wilayah':'Kabupaten Pekalongan',
        'sumber_utama':URL,'periode_diminta':{'mulai':start.isoformat(),'sampai':end.isoformat()},
        'generated_at':now,'jumlah_catatan':len(records),
        'completed_dates':sorted(completed_dates),'records':records,
        'catatan':'completed_dates berisi tanggal yang tabel SP2KP-nya berhasil diperiksa sampai selesai, termasuk hari tanpa laporan. Hanya harga yang benar-benar tampil yang disimpan.'
    },ensure_ascii=False,indent=2),encoding='utf-8')
    if not records:
        print(f'Pemeriksaan selesai: {len(checked_dates)} tanggal ditandai lengkap; belum ada record harga.')
        return
    # latest snapshot selalu memakai tanggal paling baru di seluruh history,
    # bukan tanggal paling baru yang kebetulan diambil pada proses backfill.
    latest_date=max(r['tanggal'] for r in records)
    latest=[r for r in records if r['tanggal']==latest_date]
    data=[]
    for r in latest:
        previous=[x for x in records
                  if x['tanggal']<latest_date
                  and x.get('pasar')==r.get('pasar')
                  and x['komoditas']==r['komoditas']]
        previous.sort(key=lambda x:x['tanggal'])
        pval=previous[-1]['harga'] if previous else None
        data.append({**r,'harga_sebelumnya':pval,
                     'perubahan':round(r['harga']-pval,2) if pval is not None else None})
    LATEST.write_text(json.dumps({
        'status':'ok','sumber':'SP2KP Kemendag','wilayah':'Kabupaten Pekalongan',
        'tanggal_data':latest_date,'diambil_pada':now,'data':data,
        'catatan':'Harga terbaru berdasarkan tanggal paling akhir yang memiliki laporan.'
    },ensure_ascii=False,indent=2),encoding='utf-8')
    print(f'Selesai: {len(rows)} record baru/terbarui; {len(checked_dates)} tanggal diperiksa; '
          f'{len(records)} record tersimpan; {len(completed_dates)} tanggal ditandai lengkap; '
          f'tanggal terbaru {latest_date}.')

if __name__=='__main__':
    asyncio.run(main())
