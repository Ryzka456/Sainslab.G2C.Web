(()=>{
'use strict';
const cfg=window.SAINSLAB_SUPABASE, E=id=>document.getElementById(id);
let db, uid, map={}, queue=Promise.resolve();
const topics=['getaran','gelombang','cahaya'];
const check=r=>{if(r.error)throw new Error(r.error.message);return r.data};
const report=e=>{console.error(e);alert('Sinkronisasi Supabase gagal: '+e.message)};
const enqueue=fn=>{queue=queue.then(fn).catch(report);return queue};
function client(){if(!db){if(!window.supabase)throw Error('SDK Supabase gagal dimuat. Periksa internet.');db=window.supabase.createClient(cfg.url,cfg.key)}return db}
function record(p){return {id:p.id,username:p.username||p.id,name:p.full_name,className:validStudentClass(p.class_name)||p.class_name||'',role:p.role,avatar:'builtin:1',createdAt:p.created_at}}
async function hydrate(){const c=client();const u=check(await c.auth.getUser()).user;uid=u.id;const p=check(await c.from('profiles').select('*').eq('id',uid).single());if(p.role!==authRole)throw Error('Peran akun tidak sesuai pilihan.');const rows=check(await c.from('profiles').select('*'));map={};for(const r of rows){const v=record(r);map[v.username]=v;localStorage.setItem(stateKey(v.username),JSON.stringify(defaultState()))}currentUser=record(p);map[currentUser.username]=currentUser;
const byId=Object.fromEntries(Object.values(map).map(v=>[v.id,v.username]));const states=Object.fromEntries(Object.keys(map).map(k=>[k,defaultState()]));
for(const r of check(await c.from('learning_progress').select('*'))){const s=states[byId[r.student_id]];if(s)s.progress[r.material]=r.progress}
for(const r of check(await c.from('student_activities').select('*').order('created_at',{ascending:false}))){const s=states[byId[r.student_id]];if(s&&s.activities.length<20)s.activities.push({label:r.description||r.activity_type,time:new Date(r.created_at).toLocaleString('id-ID')})}
const attempts=[];for(const r of check(await c.from('quiz_results').select('*').order('completed_at'))){const username=byId[r.student_id];if(!username)continue;const a=r.answers||{};attempts.push({id:r.id,username,topic:r.material,correct:r.correct_answers,total:r.total_questions,score:Number(r.score),status:r.correct_answers>=quizPassMinimum(r.total_questions)?'Tuntas':'Remidi',answers:a.answers||[],questions:a.questions||[],by_question_id:a.by_question_id,question_ids:a.question_ids,completed_at:r.completed_at,duration_seconds:r.duration_seconds});states[username].scores[r.material]=Number(r.score)}
for(const [k,s] of Object.entries(states))localStorage.setItem(stateKey(k),JSON.stringify(s));localStorage.setItem('g2c_standalone_quiz_attempts_v1',JSON.stringify(attempts));localStorage.setItem(USERS_KEY,JSON.stringify(map));await loadQuizTimes();await loadBank();if(currentUser.role==='teacher'){for(const r of attempts){if(!r.by_question_id)continue;const ids=r.question_ids||Object.keys(r.by_question_id);const qs=ids.map(id=>bank.find(q=>q.id===id)||{id,q:'Soal sudah dihapus',o:[],a:-1,e:'Data soal tidak tersedia.'});r.questions=qs;r.answers=qs.map(q=>{const a=r.by_question_id[q.id];return a==null?null:'ABCD'.indexOf(a)});}localStorage.setItem('g2c_standalone_quiz_attempts_v1',JSON.stringify(attempts));}await loadGroups();await window.sainsLKPD.load();enterApp();}
users=function(){return map};
login=async function(){const m=E('loginMsg');m.textContent='Menghubungkan...';try{const raw=E('loginUser').value.trim(),password=E('loginPass').value;if(!raw||!password)throw Error('Lengkapi data login.');if(authRole==='teacher'&&!raw.includes('@'))throw Error('Masukkan email akun guru.');const email=raw.includes('@')?raw:raw.toLowerCase()+'@students.sainslab.invalid';check(await client().auth.signInWithPassword({email,password}));await hydrate();}catch(e){currentUser=null;uid=null;if(db)await db.auth.signOut();m.textContent=e.message}};
let registering=false;
signup=async function(){if(registering)return;const m=E('signupMsg');m.classList.remove('auth-success');try{if(authRole!=='student')throw Error('Pendaftaran ini khusus siswa.');const username=E('signupUsername').value.trim().toLowerCase(),name=E('signupUser').value.trim(),password=E('signupPass').value,cl=validStudentClass(E('signupClass').value),code=E('signupCode').value.trim();if(!cl||name.length<3||!username||password.length<8||password!==E('signupConfirm').value||!code)throw Error('Periksa nama, username, kelas, kode kelas dan konfirmasi password.');registering=true;m.textContent='Mendaftarkan akun...';const response=await fetch(cfg.url.replace(/\/$/,'')+'/functions/v1/register-student',{method:'POST',headers:{'Content-Type':'application/json','apikey':cfg.key},body:JSON.stringify({full_name:name,username,password,class_name:cl.replace('Kelas ',''),class_code:code})});const data=await response.json();if(!response.ok||data.success!==true)throw Error(data.message||'Pendaftaran gagal.');E('signupPass').value='';E('signupConfirm').value='';E('signupCode').value='';showAuth('login');E('loginUser').value=username;E('loginPass').value='';E('loginMsg').classList.add('auth-success');E('loginMsg').textContent='Akun berhasil dibuat. Silakan login.';}catch(e){m.textContent=e.message}finally{registering=false}};
const oldSelect=selectRole;selectRole=function(role){oldSelect(role);const u=E('loginUser');u.value='';u.placeholder=role==='teacher'?'Masukkan email guru':'Masukkan username atau email lama';document.querySelector('label[for="loginUser"]').textContent=role==='teacher'?'Email':'Username / Email lama';};
const oldLogout=logout;logout=async function(){if(!qeConfirmExit())return;await queue;try{check(await client().auth.signOut());oldLogout();const bf=E('sainsBattleFrame');if(bf){bf.removeAttribute('srcdoc');delete bf.dataset.loaded;}localStorage.removeItem('sainslabBattleGroup_v3_25');uid=null;map={};adventureCloud=null;adventureSeq++;cloudAnimations=[];animationRequest++;studentAnimationRender++;localStorage.removeItem(USERS_KEY);localStorage.removeItem(CURRENT_KEY)}catch(e){report(e)}};
const oldSave=saveState;saveState=function(s,username){oldSave(s,username);if(!uid||currentUser?.role!=='student'||(username&&username!==currentUser.username))return;const id=uid, progress={...s.progress};enqueue(async()=>{for(const material of topics){const value=Math.round(Number(progress[material])||0);const rows=check(await client().from('learning_progress').select('id').eq('student_id',id).eq('material',material));if(rows.length)check(await client().from('learning_progress').update({progress:value,updated_at:new Date().toISOString()}).eq('id',rows[0].id));else check(await client().from('learning_progress').insert({student_id:id,material,progress:value}))}})};
const oldLog = logActivity;

logActivity = function(label) {
  oldLog(label);

  if (uid && currentUser?.role === 'student') {
    const id = uid;
    const text = String(label).toLowerCase();

    let material = null;

    if (text.includes('getaran')) {
      material = 'getaran';
    } else if (text.includes('cahaya')) {
      material = 'cahaya';
    } else if (text.includes('gelombang')) {
      material = 'gelombang';
    }

    enqueue(async () => check(
      await client()
        .from('student_activities')
        .insert({
          student_id: id,
          activity_type: 'learning',
          material: material,
          description: label
        })
    ));
  }
};
const oldQuiz=window.g2cRecordQuizAttempt;window.g2cRecordQuizAttempt=function(a){oldQuiz(a);if(a.serverSaved)return;if(uid&&currentUser?.role==='student'){const id=uid;enqueue(async()=>check(await client().from('quiz_results').insert({student_id:id,material:a.topic,total_questions:a.total,correct_answers:a.correct,wrong_answers:a.total-a.correct,score:Math.round(a.correct/a.total*100),answers:{answers:a.answers,questions:a.questions},duration_seconds:null})))}};
const oldProfile=saveProfileChanges;saveProfileChanges=async function(){const name=E('profileEditName').value.trim();if(!uid||currentUser?.role!=='student')return;if(name.length<2){E('profileSaveMessage').textContent='Nama minimal 2 karakter.';return}try{check(await client().from('profiles').update({full_name:name}).eq('id',uid));E('profileEditClass').value=validStudentClass(currentUser.className);oldProfile()}catch(e){report(e)}};

async function loadQuizTimes(){
  const rows=check(await client().from('quiz_settings').select('material,duration_minutes'));
  const d={};for(const r of rows){if(topics.includes(r.material))d[r.material]=r.duration_minutes;}
  localStorage.setItem('g2c_quiz_minutes_v1',JSON.stringify(d));
}
let savingTimes=false;
qmSaveTimes=async function(){
  if(!uid||currentUser?.role!=='teacher'||savingTimes)return;
  const d={},m=E('qmTimeMsg');
  for(const t of topics){const n=Number(E('qmTime_'+t).value);if(!Number.isInteger(n)||n<1||n>120){alert('Masukkan durasi 1–120 menit.');return;}d[t]=n;}
  savingTimes=true;m.textContent='Menyimpan ke Supabase...';
  try{
    for(const t of topics){const rows=check(await client().from('quiz_settings').update({duration_minutes:d[t]}).eq('material',t).select('material'));if(rows.length!==1)throw Error('Pengaturan '+t+' tidak dapat diperbarui.');}
    await loadQuizTimes();qmLoadTimes();m.textContent='Durasi tersimpan di Supabase untuk kuis berikutnya.';
  }catch(e){m.textContent='Penyimpanan belum lengkap: '+e.message;report(e);}finally{savingTimes=false;}
};
const oldTopic=selectQuizTopic;
selectQuizTopic=async function(t){if(currentUser?.role!=='student')return oldTopic(t);try{await loadQuizTimes();await loadBank();oldTopic(t);}catch(e){report(e);}};
const oldStart=qeStartActual;let startingQuiz=false, serverQuizStartedAt=0;
qeStartActual=async function(t){if(startingQuiz)return;startingQuiz=true;try{await loadQuizTimes();await loadBank();oldStart(t);if(qePhase==='active')serverQuizStartedAt=Date.now();}catch(e){report(e);}finally{startingQuiz=false;}};
const oldIdentity=applyProfileIdentity;
applyProfileIdentity=function(){oldIdentity();if(currentUser?.role==='teacher'){if(E('headerClass'))E('headerClass').textContent='';if(E('profClass'))E('profClass').textContent='';}};

let bank=[], busyBank=false, submitting=false;
async function loadBank(){
 const c=client(), teacher=currentUser?.role==='teacher';
 let query=c.from('quiz_questions').select('id,material,question,option_a,option_b,option_c,option_d,image_url,question_order,status').order('question_order').order('id');
 if(!teacher)query=query.eq('status','published');
 const rows=check(await query), keys=teacher?check(await c.from('quiz_answer_keys').select('question_id,correct_answer,explanation')):[];
 const byKey=new Map(keys.map(k=>[k.question_id,k]));
 bank=rows.map(r=>({id:r.id,topic:r.material,q:r.question,o:[r.option_a,r.option_b,r.option_c,r.option_d],image:r.image_url,status:r.status,order:r.question_order,a:teacher?'ABCD'.indexOf(byKey.get(r.id)?.correct_answer):-1,e:byKey.get(r.id)?.explanation||''}));
}
getQuizQuestions=t=>bank.filter(q=>q.topic===t&&q.status==='published');
teacherQuestions=()=>bank;
const oldOpen=openQuiz;
openQuiz=async function(t){if(currentUser?.role!=='student')return oldOpen(t);try{await loadQuizTimes();await loadBank();oldOpen(t)}catch(e){report(e)}};
const oldManager=renderTeacherQuestionManager;
renderTeacherQuestionManager=async function(){if(currentUser?.role!=='teacher')return;try{await loadQuizTimes();await loadBank();oldManager()}catch(e){report(e)}};
async function mutateBank(fn){if(busyBank||currentUser?.role!=='teacher')return;busyBank=true;try{await fn();await loadBank();oldManager();E('qmMessage').textContent='Perubahan tersimpan di Supabase.';}catch(e){report(e)}finally{busyBank=false}}
saveTeacherQuestion=function(status){const d=questionFormData(),err=validateTeacherQuestion(d);if(err){E('qmMessage').textContent=err;return}const id=E('qmEditId').value||null;return mutateBank(async()=>{check(await client().rpc('sainslab_manage_question',{p_action:'save',p_id:id,p_data:{material:d.topic,question:d.q,option_a:d.o[0],option_b:d.o[1],option_c:d.o[2],option_d:d.o[3],image_url:d.image,status,correct_answer:'ABCD'[d.a],explanation:d.e}}));resetQuestionForm(false)})};
toggleTeacherQuestion=id=>mutateBank(async()=>{check(await client().rpc('sainslab_manage_question',{p_action:'toggle',p_id:id,p_data:{}}))});
deleteTeacherQuestion=id=>{if(confirm('Hapus soal ini dari Bank Soal?'))return mutateBank(async()=>{check(await client().rpc('sainslab_manage_question',{p_action:'delete',p_id:id,p_data:{}}));resetQuestionForm(false)})};
const oldExit=qeConfirmExit;qeConfirmExit=function(){if(submitting){alert('Sedang menyimpan hasil kuis.');return false}return oldExit()};
finishQuiz=async function(fromTimer=false){
 if(qePhase!=='active'||quizFinished||submitting)return;
 const unanswered=quizAnswers.filter(v=>v===null).length;
 if(!fromTimer&&Date.now()<qeDeadline&&!confirm('Kumpulkan kuis sekarang?'))return;
 const elapsedSeconds=Math.max(0,Math.round((Math.min(Date.now(),qeDeadline)-serverQuizStartedAt)/1000));
submitting=true;quizFinished=true;qeStop();
 const payload=Object.fromEntries(qeQuestions.flatMap((q,i)=>quizAnswers[i]===null?[]:[[q.id,'ABCD'[quizAnswers[i]]]]));
 try{
 const r=check(await client().rpc('sainslab_submit_quiz',{p_material:currentQuizTopic,p_answers:payload,p_duration_seconds:elapsedSeconds}));
 qScore=r.correct;const total=r.total,score=r.score,pass=qScore>=quizPassMinimum(total)&&unanswered===0;
 const st=state();st.scores[currentQuizTopic]=Math.max(st.scores[currentQuizTopic]||0,score);st.progress[currentQuizTopic]=pass?100:Math.max(st.progress[currentQuizTopic]||0,85);saveState(st);
 oldQuiz({topic:currentQuizTopic,correct:qScore,total,answers:quizAnswers,questions:qeQuestions});
 qeSetPhase('result');E('quizDesc').textContent='Hasil kuis '+topicData[currentQuizTopic].name;
 E('qeResultContent').innerHTML=`<h2>Hasil Kuis ${topicData[currentQuizTopic].name}</h2><div class="qe-result-metrics"><div><small>Nilai</small><strong>${score}/100</strong></div><div><small>Benar</small><strong>${qScore}</strong></div><div><small>Salah / kosong</small><strong>${total-qScore}</strong></div></div><div class="result-box ${pass?'pass':'remedial'}"><b>${pass?'Tuntas':'Perlu Remidi'}</b></div>`;
 E('qeRetry').textContent=pass?'Ulangi Kuis':'Persiapan Remidi';const review=E('qeReview');review.replaceChildren();
 const heading=document.createElement('h3');heading.textContent='Evaluasi dan Pembahasan';review.append(heading);
 if(!Array.isArray(r.review)){review.append('Pembahasan belum tersedia. Periksa pembaruan SQL.');}else{
 for(const [i,q] of r.review.entries()){
 const card=document.createElement('div');card.style.cssText='padding:16px;margin:12px 0;border:1px solid #52718c;border-radius:12px;background:#193e5e;color:#fff';
 const line=(tag,value,color)=>{const el=document.createElement(tag);el.textContent=value;if(color)el.style.color=color;card.append(el)};
 const selected=q.selected==null?-1:'ABCD'.indexOf(q.selected),correct=selected===q.a;
 line('h4',`${i+1}. ${q.q}`);line('strong',selected<0?'Tidak dijawab':correct?'Benar':'Salah',correct?'#86efac':'#fca5a5');
 line('p','Jawaban kamu: '+(q.o[selected]??'Tidak dijawab'),correct?'#86efac':'#fca5a5');line('p','Jawaban benar: '+(q.o[q.a]??'Tidak tersedia'),'#86efac');line('p','Pembahasan: '+(q.e||'Belum tersedia'));review.append(card);
 }}updateStats();
 }catch(e){quizFinished=false;E('quizDesc').textContent='Pengiriman belum terkonfirmasi. Tekan Selesai untuk mencoba kembali.';report(e)}finally{submitting=false}
};
async function loadGroups(){const c=client(), groups=check(await c.from('study_groups').select('id,group_name,class_name').order('created_at').order('id')), members=check(await c.from('group_members').select('group_id,student_id'));const byId=Object.fromEntries(Object.values(map).map(p=>[p.id,p.username]));const data={};for(const g of groups){const key='Kelas '+g.class_name;(data[key]??=[]).push({name:g.group_name,members:members.filter(m=>m.group_id===g.id).map(m=>byId[m.student_id]||m.student_id)});}localStorage.setItem('sains_teacher_groups_v1',JSON.stringify(data));}
window.sainsGroups={load:loadGroups,save:async(cls,groups)=>{if(currentUser?.role!=='teacher')throw Error('Khusus guru');const payload=groups.map(g=>({name:g.name,members:g.members.map(u=>{if(!map[u]?.id)throw Error('Siswa tidak ditemukan');return map[u].id;})}));check(await client().rpc('sainslab_save_groups',{p_class:cls.replace('Kelas ',''),p_groups:payload}));await loadGroups();}};

window.sainsLKPD = {};
window.sainsLKPD.submitGroup = async function(e) {
    if (!uid || currentUser?.role !== 'student') {
        throw new Error('Silakan login sebagai siswa.');
    }

    const membership = check(
        await client()
            .from('group_members')
            .select('group_id')
            .eq('student_id', uid)
    );

    if (membership.length !== 1) {
        throw new Error('Kamu harus tergabung dalam tepat satu kelompok. Hubungi guru.');
    }

    const groupId = membership[0].group_id;

    const material = ['getaran', 'gelombang'].includes(e.topic)
        ? e.topic
        : 'cahaya';

    return check(await client().rpc(
        'sainslab_submit_group_lkpd',
        {
            p_group_id: groupId,
            p_material: material,
            p_challenge_number: e.topic === "cermin" ? 2 : e.topic === "lensa" ? 3 : 1,
            p_answers: e.submission,
            p_observations: JSON.stringify(
                e.submission.rows || []
            ),
            p_conclusion: e.submission.conclusion || ''
        }
    ));
};
window.sainsLKPD.load = async function(){
 const rows=check(await client().from('lkpd_submissions').select('id,group_id,material,challenge_number,answers,submitted_by,submitted_at'));
 const grades=check(await client().from('lkpd_grades').select('submission_id,score,feedback,graded_at,graded_by'));
 const groups=check(await client().from('study_groups').select('id,group_name,class_name'));
 const members=check(await client().from('group_members').select('group_id,student_id'));
 const names=Object.fromEntries(Object.values(map).map(x=>[x.id,x.username]));
 const old=window.g2cLKPD.db(), entries={}, sheets=[];
 for(const [k,v] of Object.entries(old.entries||{})){if(v.username===currentUser.username)entries[k]={...v,submission:null,grade:null,submittedAt:null,serverId:null};}
 for(const r of rows){
  const topic=r.material==='cahaya'?({1:'cahaya',2:'cermin',3:'lensa'})[r.challenge_number]:r.challenge_number===1?r.material:null;
  if(!topic)continue;
  const g=grades.find(x=>x.submission_id===r.id), grade=g?{score:Number(g.score),comment:g.feedback,gradedAt:g.graded_at,gradedBy:g.graded_by}:null;
  const username=names[r.submitted_by]||r.submitted_by;
  if(!r.group_id)continue;
  else{const group=groups.find(x=>x.id===r.group_id);if(!group)continue;sheets.push({key:JSON.stringify(['Kelas '+group.class_name,group.group_name,members.filter(x=>x.group_id===group.id).map(x=>names[x.student_id]||x.student_id).sort(),topic]),serverId:r.id,group:{name:group.group_name,members:members.filter(x=>x.group_id===group.id).map(x=>names[x.student_id]||x.student_id)},className:group.class_name,topic,by:username,submission:r.answers,date:r.submitted_at,grade});}
 }
 localStorage.setItem('g2c_sim_lkpd_v1',JSON.stringify({version:1,entries}));
 localStorage.setItem('sains_group_lkpd_v1',JSON.stringify(sheets));
};
window.sainsLKPD.studentGrades=async function(topic){
 if(!uid||currentUser?.role!=='student')throw Error('Silakan login sebagai siswa.');
 const studentId=uid,c=client(), material=['cermin','lensa'].includes(topic)?'cahaya':topic;
 const challenge=topic==='cermin'?2:topic==='lensa'?3:1;
 const memberships=check(await c.from('group_members').select('group_id').eq('student_id',studentId));
 const groupIds=memberships.map(x=>x.group_id);
 const rows=check(await c.from('lkpd_submissions').select('id,group_id,submitted_by,submitted_at').eq('material',material).eq('challenge_number',challenge).order('submitted_at',{ascending:false}));
 const group=rows.find(x=>groupIds.includes(x.group_id))||null;
 const ids=[group?.id].filter(Boolean);
 const grades=ids.length?check(await c.from('lkpd_grades').select('submission_id,score,feedback').in('submission_id',ids)):[];
 const groupId=group?.group_id||groupIds[0];
 const names=groupId?check(await c.from('study_groups').select('group_name').eq('id',groupId)):[];
 if(uid!==studentId||currentUser?.role!=='student')throw Error('Sesi berubah.');
 const attach=r=>r?{...r,grade:grades.find(g=>g.submission_id===r.id)||null}:null;
 return {group:attach(group),groupName:names[0]?.group_name||''};
};
window.sainsLKPD.grade=async function(id,score,comment){
 if(currentUser?.role!=='teacher'||!id)throw Error('LKPD server tidak ditemukan atau akses ditolak.');
 check(await client().from('lkpd_grades').upsert({submission_id:id,score,feedback:comment,graded_by:uid,graded_at:new Date().toISOString()},{onConflict:'submission_id'}).select('id').single());
};
// Kelola Animasi: Supabase Database + private Storage.
let cloudAnimations=[], animationRequest=0;
const animationColumns='id,material,title,description,video_url,storage_path,source_name,source_url,license_info,is_active';
async function loadCloudAnimations(){
 const session=uid, seq=++animationRequest;
 const rows=check(await client().from('animations').select(animationColumns).order('title'));
 if(session!==uid||seq!==animationRequest)return;
 cloudAnimations=rows.filter(r=>r.storage_path||r.video_url).map(r=>({id:r.id,topic:r.material,title:r.title,description:r.description,source:r.source_name,sourceUrl:r.source_url,license:r.license_info,status:r.is_active?'published':'draft',path:r.storage_path,url:r.video_url,fileName:r.storage_path?.split('/').pop()||'Video tersimpan'}));
}
teacherAnimations=()=>cloudAnimations;
updateAnimationStorageInfo=async function(){const el=E('animationStorageInfo'),f=E('animationVideoFile')?.files?.[0];if(el)el.textContent=(f?'Ukuran file: '+animationFileSize(f.size)+'. ':'')+'Supabase Storage: maksimum 50 MB per video.';};
const originalAnimationManager=renderTeacherAnimationManager;
renderTeacherAnimationManager=async function(){if(!uid||currentUser?.role!=='teacher')return;try{await loadCloudAnimations();originalAnimationManager()}catch(e){report(e)}};
async function animationMutation(fn){
 if(!uid||currentUser?.role!=='teacher'||animationSaveBusy)return;
 animationSaveBusy=true;const m=E('animationManagerMessage');
 const controls=[...document.querySelectorAll('#teacherViewAnimations input,#teacherViewAnimations select,#teacherViewAnimations textarea,#teacherViewAnimations button')], disabled=controls.map(e=>e.disabled);
 controls.forEach(e=>e.disabled=true);
 try{if(m){m.style.color='#526a80';m.textContent='Menyimpan ke Supabase...';}await fn();await loadCloudAnimations();originalAnimationManager();if(m){m.style.color='#23753b';m.textContent='Perubahan tersimpan di Supabase.';}}
 catch(e){console.error(e);if(m){m.style.color='#b4233c';m.textContent=e.message;}}
 finally{animationSaveBusy=false;controls.forEach((e,i)=>e.disabled=disabled[i]);updateAnimationStorageInfo();}
}
async function removeCloudVideo(path){if(!path)return;const r=await client().storage.from('animations').remove([path]);if(r.error)console.warn('File lama belum dibersihkan:',r.error.message);}
saveTeacherAnimation=function(status){return animationMutation(async()=>{
 const title=E('animationTitle').value.trim(),topic=E('animationTopic').value,sourceUrl=E('animationSourceUrl').value.trim(),file=E('animationVideoFile').files?.[0],id=E('animationEditId').value;
 const previous=cloudAnimations.find(v=>v.id===id);
 if(!title||!topics.includes(topic))throw Error('Isi judul dan materi.');
 if(sourceUrl&&!safeAnimationSourceUrl(sourceUrl))throw Error('Tautan sumber tidak valid.');
 if(id&&!previous)throw Error('Video tidak ditemukan.');
 if(!previous&&!file)throw Error('Pilih file video terlebih dahulu.');
 const mime=file?animationMime(file):'';
 if(file&&(!['video/mp4','video/webm','video/quicktime'].includes(mime)||!file.size||file.size>52428800))throw Error('Gunakan MP4, WebM atau MOV, maksimum 50 MB.');
 let path=null, committed=false;
 try{
 if(file){path=uid+'/'+crypto.randomUUID()+'/'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_');check(await client().storage.from('animations').upload(path,file,{contentType:mime,upsert:false}));}
 const data={material:topic,title,description:E('animationDescription').value.trim(),source_name:E('animationSource').value.trim(),source_url:sourceUrl||null,license_info:E('animationLicense').value.trim(),is_active:status==='published'};
 if(path){data.storage_path=path;data.video_url=null;}
 const q=previous?client().from('animations').update(data).eq('id',id):client().from('animations').insert(data);
 check(await q.select('id').single());committed=true;
 if(path&&previous?.path)await removeCloudVideo(previous.path);
 resetAnimationForm(false);
 }catch(e){if(path&&!committed)console.warn('Upload mungkin tersisa; periksa Storage sebelum menghapus:',path);throw e;}
 });};
toggleTeacherAnimationStatus=id=>animationMutation(async()=>{const v=cloudAnimations.find(x=>x.id===id);if(!v)throw Error('Video tidak ditemukan.');check(await client().from('animations').update({is_active:v.status!=='published'}).eq('id',id).select('id').single());});
deleteTeacherAnimation=id=>{if(!confirm('Hapus video animasi ini?'))return;return animationMutation(async()=>{const v=cloudAnimations.find(x=>x.id===id);if(!v)throw Error('Video tidak ditemukan.');check(await client().from('animations').delete().eq('id',id).select('id').single());await removeCloudVideo(v.path);if(E('animationEditId').value===id)resetAnimationForm();});};
let studentAnimationRender=0;
renderStudentTeacherAnimations=async function(topic){
 const box=E('teacherAnimationVideoList');if(!box)return;const seq=++studentAnimationRender,session=uid;
 box.textContent='Memuat video animasi...';
 try{await loadCloudAnimations();if(seq!==studentAnimationRender||session!==uid||!box.isConnected)return;
 const list=cloudAnimations.filter(v=>v.topic===topic&&v.status==='published');
 if(!list.length){box.innerHTML='<div class="animation-video-empty" style="grid-column:1/-1">Video animasi belum tersedia.</div>';return;}
 box.innerHTML=list.map(v=>`<article class="animation-video-card"><div id="animationVideoHolder_${v.id}" class="animation-video-loading">Memuat video...</div><div class="animation-video-info"><h4>${escapeHtml(v.title)}</h4><p>${escapeHtml(v.description||'Video animasi pembelajaran dari guru.')}</p>${animationCredit(v)}</div></article>`).join('');
 for(const v of list){const holder=E('animationVideoHolder_'+v.id);if(!holder)continue;try{const url=v.path?check(await client().storage.from('animations').createSignedUrl(v.path,3600)).signedUrl:safeAnimationSourceUrl(v.url);if(seq!==studentAnimationRender||session!==uid||!holder.isConnected)continue;if(!url)throw Error('URL tidak tersedia');const player=document.createElement('video');player.controls=true;player.preload='metadata';player.playsInline=true;player.addEventListener('error',()=>{if(holder.isConnected)holder.textContent='Video gagal diputar. Buka ulang menu atau gunakan MP4 (H.264/AAC).';},{once:true});holder.className='';holder.replaceChildren(player);player.src=url;}catch(e){if(holder.isConnected)holder.textContent='Video tidak dapat dimuat: '+e.message;}}
 }catch(e){if(seq===studentAnimationRender&&session===uid)box.textContent='Gagal memuat animasi: '+e.message;}
};

// Science Adventure: one shared setting, stored in the existing getaran row.
const adventureMaterial='getaran';
let adventureCloud=null, adventureBusy=false, adventureSeq=0;
const adventureDefault=()=>({url:G2C_ADVENTURE_DEFAULT_URL,mode:'default',qrImage:null,qrForUrl:G2C_ADVENTURE_DEFAULT_URL});
g2cAdventureSettings=()=>adventureCloud||adventureDefault();
async function loadAdventure(){
 const session=uid, seq=++adventureSeq;
 if(!session)throw Error('Silakan login kembali.');
 const r=check(await client().from('science_adventure').select('id,game_url,qr_code_url,is_active').eq('material',adventureMaterial).single());
 if(session!==uid||seq!==adventureSeq)throw Error('Permintaan pengaturan sudah berubah.');
 if(!r.is_active)throw Error('Science Adventure belum aktif.');
 if(r.game_url&&!g2cAdventureValidUrl(r.game_url))throw Error('Tautan game pada database tidak valid.');
 const url=r.game_url||G2C_ADVENTURE_DEFAULT_URL;
 const qr=typeof r.qr_code_url==='string'&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(r.qr_code_url)?r.qr_code_url:null;
 adventureCloud={id:r.id,url,mode:qr?'manual':r.game_url?'auto':'default',qrImage:qr,qrForUrl:url};
 return adventureCloud;
}
const originalAdventureRender=renderScienceAdventure;
renderScienceAdventure=async function(){
 const session=uid;
 adventureCloud=null;
 const link=E('g2cAdventureLaunch'), text=E('g2cAdventureUrlText'), qr=E('g2cAdventureQr'), status=E('g2cAdventureCopyStatus');
 link.removeAttribute('href');text.removeAttribute('href');text.textContent='Memuat tautan...';qr.removeAttribute('src');status.textContent='';
 try{await loadAdventure();if(session===uid)originalAdventureRender();}
 catch(e){if(session===uid){text.textContent='Tautan belum tersedia';status.textContent='Gagal memuat: '+e.message;}}
};
const originalAdventureCopy=copyScienceAdventureLink;
copyScienceAdventureLink=function(){if(!adventureCloud){E('g2cAdventureCopyStatus').textContent='Tautan belum dimuat.';return;}originalAdventureCopy();};
const originalAdventureTeacher=renderScienceAdventureTeacher;
renderScienceAdventureTeacher=async function(){
 if(!uid||currentUser?.role!=='teacher'||adventureBusy)return;
 adventureCloud=null;adventureBusy=true;const session=uid;
 E('g2cAdventureUrlInput').value='';g2cAdventureTeacherMessage('Memuat pengaturan Supabase...');
 try{await loadAdventure();if(session===uid)originalAdventureTeacher();}
 catch(e){if(session===uid)g2cAdventureTeacherMessage(e.message,true);}
 finally{adventureBusy=false;}
};
async function writeAdventure(reset){
 if(!uid||currentUser?.role!=='teacher'||adventureBusy)return;
 if(!adventureCloud){g2cAdventureTeacherMessage('Buka ulang pengaturan sebelum menyimpan.',true);return;}
 const previous=adventureCloud, raw=E('g2cAdventureUrlInput').value.trim();
 if(!reset&&!g2cAdventureValidUrl(raw)){g2cAdventureTeacherMessage('Masukkan URL HTTPS yang valid.',true);return;}
 const qr=reset?null:g2cAdventurePendingQr||(!g2cAdventureForceAuto&&raw===previous.url?previous.qrImage:null);
 if(qr&&!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(qr)){g2cAdventureTeacherMessage('Format QR tidak valid.',true);return;}
 adventureBusy=true;const session=uid;
 g2cAdventureTeacherMessage('Menyimpan ke Supabase...');
 try{
  check(await client().from('science_adventure').update({game_url:reset?null:raw,qr_code_url:qr,updated_at:new Date().toISOString()}).eq('id',previous.id).select('id').single());
  await loadAdventure();if(session!==uid)return;
  originalAdventureTeacher();g2cAdventureTeacherMessage(reset?'Pengaturan bawaan berhasil dipulihkan di Supabase.':'Perubahan tersimpan di Supabase. Siswa dapat membuka ulang menu untuk melihat perubahan.');
 }catch(e){if(session===uid)g2cAdventureTeacherMessage('Penyimpanan belum terkonfirmasi: '+e.message,true);}
 finally{adventureBusy=false;}
}
saveScienceAdventureSettings=()=>writeAdventure(false);
resetScienceAdventureSettings=function(){if(currentUser?.role==='teacher'&&!adventureBusy&&confirm('Kembalikan tautan dan QR Science Adventure ke versi bawaan?'))return writeAdventure(true);};

window.g2cBoot=()=>{localStorage.removeItem(CURRENT_KEY);localStorage.removeItem(USERS_KEY);showAuth('landing')};

// Battle Quiz: use existing authenticated client, never a second auth session.
window.sainsBattle={
 async guard(){if(currentUser?.role!=='teacher'||!uid)throw Error('Login sebagai guru');return uid},
 async rpc(name,args){await this.guard();return check(await client().rpc(name,args))},
 async questions(material){return check(await client().from('battle_questions').select('id,question_number,question,options,points').eq('material',material).order('question_number'))},
 async create(material,cls,names){const owner=await this.guard();const questions=await this.questions(material);if(questions.length!==25)throw Error('Bank soal belum lengkap');const id=await this.rpc('battle_teacher_create_session',{p_material:material,p_class_name:cls,p_teams:names.map(team_name=>({team_name}))});const teams=check(await client().from('battle_teams').select('id,team_name,score').eq('session_id',id));await this.rpc('battle_start_session',{p_session_id:id});return {id,owner,questions,teams}},
 claim(id,n,team){return this.rpc('battle_teacher_claim_question',{p_session_id:id,p_question_number:n,p_team_id:team})},
 open(id,n,code){return this.rpc('battle_teacher_open_question',{p_session_id:id,p_question_number:n,p_access_code:code})},
 submit(id,n,code,answer){return this.rpc('battle_teacher_submit_answer',{p_session_id:id,p_question_number:n,p_access_code:code,p_answer:answer})},
 finish(id){return this.rpc('battle_finish_session',{p_session_id:id})},
 async latest(){const owner=await this.guard();const rows=check(await client().from('battle_quiz').select('id,material,status,created_at').eq('created_by',owner).in('status',['playing','finished']).order('created_at',{ascending:false}).limit(1));if(!rows.length)return null;const match=rows[0];const [questions,teams,status]=await Promise.all([this.questions(match.material),client().from('battle_teams').select('id,team_name,score').eq('session_id',match.id).then(check),client().from('battle_question_status').select('question_id,locked_by,status,is_correct,awarded_points').eq('session_id',match.id).then(check)]);return {owner,match,questions,teams,status}}
};
window.sainsFriendSearch=async function(query){
 if(!uid||currentUser?.role!=='student')throw Error('Login sebagai siswa.');
 const owner=uid;
 const rows=check(await client().rpc('sainslab_search_friends',{p_query:String(query).trim()}));
 if(uid!==owner)throw Error('Sesi akun berubah.');
 return rows||[];
};
})();
