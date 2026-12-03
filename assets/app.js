const DATA_URL='data/latest.json';
let allRows=[],history={},chart=null;
const rupiah=n=>n==null?'—':new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(Number(n));
const numberFmt=n=>new Intl.NumberFormat('id-ID').format(n);
const dateFmt=s=>s?new Date(s+'T00:00:00').toLocaleDateString('id-ID',{day:'2-digit',month:'short',year:'numeric'}):'—';
const dateTimeFmt=s=>s?new Date(s).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short'}):'—';
const statusOf=r=>r.perubahan==null?'na':r.perubahan>0?'naik':r.perubahan<0?'turun':'stabil';
const percentOf=r=>r.harga_sebelumnya>0&&r.perubahan!=null?(r.perubahan/r.harga_sebelumnya)*100:null;
function esc(s){return String(s??'').replace(/[&<>\"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;'}[c]))}
function statusLabel(s){return ({naik:'Naik',turun:'Turun',stabil:'Stabil',na:'Belum ada pembanding'})[s]||s}
function render(){
 const q=document.querySelector('#search').value.toLowerCase(),f=document.querySelector('#trendFilter').value;
 const rows=allRows.filter(r=>String(r.komoditas).toLowerCase().includes(q)&&(!f||statusOf(r)===f));
 document.querySelector('#priceRows').innerHTML=rows.length?rows.map(r=>{
  const st=statusOf(r),pct=percentOf(r),diff=r.perubahan;
  return '<tr><td class="fw-semibold">'+esc(r.komoditas)+'</td><td>'+esc(r.satuan||'—')+'</td><td class="text-end price">'+rupiah(r.harga)+'</td><td class="text-end '+(diff>0?'text-danger':diff<0?'text-success':'')+'">'+(diff==null?'—':(diff>0?'+':'')+rupiah(diff))+'</td><td class="text-end">'+(pct==null?'—':(pct>0?'+':'')+pct.toLocaleString('id-ID',{maximumFractionDigits:2})+'%')+'</td><td><span class="status '+st+'">'+statusLabel(st)+'</span></td></tr>';
 }).join(''):'<tr><td colspan="6" class="text-center text-secondary py-4">Tidak ada data yang cocok.</td></tr>';
}
function renderMovers(){
 const valid=allRows.filter(r=>percentOf(r)!=null);
 const make=(r,kind)=>'<div class="mover-row"><div class="mover-name">'+esc(r.komoditas)+'<small>'+rupiah(r.harga_sebelumnya)+' → '+rupiah(r.harga)+'</small></div><div class="mover-change '+kind+'">'+(percentOf(r)>0?'+':'')+percentOf(r).toLocaleString('id-ID',{maximumFractionDigits:2})+'%<small>'+(r.perubahan>0?'+':'')+rupiah(r.perubahan)+'</small></div></div>';
 document.querySelector('#topUp').innerHTML=valid.filter(r=>r.perubahan>0).sort((a,b)=>percentOf(b)-percentOf(a)).slice(0,5).map(r=>make(r,'up')).join('')||'<div class="text-secondary small">Tidak ada kenaikan yang tercatat.</div>';
 document.querySelector('#topDown').innerHTML=valid.filter(r=>r.perubahan<0).sort((a,b)=>percentOf(a)-percentOf(b)).slice(0,5).map(r=>make(r,'down')).join('')||'<div class="text-secondary small">Tidak ada penurunan yang tercatat.</div>';
}
function showHistory(name){
 const raw=history[name]||[],period=document.querySelector('#periodSelect').value;
 const last=raw.length?new Date(raw[raw.length-1].tanggal+'T00:00:00'):null;
 const cutoff=period==='all'||!last?null:new Date(last.getTime()-Number(period)*86400000);
 const h=raw.filter(x=>!cutoff||new Date(x.tanggal+'T00:00:00')>=cutoff);
 if(chart)chart.destroy();
 chart=new Chart(document.querySelector('#historyChart'),{type:'line',data:{labels:h.map(x=>dateFmt(x.tanggal)),datasets:[{label:name,data:h.map(x=>x.harga),borderColor:'#1f6fae',backgroundColor:'#1f6fae20',fill:true,tension:.25,pointRadius:h.length>80?0:2,pointHoverRadius:5}]},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>rupiah(c.parsed.y)}}},scales:{x:{ticks:{maxTicksLimit:8}},y:{ticks:{callback:v=>'Rp '+numberFmt(v)}}}}});
 const values=h.map(x=>Number(x.harga)).filter(Number.isFinite),avg=values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
 document.querySelector('#historyStats').innerHTML=[['Terendah',values.length?rupiah(Math.min(...values)):'—'],['Tertinggi',values.length?rupiah(Math.max(...values)):'—'],['Rata-rata',avg==null?'—':rupiah(avg)]].map(x=>'<div class="col-4"><div class="mini-stat"><span>'+x[0]+'</span><strong>'+x[1]+'</strong></div></div>').join('');
}
function csv(){
 const head=['tanggal','kabupaten','komoditas','harga','satuan','harga_sebelumnya','perubahan','perubahan_persen'];
 const lines=[head,...allRows.map(r=>[r.tanggal||'',r.kabupaten||'Kabupaten Pekalongan',r.komoditas,r.harga,r.satuan||'',r.harga_sebelumnya??'',r.perubahan??'',percentOf(r)??''])];
 const content=lines.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\r\n');
 const a=document.createElement('a'),url=URL.createObjectURL(new Blob(['\ufeff'+content],{type:'text/csv;charset=utf-8'}));a.href=url;a.download='pantauharga-pekalongan.csv';a.click();URL.revokeObjectURL(url);
}
async function init(){
 try{
  const [res,hres]=await Promise.all([fetch(DATA_URL+'?v='+Date.now()),fetch('data/history.json?v='+Date.now())]);
  if(!res.ok)throw Error('File data terbaru belum tersedia.');
  const d=await res.json(),hd=hres.ok?await hres.json():{};
  allRows=d.data||[];history={};
  (hd.records||[]).forEach(r=>{(history[r.komoditas]??=[]).push({tanggal:r.tanggal,harga:r.harga})});
  Object.values(history).forEach(a=>a.sort((x,y)=>x.tanggal.localeCompare(y.tanggal)));
  const up=allRows.filter(x=>x.perubahan>0).length,down=allRows.filter(x=>x.perubahan<0).length,stable=allRows.filter(x=>x.perubahan===0).length,na=allRows.filter(x=>x.perubahan==null).length;
  const days=new Set((hd.records||[]).map(r=>r.tanggal)).size,recordCount=hd.records?.length||0;
  document.querySelector('#dateValue').textContent=dateFmt(d.tanggal_data);
  document.querySelector('#countValue').textContent=allRows.length;
  document.querySelector('#upValue').textContent=up;
  document.querySelector('#downValue').textContent=down;
  document.querySelector('#stableValue').textContent=stable;
  document.querySelector('#naValue').textContent=na;
  document.querySelector('#recordsValue').textContent=numberFmt(recordCount);
  document.querySelector('#daysValue').textContent=numberFmt(days);
  document.querySelector('#freshnessValue').textContent='Pengambilan: '+dateTimeFmt(hd.generated_at||d.diambil_pada);
  document.querySelector('#sourceInfo').innerHTML='<span>Sumber: '+esc(d.sumber||'SP2KP Kemendag')+' · Wilayah: '+esc(d.wilayah||'Kabupaten Pekalongan')+'</span><span>Periode riwayat: '+dateFmt(hd.periode_diminta?.mulai)+' – '+dateFmt(hd.periode_diminta?.sampai)+' · Diperbarui: '+dateTimeFmt(hd.generated_at)+'</span>';
  const alert=document.querySelector('#alert');alert.className='alert alert-success';alert.textContent='Data berhasil dimuat. Tanggal harga terbaru '+dateFmt(d.tanggal_data)+'. Data historis menampilkan '+numberFmt(days)+' hari laporan dari '+numberFmt(recordCount)+' catatan.';
  render();renderMovers();
  const s=document.querySelector('#commoditySelect');
  [...new Set(allRows.map(r=>r.komoditas).concat(Object.keys(history)))].sort().forEach(name=>s.add(new Option(name,name)));
  if(s.options.length>1){s.value=allRows[0]?.komoditas||s.options[1].value;showHistory(s.value)}
  if(!hres.ok){document.querySelector('#alert').className='alert alert-warning';document.querySelector('#alert').textContent+=' File riwayat belum dapat dimuat; grafik historis mungkin kosong.'}
 }catch(e){document.querySelector('#alert').className='alert alert-warning';document.querySelector('#alert').textContent='Data belum tersedia: '+e.message+' Periksa workflow pengambilan data dan folder data/.'}
}
document.querySelector('#search').addEventListener('input',render);
document.querySelector('#trendFilter').addEventListener('change',render);
document.querySelector('#csvBtn').addEventListener('click',csv);
document.querySelector('#commoditySelect').addEventListener('change',e=>showHistory(e.target.value));
document.querySelector('#periodSelect').addEventListener('change',()=>showHistory(document.querySelector('#commoditySelect').value));
init();