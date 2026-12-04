const DATA_URL='data/latest.json';
let allRows=[],history={},historyRecords=[],chart=null,currentHistory=[],currentForecast=[],marketFactors=[];
const rupiah=n=>n==null?'—':new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(Number(n));
const numberFmt=n=>new Intl.NumberFormat('id-ID').format(n);
const dateFmt=s=>s?new Date(s+'T00:00:00').toLocaleDateString('id-ID',{day:'2-digit',month:'short',year:'numeric'}):'—';
const dateTimeFmt=s=>s?new Date(s).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short'}):'—';
const statusOf=r=>r.perubahan==null?'na':r.perubahan>0?'naik':r.perubahan<0?'turun':'stabil';
const percentOf=r=>r.harga_sebelumnya>0&&r.perubahan!=null?(r.perubahan/r.harga_sebelumnya)*100:null;
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function statusLabel(s){return ({naik:'Naik',turun:'Turun',stabil:'Stabil',na:'Belum ada pembanding'})[s]||s}
function render(){
 const q=document.querySelector('#search').value.toLowerCase(),f=document.querySelector('#trendFilter').value;
 const rows=allRows.filter(r=>String(r.komoditas).toLowerCase().includes(q)&&(!f||statusOf(r)===f));
 document.querySelector('#priceRows').innerHTML=rows.length?rows.map(r=>{
  const st=statusOf(r),pct=percentOf(r),diff=r.perubahan;
  return '<tr><td class="fw-semibold">'+esc(r.komoditas)+'</td><td>'+esc(r.satuan||'—')+'</td><td class="text-end price">'+rupiah(r.harga)+'</td><td class="text-end '+(diff>0?'text-danger':diff<0?'text-success':'')+'">'+(diff==null?'—':(diff>0?'+':'')+rupiah(diff))+'</td><td class="text-end">'+(pct==null?'—':(pct>0?'+':'')+pct.toLocaleString('id-ID',{maximumFractionDigits:2})+'%')+'</td><td><span class="status '+st+'">'+statusLabel(st)+'</span></td></tr>';
 }).join(''):'<tr><td colspan="6" class="text-center text-secondary py-4">Tidak ada data yang cocok.</td></tr>';
 document.querySelector('#tableCount').textContent='Menampilkan '+numberFmt(rows.length)+' dari '+numberFmt(allRows.length)+' komoditas.';
}
function renderMovers(){
 const valid=allRows.filter(r=>percentOf(r)!=null);
 const make=(r,kind)=>'<div class="mover-row"><div class="mover-name">'+esc(r.komoditas)+'<small>'+rupiah(r.harga_sebelumnya)+' → '+rupiah(r.harga)+'</small></div><div class="mover-change '+kind+'">'+(percentOf(r)>0?'+':'')+percentOf(r).toLocaleString('id-ID',{maximumFractionDigits:2})+'%<small>'+(r.perubahan>0?'+':'')+rupiah(r.perubahan)+'</small></div></div>';
 document.querySelector('#topUp').innerHTML=valid.filter(r=>r.perubahan>0).sort((a,b)=>percentOf(b)-percentOf(a)).slice(0,5).map(r=>make(r,'up')).join('')||'<div class="text-secondary small">Tidak ada kenaikan yang tercatat.</div>';
 document.querySelector('#topDown').innerHTML=valid.filter(r=>r.perubahan<0).sort((a,b)=>percentOf(a)-percentOf(b)).slice(0,5).map(r=>make(r,'down')).join('')||'<div class="text-secondary small">Tidak ada penurunan yang tercatat.</div>';
 const ups=valid.filter(r=>r.perubahan>0).sort((a,b)=>percentOf(b)-percentOf(a)),downs=valid.filter(r=>r.perubahan<0).sort((a,b)=>percentOf(a)-percentOf(b));
 const avg=valid.length?valid.reduce((n,r)=>n+percentOf(r),0)/valid.length:null;
 document.querySelector('#avgChange').textContent=avg==null?'—':(avg>0?'+':'')+avg.toLocaleString('id-ID',{maximumFractionDigits:2})+'%';
 document.querySelector('#biggestUp').textContent=ups[0]?.komoditas||'Tidak ada';
 document.querySelector('#biggestUpNote').textContent=ups[0]?'+'+percentOf(ups[0]).toLocaleString('id-ID',{maximumFractionDigits:2})+'% · '+rupiah(ups[0].harga):'Tidak ada kenaikan tercatat';
 document.querySelector('#biggestDown').textContent=downs[0]?.komoditas||'Tidak ada';
 document.querySelector('#biggestDownNote').textContent=downs[0]?percentOf(downs[0]).toLocaleString('id-ID',{maximumFractionDigits:2})+'% · '+rupiah(downs[0].harga):'Tidak ada penurunan tercatat';
}
function renderCoverage(hd){
 const start=hd.periode_diminta?.mulai,end=hd.periode_diminta?.sampai;
 const total=start&&end?Math.max(0,Math.round((new Date(end+'T00:00:00')-new Date(start+'T00:00:00'))/86400000)+1):0;
 const reportDates=new Set(historyRecords.map(r=>r.tanggal)),checked=Array.isArray(hd.completed_dates)?new Set(hd.completed_dates):null;
 const checkedCount=checked?checked.size:null,empty=checked?[...checked].filter(d=>!reportDates.has(d)).length:null,unchecked=checked?Math.max(0,total-checkedCount):null;
 document.querySelector('#calendarDays').textContent=total?numberFmt(total)+' hari':'—';
 document.querySelector('#checkedDays').textContent=checked?numberFmt(checkedCount)+' hari':'Belum tersedia';
 document.querySelector('#reportedDays').textContent=numberFmt(reportDates.size)+' hari';
 document.querySelector('#emptyDays').textContent=checked?numberFmt(empty)+' hari':'Belum tersedia';
 document.querySelector('#uncheckedDays').textContent=checked?numberFmt(unchecked)+' hari belum diperiksa':'Status pemeriksaan historis belum tersedia';
 const pct=checked&&total?Math.min(100,checkedCount/total*100):0;
 document.querySelector('#coverageBar').style.width=pct+'%';
 document.querySelector('#coverageCaption').textContent=checked&&total?pct.toLocaleString('id-ID',{maximumFractionDigits:1})+'% tanggal dalam rentang sudah diperiksa':'Menunggu metadata pemeriksaan tanggal dari proses scraper';
 document.querySelector('#coverageBadge').textContent=checked?'Penanda pemeriksaan aktif':'Data riwayat lama';
 document.querySelector('#coverageBadge').className='coverage-badge '+(checked?'is-ready':'');
 document.querySelector('#coverageNote').textContent=checked?'Tanggal diperiksa mencakup hari yang memiliki harga maupun hari ketika tabel SP2KP berhasil diperiksa tetapi tidak memuat laporan. Tanggal yang gagal dibaca tetap dapat dicoba kembali.':'Riwayat saat ini belum memiliki metadata completed_dates. Jumlah hari laporan dihitung dari tanggal yang benar-benar memiliki catatan harga.';
}
function renderHistoryTable(name,items){
 const rows=items.slice().reverse();
 document.querySelector('#historyRows').innerHTML=rows.length?rows.map((r,i)=>{
  const prev=rows[i+1],diff=prev?Number(r.harga)-Number(prev.harga):null,pct=prev&&Number(prev.harga)>0?diff/Number(prev.harga)*100:null;
  return '<tr><td>'+dateFmt(r.tanggal)+'</td><td class="text-end price">'+rupiah(r.harga)+'</td><td class="text-end '+(diff>0?'text-danger':diff<0?'text-success':'')+'">'+(diff==null?'—':(diff>0?'+':'')+rupiah(diff))+'</td><td class="text-end">'+(pct==null?'—':(pct>0?'+':'')+pct.toLocaleString('id-ID',{maximumFractionDigits:2})+'%')+'</td></tr>';
 }).join(''):'<tr><td colspan="4" class="text-center text-secondary py-3">Tidak ada riwayat pada periode ini.</td></tr>';
 document.querySelector('#historyCount').textContent='Menampilkan '+numberFmt(items.length)+' catatan laporan untuk '+name+'.';
}
function median(values){
 const a=values.filter(Number.isFinite).sort((x,y)=>x-y);
 if(!a.length)return null;
 const m=Math.floor(a.length/2);
 return a.length%2?a[m]:(a[m-1]+a[m])/2;
}
function seasonalPrice(name,targetDate){
 const prior=new Date(targetDate);prior.setFullYear(prior.getFullYear()-1);
 const values=(history[name]||[]).filter(x=>{
  const d=new Date(x.tanggal+'T00:00:00');
  return Math.abs(d-prior)<=14*86400000&&Number.isFinite(Number(x.harga));
 }).map(x=>Number(x.harga));
 return median(values);
}
function relevantFactors(name){
 const today=new Date().toISOString().slice(0,10),key=String(name||'').toLowerCase();
 return marketFactors.filter(f=>(!f.valid_until||f.valid_until>=today)&&
  (f.commodities||[]).some(c=>key.includes(String(c).toLowerCase())||String(c).toLowerCase().includes(key)));
}
function buildForecast(name,horizon){
 const raw=(history[name]||[]).filter(x=>Number.isFinite(Number(x.harga))).slice(-30);
 if(raw.length<5)return null;
 const base=new Date(raw[0].tanggal+'T00:00:00').getTime(),xs=raw.map(x=>(new Date(x.tanggal+'T00:00:00').getTime()-base)/86400000),ys=raw.map(x=>Number(x.harga));
 const n=xs.length,mx=xs.reduce((a,b)=>a+b,0)/n,my=ys.reduce((a,b)=>a+b,0)/n;
 const denom=xs.reduce((a,x)=>a+(x-mx)**2,0);if(!denom)return null;
 const slope=xs.reduce((a,x,i)=>a+(x-mx)*(ys[i]-my),0)/denom,intercept=my-slope*mx;
 const residual=ys.reduce((a,y,i)=>a+(y-(intercept+slope*xs[i]))**2,0),rmse=Math.sqrt(residual/Math.max(1,n-2));
 const last=raw[raw.length-1],lastX=xs[xs.length-1],lastDate=new Date(last.tanggal+'T00:00:00');
 const baseSeason=seasonalPrice(name,lastDate),factors=relevantFactors(name),points=[];
 for(let day=1;day<=horizon;day++){
  const dt=new Date(lastDate);dt.setDate(dt.getDate()+day);
  let price=Math.max(0,intercept+slope*(lastX+day));
  const futureSeason=seasonalPrice(name,dt),seasonalUsed=baseSeason>0&&futureSeason>0;
  if(seasonalUsed)price*=futureSeason/baseSeason;
  const riskMultiplier=Math.min(2,1+(factors.length*0.2));
  const uncertainty=Math.max(rmse*riskMultiplier,price*0.01);
  const iso=dt.getFullYear()+'-'+String(dt.getMonth()+1).padStart(2,'0')+'-'+String(dt.getDate()).padStart(2,'0');
  points.push({tanggal:iso,harga:price,batas_bawah:Math.max(0,price-uncertainty),batas_atas:price+uncertainty,seasonality_used:seasonalUsed});
 }
 const priorYear=baseSeason,yoy=priorYear>0?(ys[ys.length-1]/priorYear-1)*100:null;
 return {points,lastPrice:ys[ys.length-1],endPrice:points.at(-1).harga,slope,rmse,sample:n,lastDate:last.tanggal,seasonalAvailable:baseSeason>0,priorYearPrice:priorYear,yoy,factors};
}
function renderForecast(name){
 const horizon=Number(document.querySelector('#forecastHorizon').value||7),model=buildForecast(name,horizon);
 currentForecast=model?.points||[];
 if(!model){
  document.querySelector('#forecastLast').textContent='—';document.querySelector('#forecastEnd').textContent='Belum cukup data';
  document.querySelector('#forecastTrend').textContent='—';document.querySelector('#forecastMethod').textContent='Diperlukan minimal 5 tanggal laporan harga untuk membuat estimasi.';
  document.querySelector('#forecastRows').innerHTML='<tr><td colspan="3" class="text-center text-secondary py-3">Riwayat belum cukup untuk prediksi.</td></tr>';return;
 }
 document.querySelector('#forecastLast').textContent=rupiah(model.lastPrice);
 document.querySelector('#forecastEnd').textContent=rupiah(model.endPrice);
 const pct=(model.endPrice-model.lastPrice)/model.lastPrice*100;
 document.querySelector('#forecastTrend').textContent=(model.slope>0?'Cenderung naik':model.slope<0?'Cenderung turun':'Relatif stabil')+' ('+(pct>0?'+':'')+pct.toLocaleString('id-ID',{maximumFractionDigits:2})+'%)';
 document.querySelector('#forecastMethod').textContent='Tren 30 catatan · '+model.sample+' data · '+(model.seasonalAvailable?'pola musiman tahun sebelumnya diterapkan':'pola musiman belum tersedia (perlu arsip tahun sebelumnya)')+' · '+model.factors.length+' isu pasar aktif.';
 const yoyText=model.yoy==null?'Data pembanding tanggal sekitar tahun lalu belum tersedia.':'Harga saat ini '+(model.yoy>0?'lebih tinggi ':model.yoy<0?'lebih rendah ':'sama dengan ')+Math.abs(model.yoy).toLocaleString('id-ID',{maximumFractionDigits:2})+'% dibanding pola tahun lalu ('+rupiah(model.priorYearPrice)+').';
 const factorHtml=model.factors.length?model.factors.map(f=>'<article class="market-factor"><div class="d-flex justify-content-between gap-2"><strong>'+esc(f.title)+'</strong><span class="badge text-bg-'+(f.direction==='up'?'danger':f.direction==='down'?'success':'warning')+'">'+esc(f.direction_label||'Perlu dicermati')+'</span></div><p class="small mb-1">'+esc(f.summary)+'</p><div class="small text-secondary">Berlaku sampai '+esc(f.valid_until||'belum ditentukan')+' · '+esc(f.region||'Indonesia')+'</div><div class="small">'+(f.sources||[]).map(s=>'<a href="'+esc(s.url)+'" target="_blank" rel="noopener">'+esc(s.name)+'</a>').join(' · ')+'</div></article>').join(''):'<div class="small text-secondary">Belum ada isu aktif yang cocok dengan komoditas ini.</div>';
 document.querySelector('#forecastContext').innerHTML='<div class="mini-stat mb-3"><span>Perbandingan tahunan</span><strong>'+esc(yoyText)+'</strong></div><h4 class="h6">Isu pasar yang relevan</h4>'+factorHtml;
 document.querySelector('#forecastRows').innerHTML=model.points.map(p=>'<tr><td>'+dateFmt(p.tanggal)+'</td><td class="text-end price">'+rupiah(p.harga)+'</td><td class="text-end">'+rupiah(p.batas_bawah)+' – '+rupiah(p.batas_atas)+'</td></tr>').join('');
}
function forecastCsv(){
 const name=document.querySelector('#commoditySelect').value,lines=[['tanggal','komoditas','prediksi_harga','batas_bawah_indikatif','batas_atas_indikatif']];
 currentForecast.forEach(p=>lines.push([p.tanggal,name,p.harga.toFixed(2),p.batas_bawah.toFixed(2),p.batas_atas.toFixed(2)]));
 if(currentForecast.length)downloadCsv(lines,'pantauharga-prediksi-'+name.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'.csv');
}
function showHistory(name){
 const raw=history[name]||[],period=document.querySelector('#periodSelect').value,last=raw.length?new Date(raw[raw.length-1].tanggal+'T00:00:00'):null;
 const cutoff=period==='all'||!last?null:new Date(last.getTime()-Number(period)*86400000),h=raw.filter(x=>!cutoff||new Date(x.tanggal+'T00:00:00')>=cutoff);
 currentHistory=h;
 renderForecast(name);
 if(chart){try{chart.destroy()}catch(e){console.warn('Grafik riwayat gagal dibersihkan:',e)}}
 const model=buildForecast(name,Number(document.querySelector('#forecastHorizon').value||7));
 const labels=h.map(x=>x.tanggal),actual=h.map(x=>Number(x.harga));
 const forecastValues=model?model.points.map(p=>p.harga):[];
 const combinedLabels=labels.concat(model?model.points.map(p=>p.tanggal):[]);
 const actualSeries=actual.concat(model?model.points.map(()=>null):[]);
 const forecastSeries=labels.map(()=>null).concat(forecastValues);
 if(model&&forecastSeries.length)forecastSeries[labels.length-1]=actual.length?actual[actual.length-1]:null;
 if(typeof Chart!=='undefined'){try{chart=new Chart(document.querySelector('#historyChart'),{type:'line',data:{labels:combinedLabels.map(dateFmt),datasets:[
 {label:'Harga aktual',data:actualSeries,borderColor:'#1f6fae',backgroundColor:'#1f6fae20',fill:true,tension:.25,pointRadius:actual.length>80?0:2,pointHoverRadius:5},
 {label:'Prediksi (indikatif)',data:forecastSeries,borderColor:'#d97706',backgroundColor:'transparent',borderDash:[7,5],fill:false,tension:.2,pointRadius:3,pointStyle:'rectRot',spanGaps:false}
 ]},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},plugins:{legend:{display:true,position:'bottom'},tooltip:{callbacks:{label:c=>c.raw==null?'':c.dataset.label+': '+rupiah(c.parsed.y)}}},scales:{x:{ticks:{maxTicksLimit:10}},y:{ticks:{callback:v=>'Rp '+numberFmt(v)}}}}})}catch(e){console.warn('Grafik riwayat tidak dapat ditampilkan:',e)}}
 const values=h.map(x=>Number(x.harga)).filter(Number.isFinite),avg=values.length?values.reduce((a,b)=>a+b,0)/values.length:null,first=values[0],lastValue=values.at(-1),delta=values.length>1?lastValue-first:null;
 document.querySelector('#historyStats').innerHTML=[['Terendah',values.length?rupiah(Math.min(...values)):'—'],['Tertinggi',values.length?rupiah(Math.max(...values)):'—'],['Rata-rata',avg==null?'—':rupiah(avg)],['Awal periode',first==null?'—':rupiah(first)],['Akhir periode',lastValue==null?'—':rupiah(lastValue)],['Selisih awal–akhir',delta==null?'—':(delta>0?'+':'')+rupiah(delta)]].map(x=>'<div class="col-6 col-md-4"><div class="mini-stat"><span>'+x[0]+'</span><strong>'+x[1]+'</strong></div></div>').join('');
 renderHistoryTable(name,h);
}
function downloadCsv(lines,filename){
 const content=lines.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\r\n'),a=document.createElement('a'),url=URL.createObjectURL(new Blob(['\ufeff'+content],{type:'text/csv;charset=utf-8'}));
 a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url);
}
function csv(){
 const head=['tanggal','kabupaten','komoditas','harga','satuan','harga_sebelumnya','perubahan','perubahan_persen'];
 downloadCsv([head,...allRows.map(r=>[r.tanggal||'',r.kabupaten||'Kabupaten Pekalongan',r.komoditas,r.harga,r.satuan||'',r.harga_sebelumnya??'',r.perubahan??'',percentOf(r)??''])],'pantauharga-pekalongan-terbaru.csv');
}
function historyCsv(){
 const name=document.querySelector('#commoditySelect').value,items=currentHistory.slice().sort((a,b)=>a.tanggal.localeCompare(b.tanggal)),lines=[['tanggal','komoditas','harga','satuan','selisih','perubahan_persen']];
 items.forEach((r,i)=>{const p=items[i-1],diff=p?Number(r.harga)-Number(p.harga):null,pct=p&&Number(p.harga)>0?diff/Number(p.harga)*100:null;lines.push([r.tanggal,name,r.harga,r.satuan||'',diff??'',pct??''])});
 downloadCsv(lines,'pantauharga-riwayat-'+name.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'.csv');
}

function renderSyncStatus(d){
 const dataDate=d.tanggal_data, fetched=d.diambil_pada;
 document.querySelector('#syncDataDate').textContent=dateFmt(dataDate);
 document.querySelector('#syncFetchedAt').textContent=dateTimeFmt(fetched)+' WIB';
 const age=fetched?((Date.now()-new Date(fetched).getTime())/3600000):Infinity;
 const badge=document.querySelector('#syncBadge');
 if(d.status==='ok'&&age<=36){badge.textContent='Data berhasil diperbarui';badge.className='coverage-badge';}
 else if(d.status==='ok'){badge.textContent='Data perlu diperiksa';badge.className='coverage-badge';}
 else{badge.textContent='Status data tidak diketahui';badge.className='coverage-badge';}
 document.querySelector('#syncDetail').textContent='Tanggal harga yang dilaporkan SP2KP: '+dateFmt(dataDate)+'. Waktu ini menunjukkan kapan scraper berhasil mengambil data, bukan waktu halaman dashboard dibuka.';
}
async function renderWorkflowStatus(){
 const status=document.querySelector('#syncRunStatus'),runAt=document.querySelector('#syncRunAt'),detail=document.querySelector('#syncDetail');
 try{
  const r=await fetch('https://api.github.com/repos/adawarjo/pantauharga/actions/workflows/update-data.yml/runs?per_page=1');
  if(!r.ok)throw Error('GitHub Actions API HTTP '+r.status);
  const payload=await r.json(),run=payload.workflow_runs?.[0];
  if(!run){status.textContent='Belum ada proses';runAt.textContent='—';return;}
  runAt.textContent=dateTimeFmt(run.updated_at||run.created_at)+' WIB';
  if(run.status!=='completed'){
   status.textContent=run.status==='in_progress'?'Sedang berjalan':'Menunggu antrean';
  }else{
   status.textContent=run.conclusion==='success'?'Berhasil':run.conclusion==='failure'?'Gagal':(run.conclusion||'Selesai');
  }
  detail.textContent+=' Proses otomatis terakhir: '+status.textContent+' ('+dateTimeFmt(run.updated_at||run.created_at)+' WIB).';
 }catch(e){
  status.textContent='Tidak dapat diperiksa';runAt.textContent='—';
  detail.textContent+=' Status workflow GitHub Actions tidak dapat diambil saat ini; waktu pengambilan data SP2KP tetap ditampilkan dari arsip data.';
 }
}

async function init(){
 try{
  const [res,hres,fres]=await Promise.all([fetch(DATA_URL+'?v='+Date.now()),fetch('data/history.json?v='+Date.now()),fetch('data/market_factors.json?v='+Date.now()).catch(()=>null)]);
  if(!res.ok)throw Error('File data terbaru belum tersedia.');
  const d=await res.json(),hd=hres.ok?await hres.json():{},mf=fres&&fres.ok?await fres.json():{};
  marketFactors=mf.factors||[];
  allRows=d.data||[];historyRecords=hd.records||[];history={};
  renderSyncStatus(d);renderWorkflowStatus();
  historyRecords.forEach(r=>{(history[r.komoditas]??=[]).push({tanggal:r.tanggal,harga:r.harga,satuan:r.satuan||''})});
  Object.values(history).forEach(a=>a.sort((x,y)=>x.tanggal.localeCompare(y.tanggal)));
  const up=allRows.filter(x=>x.perubahan>0).length,down=allRows.filter(x=>x.perubahan<0).length,stable=allRows.filter(x=>x.perubahan===0).length,na=allRows.filter(x=>x.perubahan==null).length;
  const days=new Set(historyRecords.map(r=>r.tanggal)).size,recordCount=historyRecords.length;
  document.querySelector('#dateValue').textContent=dateFmt(d.tanggal_data);document.querySelector('#countValue').textContent=allRows.length;
  document.querySelector('#upValue').textContent=up;document.querySelector('#downValue').textContent=down;document.querySelector('#stableValue').textContent=stable;document.querySelector('#naValue').textContent=na;
  document.querySelector('#recordsValue').textContent=numberFmt(recordCount);document.querySelector('#daysValue').textContent=numberFmt(days);
  document.querySelector('#freshnessValue').textContent='Pengambilan: '+dateTimeFmt(d.diambil_pada||hd.generated_at);
  document.querySelector('#sourceInfo').innerHTML='<span>Sumber: '+esc(d.sumber||'SP2KP Kemendag')+' · Wilayah: '+esc(d.wilayah||'Kabupaten Pekalongan')+'</span><span>Periode riwayat: '+dateFmt(hd.periode_diminta?.mulai)+' – '+dateFmt(hd.periode_diminta?.sampai)+' · Diperbarui: '+dateTimeFmt(hd.generated_at)+'</span>';
  document.querySelector('#alert').className='alert alert-success';document.querySelector('#alert').textContent='Data berhasil dimuat. Tanggal harga terbaru '+dateFmt(d.tanggal_data)+'. Terdapat '+numberFmt(allRows.length)+' komoditas pada tanggal terbaru, '+numberFmt(days)+' hari laporan, dan '+numberFmt(recordCount)+' catatan historis.';
  render();renderMovers();renderCoverage(hd);
  const s=document.querySelector('#commoditySelect');[...new Set(allRows.map(r=>r.komoditas).concat(Object.keys(history)))].sort().forEach(name=>s.add(new Option(name,name)));
  if(s.options.length>1){s.value=allRows[0]?.komoditas||s.options[1].value;showHistory(s.value)}
  if(!hres.ok){document.querySelector('#alert').className='alert alert-warning';document.querySelector('#alert').textContent+=' File riwayat belum dapat dimuat; analisis historis tidak tersedia.'}
 }catch(e){document.querySelector('#alert').className='alert alert-warning';document.querySelector('#alert').textContent='Data belum tersedia: '+e.message+' Periksa workflow pengambilan data dan folder data/.'}
}
document.querySelector('#search').addEventListener('input',render);document.querySelector('#trendFilter').addEventListener('change',render);
document.querySelector('#csvBtn').addEventListener('click',csv);document.querySelector('#historyCsvBtn').addEventListener('click',historyCsv);
document.querySelector('#forecastHorizon').addEventListener('change',()=>showHistory(document.querySelector('#commoditySelect').value));document.querySelector('#forecastCsvBtn').addEventListener('click',forecastCsv);
document.querySelector('#commoditySelect').addEventListener('change',e=>showHistory(e.target.value));document.querySelector('#periodSelect').addEventListener('change',()=>showHistory(document.querySelector('#commoditySelect').value));
init();
