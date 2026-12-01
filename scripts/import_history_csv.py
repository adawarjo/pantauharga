"""
Impor ekspor CSV resmi SP2KP ke data/history.json.
Format kolom wajib: tanggal, komoditas, harga.
Opsional: pasar, satuan, wilayah.
Tanggal menerima YYYY-MM-DD atau DD-MM-YYYY.
Contoh: python scripts/import_history_csv.py ekspor_sp2kp.csv
"""
import csv, json, sys
from datetime import datetime
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
DB=ROOT/'data'/'history.json'
START='2026-11-01'
END=datetime.now().astimezone().date().isoformat()

def norm_date(s):
    s=(s or '').strip()
    for fmt in ('%Y-%m-%d','%d-%m-%Y','%d/%m/%Y'):
        try: return datetime.strptime(s,fmt).date().isoformat()
        except ValueError: pass
    raise ValueError(f'Tanggal tidak dikenal: {s}')

def main():
    if len(sys.argv)!=2:
        raise SystemExit('Pemakaian: python scripts/import_history_csv.py file.csv')
    path=Path(sys.argv[1])
    db=json.loads(DB.read_text(encoding='utf-8'))
    records=db.get('records',[])
    added=0
    with path.open(encoding='utf-8-sig',newline='') as f:
        reader=csv.DictReader(f)
        if not reader.fieldnames: raise SystemExit('CSV tidak memiliki header.')
        for raw in reader:
            row={str(k).strip().lower(): (v or '').strip() for k,v in raw.items() if k}
            date=norm_date(row.get('tanggal'))
            if not START<=date<=END: continue
            commodity=row.get('komoditas') or row.get('nama_komoditas')
            price_raw=(row.get('harga') or '').replace('Rp','').replace('rp','').replace('.','').replace(',','.').strip()
            if not commodity or not price_raw: continue
            price=float(price_raw)
            if price<=0: continue
            item={'tanggal':date,'wilayah':row.get('wilayah') or 'Kabupaten Pekalongan',
                  'pasar':row.get('pasar') or None,'komoditas':commodity,
                  'harga':price,'satuan':row.get('satuan') or None,
                  'sumber':'Ekspor resmi SP2KP (impor CSV)','diambil_pada':datetime.now().astimezone().isoformat()}
            if item['wilayah'].strip().lower() not in ('kabupaten pekalongan','kab. pekalongan'):
                continue
            key=(date,item['pasar'],commodity)
            records=[x for x in records if (x.get('tanggal'),x.get('pasar'),x.get('komoditas'))!=key]
            records.append(item); added+=1
    records.sort(key=lambda x:(x['tanggal'],x.get('pasar') or '',x['komoditas']))
    db.update({'status':'berisi_data_historis_impor','records':records,'jumlah_catatan':len(records),
               'periode_diminta':{'mulai':START,'sampai':END},
               'generated_at':datetime.now().astimezone().isoformat()})
    DB.write_text(json.dumps(db,ensure_ascii=False,indent=2),encoding='utf-8')
    print(f'{added} catatan diimpor; total database {len(records)} catatan.')

if __name__=='__main__': main()
