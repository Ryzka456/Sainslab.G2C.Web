
(function(){
'use strict';
const LOCAL_QUIZ_KEY='g2c_standalone_quiz_attempts_v1';
const topics={getaran:'Getaran',gelombang:'Gelombang',cahaya:'Cahaya'};
const el=id=>document.getElementById(id),esc=v=>escapeHtml(String(v??'')),now=()=>new Date().toISOString();
const parse=(s,fallback)=>{try{return JSON.parse(s)??fallback}catch(e){return fallback}};
const fmt=v=>v?new Date(v).toLocaleString('id-ID'):'—';
function toast(msg){alert(msg)}
function teacherGuard(){if(currentUser?.role!=='teacher')throw Error('Akses khusus guru.')}
function openModal(html){const d=el('g2cRestoredQuizDialog');d.innerHTML=html;if(!d.open)d.showModal()}
window.g2cCloseModal=()=>el('g2cRestoredQuizDialog').close();
let quizStartedAt=Date.now();
window.g2cQuizStart=function(){quizStartedAt=Date.now()};
window.g2cRecordQuizAttempt=function({topic,correct,total,answers,questions}){
  if(currentUser?.role!=='student')return;
  const all=parse(localStorage.getItem(LOCAL_QUIZ_KEY),[]);const snapshots=questions.map(q=>({q:q.q,o:q.o,a:q.a,e:q.e}));
  const attempt={id:Date.now()*1000+Math.floor(Math.random()*1000),username:currentUser.username,topic,correct,total,score:Math.round(correct/total*100),status:correct>=quizPassMinimum(total)&&answers.every(x=>x!==null)?'Tuntas':'Remidi',answers:[...answers],questions:snapshots,completed_at:now(),duration_seconds:Math.round((Date.now()-quizStartedAt)/1000)};
  all.push(attempt);try{localStorage.setItem(LOCAL_QUIZ_KEY,JSON.stringify(all))}catch(err){toast('Riwayat kuis tidak dapat disimpan karena penyimpanan browser penuh.',true)};
};
function quizRows(){const all=parse(localStorage.getItem(LOCAL_QUIZ_KEY),[]),userMap=users();return all.map(r=>({...r,name:userMap[r.username]?.name||r.username,class_name:userMap[r.username]?.className||'Belum memilih kelas'}))}
window.renderTeacherQuiz=function(){teacherGuard();const all=quizRows(),topic=el('g2cQuizTopic')?.value||'',cl=el('g2cQuizClass')?.value||'',q=(el('g2cQuizSearch')?.value||'').toLowerCase();
  const classEl=el('g2cQuizClass'),classes=['Kelas VIII A','Kelas VIII B'];classEl.innerHTML='<option value="">Semua Kelas</option>'+classes.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join('');classEl.value=cl;
  const rows=all.filter(r=>(!topic||r.topic===topic)&&(!cl||r.class_name===cl)&&(!q||(r.name+' '+r.username).toLowerCase().includes(q))).sort((a,b)=>new Date(b.completed_at)-new Date(a.completed_at));
  el('g2cQuizAverage').innerHTML=Object.entries(topics).map(([t,label])=>{const scores=all.filter(r=>r.topic===t).map(r=>r.score);return `<div class="g2c-kpi"><small>Rata-rata ${label}</small><strong>${scores.length?Math.round(scores.reduce((a,b)=>a+b,0)/scores.length):'—'}</strong></div>`}).join('');
  el('teacherQuizRows').innerHTML=rows.map(r=>`<tr><td>${esc(r.name)}</td><td>${esc(r.class_name)}</td><td>${topics[r.topic]}</td><td>${r.correct}/${r.total}</td><td><b>${r.score}</b></td><td>${esc(r.status)}</td><td>${fmt(r.completed_at)}</td><td><button class="g2c-btn secondary" onclick="g2cQuizDetail('${r.id}')">Detail</button></td></tr>`).join('')||'<tr><td colspan="8" class="teacher-empty">Belum ada hasil kuis sesuai filter.</td></tr>';
};
window.g2cQuizDetail=function(id){teacherGuard();const r=quizRows().find(x=>String(x.id)===String(id));if(!r){toast('Hasil kuis tidak ditemukan.',true);return}
  openModal(`<div class="g2c-flex between"><h2>Detail Kuis ${topics[r.topic]}</h2><button class="g2c-btn secondary" onclick="g2cCloseModal()">Tutup</button></div><p><b>${esc(r.name)}</b> • ${esc(r.class_name)}</p><div class="g2c-kpis"><div class="g2c-kpi"><small>Nilai</small><strong>${r.score}</strong></div><div class="g2c-kpi"><small>Benar</small><strong>${r.correct}/${r.total}</strong></div><div class="g2c-kpi"><small>Status</small><strong style="font-size:20px">${esc(r.status)}</strong></div></div><p>Waktu: ${fmt(r.completed_at)} • Durasi: ${r.duration_seconds==null?'Belum tercatat':esc(r.duration_seconds)+' detik'}</p><div class="g2c-panel"><h3>Jawaban dan Pembahasan</h3>${r.by_question_id?'<p>Detail berdasarkan bank soal saat ini; soal lama yang berubah mungkin tidak sama dengan saat pengerjaan.</p>':''}${(r.questions||[]).map((q,i)=>`<div class="g2c-message"><b>${i+1}. ${esc(q.q)}</b><p>Jawaban siswa: ${r.answers[i]===null?'Tidak dijawab':esc(q.o[r.answers[i]]||'ABCD'[r.answers[i]]||'—')}</p><p>Jawaban benar: <b>${esc(q.o[q.a]||'Tidak tersedia')}</b></p><small>${esc(q.e)}</small></div>`).join('')}</div>`);
};
window.exportTeacherData=function(){teacherGuard();const topic=el('g2cQuizTopic')?.value||'',cl=el('g2cQuizClass')?.value||'',q=(el('g2cQuizSearch')?.value||'').toLowerCase();const rows=quizRows().filter(r=>(!topic||r.topic===topic)&&(!cl||r.class_name===cl)&&(!q||(r.name+' '+r.username).toLowerCase().includes(q)));
  const data=[['Nama','Username','Kelas','Submateri','Benar','Total','Nilai','Status','Tanggal'],...rows.map(r=>[r.name,r.username,r.class_name,topics[r.topic],r.correct,r.total,r.score,r.status,r.completed_at])];
  const safe=v=>{let s=String(v??'');if(/^[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
  const csv='\ufeff'+data.map(row=>row.map(safe).join(';')).join('\r\n');const blob=new Blob([csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='hasil-kuis-sainslab.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
};
})();
