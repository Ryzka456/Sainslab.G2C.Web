


// Penyimpanan aman: tetap dapat membuka website saat browser memblokir localStorage.
(function installSafeSainsLabStorage(){
  try{
    const key='__sainslab_storage_test__';
    window.localStorage.setItem(key,'ok');
    window.localStorage.removeItem(key);
  }catch(err){
    const temp=Object.create(null);
    const fallback={
      getItem:key=>Object.prototype.hasOwnProperty.call(temp,key)?temp[key]:null,
      setItem:(key,value)=>{temp[key]=String(value)},
      removeItem:key=>{delete temp[key]},
      clear:()=>{Object.keys(temp).forEach(key=>delete temp[key])},
      key:index=>Object.keys(temp)[index]||null,
      get length(){return Object.keys(temp).length}
    };
    try{Object.defineProperty(window,'localStorage',{configurable:true,value:fallback});}
    catch(e){console.warn('Penyimpanan browser dibatasi. Gunakan browser Chrome/Edge untuk penyimpanan data.',e)}
  }
})();

const BUILTIN_PROFILE_AVATARS={
  'builtin:1':'./assets/images/images-013.jpg',
  'builtin:2':'./assets/images/images-014.jpg',
  'builtin:3':'./assets/images/images-015.jpg',
  'builtin:4':'./assets/images/images-016.jpg',
  'builtin:5':'./assets/images/images-017.jpg',
  'builtin:6':'./assets/images/images-018.jpg',
  'builtin:7':'./assets/images/images-019.jpg'
};
let pendingProfileAvatar=null;

const TEACHER_ANIMATIONS_KEY='sainslab_teacher_animations_v1';
const ANIMATION_DB_NAME='sainslab_media_db';
const ANIMATION_DB_STORE='animation_videos';
let activeAnimationObjectUrls=[];
let animationSaveBusy=false;
let animationStorageInfoSeq=0;
function animationFileSize(bytes){
  if(!Number.isFinite(bytes)||bytes<0)return '—';
  return bytes>=1024**3?(bytes/1024**3).toFixed(2)+' GB':(bytes/1024**2).toFixed(1)+' MB';
}
async function updateAnimationStorageInfo(){
  const info=document.getElementById('animationStorageInfo');if(!info)return;
  const seq=++animationStorageInfoSeq;
  const file=document.getElementById('animationVideoFile')?.files?.[0];
  const selected=file?'Ukuran file: '+animationFileSize(file.size)+'. ':'';
  info.textContent=selected+'Kapasitas mengikuti kuota penyimpanan browser.';
  try{
    const estimate=await navigator.storage?.estimate?.();
    if(seq!==animationStorageInfoSeq||!estimate||!Number.isFinite(estimate.quota)||!Number.isFinite(estimate.usage))return;
    const free=Math.max(0,estimate.quota-estimate.usage);
    info.textContent=selected+'Perkiraan ruang browser tersedia: '+animationFileSize(free)+'.'+(file&&file.size>free?' Ruang mungkin tidak mencukupi; hapus video yang tidak diperlukan.':'');
  }catch(e){}
}
function animationMime(file){
  const ext=file.name.toLowerCase().split('.').pop();
  const known={mp4:'video/mp4',mov:'video/quicktime',webm:'video/webm',ogg:'video/ogg',ogv:'video/ogg'};
  return known[ext]||(file.type.startsWith('video/')?file.type:'');
}
function animationStorageError(e){
  if(e?.name==='QuotaExceededError'||/quota|disk full|no space/i.test(e?.message||''))return 'Ruang penyimpanan browser tidak mencukupi. Hapus video yang tidak diperlukan atau kosongkan ruang perangkat, lalu coba lagi.';
  return 'Video gagal disimpan. Pastikan penyimpanan browser diizinkan, ruang perangkat cukup, dan coba gunakan Chrome dalam mode biasa.';
}

function safeAnimationSourceUrl(value){
  try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)?u.href:'';}catch(e){return '';}
}
function animationCredit(v){
  const url=safeAnimationSourceUrl(v.sourceUrl||'');
  return `<div style="font-size:.85rem;line-height:1.5;margin-top:8px;overflow-wrap:anywhere;color:inherit"><strong>Sumber:</strong> ${escapeHtml(v.source||'Belum dicantumkan')}${url?` · <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Lihat sumber asli</a>`:''}${v.license?`<br>Lisensi / izin: ${escapeHtml(v.license)}`:''}</div>`;
}
function teacherAnimations(){
  try{
    let data=JSON.parse(localStorage.getItem(TEACHER_ANIMATIONS_KEY)||'[]');
    return Array.isArray(data)?data:[];
  }catch(e){return []}
}
function saveTeacherAnimationsMeta(data){
  localStorage.setItem(TEACHER_ANIMATIONS_KEY,JSON.stringify(data));
}
function openAnimationDB(){
  return new Promise((resolve,reject)=>{
    if(!('indexedDB' in window)){reject(new Error('IndexedDB tidak tersedia'));return}
    const req=indexedDB.open(ANIMATION_DB_NAME,1);
    req.onupgradeneeded=()=>{
      const db=req.result;
      if(!db.objectStoreNames.contains(ANIMATION_DB_STORE)){
        db.createObjectStore(ANIMATION_DB_STORE,{keyPath:'id'});
      }
    };
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error||new Error('Database video gagal dibuka'));
  });
}
async function putAnimationBlob(id,file){
  const db=await openAnimationDB();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(ANIMATION_DB_STORE,'readwrite');
    tx.objectStore(ANIMATION_DB_STORE).put({id,blob:file});
    tx.oncomplete=()=>{db.close();resolve(true)};
    tx.onerror=()=>{db.close();reject(tx.error||new Error('Video gagal disimpan'))};
    tx.onabort=()=>{db.close();reject(tx.error||new Error('Penyimpanan video dibatalkan'))};
  });
}
async function getAnimationBlob(id){
  const db=await openAnimationDB();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(ANIMATION_DB_STORE,'readonly');
    const req=tx.objectStore(ANIMATION_DB_STORE).get(id);
    req.onsuccess=()=>{db.close();resolve(req.result?.blob||null)};
    req.onerror=()=>{db.close();reject(req.error||new Error('Video gagal dibaca'))};
  });
}
async function deleteAnimationBlob(id){
  try{
    const db=await openAnimationDB();
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(ANIMATION_DB_STORE,'readwrite');
      tx.objectStore(ANIMATION_DB_STORE).delete(id);
      tx.oncomplete=()=>{db.close();resolve(true)};
      tx.onerror=()=>{db.close();reject(tx.error||new Error('Video gagal dihapus'))};
    });
  }catch(e){return false}
}
function cleanupAnimationObjectUrls(){
  activeAnimationObjectUrls.forEach(url=>{try{URL.revokeObjectURL(url)}catch(e){}});
  activeAnimationObjectUrls=[];
}
const topicData={
 getaran:{name:'Getaran',intro:'Getaran adalah gerak bolak-balik secara teratur melalui titik keseimbangan.',points:['Satu getaran adalah satu gerak bolak-balik penuh.','Amplitudo adalah simpangan maksimum dari titik keseimbangan.','Periode (T) adalah waktu yang dibutuhkan untuk satu getaran.','Frekuensi (f) adalah jumlah getaran setiap sekon.'],formula:'f = n / t   dan   T = t / n = 1 / f',example:'Contoh: benda bergetar 20 kali dalam 10 s. f = 20/10 = 2 Hz dan T = 1/2 = 0,5 s.'},
 gelombang:{name:'Gelombang',intro:'Gelombang adalah getaran yang merambat dan membawa energi tanpa memindahkan medium secara keseluruhan.',points:['Panjang gelombang (λ) adalah jarak satu gelombang penuh.','Amplitudo menunjukkan simpangan maksimum gelombang.','Frekuensi menyatakan jumlah gelombang tiap sekon.','Cepat rambat bergantung pada panjang gelombang dan frekuensi.'],formula:'v = λ × f',example:'Contoh: λ = 2 m dan f = 5 Hz. Maka v = 2 × 5 = 10 m/s.'},
 cahaya:{name:'Cahaya',intro:'Cahaya adalah gelombang elektromagnetik yang dapat merambat tanpa medium.',points:['Cahaya merambat lurus pada medium homogen.','Sudut datang sama dengan sudut pantul.','Pembiasan terjadi saat cahaya melewati dua medium berbeda.','Indeks bias menunjukkan seberapa besar cahaya dibelokkan.'],formula:'n₁ sin θ₁ = n₂ sin θ₂',example:'Contoh: cahaya dari udara (n≈1) masuk ke kaca (n≈1,5). Sudut bias lebih kecil daripada sudut datang.'}
};

const TEACHER_QUESTIONS_KEY='sainslab_teacher_questions_v1';
const BASE_QUESTION_OVERRIDES_KEY='sainslab_base_question_overrides_v1';

function teacherQuestions(){
  try{
    let data=JSON.parse(localStorage.getItem(TEACHER_QUESTIONS_KEY)||'[]');
    return Array.isArray(data)?data:[];
  }catch(e){return []}
}
function saveTeacherQuestions(data){
  localStorage.setItem(TEACHER_QUESTIONS_KEY,JSON.stringify(data));
}
function baseQuestionOverrides(){
  try{
    let data=JSON.parse(localStorage.getItem(BASE_QUESTION_OVERRIDES_KEY)||'{}');
    return data&&typeof data==='object'?data:{};
  }catch(e){return {}}
}
function saveBaseQuestionOverrides(data){
  localStorage.setItem(BASE_QUESTION_OVERRIDES_KEY,JSON.stringify(data));
}
function baseQuestionKey(topic,index){return topic+'__'+index}
function effectiveBaseQuestions(topic){
  let overrides=baseQuestionOverrides();
  return (quizBank[topic]||[]).map((q,index)=>{
    let ov=overrides[baseQuestionKey(topic,index)];
    return ov?{...q,...ov,baseIndex:index,origin:'base',overridden:true}:{...q,baseIndex:index,origin:'base',overridden:false};
  });
}
function publishedTeacherQuestions(topic){
  return teacherQuestions()
    .filter(x=>x.topic===topic&&x.status==='published')
    .map(x=>({q:x.q,o:x.o,a:Number(x.a),e:x.e||'Pembahasan belum ditambahkan oleh guru.',image:x.image||null,teacherCreated:true,id:x.id,origin:'custom'}));
}
function getQuizQuestions(topic){
  return [...effectiveBaseQuestions(topic),...publishedTeacherQuestions(topic)];
}
function quizPassMinimum(total){
  return Math.max(1,Math.ceil(total*2/3));
}
const quizBank={
 getaran:[
  {q:'Sebuah bandul melakukan 20 getaran dalam 10 sekon. Berapakah frekuensinya?',o:['0,5 Hz','2 Hz','10 Hz','20 Hz'],a:1,e:'Gunakan rumus f = n/t. Diketahui n = 20 getaran dan t = 10 s, sehingga f = 20/10 = 2 Hz.'},
  {q:'Besaran yang menyatakan waktu yang diperlukan untuk melakukan satu getaran penuh disebut ...',o:['amplitudo','frekuensi','periode','simpangan'],a:2,e:'Periode (T) adalah waktu yang diperlukan benda untuk melakukan satu getaran penuh.'},
  {q:'Jika frekuensi suatu getaran 4 Hz, berapakah periodenya?',o:['0,25 s','2 s','4 s','8 s'],a:0,e:'Gunakan hubungan T = 1/f. Maka T = 1/4 = 0,25 s.'},
  {q:'Simpangan maksimum atau jarak terjauh benda dari titik keseimbangan disebut ...',o:['amplitudo','periode','frekuensi','getaran'],a:0,e:'Amplitudo adalah simpangan maksimum benda yang bergetar dari titik keseimbangannya.'},
  {q:'Hubungan yang benar antara periode (T) dan frekuensi (f) adalah ...',o:['T = f','T = 1/f','T = f²','T = f/2'],a:1,e:'Periode dan frekuensi berbanding terbalik. Hubungannya adalah T = 1/f dan f = 1/T.'},
  {q:'Sebuah benda melakukan 40 getaran dalam waktu 10 sekon. Frekuensi benda tersebut adalah ...',o:['2 Hz','4 Hz','10 Hz','40 Hz'],a:1,e:'f = n/t = 40/10 = 4 Hz. Artinya benda melakukan 4 getaran setiap sekon.'},
  {q:'Sebuah bandul melakukan 20 getaran selama 10 sekon. Periode getarannya adalah ...',o:['0,2 s','0,5 s','2 s','10 s'],a:1,e:'Gunakan T = t/n. T = 10/20 = 0,5 s.'},
  {q:'Suatu benda bergetar dengan frekuensi 5 Hz selama 4 sekon. Jumlah getaran yang terjadi adalah ...',o:['9 getaran','20 getaran','25 getaran','40 getaran'],a:1,e:'Dari f = n/t diperoleh n = f × t. Jadi n = 5 × 4 = 20 getaran.'},
  {q:'Jika periode suatu getaran 0,2 sekon, frekuensinya adalah ...',o:['0,2 Hz','2 Hz','5 Hz','20 Hz'],a:2,e:'Gunakan f = 1/T. Maka f = 1/0,2 = 5 Hz.'},
  {image:'./assets/images/images-020.svg',q:'Perhatikan gambar bandul. Jika bandul bergerak A–B–C, berapa bagian dari satu getaran penuh?',o:['1/4 getaran','1/2 getaran','3/4 getaran','1 getaran'],a:1,e:'A–B–C merupakan setengah getaran. Satu getaran penuh adalah A–B–C–B–A.'},
  {q:'Manakah yang merupakan contoh peristiwa getaran dalam kehidupan sehari-hari?',o:['Bandul jam bergerak bolak-balik','Batu diam di atas meja','Air tersimpan di dalam botol','Buku diletakkan di rak'],a:0,e:'Bandul jam bergerak bolak-balik secara teratur melewati titik keseimbangan sehingga merupakan contoh getaran.'},
  {q:'Jika frekuensi suatu getaran semakin besar, maka periodenya akan ...',o:['semakin besar','semakin kecil','tetap','menjadi nol'],a:1,e:'Karena T = 1/f, frekuensi dan periode berbanding terbalik. Jika f membesar, T mengecil.'},
  {q:'Sebuah benda bergetar dengan frekuensi 5 Hz dan melakukan 50 getaran. Waktu yang diperlukan adalah ...',o:['5 s','10 s','25 s','250 s'],a:1,e:'Dari f = n/t diperoleh t = n/f. Maka t = 50/5 = 10 s.'},
  {q:'Sebuah bandul memiliki periode 0,5 sekon. Dalam waktu 10 sekon, jumlah getaran yang dilakukan adalah ...',o:['5 getaran','10 getaran','20 getaran','50 getaran'],a:2,e:'Gunakan T = t/n sehingga n = t/T. Maka n = 10/0,5 = 20 getaran.'},
  {q:'Sebuah benda memiliki frekuensi 2 Hz. Dalam waktu 5 sekon, berapa jumlah getaran yang dilakukan?',o:['2 getaran','5 getaran','7 getaran','10 getaran'],a:3,e:'Gunakan n = f × t. Maka n = 2 × 5 = 10 getaran.'}
 ],
 gelombang:[
  {q:'Rumus cepat rambat gelombang yang benar adalah ...',o:['v=λ/f','v=λ×f','v=f/λ','v=t/n'],a:1,e:'Cepat rambat gelombang adalah v = λ × f.'},
  {q:'Gelombang memiliki λ=3 m dan f=4 Hz. Cepat rambatnya ...',o:['0,75 m/s','7 m/s','12 m/s','24 m/s'],a:2,e:'v = 3 × 4 = 12 m/s.'},
  {q:'Jarak satu gelombang penuh disebut ...',o:['periode','frekuensi','amplitudo','panjang gelombang'],a:3,e:'Panjang gelombang (λ) adalah jarak satu siklus gelombang penuh.'},
  {q:'Besaran yang menunjukkan jumlah gelombang setiap sekon adalah ...',o:['frekuensi','amplitudo','panjang gelombang','waktu'],a:0,e:'Frekuensi menyatakan banyaknya gelombang tiap sekon.'},
  {q:'Gelombang mekanik ideal memindahkan ...',o:['massa medium','energi','seluruh partikel medium','warna'],a:1,e:'Gelombang memindahkan energi, sedangkan partikel medium hanya bergetar di sekitar posisi setimbang.'},
  {"q": "Pada gelombang transversal, arah getar partikel terhadap arah rambat adalah ...", "o": ["sejajar", "tegak lurus", "berlawanan selalu", "melingkar"], "a": 1, "e": "Arah getar tegak lurus terhadap arah rambat."},
  {"q": "Saat gelombang transversal merambat mendatar pada tali, pita yang diikat pada tali akan ...", "o": ["ikut berpindah ke ujung tali", "diam sepenuhnya", "bergerak naik turun di sekitar posisi awal", "bergerak dengan laju rambat gelombang"], "a": 2, "e": "Partikel tali berosilasi di sekitar titik setimbang, bukan ikut merambat."},
  {"q": "Pada gelombang longitudinal, arah getar partikel adalah ...", "o": ["tegak lurus arah rambat", "sejajar arah rambat", "melingkar", "selalu vertikal"], "a": 1, "e": "Rapatan dan renggangan terjadi karena getaran sejajar arah rambat."},
  {"q": "Jarak antara dua rapatan berurutan adalah ...", "o": ["setengah panjang gelombang", "dua panjang gelombang", "amplitudo", "satu panjang gelombang"], "a": 3, "e": "Dua rapatan berurutan memiliki fase sama dan terpisah satu λ."},
  {"image":"./assets/images/images-021.svg", "q": "Jarak vertikal puncak ke lembah pada tali adalah 16 cm. Amplitudonya ...", "o": ["8 cm", "16 cm", "32 cm", "4 cm"], "a": 0, "e": "Diketahui jarak puncak–lembah = 16 cm. Ditanya A. Rumus A = jarak/2 = 16/2 = 8 cm."},
  {"q": "Gelombang melakukan 24 siklus dalam 6 s. Periodenya ...", "o": ["4 s", "0,25 s", "6 s", "0,5 s"], "a": 1, "e": "Diketahui n = 24, t = 6 s. Ditanya T. T = t/n = 6/24 = 0,25 s."},
  {"q": "Gelombang merambat 18 m dalam 3 s dengan frekuensi 2 Hz. Panjang gelombangnya ...", "o": ["12 m", "6 m", "3 m", "9 m"], "a": 2, "e": "Diketahui s = 18 m, t = 3 s, f = 2 Hz. Ditanya λ. v = s/t = 6 m/s; λ = v/f = 3 m."},
  {"q": "Panjang gelombang 80 cm dan periode 0,2 s. Cepat rambatnya ...", "o": ["0,16 m/s", "16 m/s", "2 m/s", "4 m/s"], "a": 3, "e": "Diketahui λ = 0,8 m, T = 0,2 s. Ditanya v. v = λ/T = 0,8/0,2 = 4 m/s."},
  {"q": "Mengapa bunyi pengeras suara tidak dapat merambat di ruang hampa?", "o": ["Tidak ada medium untuk meneruskan getaran", "Frekuensi bunyi menjadi tak terbatas", "Amplitudo selalu bertambah", "Bunyi berubah menjadi cahaya"], "a": 0, "e": "Bunyi adalah gelombang mekanik yang memerlukan medium."},
  {"q": "Dua sumber bunyi memiliki frekuensi 200 Hz dan 400 Hz. Pada medium yang sama, sumber kedua menghasilkan ...", "o": ["nada lebih rendah", "nada lebih tinggi", "nada sama", "bunyi pasti lebih keras"], "a": 1, "e": "Frekuensi menentukan tinggi nada, bukan langsung menentukan keras bunyi."}
 ],
 cahaya:[
  {q:'Pada pemantulan, hubungan sudut datang dan sudut pantul adalah ...',o:['sudut datang lebih besar','sudut pantul lebih besar','sama besar','tidak berhubungan'],a:2,e:'Hukum pemantulan menyatakan sudut datang sama dengan sudut pantul.'},
  {q:'Pembelokan cahaya ketika berpindah medium disebut ...',o:['difraksi','pembiasan','getaran','resonansi'],a:1,e:'Pembiasan terjadi ketika cahaya berubah arah saat memasuki medium yang berbeda.'},
  {q:'Cahaya dapat merambat di ruang hampa karena ...',o:['memerlukan air','merupakan gelombang elektromagnetik','selalu dipantulkan','tidak memiliki energi'],a:1,e:'Gelombang elektromagnetik tidak membutuhkan medium untuk merambat.'},
  {q:'Jika cahaya datang miring dari udara menuju kaca, cahaya akan ...',o:['menjauhi normal','mendekati normal','berhenti','hilang seluruhnya'],a:1,e:'Ketika masuk ke medium dengan indeks bias lebih besar, cahaya membelok mendekati garis normal.'},
  {q:'Rumus hukum Snell adalah ...',o:['n₁ sinθ₁=n₂ sinθ₂','v=λf','f=n/t','T=t/n'],a:0,e:'Hukum Snell ditulis n₁ sin θ₁ = n₂ sin θ₂.'},
  {"q": "Bayangan benda pada cermin datar bersifat ...", "o": ["nyata, terbalik, sama besar", "maya, tegak, sama besar", "maya, terbalik, diperkecil", "nyata, tegak, diperbesar"], "a": 1, "e": "Cermin datar menghasilkan bayangan maya, tegak, dan sama besar."},
  {"image":"./assets/images/images-022.svg", "q": "Sinar datang membentuk sudut 35° terhadap permukaan cermin datar. Sudut pantul terhadap normal adalah ...", "o": ["35°", "70°", "55°", "90°"], "a": 2, "e": "Diketahui sudut terhadap permukaan 35°. Ditanya sudut pantul. i = 90° − 35° = 55°; r = i = 55°."},
  {"q": "Mengapa dasar kolam terlihat lebih dangkal saat dilihat dari udara?", "o": ["Cahaya diserap air", "Cahaya merambat lurus tanpa perubahan arah", "Cahaya dipantulkan seluruhnya", "Cahaya dari dasar kolam dibiaskan saat keluar dari air"], "a": 3, "e": "Pembiasan dari air ke udara menyebabkan posisi bayangan dasar tampak lebih dekat ke permukaan."},
  {"q": "Cermin yang digunakan sebagai spion kendaraan untuk memperluas bidang pandang adalah ...", "o": ["cermin cembung", "cermin cekung", "cermin datar", "cermin cekung dengan benda di fokus"], "a": 0, "e": "Cermin cembung menghasilkan bayangan maya, tegak, diperkecil dan bidang pandang luas."},
  {"q": "Benda diletakkan di antara cermin cekung dan titik fokusnya. Bayangan yang terbentuk ...", "o": ["nyata, terbalik, diperkecil", "maya, tegak, diperbesar", "nyata, tegak, sama besar", "maya, terbalik, diperbesar"], "a": 1, "e": "Di dalam jarak fokus cermin cekung, bayangan maya, tegak dan diperbesar."},
  {"q": "Benda berada 30 cm di depan lensa cembung dengan fokus 10 cm. Jarak bayangan adalah ...", "o": ["10 cm", "20 cm", "15 cm", "40 cm"], "a": 2, "e": "Diketahui s = 30 cm, f = 10 cm. Ditanya s′. 1/s′ = 1/f − 1/s = 1/10 − 1/30 = 1/15. Jadi s′ = 15 cm."},
  {"q": "Lensa cekung terhadap berkas sinar sejajar bersifat ...", "o": ["mengumpulkan sinar", "memantulkan seluruh sinar", "membuat sinar tetap sejajar", "menyebarkan sinar"], "a": 3, "e": "Lensa cekung bersifat divergen, yaitu menyebarkan berkas sinar."},
  {"q": "Benda berada di antara lup dan titik fokus lup. Bayangan yang dilihat adalah ...", "o": ["maya, tegak, diperbesar", "nyata, terbalik, diperbesar", "maya, tegak, diperkecil", "nyata, tegak, sama besar"], "a": 0, "e": "Lup menggunakan lensa cembung dengan benda di dalam jarak fokus."},
  {"q": "Penderita rabun jauh (miopi) dibantu dengan ...", "o": ["lensa cembung", "lensa cekung", "cermin cekung", "lensa datar"], "a": 1, "e": "Lensa cekung membantu menggeser fokus bayangan ke retina."},
  {"q": "Urutan proses utama pembentukan pelangi primer pada tetes air adalah ...", "o": ["pemantulan luar lalu penyerapan", "penguraian tanpa pembiasan", "pembiasan dan penguraian, pemantulan internal, lalu pembiasan keluar", "pemantulan internal tanpa pembiasan"], "a": 2, "e": "Cahaya masuk dibiaskan dan terurai, dipantulkan sekali di dalam tetes air, lalu dibiaskan saat keluar."}
 ]
};
const defaultUsers={'guru':{password:'guru123',name:'Guru IPA',className:'MTsN 3 Probolinggo',role:'teacher',avatar:'builtin:1'}};
const USERS_KEY='g2c_users_signup_v2';
const CURRENT_KEY='g2c_current_user_signup_v2';
let currentUser=null,currentTopic='getaran',currentQuizTopic='getaran',qIndex=0,qScore=0,answered=false,timerSec=1200,timerId=null,quizAnswers=[],quizFinished=false,quizTimedOut=false,authRole='student',teacherViewBusy=false;
function validStudentClass(c){let v=String(c||'').toUpperCase().replace(/KELAS|\s/g,'').replace(/^VIII/,'8');return v==='8A'?'Kelas VIII A':v==='8B'?'Kelas VIII B':'';}
function users(){let u=JSON.parse(localStorage.getItem(USERS_KEY)||'null')||{};u={...defaultUsers,...u};u.guru={...defaultUsers.guru,...(u.guru||{})};Object.values(u).forEach(r=>{if(r.role==='student')r.className=validStudentClass(r.className);});localStorage.setItem(USERS_KEY,JSON.stringify(u));return u}
function stateKey(username){return 'g2c_state_'+(username||currentUser?.username||'guest')}
function defaultState(){return {progress:{getaran:0,gelombang:0,cahaya:0},scores:{getaran:0,gelombang:0,cahaya:0},activities:[]}}
function state(username){let s=JSON.parse(localStorage.getItem(stateKey(username))||'null')||defaultState();s.progress=s.progress||{getaran:0,gelombang:0,cahaya:0};s.scores=s.scores||{getaran:0,gelombang:0,cahaya:0};s.activities=s.activities||[];return s}
function saveState(s,username){localStorage.setItem(stateKey(username),JSON.stringify(s));if(!username||username===currentUser?.username)updateStats()}
function logActivity(label){if(!currentUser||currentUser.role==='teacher')return;let s=state();s.activities.unshift({label,time:new Date().toLocaleString('id-ID')});s.activities=s.activities.slice(0,20);saveState(s)}
function showAuth(which){
  if(which==='signup'&&authRole==='teacher')which='login';
  ['landing','roleScreen','loginScreen','signupScreen','app'].forEach(id=>{
    let el=document.getElementById(id);if(el)el.classList.add('hidden');
  });
  let target=which==='login'?'loginScreen':which==='signup'?'signupScreen':which==='role'?'roleScreen':'landing';
  document.getElementById(target).classList.remove('hidden');
  document.querySelectorAll('.auth-message').forEach(el=>{el.textContent='';el.classList.remove('auth-success')});
}
function openRoleAuth(which){
  if(which==='signup'&&authRole==='teacher'){
    const info=document.getElementById('teacherSignupInfo');
    if(info)info.classList.remove('hidden');
    return;
  }
  showAuth(which);
}
function backFromAuth(){showAuth(authRole==='student'?'role':'landing')}

function rolePress(ev,role,el){
  if(el)el.classList.add('role-pressed');
  selectRole(role);
}
function selectRole(role){
  authRole=role==='teacher'?'teacher':'student';
  let teacher=authRole==='teacher';
  let badge=document.getElementById('loginRoleBadge');
  let title=document.getElementById('loginTitle');
  let help=document.getElementById('loginHelp');
  let note=document.getElementById('loginNote');
  if(badge){
    badge.textContent=teacher?'👩‍🏫 Akun Guru':'🎓 Akun Siswa';
    badge.className='login-role-badge'+(teacher?' teacher':' hidden');
  }
  if(title)title.textContent=teacher?'Login Guru':'Login Siswa';
  if(help)help.classList.toggle('hidden',teacher);
  if(note){
    note.classList.toggle('hidden',!teacher);
    note.textContent=teacher?'Masukkan akun guru yang diberikan pengelola sekolah.':'';
  }
  let user=document.getElementById('loginUser');
  let pass=document.getElementById('loginPass');
  if(user)user.value=teacher?'guru':'';
  if(pass)pass.value='';
  const choiceLabel=document.getElementById('choiceAccountLabel');
  if(choiceLabel)choiceLabel.textContent=teacher?'Teacher':'Students';
  const signupInfo=document.getElementById('teacherSignupInfo');
  if(signupInfo)signupInfo.classList.add('hidden');
  document.getElementById('roleScreen').classList.toggle('teacher-choice',teacher);
  document.querySelector('#roleScreen .choice-canvas>img').src=teacher?'./assets/images/images-023.webp':'./assets/images/images-010.webp';
  showAuth('role');
}

function togglePassword(id,btn){let el=document.getElementById(id);if(!el)return;let show=el.type==='password';el.type=show?'text':'password';if(btn){btn.classList.toggle('is-visible',show);btn.setAttribute('aria-label',show?'Sembunyikan password':'Tampilkan password');if(!btn.querySelector('svg'))btn.textContent=show?'◌':'◉'}}
function signup(){authRole='student';let u=document.getElementById('signupUser').value.trim(),p=document.getElementById('signupPass').value,c=document.getElementById('signupConfirm').value,m=document.getElementById('signupMsg');m.classList.remove('auth-success');if(u.length<3){m.textContent='Username minimal 3 karakter.';return}if(p.length<6){m.textContent='Kata sandi minimal 6 karakter.';return}if(p!==c){m.textContent='Konfirmasi kata sandi belum sama.';return}let us=users();if(us[u]){m.textContent='Username sudah digunakan. Silakan pilih username lain.';return}let selectedClass=validStudentClass(document.getElementById('signupClass').value);if(!selectedClass){m.textContent='Pilih Kelas VIII A atau VIII B.';return}us[u]={password:p,name:u,className:selectedClass,role:'student',avatar:'builtin:1',createdAt:new Date().toISOString()};localStorage.setItem(USERS_KEY,JSON.stringify(us));document.getElementById('loginUser').value=u;document.getElementById('loginPass').value='';m.classList.add('auth-success');m.textContent='Akun berhasil dibuat. Silakan login menggunakan akun tersebut.';setTimeout(()=>{authRole='student';showAuth('login');document.getElementById('loginUser').value=u;let lm=document.getElementById('loginMsg');lm.classList.add('auth-success');lm.textContent='Akun berhasil dibuat! Masukkan password untuk mulai belajar.';document.getElementById('loginPass').focus()},650)}
function login(){let u=document.getElementById('loginUser').value.trim(),p=document.getElementById('loginPass').value,m=document.getElementById('loginMsg'),us=users();m.classList.remove('auth-success');if(!u||!p){m.textContent='Masukkan username dan kata sandi terlebih dahulu.';return}if(!us[u]){m.textContent=authRole==='teacher'?'Akun guru tidak ditemukan.':'Akun siswa belum terdaftar. Silakan pilih Sigin / Buat Akun terlebih dahulu.';return}if(us[u].password!==p){m.textContent='Password salah. Silakan coba lagi.';return}if(us[u].role!==authRole){m.textContent=us[u].role==='teacher'?'Akun ini adalah Akun Guru. Klik Ganti Akun lalu pilih Akun Guru.':'Akun ini adalah Akun Siswa. Klik Ganti Akun lalu pilih Akun Siswa.';return}currentUser={username:u,...us[u]};localStorage.setItem(CURRENT_KEY,JSON.stringify(currentUser));enterApp()}
function enterApp(){if(!currentUser)currentUser=JSON.parse(localStorage.getItem(CURRENT_KEY)||'null');if(!currentUser)return;['landing','roleScreen','loginScreen','signupScreen'].forEach(id=>{let e=document.getElementById(id);if(e)e.classList.add('hidden')});document.getElementById('app').classList.remove('hidden');document.getElementById('app').classList.toggle('teacher-mode',currentUser.role==='teacher');applyProfileIdentity();document.getElementById('tabDash').classList.toggle('hidden',currentUser.role==='teacher');document.getElementById('tabGoal').classList.toggle('hidden',currentUser.role==='teacher');updateStats();showPage(currentUser.role==='teacher'?'teacher':'dashboard');if(currentUser.role==='teacher'){closeSide();teacherView('dashboard')}}
function logout(){if(!qeConfirmExit())return;ggStop();qeReset();localStorage.removeItem(CURRENT_KEY);currentUser=null;clearInterval(timerId);closeSide();document.body.classList.remove('sains-battle-mode');showAuth('landing')}
function toggleSide(){
  let side=document.getElementById('sidebar');
  let back=document.getElementById('sideBackdrop');
  let burger=document.getElementById('mainHamburger');
  if(!side)return;
  let open=!side.classList.contains('open');
  side.classList.toggle('open',open);
  if(back)back.classList.toggle('show',open);
  if(burger)burger.classList.toggle('menu-open',open);
}
function closeSide(){
  let side=document.getElementById('sidebar');
  let back=document.getElementById('sideBackdrop');
  let burger=document.getElementById('mainHamburger');
  if(side)side.classList.remove('open');
  if(back)back.classList.remove('show');
  if(burger)burger.classList.remove('menu-open');
}
function toggleSub(id){document.getElementById(id).classList.toggle('open')}

function toggleSainsBattleSound(){
  const frame=document.getElementById('sainsBattleFrame');
  if(frame?.dataset.loaded==='yes')frame.contentWindow?.postMessage({type:'SAINSLAB_BATTLE_SOUND_TOGGLE'},'*');
}
window.addEventListener('message',function(event){
  const frame=document.getElementById('sainsBattleFrame');
  if(!frame||event.source!==frame.contentWindow||event.data?.type!=='SAINSLAB_BATTLE_SOUND_STATE'||typeof event.data.enabled!=='boolean')return;
  const btn=document.getElementById('sainsBattleSound'),enabled=event.data.enabled;
  if(!btn)return;
  btn.setAttribute('aria-pressed',String(enabled));
  btn.setAttribute('aria-label',enabled?'Bisukan suara':'Bunyikan suara');
  btn.title=enabled?'Bisukan suara':'Bunyikan suara';
  btn.querySelector('.battle-sound-on').hidden=!enabled;
  btn.querySelector('.battle-sound-off').hidden=enabled;
});
function openSainsBattle(){
  if(!currentUser)return;
  if(showPage('battle')===false)return;
  const frame=document.getElementById('sainsBattleFrame');
  if(frame.dataset.loaded!=='yes'){
    frame.dataset.loaded='yes';
    frame.srcdoc=JSON.parse(document.getElementById('sainsBattlePayload').textContent);
  }
  closeSide();
  window.scrollTo({top:0,behavior:'instant'});
}
function returnFromSainsBattle(){
  openGameEducation();
}

function showPage(name){if(name!=='quiz'&&!qeConfirmExit())return false;if(name!=='materi'){ggStop();rainClose();}if(name!=='battle'){const f=document.getElementById('sainsBattleFrame');if(f?.dataset.loaded==='yes')f.contentWindow?.postMessage({type:'SAINSLAB_BATTLE_PAUSE'},'*');}if(name!=='animasi')cleanupAnimationObjectUrls();if(name!=='simulasi'){stopPendulumLab();stopWaveStringLab();stopLightBendingLab();}
  ['Dashboard','Goals','Materi','Animasi','Simulasi','Quiz','Friend','Profile','Teacher','Battle','GameEducation','ScienceAdventure'].forEach(n=>{
    let e=document.getElementById('page'+n);if(e)e.classList.add('hidden');
  });
  let cap=name.charAt(0).toUpperCase()+name.slice(1),
      page=document.getElementById('page'+cap);
  if(page)page.classList.remove('hidden');
  document.body.classList.toggle('sains-battle-mode',name==='battle');

  let tabDash=document.getElementById('tabDash'),
      tabGoal=document.getElementById('tabGoal');

  if(tabDash)tabDash.classList.toggle('active',name==='dashboard');
  if(tabGoal)tabGoal.classList.toggle('active',name==='goals');

  /* Akun siswa selalu mempunyai akses ke Beranda */
  if(currentUser?.role!=='teacher'){
    if(tabDash)tabDash.classList.remove('hidden');
    if(tabGoal)tabGoal.classList.remove('hidden');
  }

  closeSide();
  if(name==='profile')renderProfile();
  if(name==='teacher'&&currentUser?.role==='teacher'&&!teacherViewBusy)renderTeacher();
}

function simulationTopicButtons(container,active){
  container.innerHTML=['getaran','gelombang','cahaya'].map(t=>
    `<button class="${t===active?'active':''}" onclick="renderSim('${t}')">${topicData[t].name}</button>`
  ).join('');
}
let currentWaveSimulationType='string';
function topicButtons(container,handler,active){container.innerHTML=['getaran','gelombang','cahaya'].map(t=>`<button class="${t===active?'active':''}" onclick="${handler}('${t}')">${topicData[t].name}</button>`).join('')}
function markProgress(topic,val){if(!currentUser||currentUser.role==='teacher')return;let s=state();s.progress[topic]=Math.max(s.progress[topic]||0,val);saveState(s)}
function openTopic(section,topic){if(currentUser?.role==='teacher'){alert('Masuk sebagai siswa untuk mencoba aktivitas belajar.');return}currentTopic=topic;if(section==='materi'){if(showPage('materi')===false)return;renderMateri(topic);markProgress(topic,25);logActivity('Membuka materi '+topicData[topic].name)}if(section==='animasi'){if(showPage('animasi')===false)return;renderAnimasi(topic);markProgress(topic,50);logActivity('Membuka animasi '+topicData[topic].name)}if(section==='simulasi'){if(showPage('simulasi')===false)return;renderSim(topic);markProgress(topic,60);logActivity('Membuka simulasi '+topicData[topic].name)}}
function renderMateri(t){rainClose();ggStop();currentTopic=t;topicButtons(document.getElementById('materiTabs'),'renderMateri',t);document.getElementById('pageMateri').classList.toggle('wave-material-active',t==='gelombang'||t==='getaran');document.getElementById('pageMateri').classList.toggle('cahaya-material-active',t==='cahaya');if(t==='gelombang'){document.getElementById('materiContent').innerHTML=getGelombangMaterial();return}if(t==='getaran'){document.getElementById('materiContent').innerHTML=getGetaranMaterial();ggReset();return}if(t==='cahaya'){document.getElementById('materiContent').innerHTML=getCahayaMaterial();return}let d=topicData[t];let visual=t==='gelombang'?`<svg class="wave-svg" viewBox="0 0 500 250"><path d="M0 125 Q62 35 125 125 T250 125 T375 125 T500 125" fill="none" stroke="#1670c6" stroke-width="8"/><line x1="0" y1="125" x2="500" y2="125" stroke="#aab5c0" stroke-dasharray="7 7"/></svg>`:`<svg class="ray-svg" viewBox="0 0 500 250"><line x1="250" y1="15" x2="250" y2="235" stroke="#888" stroke-dasharray="7 7"/><line x1="0" y1="125" x2="500" y2="125" stroke="#9bc5eb" stroke-width="4"/><path d="M110 35 L250 125 L390 40" fill="none" stroke="#f2b800" stroke-width="7"/><circle cx="250" cy="125" r="8" fill="#f2b800"/></svg>`;document.getElementById('materiContent').innerHTML=`<div class="lesson-grid"><div class="lesson-card"><h2>${d.name}</h2><p>${d.intro}</p><h3>Inti Materi</h3><ul>${d.points.map(x=>`<li>${x}</li>`).join('')}</ul><div class="formula">${d.formula}</div><div class="note">${d.example}</div></div><div class="lesson-card"><h3>Ilustrasi Konsep</h3><div class="demo-visual">${visual}</div><p style="color:#66768a">Amati ilustrasi, lalu hubungkan dengan konsep dan rumus pada materi.</p></div></div>`}


function getCahayaMaterial(){
  const template=document.getElementById('cmMaterialTemplate');
  return template?template.innerHTML:'<p>Materi Cahaya belum tersedia.</p>';
}
function cmFilter(section){if(section!=='all'&&section!=='bias')rainClose();
  const root=document.getElementById('cmRoot');if(!root)return;
  const allowed=['all','pengertian','lurus','pantul','bias','urai','pemantulan','cermin','lensa','optik'];
  if(!allowed.includes(section))section='all';
  root.querySelectorAll('[data-cm-section]').forEach(el=>{el.hidden=section!=='all'&&el.getAttribute('data-cm-section')!==section});
  const select=root.querySelector('.wm-nav-select');if(select)select.value=section;
  root.querySelectorAll('[data-cm-filter]').forEach(btn=>{
    const selected=btn.getAttribute('data-cm-filter')===section;
    btn.classList.toggle('active',selected);
    btn.setAttribute('aria-pressed',selected?'true':'false');
  });
  const nav=root.querySelector('.wm-nav');if(nav)nav.scrollIntoView({behavior:'smooth',block:'start'});
}
let cmViewerPreviousFocus=null;
let cmViewerBaseWidth=1200;
let cmViewerZoom=1;
function cmOpenViewer(button){
  const root=document.getElementById('cmRoot');
  const viewer=root&&root.querySelector('#cmViewer');
  const source=button&&button.querySelector('img');
  if(!viewer||!source)return;
  cmViewerPreviousFocus=button;
  const image=viewer.querySelector('#cmViewerImage');
  image.src=source.src;image.alt=source.alt;
  viewer.querySelector('#cmViewerTitle').textContent=source.alt;
  cmViewerBaseWidth=Math.max(920,Math.min(1600,window.innerWidth-45));
  cmViewerZoom=1;
  cmSetViewerZoom(1);
  viewer.hidden=false;
  document.body.style.overflow='hidden';
  viewer.querySelector('.cm-viewer-scroll').scrollTop=0;
  viewer.querySelector('.cm-viewer-scroll').scrollLeft=0;
  viewer.querySelector('#cmCloseViewer').focus();
}
function cmSetViewerZoom(value){
  cmViewerZoom=Math.max(.6,Math.min(2.4,Math.round(value*10)/10));
  const image=document.getElementById('cmViewerImage');
  if(image)image.style.width=Math.round(cmViewerBaseWidth*cmViewerZoom)+'px';
  const label=document.getElementById('cmViewerZoomLabel');
  if(label)label.textContent=Math.round(cmViewerZoom*100)+'%';
}
function cmCloseViewer(){
  const viewer=document.getElementById('cmViewer');if(!viewer)return;
  viewer.hidden=true;document.body.style.overflow='';
  const img=viewer.querySelector('#cmViewerImage');if(img)img.removeAttribute('src');
  if(cmViewerPreviousFocus&&cmViewerPreviousFocus.isConnected)cmViewerPreviousFocus.focus();
  cmViewerPreviousFocus=null;
}
document.addEventListener('keydown',function(e){
  const viewer=document.getElementById('cmViewer');if(!viewer||viewer.hidden)return;
  if(e.key==='Escape'){e.preventDefault();cmCloseViewer()}
  else if(e.key==='+'||e.key==='='){e.preventDefault();cmSetViewerZoom(cmViewerZoom+.2)}
  else if(e.key==='-'){e.preventDefault();cmSetViewerZoom(cmViewerZoom-.2)}
});

function getGelombangMaterial(){return "\n<div class=\"wm-root\" id=\"wmRoot\">\n  <div class=\"wm-intro\">\n    <div><h2>Belajar Gelombang</h2><p>Pelajari materi secara berurutan dengan menggulir halaman, atau pilih submateri untuk menampilkan bagian yang ingin dipelajari saja.</p></div>\n    <span class=\"wm-scroll-hint\">↓ Gulir untuk belajar</span>\n  </div>\n  <div class=\"wm-nav\" id=\"wmNav\" aria-label=\"Pilih submateri gelombang\">\n    <div class=\"wm-nav-label\">Pilih materi yang ingin dipelajari:</div>\n    <select class=\"wm-nav-select\" aria-label=\"Pilih submateri gelombang\" onchange=\"wmFilter(this.value)\">\n      <option value=\"all\">Semua Materi</option>\n      <option value=\"tokoh\">Tokoh Gelombang</option>\n      <option value=\"pengertian\">Pengertian &amp; Contoh</option>\n      <option value=\"medium\">Jenis Berdasarkan Medium</option>\n      <option value=\"arah\">Gelombang Transversal &amp; Longitudinal</option>\n      <option value=\"bagian\">Puncak, Lembah, Amplitudo &amp; Panjang</option>\n      <option value=\"rumus\">Frekuensi, Periode &amp; Cepat Rambat</option>\n      <option value=\"latihan\">Latihan &amp; Eksperimen</option>\n    </select>\n    <div class=\"wm-nav-options\">\n      <button type=\"button\" class=\"wm-nav-btn active\" data-wm-filter=\"all\" aria-pressed=\"true\" onclick=\"wmFilter('all')\">Semua Materi</button>\n      <button type=\"button\" class=\"wm-nav-btn\" data-wm-filter=\"tokoh\" aria-pressed=\"false\" onclick=\"wmFilter('tokoh')\">Tokoh Gelombang</button>\n      <button type=\"button\" class=\"wm-nav-btn\" data-wm-filter=\"pengertian\" aria-pressed=\"false\" onclick=\"wmFilter('pengertian')\">Pengertian &amp; Contoh</button>\n      <button type=\"button\" class=\"wm-nav-btn\" data-wm-filter=\"medium\" aria-pressed=\"false\" onclick=\"wmFilter('medium')\">Jenis Berdasarkan Medium</button>\n      <button type=\"button\" class=\"wm-nav-btn\" data-wm-filter=\"arah\" aria-pressed=\"false\" onclick=\"wmFilter('arah')\">Gelombang Transversal &amp; Longitudinal</button>\n      <button type=\"button\" class=\"wm-nav-btn\" data-wm-filter=\"bagian\" aria-pressed=\"false\" onclick=\"wmFilter('bagian')\">Puncak, Lembah, Amplitudo &amp; Panjang</button>\n      <button type=\"button\" class=\"wm-nav-btn\" data-wm-filter=\"rumus\" aria-pressed=\"false\" onclick=\"wmFilter('rumus')\">Frekuensi, Periode &amp; Cepat Rambat</button>\n      <button type=\"button\" class=\"wm-nav-btn\" data-wm-filter=\"latihan\" aria-pressed=\"false\" onclick=\"wmFilter('latihan')\">Latihan &amp; Eksperimen</button>\n    </div>\n  </div>\n\n  <!-- Gambar 1: tokoh-tokoh gelombang -->\n  <section class=\"wm-section\" data-wm-section=\"tokoh\" id=\"wmTokoh\">\n    <div class=\"wm-section-banner\">TOKOH DALAM PERKEMBANGAN GELOMBANG</div>\n    <div class=\"wm-scientist-list\">\n      <article class=\"wm-scientist wm-card\"><div><h3>Christiaan Huygens – Prinsip Huygens</h3><p>Mengembangkan prinsip yang dikenal sebagai Prinsip Huygens untuk menjelaskan perambatan muka gelombang. Prinsip ini membantu menjelaskan pemantulan dan pembiasan.</p></div><img src=\"./assets/images/images-024.webp\" alt=\"Potret Christiaan Huygens\" loading=\"lazy\"></article>\n      <article class=\"wm-scientist wm-card\"><div><h3>Thomas Young</h3><p>Melalui eksperimen interferensi cahaya, ia memberikan bukti penting yang mendukung sifat gelombang cahaya.</p></div><img src=\"./assets/images/images-025.webp\" alt=\"Potret Thomas Young\" loading=\"lazy\"></article>\n      <article class=\"wm-scientist wm-card\"><div><h3>James Clerk Maxwell</h3><p>Mengembangkan teori elektromagnetisme yang menunjukkan bahwa cahaya merupakan gelombang elektromagnetik.</p></div><img src=\"./assets/images/images-026.webp\" alt=\"Potret James Clerk Maxwell\" loading=\"lazy\"></article>\n      <article class=\"wm-scientist wm-card\"><div><h3>Heinrich Hertz</h3><p>Memberikan bukti eksperimen tentang gelombang elektromagnetik. Satuan frekuensi, Hertz (Hz), dinamai berdasarkan namanya.</p></div><img src=\"./assets/images/images-027.webp\" alt=\"Potret Heinrich Hertz\" loading=\"lazy\"></article>\n    </div>\n  </section>\n\n  <!-- Gambar 2 dan 3: pengertian dan contoh -->\n  <section class=\"wm-section\" data-wm-section=\"pengertian\" id=\"wmPengertian\">\n    <div class=\"wm-section-banner\">PENGERTIAN GELOMBANG DAN CONTOHNYA</div>\n    <h3 class=\"wm-chip\">Pengertian Gelombang</h3>\n    <div class=\"wm-card wm-explain\"><h3>❔ Apa itu Gelombang ?</h3><p>Gelombang adalah getaran atau gangguan yang merambat dari satu tempat ke tempat lain dan membawa energi. Ketika gelombang merambat, energi dapat berpindah tanpa menyebabkan medium secara keseluruhan ikut berpindah bersama gelombang.</p></div>\n    <div class=\"wm-grid-2 wm-illustration-row\">\n      <figure class=\"wm-image\"><img src=\"./assets/images/images-028.webp\" alt=\"Ilustrasi gelombang longitudinal pada pegas: rapatan, renggangan, dan perpindahan energi\" loading=\"lazy\"></figure>\n      <figure class=\"wm-image\"><img src=\"./assets/images/images-029.webp\" alt=\"Ilustrasi model gelombang pada tali: puncak, lembah, dan arah energi merambat\" loading=\"lazy\"></figure>\n    </div>\n    <div class=\"wm-grid-2 wm-example-grid\">\n      <article class=\"wm-card\"><h3>Contoh gelombang dalam kehidupan sehari-hari:</h3><ul><li>gelombang pada tali, ketika ujung tali di gerakkan</li><li>gelombang air Ketiba batu di jatuhkan ke kolam</li><li>gelombang bunyi, ketika seseorang berbicara</li><li>gelombang cahaya yang berasal dari matahari</li><li>gelombang pada pegas, ketika pegas di gerakkan</li></ul></article>\n      <div class=\"wm-example-side\"><article class=\"wm-card\"><h3>Contoh sederhana:</h3><p>Ketika kamu menggerakkan tali ke atas dan ke bawah, gangguan akan merambat sepanjang tali. Gerakan tanganmu merupakan getaran, sedangkan gangguan yang merambat sepanjang tali merupakan gelombang.</p></article><figure class=\"wm-image\"><img src=\"./assets/images/images-030.webp\" alt=\"Riak gelombang air ketika tetesan air jatuh\" loading=\"lazy\"></figure></div>\n    </div>\n  </section>\n\n  <!-- Gambar 4: jenis berdasarkan medium -->\n  <section class=\"wm-section\" data-wm-section=\"medium\" id=\"wmMedium\">\n    <h3 class=\"wm-chip wm-chip-wide\">Jenis Gelombang Berdasarkan Medium Perambatannya</h3>\n    <div class=\"wm-card wm-prompt\">💡 <strong>Apakah kamu tau Gelombang di bedakan menjadi 2 jenis ??</strong></div>\n    <div class=\"wm-grid-2\">\n      <article class=\"wm-card\"><h3>Gelombang mekanik</h3><p>Gelombang mekanik adalah gelombang yang membutuhkan medium untuk merambat. Medium tersebut dapat berupa zat padat, cair, atau gas.</p><h3>Contohnya</h3><p>adalah gelombang pada tali, gelombang air, gelombang bunyi, dan gelombang pada pegas.</p></article>\n      <article class=\"wm-card\"><h3>Gelombang elektromagnetik</h3><p>Gelombang elektromagnetik adalah gelombang yang tidak membutuhkan medium untuk merambat, sehingga dapat merambat melalui ruang hampa.</p><h3>Contohnya</h3><p>adalah cahaya tampak, gelombang radio, sinar inframerah, dan sinar ultraviolet.</p></article>\n    </div>\n  </section>\n\n  <!-- Gambar 5, 6 dan 7: arah getaran -->\n  <section class=\"wm-section\" data-wm-section=\"arah\" id=\"wmArah\">\n    <div class=\"wm-section-banner\">GELOMBANG TRANSVERSAL DAN LONGITUDINAL</div>\n    <h3 class=\"wm-chip\">Gelombang Transversal</h3>\n    <article class=\"wm-card wm-wide-card\"><h3>💡 AYO AMATI!!</h3><p>Bayangkan kamu sedang memegang ujung tali, kemudian menggerakkannya ke atas dan ke bawah. Apa yang terjadi pada tali tersebut? Perhatikan, gelombangnya bergerak sepanjang tali, sedangkan bagian tali bergetar naik dan turun. Menarik, bukan? Inilah yang disebut gelombang transversal</p><div class=\"wm-orange\">gelombang yang arah getaran mediumnya tegak lurus terhadap arah perambatan gelombang.</div><div class=\"wm-grid-2 wm-visual-text\"><div><h3>Ciri-ciri gelombang transversal:</h3><ul><li>Memiliki puncak dan lembah.</li><li>Arah getaran tegak lurus terhadap arah rambat.</li><li>Dapat diamati pada gelombang tali.</li><li>Cahaya juga termasuk gelombang transversal elektromagnetik.</li></ul></div><figure class=\"wm-image\" style=\"margin:0;min-width:0\"><svg viewBox=\"0 0 670 230\" role=\"img\" aria-label=\"Animasi tali transversal merambat ke kanan, titik tali bergerak naik turun\" style=\"width:100%;height:auto;display:block;background:#edf5fa;border-radius:12px\" xmlns=\"http://www.w3.org/2000/svg\"><defs><marker id=\"wmArrowTali\" markerWidth=\"7\" markerHeight=\"7\" refX=\"5\" refY=\"3\" orient=\"auto-start-reverse\"><path d=\"M0 0 L6 3 L0 6Z\" fill=\"#17446a\"/></marker></defs><g font-family=\"Arial,sans-serif\" font-size=\"15\" fill=\"#17446a\"><text x=\"500\" y=\"20\" text-anchor=\"middle\">Arah rambat</text><path d=\"M410 32 H600\" stroke=\"#17446a\" stroke-width=\"2\" marker-end=\"url(#wmArrowTali)\"/><path d=\"M35 110 H635\" stroke=\"#94a3b8\" stroke-dasharray=\"5 5\"/><path d=\"M260 65 V155\" stroke=\"#17446a\" stroke-dasharray=\"4 4\" marker-start=\"url(#wmArrowTali)\" marker-end=\"url(#wmArrowTali)\"/><path d=\"M35,110.00 L40,101.27 L45,92.92 L50,85.31 L55,78.79 L60,73.63 L65,70.06 L70,68.23 L75,68.23 L80,70.06 L85,73.63 L90,78.79 L95,85.31 L100,92.92 L105,101.27 L110,110.00 L115,118.73 L120,127.08 L125,134.69 L130,141.21 L135,146.37 L140,149.94 L145,151.77 L150,151.77 L155,149.94 L160,146.37 L165,141.21 L170,134.69 L175,127.08 L180,118.73 L185,110.00 L190,101.27 L195,92.92 L200,85.31 L205,78.79 L210,73.63 L215,70.06 L220,68.23 L225,68.23 L230,70.06 L235,73.63 L240,78.79 L245,85.31 L250,92.92 L255,101.27 L260,110.00 L265,118.73 L270,127.08 L275,134.69 L280,141.21 L285,146.37 L290,149.94 L295,151.77 L300,151.77 L305,149.94 L310,146.37 L315,141.21 L320,134.69 L325,127.08 L330,118.73 L335,110.00 L340,101.27 L345,92.92 L350,85.31 L355,78.79 L360,73.63 L365,70.06 L370,68.23 L375,68.23 L380,70.06 L385,73.63 L390,78.79 L395,85.31 L400,92.92 L405,101.27 L410,110.00 L415,118.73 L420,127.08 L425,134.69 L430,141.21 L435,146.37 L440,149.94 L445,151.77 L450,151.77 L455,149.94 L460,146.37 L465,141.21 L470,134.69 L475,127.08 L480,118.73 L485,110.00 L490,101.27 L495,92.92 L500,85.31 L505,78.79 L510,73.63 L515,70.06 L520,68.23 L525,68.23 L530,70.06 L535,73.63 L540,78.79 L545,85.31 L550,92.92 L555,101.27 L560,110.00 L565,118.73 L570,127.08 L575,134.69 L580,141.21 L585,146.37 L590,149.94 L595,151.77 L600,151.77 L605,149.94 L610,146.37 L615,141.21 L620,134.69 L625,127.08 L630,118.73 L635,110.00\" stroke=\"#124c59\" stroke-width=\"10\" stroke-linecap=\"round\" fill=\"none\"><animate attributeName=\"d\" values=\"M35,110.00 L40,101.27 L45,92.92 L50,85.31 L55,78.79 L60,73.63 L65,70.06 L70,68.23 L75,68.23 L80,70.06 L85,73.63 L90,78.79 L95,85.31 L100,92.92 L105,101.27 L110,110.00 L115,118.73 L120,127.08 L125,134.69 L130,141.21 L135,146.37 L140,149.94 L145,151.77 L150,151.77 L155,149.94 L160,146.37 L165,141.21 L170,134.69 L175,127.08 L180,118.73 L185,110.00 L190,101.27 L195,92.92 L200,85.31 L205,78.79 L210,73.63 L215,70.06 L220,68.23 L225,68.23 L230,70.06 L235,73.63 L240,78.79 L245,85.31 L250,92.92 L255,101.27 L260,110.00 L265,118.73 L270,127.08 L275,134.69 L280,141.21 L285,146.37 L290,149.94 L295,151.77 L300,151.77 L305,149.94 L310,146.37 L315,141.21 L320,134.69 L325,127.08 L330,118.73 L335,110.00 L340,101.27 L345,92.92 L350,85.31 L355,78.79 L360,73.63 L365,70.06 L370,68.23 L375,68.23 L380,70.06 L385,73.63 L390,78.79 L395,85.31 L400,92.92 L405,101.27 L410,110.00 L415,118.73 L420,127.08 L425,134.69 L430,141.21 L435,146.37 L440,149.94 L445,151.77 L450,151.77 L455,149.94 L460,146.37 L465,141.21 L470,134.69 L475,127.08 L480,118.73 L485,110.00 L490,101.27 L495,92.92 L500,85.31 L505,78.79 L510,73.63 L515,70.06 L520,68.23 L525,68.23 L530,70.06 L535,73.63 L540,78.79 L545,85.31 L550,92.92 L555,101.27 L560,110.00 L565,118.73 L570,127.08 L575,134.69 L580,141.21 L585,146.37 L590,149.94 L595,151.77 L600,151.77 L605,149.94 L610,146.37 L615,141.21 L620,134.69 L625,127.08 L630,118.73 L635,110.00;M35,115.48 L40,106.70 L45,98.07 L50,89.96 L55,82.72 L60,76.68 L65,72.09 L70,69.16 L75,68.01 L80,68.70 L85,71.20 L90,75.39 L95,81.09 L100,88.06 L105,95.98 L110,104.52 L115,113.30 L120,121.93 L125,130.04 L130,137.28 L135,143.32 L140,147.91 L145,150.84 L150,151.99 L155,151.30 L160,148.80 L165,144.61 L170,138.91 L175,131.94 L180,124.02 L185,115.48 L190,106.70 L195,98.07 L200,89.96 L205,82.72 L210,76.68 L215,72.09 L220,69.16 L225,68.01 L230,68.70 L235,71.20 L240,75.39 L245,81.09 L250,88.06 L255,95.98 L260,104.52 L265,113.30 L270,121.93 L275,130.04 L280,137.28 L285,143.32 L290,147.91 L295,150.84 L300,151.99 L305,151.30 L310,148.80 L315,144.61 L320,138.91 L325,131.94 L330,124.02 L335,115.48 L340,106.70 L345,98.07 L350,89.96 L355,82.72 L360,76.68 L365,72.09 L370,69.16 L375,68.01 L380,68.70 L385,71.20 L390,75.39 L395,81.09 L400,88.06 L405,95.98 L410,104.52 L415,113.30 L420,121.93 L425,130.04 L430,137.28 L435,143.32 L440,147.91 L445,150.84 L450,151.99 L455,151.30 L460,148.80 L465,144.61 L470,138.91 L475,131.94 L480,124.02 L485,115.48 L490,106.70 L495,98.07 L500,89.96 L505,82.72 L510,76.68 L515,72.09 L520,69.16 L525,68.01 L530,68.70 L535,71.20 L540,75.39 L545,81.09 L550,88.06 L555,95.98 L560,104.52 L565,113.30 L570,121.93 L575,130.04 L580,137.28 L585,143.32 L590,147.91 L595,150.84 L600,151.99 L605,151.30 L610,148.80 L615,144.61 L620,138.91 L625,131.94 L630,124.02 L635,115.48;M35,120.87 L40,112.20 L45,103.43 L50,94.95 L55,87.13 L60,80.30 L65,74.78 L70,70.79 L75,68.52 L80,68.06 L85,69.43 L90,72.58 L95,77.36 L100,83.57 L105,90.93 L110,99.13 L115,107.80 L120,116.57 L125,125.05 L130,132.87 L135,139.70 L140,145.22 L145,149.21 L150,151.48 L155,151.94 L160,150.57 L165,147.42 L170,142.64 L175,136.43 L180,129.07 L185,120.87 L190,112.20 L195,103.43 L200,94.95 L205,87.13 L210,80.30 L215,74.78 L220,70.79 L225,68.52 L230,68.06 L235,69.43 L240,72.58 L245,77.36 L250,83.57 L255,90.93 L260,99.13 L265,107.80 L270,116.57 L275,125.05 L280,132.87 L285,139.70 L290,145.22 L295,149.21 L300,151.48 L305,151.94 L310,150.57 L315,147.42 L320,142.64 L325,136.43 L330,129.07 L335,120.87 L340,112.20 L345,103.43 L350,94.95 L355,87.13 L360,80.30 L365,74.78 L370,70.79 L375,68.52 L380,68.06 L385,69.43 L390,72.58 L395,77.36 L400,83.57 L405,90.93 L410,99.13 L415,107.80 L420,116.57 L425,125.05 L430,132.87 L435,139.70 L440,145.22 L445,149.21 L450,151.48 L455,151.94 L460,150.57 L465,147.42 L470,142.64 L475,136.43 L480,129.07 L485,120.87 L490,112.20 L495,103.43 L500,94.95 L505,87.13 L510,80.30 L515,74.78 L520,70.79 L525,68.52 L530,68.06 L535,69.43 L540,72.58 L545,77.36 L550,83.57 L555,90.93 L560,99.13 L565,107.80 L570,116.57 L575,125.05 L580,132.87 L585,139.70 L590,145.22 L595,149.21 L600,151.48 L605,151.94 L610,150.57 L615,147.42 L620,142.64 L625,136.43 L630,129.07 L635,120.87;M35,126.07 L40,117.65 L45,108.90 L50,100.20 L55,91.92 L60,84.43 L65,78.06 L70,73.09 L75,69.73 L80,68.13 L85,68.36 L90,70.41 L95,74.19 L100,79.53 L105,86.21 L110,93.93 L115,102.35 L120,111.10 L125,119.80 L130,128.08 L135,135.57 L140,141.94 L145,146.91 L150,150.27 L155,151.87 L160,151.64 L165,149.59 L170,145.81 L175,140.47 L180,133.79 L185,126.07 L190,117.65 L195,108.90 L200,100.20 L205,91.92 L210,84.43 L215,78.06 L220,73.09 L225,69.73 L230,68.13 L235,68.36 L240,70.41 L245,74.19 L250,79.53 L255,86.21 L260,93.93 L265,102.35 L270,111.10 L275,119.80 L280,128.08 L285,135.57 L290,141.94 L295,146.91 L300,150.27 L305,151.87 L310,151.64 L315,149.59 L320,145.81 L325,140.47 L330,133.79 L335,126.07 L340,117.65 L345,108.90 L350,100.20 L355,91.92 L360,84.43 L365,78.06 L370,73.09 L375,69.73 L380,68.13 L385,68.36 L390,70.41 L395,74.19 L400,79.53 L405,86.21 L410,93.93 L415,102.35 L420,111.10 L425,119.80 L430,128.08 L435,135.57 L440,141.94 L445,146.91 L450,150.27 L455,151.87 L460,151.64 L465,149.59 L470,145.81 L475,140.47 L480,133.79 L485,126.07 L490,117.65 L495,108.90 L500,100.20 L505,91.92 L510,84.43 L515,78.06 L520,73.09 L525,69.73 L530,68.13 L535,68.36 L540,70.41 L545,74.19 L550,79.53 L555,86.21 L560,93.93 L565,102.35 L570,111.10 L575,119.80 L580,128.08 L585,135.57 L590,141.94 L595,146.91 L600,150.27 L605,151.87 L610,151.64 L615,149.59 L620,145.81 L625,140.47 L630,133.79 L635,126.07;M35,131.00 L40,122.98 L45,114.39 L50,105.61 L55,97.02 L60,89.00 L65,81.90 L70,76.02 L75,71.63 L80,68.92 L85,68.00 L90,68.92 L95,71.63 L100,76.02 L105,81.90 L110,89.00 L115,97.02 L120,105.61 L125,114.39 L130,122.98 L135,131.00 L140,138.10 L145,143.98 L150,148.37 L155,151.08 L160,152.00 L165,151.08 L170,148.37 L175,143.98 L180,138.10 L185,131.00 L190,122.98 L195,114.39 L200,105.61 L205,97.02 L210,89.00 L215,81.90 L220,76.02 L225,71.63 L230,68.92 L235,68.00 L240,68.92 L245,71.63 L250,76.02 L255,81.90 L260,89.00 L265,97.02 L270,105.61 L275,114.39 L280,122.98 L285,131.00 L290,138.10 L295,143.98 L300,148.37 L305,151.08 L310,152.00 L315,151.08 L320,148.37 L325,143.98 L330,138.10 L335,131.00 L340,122.98 L345,114.39 L350,105.61 L355,97.02 L360,89.00 L365,81.90 L370,76.02 L375,71.63 L380,68.92 L385,68.00 L390,68.92 L395,71.63 L400,76.02 L405,81.90 L410,89.00 L415,97.02 L420,105.61 L425,114.39 L430,122.98 L435,131.00 L440,138.10 L445,143.98 L450,148.37 L455,151.08 L460,152.00 L465,151.08 L470,148.37 L475,143.98 L480,138.10 L485,131.00 L490,122.98 L495,114.39 L500,105.61 L505,97.02 L510,89.00 L515,81.90 L520,76.02 L525,71.63 L530,68.92 L535,68.00 L540,68.92 L545,71.63 L550,76.02 L555,81.90 L560,89.00 L565,97.02 L570,105.61 L575,114.39 L580,122.98 L585,131.00 L590,138.10 L595,143.98 L600,148.37 L605,151.08 L610,152.00 L615,151.08 L620,148.37 L625,143.98 L630,138.10 L635,131.00;M35,135.57 L40,128.08 L45,119.80 L50,111.10 L55,102.35 L60,93.93 L65,86.21 L70,79.53 L75,74.19 L80,70.41 L85,68.36 L90,68.13 L95,69.73 L100,73.09 L105,78.06 L110,84.43 L115,91.92 L120,100.20 L125,108.90 L130,117.65 L135,126.07 L140,133.79 L145,140.47 L150,145.81 L155,149.59 L160,151.64 L165,151.87 L170,150.27 L175,146.91 L180,141.94 L185,135.57 L190,128.08 L195,119.80 L200,111.10 L205,102.35 L210,93.93 L215,86.21 L220,79.53 L225,74.19 L230,70.41 L235,68.36 L240,68.13 L245,69.73 L250,73.09 L255,78.06 L260,84.43 L265,91.92 L270,100.20 L275,108.90 L280,117.65 L285,126.07 L290,133.79 L295,140.47 L300,145.81 L305,149.59 L310,151.64 L315,151.87 L320,150.27 L325,146.91 L330,141.94 L335,135.57 L340,128.08 L345,119.80 L350,111.10 L355,102.35 L360,93.93 L365,86.21 L370,79.53 L375,74.19 L380,70.41 L385,68.36 L390,68.13 L395,69.73 L400,73.09 L405,78.06 L410,84.43 L415,91.92 L420,100.20 L425,108.90 L430,117.65 L435,126.07 L440,133.79 L445,140.47 L450,145.81 L455,149.59 L460,151.64 L465,151.87 L470,150.27 L475,146.91 L480,141.94 L485,135.57 L490,128.08 L495,119.80 L500,111.10 L505,102.35 L510,93.93 L515,86.21 L520,79.53 L525,74.19 L530,70.41 L535,68.36 L540,68.13 L545,69.73 L550,73.09 L555,78.06 L560,84.43 L565,91.92 L570,100.20 L575,108.90 L580,117.65 L585,126.07 L590,133.79 L595,140.47 L600,145.81 L605,149.59 L610,151.64 L615,151.87 L620,150.27 L625,146.91 L630,141.94 L635,135.57;M35,139.70 L40,132.87 L45,125.05 L50,116.57 L55,107.80 L60,99.13 L65,90.93 L70,83.57 L75,77.36 L80,72.58 L85,69.43 L90,68.06 L95,68.52 L100,70.79 L105,74.78 L110,80.30 L115,87.13 L120,94.95 L125,103.43 L130,112.20 L135,120.87 L140,129.07 L145,136.43 L150,142.64 L155,147.42 L160,150.57 L165,151.94 L170,151.48 L175,149.21 L180,145.22 L185,139.70 L190,132.87 L195,125.05 L200,116.57 L205,107.80 L210,99.13 L215,90.93 L220,83.57 L225,77.36 L230,72.58 L235,69.43 L240,68.06 L245,68.52 L250,70.79 L255,74.78 L260,80.30 L265,87.13 L270,94.95 L275,103.43 L280,112.20 L285,120.87 L290,129.07 L295,136.43 L300,142.64 L305,147.42 L310,150.57 L315,151.94 L320,151.48 L325,149.21 L330,145.22 L335,139.70 L340,132.87 L345,125.05 L350,116.57 L355,107.80 L360,99.13 L365,90.93 L370,83.57 L375,77.36 L380,72.58 L385,69.43 L390,68.06 L395,68.52 L400,70.79 L405,74.78 L410,80.30 L415,87.13 L420,94.95 L425,103.43 L430,112.20 L435,120.87 L440,129.07 L445,136.43 L450,142.64 L455,147.42 L460,150.57 L465,151.94 L470,151.48 L475,149.21 L480,145.22 L485,139.70 L490,132.87 L495,125.05 L500,116.57 L505,107.80 L510,99.13 L515,90.93 L520,83.57 L525,77.36 L530,72.58 L535,69.43 L540,68.06 L545,68.52 L550,70.79 L555,74.78 L560,80.30 L565,87.13 L570,94.95 L575,103.43 L580,112.20 L585,120.87 L590,129.07 L595,136.43 L600,142.64 L605,147.42 L610,150.57 L615,151.94 L620,151.48 L625,149.21 L630,145.22 L635,139.70;M35,143.32 L40,137.28 L45,130.04 L50,121.93 L55,113.30 L60,104.52 L65,95.98 L70,88.06 L75,81.09 L80,75.39 L85,71.20 L90,68.70 L95,68.01 L100,69.16 L105,72.09 L110,76.68 L115,82.72 L120,89.96 L125,98.07 L130,106.70 L135,115.48 L140,124.02 L145,131.94 L150,138.91 L155,144.61 L160,148.80 L165,151.30 L170,151.99 L175,150.84 L180,147.91 L185,143.32 L190,137.28 L195,130.04 L200,121.93 L205,113.30 L210,104.52 L215,95.98 L220,88.06 L225,81.09 L230,75.39 L235,71.20 L240,68.70 L245,68.01 L250,69.16 L255,72.09 L260,76.68 L265,82.72 L270,89.96 L275,98.07 L280,106.70 L285,115.48 L290,124.02 L295,131.94 L300,138.91 L305,144.61 L310,148.80 L315,151.30 L320,151.99 L325,150.84 L330,147.91 L335,143.32 L340,137.28 L345,130.04 L350,121.93 L355,113.30 L360,104.52 L365,95.98 L370,88.06 L375,81.09 L380,75.39 L385,71.20 L390,68.70 L395,68.01 L400,69.16 L405,72.09 L410,76.68 L415,82.72 L420,89.96 L425,98.07 L430,106.70 L435,115.48 L440,124.02 L445,131.94 L450,138.91 L455,144.61 L460,148.80 L465,151.30 L470,151.99 L475,150.84 L480,147.91 L485,143.32 L490,137.28 L495,130.04 L500,121.93 L505,113.30 L510,104.52 L515,95.98 L520,88.06 L525,81.09 L530,75.39 L535,71.20 L540,68.70 L545,68.01 L550,69.16 L555,72.09 L560,76.68 L565,82.72 L570,89.96 L575,98.07 L580,106.70 L585,115.48 L590,124.02 L595,131.94 L600,138.91 L605,144.61 L610,148.80 L615,151.30 L620,151.99 L625,150.84 L630,147.91 L635,143.32;M35,146.37 L40,141.21 L45,134.69 L50,127.08 L55,118.73 L60,110.00 L65,101.27 L70,92.92 L75,85.31 L80,78.79 L85,73.63 L90,70.06 L95,68.23 L100,68.23 L105,70.06 L110,73.63 L115,78.79 L120,85.31 L125,92.92 L130,101.27 L135,110.00 L140,118.73 L145,127.08 L150,134.69 L155,141.21 L160,146.37 L165,149.94 L170,151.77 L175,151.77 L180,149.94 L185,146.37 L190,141.21 L195,134.69 L200,127.08 L205,118.73 L210,110.00 L215,101.27 L220,92.92 L225,85.31 L230,78.79 L235,73.63 L240,70.06 L245,68.23 L250,68.23 L255,70.06 L260,73.63 L265,78.79 L270,85.31 L275,92.92 L280,101.27 L285,110.00 L290,118.73 L295,127.08 L300,134.69 L305,141.21 L310,146.37 L315,149.94 L320,151.77 L325,151.77 L330,149.94 L335,146.37 L340,141.21 L345,134.69 L350,127.08 L355,118.73 L360,110.00 L365,101.27 L370,92.92 L375,85.31 L380,78.79 L385,73.63 L390,70.06 L395,68.23 L400,68.23 L405,70.06 L410,73.63 L415,78.79 L420,85.31 L425,92.92 L430,101.27 L435,110.00 L440,118.73 L445,127.08 L450,134.69 L455,141.21 L460,146.37 L465,149.94 L470,151.77 L475,151.77 L480,149.94 L485,146.37 L490,141.21 L495,134.69 L500,127.08 L505,118.73 L510,110.00 L515,101.27 L520,92.92 L525,85.31 L530,78.79 L535,73.63 L540,70.06 L545,68.23 L550,68.23 L555,70.06 L560,73.63 L565,78.79 L570,85.31 L575,92.92 L580,101.27 L585,110.00 L590,118.73 L595,127.08 L600,134.69 L605,141.21 L610,146.37 L615,149.94 L620,151.77 L625,151.77 L630,149.94 L635,146.37;M35,148.80 L40,144.61 L45,138.91 L50,131.94 L55,124.02 L60,115.48 L65,106.70 L70,98.07 L75,89.96 L80,82.72 L85,76.68 L90,72.09 L95,69.16 L100,68.01 L105,68.70 L110,71.20 L115,75.39 L120,81.09 L125,88.06 L130,95.98 L135,104.52 L140,113.30 L145,121.93 L150,130.04 L155,137.28 L160,143.32 L165,147.91 L170,150.84 L175,151.99 L180,151.30 L185,148.80 L190,144.61 L195,138.91 L200,131.94 L205,124.02 L210,115.48 L215,106.70 L220,98.07 L225,89.96 L230,82.72 L235,76.68 L240,72.09 L245,69.16 L250,68.01 L255,68.70 L260,71.20 L265,75.39 L270,81.09 L275,88.06 L280,95.98 L285,104.52 L290,113.30 L295,121.93 L300,130.04 L305,137.28 L310,143.32 L315,147.91 L320,150.84 L325,151.99 L330,151.30 L335,148.80 L340,144.61 L345,138.91 L350,131.94 L355,124.02 L360,115.48 L365,106.70 L370,98.07 L375,89.96 L380,82.72 L385,76.68 L390,72.09 L395,69.16 L400,68.01 L405,68.70 L410,71.20 L415,75.39 L420,81.09 L425,88.06 L430,95.98 L435,104.52 L440,113.30 L445,121.93 L450,130.04 L455,137.28 L460,143.32 L465,147.91 L470,150.84 L475,151.99 L480,151.30 L485,148.80 L490,144.61 L495,138.91 L500,131.94 L505,124.02 L510,115.48 L515,106.70 L520,98.07 L525,89.96 L530,82.72 L535,76.68 L540,72.09 L545,69.16 L550,68.01 L555,68.70 L560,71.20 L565,75.39 L570,81.09 L575,88.06 L580,95.98 L585,104.52 L590,113.30 L595,121.93 L600,130.04 L605,137.28 L610,143.32 L615,147.91 L620,150.84 L625,151.99 L630,151.30 L635,148.80;M35,150.57 L40,147.42 L45,142.64 L50,136.43 L55,129.07 L60,120.87 L65,112.20 L70,103.43 L75,94.95 L80,87.13 L85,80.30 L90,74.78 L95,70.79 L100,68.52 L105,68.06 L110,69.43 L115,72.58 L120,77.36 L125,83.57 L130,90.93 L135,99.13 L140,107.80 L145,116.57 L150,125.05 L155,132.87 L160,139.70 L165,145.22 L170,149.21 L175,151.48 L180,151.94 L185,150.57 L190,147.42 L195,142.64 L200,136.43 L205,129.07 L210,120.87 L215,112.20 L220,103.43 L225,94.95 L230,87.13 L235,80.30 L240,74.78 L245,70.79 L250,68.52 L255,68.06 L260,69.43 L265,72.58 L270,77.36 L275,83.57 L280,90.93 L285,99.13 L290,107.80 L295,116.57 L300,125.05 L305,132.87 L310,139.70 L315,145.22 L320,149.21 L325,151.48 L330,151.94 L335,150.57 L340,147.42 L345,142.64 L350,136.43 L355,129.07 L360,120.87 L365,112.20 L370,103.43 L375,94.95 L380,87.13 L385,80.30 L390,74.78 L395,70.79 L400,68.52 L405,68.06 L410,69.43 L415,72.58 L420,77.36 L425,83.57 L430,90.93 L435,99.13 L440,107.80 L445,116.57 L450,125.05 L455,132.87 L460,139.70 L465,145.22 L470,149.21 L475,151.48 L480,151.94 L485,150.57 L490,147.42 L495,142.64 L500,136.43 L505,129.07 L510,120.87 L515,112.20 L520,103.43 L525,94.95 L530,87.13 L535,80.30 L540,74.78 L545,70.79 L550,68.52 L555,68.06 L560,69.43 L565,72.58 L570,77.36 L575,83.57 L580,90.93 L585,99.13 L590,107.80 L595,116.57 L600,125.05 L605,132.87 L610,139.70 L615,145.22 L620,149.21 L625,151.48 L630,151.94 L635,150.57;M35,151.64 L40,149.59 L45,145.81 L50,140.47 L55,133.79 L60,126.07 L65,117.65 L70,108.90 L75,100.20 L80,91.92 L85,84.43 L90,78.06 L95,73.09 L100,69.73 L105,68.13 L110,68.36 L115,70.41 L120,74.19 L125,79.53 L130,86.21 L135,93.93 L140,102.35 L145,111.10 L150,119.80 L155,128.08 L160,135.57 L165,141.94 L170,146.91 L175,150.27 L180,151.87 L185,151.64 L190,149.59 L195,145.81 L200,140.47 L205,133.79 L210,126.07 L215,117.65 L220,108.90 L225,100.20 L230,91.92 L235,84.43 L240,78.06 L245,73.09 L250,69.73 L255,68.13 L260,68.36 L265,70.41 L270,74.19 L275,79.53 L280,86.21 L285,93.93 L290,102.35 L295,111.10 L300,119.80 L305,128.08 L310,135.57 L315,141.94 L320,146.91 L325,150.27 L330,151.87 L335,151.64 L340,149.59 L345,145.81 L350,140.47 L355,133.79 L360,126.07 L365,117.65 L370,108.90 L375,100.20 L380,91.92 L385,84.43 L390,78.06 L395,73.09 L400,69.73 L405,68.13 L410,68.36 L415,70.41 L420,74.19 L425,79.53 L430,86.21 L435,93.93 L440,102.35 L445,111.10 L450,119.80 L455,128.08 L460,135.57 L465,141.94 L470,146.91 L475,150.27 L480,151.87 L485,151.64 L490,149.59 L495,145.81 L500,140.47 L505,133.79 L510,126.07 L515,117.65 L520,108.90 L525,100.20 L530,91.92 L535,84.43 L540,78.06 L545,73.09 L550,69.73 L555,68.13 L560,68.36 L565,70.41 L570,74.19 L575,79.53 L580,86.21 L585,93.93 L590,102.35 L595,111.10 L600,119.80 L605,128.08 L610,135.57 L615,141.94 L620,146.91 L625,150.27 L630,151.87 L635,151.64;M35,152.00 L40,151.08 L45,148.37 L50,143.98 L55,138.10 L60,131.00 L65,122.98 L70,114.39 L75,105.61 L80,97.02 L85,89.00 L90,81.90 L95,76.02 L100,71.63 L105,68.92 L110,68.00 L115,68.92 L120,71.63 L125,76.02 L130,81.90 L135,89.00 L140,97.02 L145,105.61 L150,114.39 L155,122.98 L160,131.00 L165,138.10 L170,143.98 L175,148.37 L180,151.08 L185,152.00 L190,151.08 L195,148.37 L200,143.98 L205,138.10 L210,131.00 L215,122.98 L220,114.39 L225,105.61 L230,97.02 L235,89.00 L240,81.90 L245,76.02 L250,71.63 L255,68.92 L260,68.00 L265,68.92 L270,71.63 L275,76.02 L280,81.90 L285,89.00 L290,97.02 L295,105.61 L300,114.39 L305,122.98 L310,131.00 L315,138.10 L320,143.98 L325,148.37 L330,151.08 L335,152.00 L340,151.08 L345,148.37 L350,143.98 L355,138.10 L360,131.00 L365,122.98 L370,114.39 L375,105.61 L380,97.02 L385,89.00 L390,81.90 L395,76.02 L400,71.63 L405,68.92 L410,68.00 L415,68.92 L420,71.63 L425,76.02 L430,81.90 L435,89.00 L440,97.02 L445,105.61 L450,114.39 L455,122.98 L460,131.00 L465,138.10 L470,143.98 L475,148.37 L480,151.08 L485,152.00 L490,151.08 L495,148.37 L500,143.98 L505,138.10 L510,131.00 L515,122.98 L520,114.39 L525,105.61 L530,97.02 L535,89.00 L540,81.90 L545,76.02 L550,71.63 L555,68.92 L560,68.00 L565,68.92 L570,71.63 L575,76.02 L580,81.90 L585,89.00 L590,97.02 L595,105.61 L600,114.39 L605,122.98 L610,131.00 L615,138.10 L620,143.98 L625,148.37 L630,151.08 L635,152.00;M35,151.64 L40,151.87 L45,150.27 L50,146.91 L55,141.94 L60,135.57 L65,128.08 L70,119.80 L75,111.10 L80,102.35 L85,93.93 L90,86.21 L95,79.53 L100,74.19 L105,70.41 L110,68.36 L115,68.13 L120,69.73 L125,73.09 L130,78.06 L135,84.43 L140,91.92 L145,100.20 L150,108.90 L155,117.65 L160,126.07 L165,133.79 L170,140.47 L175,145.81 L180,149.59 L185,151.64 L190,151.87 L195,150.27 L200,146.91 L205,141.94 L210,135.57 L215,128.08 L220,119.80 L225,111.10 L230,102.35 L235,93.93 L240,86.21 L245,79.53 L250,74.19 L255,70.41 L260,68.36 L265,68.13 L270,69.73 L275,73.09 L280,78.06 L285,84.43 L290,91.92 L295,100.20 L300,108.90 L305,117.65 L310,126.07 L315,133.79 L320,140.47 L325,145.81 L330,149.59 L335,151.64 L340,151.87 L345,150.27 L350,146.91 L355,141.94 L360,135.57 L365,128.08 L370,119.80 L375,111.10 L380,102.35 L385,93.93 L390,86.21 L395,79.53 L400,74.19 L405,70.41 L410,68.36 L415,68.13 L420,69.73 L425,73.09 L430,78.06 L435,84.43 L440,91.92 L445,100.20 L450,108.90 L455,117.65 L460,126.07 L465,133.79 L470,140.47 L475,145.81 L480,149.59 L485,151.64 L490,151.87 L495,150.27 L500,146.91 L505,141.94 L510,135.57 L515,128.08 L520,119.80 L525,111.10 L530,102.35 L535,93.93 L540,86.21 L545,79.53 L550,74.19 L555,70.41 L560,68.36 L565,68.13 L570,69.73 L575,73.09 L580,78.06 L585,84.43 L590,91.92 L595,100.20 L600,108.90 L605,117.65 L610,126.07 L615,133.79 L620,140.47 L625,145.81 L630,149.59 L635,151.64;M35,150.57 L40,151.94 L45,151.48 L50,149.21 L55,145.22 L60,139.70 L65,132.87 L70,125.05 L75,116.57 L80,107.80 L85,99.13 L90,90.93 L95,83.57 L100,77.36 L105,72.58 L110,69.43 L115,68.06 L120,68.52 L125,70.79 L130,74.78 L135,80.30 L140,87.13 L145,94.95 L150,103.43 L155,112.20 L160,120.87 L165,129.07 L170,136.43 L175,142.64 L180,147.42 L185,150.57 L190,151.94 L195,151.48 L200,149.21 L205,145.22 L210,139.70 L215,132.87 L220,125.05 L225,116.57 L230,107.80 L235,99.13 L240,90.93 L245,83.57 L250,77.36 L255,72.58 L260,69.43 L265,68.06 L270,68.52 L275,70.79 L280,74.78 L285,80.30 L290,87.13 L295,94.95 L300,103.43 L305,112.20 L310,120.87 L315,129.07 L320,136.43 L325,142.64 L330,147.42 L335,150.57 L340,151.94 L345,151.48 L350,149.21 L355,145.22 L360,139.70 L365,132.87 L370,125.05 L375,116.57 L380,107.80 L385,99.13 L390,90.93 L395,83.57 L400,77.36 L405,72.58 L410,69.43 L415,68.06 L420,68.52 L425,70.79 L430,74.78 L435,80.30 L440,87.13 L445,94.95 L450,103.43 L455,112.20 L460,120.87 L465,129.07 L470,136.43 L475,142.64 L480,147.42 L485,150.57 L490,151.94 L495,151.48 L500,149.21 L505,145.22 L510,139.70 L515,132.87 L520,125.05 L525,116.57 L530,107.80 L535,99.13 L540,90.93 L545,83.57 L550,77.36 L555,72.58 L560,69.43 L565,68.06 L570,68.52 L575,70.79 L580,74.78 L585,80.30 L590,87.13 L595,94.95 L600,103.43 L605,112.20 L610,120.87 L615,129.07 L620,136.43 L625,142.64 L630,147.42 L635,150.57;M35,148.80 L40,151.30 L45,151.99 L50,150.84 L55,147.91 L60,143.32 L65,137.28 L70,130.04 L75,121.93 L80,113.30 L85,104.52 L90,95.98 L95,88.06 L100,81.09 L105,75.39 L110,71.20 L115,68.70 L120,68.01 L125,69.16 L130,72.09 L135,76.68 L140,82.72 L145,89.96 L150,98.07 L155,106.70 L160,115.48 L165,124.02 L170,131.94 L175,138.91 L180,144.61 L185,148.80 L190,151.30 L195,151.99 L200,150.84 L205,147.91 L210,143.32 L215,137.28 L220,130.04 L225,121.93 L230,113.30 L235,104.52 L240,95.98 L245,88.06 L250,81.09 L255,75.39 L260,71.20 L265,68.70 L270,68.01 L275,69.16 L280,72.09 L285,76.68 L290,82.72 L295,89.96 L300,98.07 L305,106.70 L310,115.48 L315,124.02 L320,131.94 L325,138.91 L330,144.61 L335,148.80 L340,151.30 L345,151.99 L350,150.84 L355,147.91 L360,143.32 L365,137.28 L370,130.04 L375,121.93 L380,113.30 L385,104.52 L390,95.98 L395,88.06 L400,81.09 L405,75.39 L410,71.20 L415,68.70 L420,68.01 L425,69.16 L430,72.09 L435,76.68 L440,82.72 L445,89.96 L450,98.07 L455,106.70 L460,115.48 L465,124.02 L470,131.94 L475,138.91 L480,144.61 L485,148.80 L490,151.30 L495,151.99 L500,150.84 L505,147.91 L510,143.32 L515,137.28 L520,130.04 L525,121.93 L530,113.30 L535,104.52 L540,95.98 L545,88.06 L550,81.09 L555,75.39 L560,71.20 L565,68.70 L570,68.01 L575,69.16 L580,72.09 L585,76.68 L590,82.72 L595,89.96 L600,98.07 L605,106.70 L610,115.48 L615,124.02 L620,131.94 L625,138.91 L630,144.61 L635,148.80;M35,146.37 L40,149.94 L45,151.77 L50,151.77 L55,149.94 L60,146.37 L65,141.21 L70,134.69 L75,127.08 L80,118.73 L85,110.00 L90,101.27 L95,92.92 L100,85.31 L105,78.79 L110,73.63 L115,70.06 L120,68.23 L125,68.23 L130,70.06 L135,73.63 L140,78.79 L145,85.31 L150,92.92 L155,101.27 L160,110.00 L165,118.73 L170,127.08 L175,134.69 L180,141.21 L185,146.37 L190,149.94 L195,151.77 L200,151.77 L205,149.94 L210,146.37 L215,141.21 L220,134.69 L225,127.08 L230,118.73 L235,110.00 L240,101.27 L245,92.92 L250,85.31 L255,78.79 L260,73.63 L265,70.06 L270,68.23 L275,68.23 L280,70.06 L285,73.63 L290,78.79 L295,85.31 L300,92.92 L305,101.27 L310,110.00 L315,118.73 L320,127.08 L325,134.69 L330,141.21 L335,146.37 L340,149.94 L345,151.77 L350,151.77 L355,149.94 L360,146.37 L365,141.21 L370,134.69 L375,127.08 L380,118.73 L385,110.00 L390,101.27 L395,92.92 L400,85.31 L405,78.79 L410,73.63 L415,70.06 L420,68.23 L425,68.23 L430,70.06 L435,73.63 L440,78.79 L445,85.31 L450,92.92 L455,101.27 L460,110.00 L465,118.73 L470,127.08 L475,134.69 L480,141.21 L485,146.37 L490,149.94 L495,151.77 L500,151.77 L505,149.94 L510,146.37 L515,141.21 L520,134.69 L525,127.08 L530,118.73 L535,110.00 L540,101.27 L545,92.92 L550,85.31 L555,78.79 L560,73.63 L565,70.06 L570,68.23 L575,68.23 L580,70.06 L585,73.63 L590,78.79 L595,85.31 L600,92.92 L605,101.27 L610,110.00 L615,118.73 L620,127.08 L625,134.69 L630,141.21 L635,146.37;M35,143.32 L40,147.91 L45,150.84 L50,151.99 L55,151.30 L60,148.80 L65,144.61 L70,138.91 L75,131.94 L80,124.02 L85,115.48 L90,106.70 L95,98.07 L100,89.96 L105,82.72 L110,76.68 L115,72.09 L120,69.16 L125,68.01 L130,68.70 L135,71.20 L140,75.39 L145,81.09 L150,88.06 L155,95.98 L160,104.52 L165,113.30 L170,121.93 L175,130.04 L180,137.28 L185,143.32 L190,147.91 L195,150.84 L200,151.99 L205,151.30 L210,148.80 L215,144.61 L220,138.91 L225,131.94 L230,124.02 L235,115.48 L240,106.70 L245,98.07 L250,89.96 L255,82.72 L260,76.68 L265,72.09 L270,69.16 L275,68.01 L280,68.70 L285,71.20 L290,75.39 L295,81.09 L300,88.06 L305,95.98 L310,104.52 L315,113.30 L320,121.93 L325,130.04 L330,137.28 L335,143.32 L340,147.91 L345,150.84 L350,151.99 L355,151.30 L360,148.80 L365,144.61 L370,138.91 L375,131.94 L380,124.02 L385,115.48 L390,106.70 L395,98.07 L400,89.96 L405,82.72 L410,76.68 L415,72.09 L420,69.16 L425,68.01 L430,68.70 L435,71.20 L440,75.39 L445,81.09 L450,88.06 L455,95.98 L460,104.52 L465,113.30 L470,121.93 L475,130.04 L480,137.28 L485,143.32 L490,147.91 L495,150.84 L500,151.99 L505,151.30 L510,148.80 L515,144.61 L520,138.91 L525,131.94 L530,124.02 L535,115.48 L540,106.70 L545,98.07 L550,89.96 L555,82.72 L560,76.68 L565,72.09 L570,69.16 L575,68.01 L580,68.70 L585,71.20 L590,75.39 L595,81.09 L600,88.06 L605,95.98 L610,104.52 L615,113.30 L620,121.93 L625,130.04 L630,137.28 L635,143.32;M35,139.70 L40,145.22 L45,149.21 L50,151.48 L55,151.94 L60,150.57 L65,147.42 L70,142.64 L75,136.43 L80,129.07 L85,120.87 L90,112.20 L95,103.43 L100,94.95 L105,87.13 L110,80.30 L115,74.78 L120,70.79 L125,68.52 L130,68.06 L135,69.43 L140,72.58 L145,77.36 L150,83.57 L155,90.93 L160,99.13 L165,107.80 L170,116.57 L175,125.05 L180,132.87 L185,139.70 L190,145.22 L195,149.21 L200,151.48 L205,151.94 L210,150.57 L215,147.42 L220,142.64 L225,136.43 L230,129.07 L235,120.87 L240,112.20 L245,103.43 L250,94.95 L255,87.13 L260,80.30 L265,74.78 L270,70.79 L275,68.52 L280,68.06 L285,69.43 L290,72.58 L295,77.36 L300,83.57 L305,90.93 L310,99.13 L315,107.80 L320,116.57 L325,125.05 L330,132.87 L335,139.70 L340,145.22 L345,149.21 L350,151.48 L355,151.94 L360,150.57 L365,147.42 L370,142.64 L375,136.43 L380,129.07 L385,120.87 L390,112.20 L395,103.43 L400,94.95 L405,87.13 L410,80.30 L415,74.78 L420,70.79 L425,68.52 L430,68.06 L435,69.43 L440,72.58 L445,77.36 L450,83.57 L455,90.93 L460,99.13 L465,107.80 L470,116.57 L475,125.05 L480,132.87 L485,139.70 L490,145.22 L495,149.21 L500,151.48 L505,151.94 L510,150.57 L515,147.42 L520,142.64 L525,136.43 L530,129.07 L535,120.87 L540,112.20 L545,103.43 L550,94.95 L555,87.13 L560,80.30 L565,74.78 L570,70.79 L575,68.52 L580,68.06 L585,69.43 L590,72.58 L595,77.36 L600,83.57 L605,90.93 L610,99.13 L615,107.80 L620,116.57 L625,125.05 L630,132.87 L635,139.70;M35,135.57 L40,141.94 L45,146.91 L50,150.27 L55,151.87 L60,151.64 L65,149.59 L70,145.81 L75,140.47 L80,133.79 L85,126.07 L90,117.65 L95,108.90 L100,100.20 L105,91.92 L110,84.43 L115,78.06 L120,73.09 L125,69.73 L130,68.13 L135,68.36 L140,70.41 L145,74.19 L150,79.53 L155,86.21 L160,93.93 L165,102.35 L170,111.10 L175,119.80 L180,128.08 L185,135.57 L190,141.94 L195,146.91 L200,150.27 L205,151.87 L210,151.64 L215,149.59 L220,145.81 L225,140.47 L230,133.79 L235,126.07 L240,117.65 L245,108.90 L250,100.20 L255,91.92 L260,84.43 L265,78.06 L270,73.09 L275,69.73 L280,68.13 L285,68.36 L290,70.41 L295,74.19 L300,79.53 L305,86.21 L310,93.93 L315,102.35 L320,111.10 L325,119.80 L330,128.08 L335,135.57 L340,141.94 L345,146.91 L350,150.27 L355,151.87 L360,151.64 L365,149.59 L370,145.81 L375,140.47 L380,133.79 L385,126.07 L390,117.65 L395,108.90 L400,100.20 L405,91.92 L410,84.43 L415,78.06 L420,73.09 L425,69.73 L430,68.13 L435,68.36 L440,70.41 L445,74.19 L450,79.53 L455,86.21 L460,93.93 L465,102.35 L470,111.10 L475,119.80 L480,128.08 L485,135.57 L490,141.94 L495,146.91 L500,150.27 L505,151.87 L510,151.64 L515,149.59 L520,145.81 L525,140.47 L530,133.79 L535,126.07 L540,117.65 L545,108.90 L550,100.20 L555,91.92 L560,84.43 L565,78.06 L570,73.09 L575,69.73 L580,68.13 L585,68.36 L590,70.41 L595,74.19 L600,79.53 L605,86.21 L610,93.93 L615,102.35 L620,111.10 L625,119.80 L630,128.08 L635,135.57;M35,131.00 L40,138.10 L45,143.98 L50,148.37 L55,151.08 L60,152.00 L65,151.08 L70,148.37 L75,143.98 L80,138.10 L85,131.00 L90,122.98 L95,114.39 L100,105.61 L105,97.02 L110,89.00 L115,81.90 L120,76.02 L125,71.63 L130,68.92 L135,68.00 L140,68.92 L145,71.63 L150,76.02 L155,81.90 L160,89.00 L165,97.02 L170,105.61 L175,114.39 L180,122.98 L185,131.00 L190,138.10 L195,143.98 L200,148.37 L205,151.08 L210,152.00 L215,151.08 L220,148.37 L225,143.98 L230,138.10 L235,131.00 L240,122.98 L245,114.39 L250,105.61 L255,97.02 L260,89.00 L265,81.90 L270,76.02 L275,71.63 L280,68.92 L285,68.00 L290,68.92 L295,71.63 L300,76.02 L305,81.90 L310,89.00 L315,97.02 L320,105.61 L325,114.39 L330,122.98 L335,131.00 L340,138.10 L345,143.98 L350,148.37 L355,151.08 L360,152.00 L365,151.08 L370,148.37 L375,143.98 L380,138.10 L385,131.00 L390,122.98 L395,114.39 L400,105.61 L405,97.02 L410,89.00 L415,81.90 L420,76.02 L425,71.63 L430,68.92 L435,68.00 L440,68.92 L445,71.63 L450,76.02 L455,81.90 L460,89.00 L465,97.02 L470,105.61 L475,114.39 L480,122.98 L485,131.00 L490,138.10 L495,143.98 L500,148.37 L505,151.08 L510,152.00 L515,151.08 L520,148.37 L525,143.98 L530,138.10 L535,131.00 L540,122.98 L545,114.39 L550,105.61 L555,97.02 L560,89.00 L565,81.90 L570,76.02 L575,71.63 L580,68.92 L585,68.00 L590,68.92 L595,71.63 L600,76.02 L605,81.90 L610,89.00 L615,97.02 L620,105.61 L625,114.39 L630,122.98 L635,131.00;M35,126.07 L40,133.79 L45,140.47 L50,145.81 L55,149.59 L60,151.64 L65,151.87 L70,150.27 L75,146.91 L80,141.94 L85,135.57 L90,128.08 L95,119.80 L100,111.10 L105,102.35 L110,93.93 L115,86.21 L120,79.53 L125,74.19 L130,70.41 L135,68.36 L140,68.13 L145,69.73 L150,73.09 L155,78.06 L160,84.43 L165,91.92 L170,100.20 L175,108.90 L180,117.65 L185,126.07 L190,133.79 L195,140.47 L200,145.81 L205,149.59 L210,151.64 L215,151.87 L220,150.27 L225,146.91 L230,141.94 L235,135.57 L240,128.08 L245,119.80 L250,111.10 L255,102.35 L260,93.93 L265,86.21 L270,79.53 L275,74.19 L280,70.41 L285,68.36 L290,68.13 L295,69.73 L300,73.09 L305,78.06 L310,84.43 L315,91.92 L320,100.20 L325,108.90 L330,117.65 L335,126.07 L340,133.79 L345,140.47 L350,145.81 L355,149.59 L360,151.64 L365,151.87 L370,150.27 L375,146.91 L380,141.94 L385,135.57 L390,128.08 L395,119.80 L400,111.10 L405,102.35 L410,93.93 L415,86.21 L420,79.53 L425,74.19 L430,70.41 L435,68.36 L440,68.13 L445,69.73 L450,73.09 L455,78.06 L460,84.43 L465,91.92 L470,100.20 L475,108.90 L480,117.65 L485,126.07 L490,133.79 L495,140.47 L500,145.81 L505,149.59 L510,151.64 L515,151.87 L520,150.27 L525,146.91 L530,141.94 L535,135.57 L540,128.08 L545,119.80 L550,111.10 L555,102.35 L560,93.93 L565,86.21 L570,79.53 L575,74.19 L580,70.41 L585,68.36 L590,68.13 L595,69.73 L600,73.09 L605,78.06 L610,84.43 L615,91.92 L620,100.20 L625,108.90 L630,117.65 L635,126.07;M35,120.87 L40,129.07 L45,136.43 L50,142.64 L55,147.42 L60,150.57 L65,151.94 L70,151.48 L75,149.21 L80,145.22 L85,139.70 L90,132.87 L95,125.05 L100,116.57 L105,107.80 L110,99.13 L115,90.93 L120,83.57 L125,77.36 L130,72.58 L135,69.43 L140,68.06 L145,68.52 L150,70.79 L155,74.78 L160,80.30 L165,87.13 L170,94.95 L175,103.43 L180,112.20 L185,120.87 L190,129.07 L195,136.43 L200,142.64 L205,147.42 L210,150.57 L215,151.94 L220,151.48 L225,149.21 L230,145.22 L235,139.70 L240,132.87 L245,125.05 L250,116.57 L255,107.80 L260,99.13 L265,90.93 L270,83.57 L275,77.36 L280,72.58 L285,69.43 L290,68.06 L295,68.52 L300,70.79 L305,74.78 L310,80.30 L315,87.13 L320,94.95 L325,103.43 L330,112.20 L335,120.87 L340,129.07 L345,136.43 L350,142.64 L355,147.42 L360,150.57 L365,151.94 L370,151.48 L375,149.21 L380,145.22 L385,139.70 L390,132.87 L395,125.05 L400,116.57 L405,107.80 L410,99.13 L415,90.93 L420,83.57 L425,77.36 L430,72.58 L435,69.43 L440,68.06 L445,68.52 L450,70.79 L455,74.78 L460,80.30 L465,87.13 L470,94.95 L475,103.43 L480,112.20 L485,120.87 L490,129.07 L495,136.43 L500,142.64 L505,147.42 L510,150.57 L515,151.94 L520,151.48 L525,149.21 L530,145.22 L535,139.70 L540,132.87 L545,125.05 L550,116.57 L555,107.80 L560,99.13 L565,90.93 L570,83.57 L575,77.36 L580,72.58 L585,69.43 L590,68.06 L595,68.52 L600,70.79 L605,74.78 L610,80.30 L615,87.13 L620,94.95 L625,103.43 L630,112.20 L635,120.87;M35,115.48 L40,124.02 L45,131.94 L50,138.91 L55,144.61 L60,148.80 L65,151.30 L70,151.99 L75,150.84 L80,147.91 L85,143.32 L90,137.28 L95,130.04 L100,121.93 L105,113.30 L110,104.52 L115,95.98 L120,88.06 L125,81.09 L130,75.39 L135,71.20 L140,68.70 L145,68.01 L150,69.16 L155,72.09 L160,76.68 L165,82.72 L170,89.96 L175,98.07 L180,106.70 L185,115.48 L190,124.02 L195,131.94 L200,138.91 L205,144.61 L210,148.80 L215,151.30 L220,151.99 L225,150.84 L230,147.91 L235,143.32 L240,137.28 L245,130.04 L250,121.93 L255,113.30 L260,104.52 L265,95.98 L270,88.06 L275,81.09 L280,75.39 L285,71.20 L290,68.70 L295,68.01 L300,69.16 L305,72.09 L310,76.68 L315,82.72 L320,89.96 L325,98.07 L330,106.70 L335,115.48 L340,124.02 L345,131.94 L350,138.91 L355,144.61 L360,148.80 L365,151.30 L370,151.99 L375,150.84 L380,147.91 L385,143.32 L390,137.28 L395,130.04 L400,121.93 L405,113.30 L410,104.52 L415,95.98 L420,88.06 L425,81.09 L430,75.39 L435,71.20 L440,68.70 L445,68.01 L450,69.16 L455,72.09 L460,76.68 L465,82.72 L470,89.96 L475,98.07 L480,106.70 L485,115.48 L490,124.02 L495,131.94 L500,138.91 L505,144.61 L510,148.80 L515,151.30 L520,151.99 L525,150.84 L530,147.91 L535,143.32 L540,137.28 L545,130.04 L550,121.93 L555,113.30 L560,104.52 L565,95.98 L570,88.06 L575,81.09 L580,75.39 L585,71.20 L590,68.70 L595,68.01 L600,69.16 L605,72.09 L610,76.68 L615,82.72 L620,89.96 L625,98.07 L630,106.70 L635,115.48;M35,110.00 L40,118.73 L45,127.08 L50,134.69 L55,141.21 L60,146.37 L65,149.94 L70,151.77 L75,151.77 L80,149.94 L85,146.37 L90,141.21 L95,134.69 L100,127.08 L105,118.73 L110,110.00 L115,101.27 L120,92.92 L125,85.31 L130,78.79 L135,73.63 L140,70.06 L145,68.23 L150,68.23 L155,70.06 L160,73.63 L165,78.79 L170,85.31 L175,92.92 L180,101.27 L185,110.00 L190,118.73 L195,127.08 L200,134.69 L205,141.21 L210,146.37 L215,149.94 L220,151.77 L225,151.77 L230,149.94 L235,146.37 L240,141.21 L245,134.69 L250,127.08 L255,118.73 L260,110.00 L265,101.27 L270,92.92 L275,85.31 L280,78.79 L285,73.63 L290,70.06 L295,68.23 L300,68.23 L305,70.06 L310,73.63 L315,78.79 L320,85.31 L325,92.92 L330,101.27 L335,110.00 L340,118.73 L345,127.08 L350,134.69 L355,141.21 L360,146.37 L365,149.94 L370,151.77 L375,151.77 L380,149.94 L385,146.37 L390,141.21 L395,134.69 L400,127.08 L405,118.73 L410,110.00 L415,101.27 L420,92.92 L425,85.31 L430,78.79 L435,73.63 L440,70.06 L445,68.23 L450,68.23 L455,70.06 L460,73.63 L465,78.79 L470,85.31 L475,92.92 L480,101.27 L485,110.00 L490,118.73 L495,127.08 L500,134.69 L505,141.21 L510,146.37 L515,149.94 L520,151.77 L525,151.77 L530,149.94 L535,146.37 L540,141.21 L545,134.69 L550,127.08 L555,118.73 L560,110.00 L565,101.27 L570,92.92 L575,85.31 L580,78.79 L585,73.63 L590,70.06 L595,68.23 L600,68.23 L605,70.06 L610,73.63 L615,78.79 L620,85.31 L625,92.92 L630,101.27 L635,110.00;M35,104.52 L40,113.30 L45,121.93 L50,130.04 L55,137.28 L60,143.32 L65,147.91 L70,150.84 L75,151.99 L80,151.30 L85,148.80 L90,144.61 L95,138.91 L100,131.94 L105,124.02 L110,115.48 L115,106.70 L120,98.07 L125,89.96 L130,82.72 L135,76.68 L140,72.09 L145,69.16 L150,68.01 L155,68.70 L160,71.20 L165,75.39 L170,81.09 L175,88.06 L180,95.98 L185,104.52 L190,113.30 L195,121.93 L200,130.04 L205,137.28 L210,143.32 L215,147.91 L220,150.84 L225,151.99 L230,151.30 L235,148.80 L240,144.61 L245,138.91 L250,131.94 L255,124.02 L260,115.48 L265,106.70 L270,98.07 L275,89.96 L280,82.72 L285,76.68 L290,72.09 L295,69.16 L300,68.01 L305,68.70 L310,71.20 L315,75.39 L320,81.09 L325,88.06 L330,95.98 L335,104.52 L340,113.30 L345,121.93 L350,130.04 L355,137.28 L360,143.32 L365,147.91 L370,150.84 L375,151.99 L380,151.30 L385,148.80 L390,144.61 L395,138.91 L400,131.94 L405,124.02 L410,115.48 L415,106.70 L420,98.07 L425,89.96 L430,82.72 L435,76.68 L440,72.09 L445,69.16 L450,68.01 L455,68.70 L460,71.20 L465,75.39 L470,81.09 L475,88.06 L480,95.98 L485,104.52 L490,113.30 L495,121.93 L500,130.04 L505,137.28 L510,143.32 L515,147.91 L520,150.84 L525,151.99 L530,151.30 L535,148.80 L540,144.61 L545,138.91 L550,131.94 L555,124.02 L560,115.48 L565,106.70 L570,98.07 L575,89.96 L580,82.72 L585,76.68 L590,72.09 L595,69.16 L600,68.01 L605,68.70 L610,71.20 L615,75.39 L620,81.09 L625,88.06 L630,95.98 L635,104.52;M35,99.13 L40,107.80 L45,116.57 L50,125.05 L55,132.87 L60,139.70 L65,145.22 L70,149.21 L75,151.48 L80,151.94 L85,150.57 L90,147.42 L95,142.64 L100,136.43 L105,129.07 L110,120.87 L115,112.20 L120,103.43 L125,94.95 L130,87.13 L135,80.30 L140,74.78 L145,70.79 L150,68.52 L155,68.06 L160,69.43 L165,72.58 L170,77.36 L175,83.57 L180,90.93 L185,99.13 L190,107.80 L195,116.57 L200,125.05 L205,132.87 L210,139.70 L215,145.22 L220,149.21 L225,151.48 L230,151.94 L235,150.57 L240,147.42 L245,142.64 L250,136.43 L255,129.07 L260,120.87 L265,112.20 L270,103.43 L275,94.95 L280,87.13 L285,80.30 L290,74.78 L295,70.79 L300,68.52 L305,68.06 L310,69.43 L315,72.58 L320,77.36 L325,83.57 L330,90.93 L335,99.13 L340,107.80 L345,116.57 L350,125.05 L355,132.87 L360,139.70 L365,145.22 L370,149.21 L375,151.48 L380,151.94 L385,150.57 L390,147.42 L395,142.64 L400,136.43 L405,129.07 L410,120.87 L415,112.20 L420,103.43 L425,94.95 L430,87.13 L435,80.30 L440,74.78 L445,70.79 L450,68.52 L455,68.06 L460,69.43 L465,72.58 L470,77.36 L475,83.57 L480,90.93 L485,99.13 L490,107.80 L495,116.57 L500,125.05 L505,132.87 L510,139.70 L515,145.22 L520,149.21 L525,151.48 L530,151.94 L535,150.57 L540,147.42 L545,142.64 L550,136.43 L555,129.07 L560,120.87 L565,112.20 L570,103.43 L575,94.95 L580,87.13 L585,80.30 L590,74.78 L595,70.79 L600,68.52 L605,68.06 L610,69.43 L615,72.58 L620,77.36 L625,83.57 L630,90.93 L635,99.13;M35,93.93 L40,102.35 L45,111.10 L50,119.80 L55,128.08 L60,135.57 L65,141.94 L70,146.91 L75,150.27 L80,151.87 L85,151.64 L90,149.59 L95,145.81 L100,140.47 L105,133.79 L110,126.07 L115,117.65 L120,108.90 L125,100.20 L130,91.92 L135,84.43 L140,78.06 L145,73.09 L150,69.73 L155,68.13 L160,68.36 L165,70.41 L170,74.19 L175,79.53 L180,86.21 L185,93.93 L190,102.35 L195,111.10 L200,119.80 L205,128.08 L210,135.57 L215,141.94 L220,146.91 L225,150.27 L230,151.87 L235,151.64 L240,149.59 L245,145.81 L250,140.47 L255,133.79 L260,126.07 L265,117.65 L270,108.90 L275,100.20 L280,91.92 L285,84.43 L290,78.06 L295,73.09 L300,69.73 L305,68.13 L310,68.36 L315,70.41 L320,74.19 L325,79.53 L330,86.21 L335,93.93 L340,102.35 L345,111.10 L350,119.80 L355,128.08 L360,135.57 L365,141.94 L370,146.91 L375,150.27 L380,151.87 L385,151.64 L390,149.59 L395,145.81 L400,140.47 L405,133.79 L410,126.07 L415,117.65 L420,108.90 L425,100.20 L430,91.92 L435,84.43 L440,78.06 L445,73.09 L450,69.73 L455,68.13 L460,68.36 L465,70.41 L470,74.19 L475,79.53 L480,86.21 L485,93.93 L490,102.35 L495,111.10 L500,119.80 L505,128.08 L510,135.57 L515,141.94 L520,146.91 L525,150.27 L530,151.87 L535,151.64 L540,149.59 L545,145.81 L550,140.47 L555,133.79 L560,126.07 L565,117.65 L570,108.90 L575,100.20 L580,91.92 L585,84.43 L590,78.06 L595,73.09 L600,69.73 L605,68.13 L610,68.36 L615,70.41 L620,74.19 L625,79.53 L630,86.21 L635,93.93;M35,89.00 L40,97.02 L45,105.61 L50,114.39 L55,122.98 L60,131.00 L65,138.10 L70,143.98 L75,148.37 L80,151.08 L85,152.00 L90,151.08 L95,148.37 L100,143.98 L105,138.10 L110,131.00 L115,122.98 L120,114.39 L125,105.61 L130,97.02 L135,89.00 L140,81.90 L145,76.02 L150,71.63 L155,68.92 L160,68.00 L165,68.92 L170,71.63 L175,76.02 L180,81.90 L185,89.00 L190,97.02 L195,105.61 L200,114.39 L205,122.98 L210,131.00 L215,138.10 L220,143.98 L225,148.37 L230,151.08 L235,152.00 L240,151.08 L245,148.37 L250,143.98 L255,138.10 L260,131.00 L265,122.98 L270,114.39 L275,105.61 L280,97.02 L285,89.00 L290,81.90 L295,76.02 L300,71.63 L305,68.92 L310,68.00 L315,68.92 L320,71.63 L325,76.02 L330,81.90 L335,89.00 L340,97.02 L345,105.61 L350,114.39 L355,122.98 L360,131.00 L365,138.10 L370,143.98 L375,148.37 L380,151.08 L385,152.00 L390,151.08 L395,148.37 L400,143.98 L405,138.10 L410,131.00 L415,122.98 L420,114.39 L425,105.61 L430,97.02 L435,89.00 L440,81.90 L445,76.02 L450,71.63 L455,68.92 L460,68.00 L465,68.92 L470,71.63 L475,76.02 L480,81.90 L485,89.00 L490,97.02 L495,105.61 L500,114.39 L505,122.98 L510,131.00 L515,138.10 L520,143.98 L525,148.37 L530,151.08 L535,152.00 L540,151.08 L545,148.37 L550,143.98 L555,138.10 L560,131.00 L565,122.98 L570,114.39 L575,105.61 L580,97.02 L585,89.00 L590,81.90 L595,76.02 L600,71.63 L605,68.92 L610,68.00 L615,68.92 L620,71.63 L625,76.02 L630,81.90 L635,89.00;M35,84.43 L40,91.92 L45,100.20 L50,108.90 L55,117.65 L60,126.07 L65,133.79 L70,140.47 L75,145.81 L80,149.59 L85,151.64 L90,151.87 L95,150.27 L100,146.91 L105,141.94 L110,135.57 L115,128.08 L120,119.80 L125,111.10 L130,102.35 L135,93.93 L140,86.21 L145,79.53 L150,74.19 L155,70.41 L160,68.36 L165,68.13 L170,69.73 L175,73.09 L180,78.06 L185,84.43 L190,91.92 L195,100.20 L200,108.90 L205,117.65 L210,126.07 L215,133.79 L220,140.47 L225,145.81 L230,149.59 L235,151.64 L240,151.87 L245,150.27 L250,146.91 L255,141.94 L260,135.57 L265,128.08 L270,119.80 L275,111.10 L280,102.35 L285,93.93 L290,86.21 L295,79.53 L300,74.19 L305,70.41 L310,68.36 L315,68.13 L320,69.73 L325,73.09 L330,78.06 L335,84.43 L340,91.92 L345,100.20 L350,108.90 L355,117.65 L360,126.07 L365,133.79 L370,140.47 L375,145.81 L380,149.59 L385,151.64 L390,151.87 L395,150.27 L400,146.91 L405,141.94 L410,135.57 L415,128.08 L420,119.80 L425,111.10 L430,102.35 L435,93.93 L440,86.21 L445,79.53 L450,74.19 L455,70.41 L460,68.36 L465,68.13 L470,69.73 L475,73.09 L480,78.06 L485,84.43 L490,91.92 L495,100.20 L500,108.90 L505,117.65 L510,126.07 L515,133.79 L520,140.47 L525,145.81 L530,149.59 L535,151.64 L540,151.87 L545,150.27 L550,146.91 L555,141.94 L560,135.57 L565,128.08 L570,119.80 L575,111.10 L580,102.35 L585,93.93 L590,86.21 L595,79.53 L600,74.19 L605,70.41 L610,68.36 L615,68.13 L620,69.73 L625,73.09 L630,78.06 L635,84.43;M35,80.30 L40,87.13 L45,94.95 L50,103.43 L55,112.20 L60,120.87 L65,129.07 L70,136.43 L75,142.64 L80,147.42 L85,150.57 L90,151.94 L95,151.48 L100,149.21 L105,145.22 L110,139.70 L115,132.87 L120,125.05 L125,116.57 L130,107.80 L135,99.13 L140,90.93 L145,83.57 L150,77.36 L155,72.58 L160,69.43 L165,68.06 L170,68.52 L175,70.79 L180,74.78 L185,80.30 L190,87.13 L195,94.95 L200,103.43 L205,112.20 L210,120.87 L215,129.07 L220,136.43 L225,142.64 L230,147.42 L235,150.57 L240,151.94 L245,151.48 L250,149.21 L255,145.22 L260,139.70 L265,132.87 L270,125.05 L275,116.57 L280,107.80 L285,99.13 L290,90.93 L295,83.57 L300,77.36 L305,72.58 L310,69.43 L315,68.06 L320,68.52 L325,70.79 L330,74.78 L335,80.30 L340,87.13 L345,94.95 L350,103.43 L355,112.20 L360,120.87 L365,129.07 L370,136.43 L375,142.64 L380,147.42 L385,150.57 L390,151.94 L395,151.48 L400,149.21 L405,145.22 L410,139.70 L415,132.87 L420,125.05 L425,116.57 L430,107.80 L435,99.13 L440,90.93 L445,83.57 L450,77.36 L455,72.58 L460,69.43 L465,68.06 L470,68.52 L475,70.79 L480,74.78 L485,80.30 L490,87.13 L495,94.95 L500,103.43 L505,112.20 L510,120.87 L515,129.07 L520,136.43 L525,142.64 L530,147.42 L535,150.57 L540,151.94 L545,151.48 L550,149.21 L555,145.22 L560,139.70 L565,132.87 L570,125.05 L575,116.57 L580,107.80 L585,99.13 L590,90.93 L595,83.57 L600,77.36 L605,72.58 L610,69.43 L615,68.06 L620,68.52 L625,70.79 L630,74.78 L635,80.30;M35,76.68 L40,82.72 L45,89.96 L50,98.07 L55,106.70 L60,115.48 L65,124.02 L70,131.94 L75,138.91 L80,144.61 L85,148.80 L90,151.30 L95,151.99 L100,150.84 L105,147.91 L110,143.32 L115,137.28 L120,130.04 L125,121.93 L130,113.30 L135,104.52 L140,95.98 L145,88.06 L150,81.09 L155,75.39 L160,71.20 L165,68.70 L170,68.01 L175,69.16 L180,72.09 L185,76.68 L190,82.72 L195,89.96 L200,98.07 L205,106.70 L210,115.48 L215,124.02 L220,131.94 L225,138.91 L230,144.61 L235,148.80 L240,151.30 L245,151.99 L250,150.84 L255,147.91 L260,143.32 L265,137.28 L270,130.04 L275,121.93 L280,113.30 L285,104.52 L290,95.98 L295,88.06 L300,81.09 L305,75.39 L310,71.20 L315,68.70 L320,68.01 L325,69.16 L330,72.09 L335,76.68 L340,82.72 L345,89.96 L350,98.07 L355,106.70 L360,115.48 L365,124.02 L370,131.94 L375,138.91 L380,144.61 L385,148.80 L390,151.30 L395,151.99 L400,150.84 L405,147.91 L410,143.32 L415,137.28 L420,130.04 L425,121.93 L430,113.30 L435,104.52 L440,95.98 L445,88.06 L450,81.09 L455,75.39 L460,71.20 L465,68.70 L470,68.01 L475,69.16 L480,72.09 L485,76.68 L490,82.72 L495,89.96 L500,98.07 L505,106.70 L510,115.48 L515,124.02 L520,131.94 L525,138.91 L530,144.61 L535,148.80 L540,151.30 L545,151.99 L550,150.84 L555,147.91 L560,143.32 L565,137.28 L570,130.04 L575,121.93 L580,113.30 L585,104.52 L590,95.98 L595,88.06 L600,81.09 L605,75.39 L610,71.20 L615,68.70 L620,68.01 L625,69.16 L630,72.09 L635,76.68;M35,73.63 L40,78.79 L45,85.31 L50,92.92 L55,101.27 L60,110.00 L65,118.73 L70,127.08 L75,134.69 L80,141.21 L85,146.37 L90,149.94 L95,151.77 L100,151.77 L105,149.94 L110,146.37 L115,141.21 L120,134.69 L125,127.08 L130,118.73 L135,110.00 L140,101.27 L145,92.92 L150,85.31 L155,78.79 L160,73.63 L165,70.06 L170,68.23 L175,68.23 L180,70.06 L185,73.63 L190,78.79 L195,85.31 L200,92.92 L205,101.27 L210,110.00 L215,118.73 L220,127.08 L225,134.69 L230,141.21 L235,146.37 L240,149.94 L245,151.77 L250,151.77 L255,149.94 L260,146.37 L265,141.21 L270,134.69 L275,127.08 L280,118.73 L285,110.00 L290,101.27 L295,92.92 L300,85.31 L305,78.79 L310,73.63 L315,70.06 L320,68.23 L325,68.23 L330,70.06 L335,73.63 L340,78.79 L345,85.31 L350,92.92 L355,101.27 L360,110.00 L365,118.73 L370,127.08 L375,134.69 L380,141.21 L385,146.37 L390,149.94 L395,151.77 L400,151.77 L405,149.94 L410,146.37 L415,141.21 L420,134.69 L425,127.08 L430,118.73 L435,110.00 L440,101.27 L445,92.92 L450,85.31 L455,78.79 L460,73.63 L465,70.06 L470,68.23 L475,68.23 L480,70.06 L485,73.63 L490,78.79 L495,85.31 L500,92.92 L505,101.27 L510,110.00 L515,118.73 L520,127.08 L525,134.69 L530,141.21 L535,146.37 L540,149.94 L545,151.77 L550,151.77 L555,149.94 L560,146.37 L565,141.21 L570,134.69 L575,127.08 L580,118.73 L585,110.00 L590,101.27 L595,92.92 L600,85.31 L605,78.79 L610,73.63 L615,70.06 L620,68.23 L625,68.23 L630,70.06 L635,73.63;M35,71.20 L40,75.39 L45,81.09 L50,88.06 L55,95.98 L60,104.52 L65,113.30 L70,121.93 L75,130.04 L80,137.28 L85,143.32 L90,147.91 L95,150.84 L100,151.99 L105,151.30 L110,148.80 L115,144.61 L120,138.91 L125,131.94 L130,124.02 L135,115.48 L140,106.70 L145,98.07 L150,89.96 L155,82.72 L160,76.68 L165,72.09 L170,69.16 L175,68.01 L180,68.70 L185,71.20 L190,75.39 L195,81.09 L200,88.06 L205,95.98 L210,104.52 L215,113.30 L220,121.93 L225,130.04 L230,137.28 L235,143.32 L240,147.91 L245,150.84 L250,151.99 L255,151.30 L260,148.80 L265,144.61 L270,138.91 L275,131.94 L280,124.02 L285,115.48 L290,106.70 L295,98.07 L300,89.96 L305,82.72 L310,76.68 L315,72.09 L320,69.16 L325,68.01 L330,68.70 L335,71.20 L340,75.39 L345,81.09 L350,88.06 L355,95.98 L360,104.52 L365,113.30 L370,121.93 L375,130.04 L380,137.28 L385,143.32 L390,147.91 L395,150.84 L400,151.99 L405,151.30 L410,148.80 L415,144.61 L420,138.91 L425,131.94 L430,124.02 L435,115.48 L440,106.70 L445,98.07 L450,89.96 L455,82.72 L460,76.68 L465,72.09 L470,69.16 L475,68.01 L480,68.70 L485,71.20 L490,75.39 L495,81.09 L500,88.06 L505,95.98 L510,104.52 L515,113.30 L520,121.93 L525,130.04 L530,137.28 L535,143.32 L540,147.91 L545,150.84 L550,151.99 L555,151.30 L560,148.80 L565,144.61 L570,138.91 L575,131.94 L580,124.02 L585,115.48 L590,106.70 L595,98.07 L600,89.96 L605,82.72 L610,76.68 L615,72.09 L620,69.16 L625,68.01 L630,68.70 L635,71.20;M35,69.43 L40,72.58 L45,77.36 L50,83.57 L55,90.93 L60,99.13 L65,107.80 L70,116.57 L75,125.05 L80,132.87 L85,139.70 L90,145.22 L95,149.21 L100,151.48 L105,151.94 L110,150.57 L115,147.42 L120,142.64 L125,136.43 L130,129.07 L135,120.87 L140,112.20 L145,103.43 L150,94.95 L155,87.13 L160,80.30 L165,74.78 L170,70.79 L175,68.52 L180,68.06 L185,69.43 L190,72.58 L195,77.36 L200,83.57 L205,90.93 L210,99.13 L215,107.80 L220,116.57 L225,125.05 L230,132.87 L235,139.70 L240,145.22 L245,149.21 L250,151.48 L255,151.94 L260,150.57 L265,147.42 L270,142.64 L275,136.43 L280,129.07 L285,120.87 L290,112.20 L295,103.43 L300,94.95 L305,87.13 L310,80.30 L315,74.78 L320,70.79 L325,68.52 L330,68.06 L335,69.43 L340,72.58 L345,77.36 L350,83.57 L355,90.93 L360,99.13 L365,107.80 L370,116.57 L375,125.05 L380,132.87 L385,139.70 L390,145.22 L395,149.21 L400,151.48 L405,151.94 L410,150.57 L415,147.42 L420,142.64 L425,136.43 L430,129.07 L435,120.87 L440,112.20 L445,103.43 L450,94.95 L455,87.13 L460,80.30 L465,74.78 L470,70.79 L475,68.52 L480,68.06 L485,69.43 L490,72.58 L495,77.36 L500,83.57 L505,90.93 L510,99.13 L515,107.80 L520,116.57 L525,125.05 L530,132.87 L535,139.70 L540,145.22 L545,149.21 L550,151.48 L555,151.94 L560,150.57 L565,147.42 L570,142.64 L575,136.43 L580,129.07 L585,120.87 L590,112.20 L595,103.43 L600,94.95 L605,87.13 L610,80.30 L615,74.78 L620,70.79 L625,68.52 L630,68.06 L635,69.43;M35,68.36 L40,70.41 L45,74.19 L50,79.53 L55,86.21 L60,93.93 L65,102.35 L70,111.10 L75,119.80 L80,128.08 L85,135.57 L90,141.94 L95,146.91 L100,150.27 L105,151.87 L110,151.64 L115,149.59 L120,145.81 L125,140.47 L130,133.79 L135,126.07 L140,117.65 L145,108.90 L150,100.20 L155,91.92 L160,84.43 L165,78.06 L170,73.09 L175,69.73 L180,68.13 L185,68.36 L190,70.41 L195,74.19 L200,79.53 L205,86.21 L210,93.93 L215,102.35 L220,111.10 L225,119.80 L230,128.08 L235,135.57 L240,141.94 L245,146.91 L250,150.27 L255,151.87 L260,151.64 L265,149.59 L270,145.81 L275,140.47 L280,133.79 L285,126.07 L290,117.65 L295,108.90 L300,100.20 L305,91.92 L310,84.43 L315,78.06 L320,73.09 L325,69.73 L330,68.13 L335,68.36 L340,70.41 L345,74.19 L350,79.53 L355,86.21 L360,93.93 L365,102.35 L370,111.10 L375,119.80 L380,128.08 L385,135.57 L390,141.94 L395,146.91 L400,150.27 L405,151.87 L410,151.64 L415,149.59 L420,145.81 L425,140.47 L430,133.79 L435,126.07 L440,117.65 L445,108.90 L450,100.20 L455,91.92 L460,84.43 L465,78.06 L470,73.09 L475,69.73 L480,68.13 L485,68.36 L490,70.41 L495,74.19 L500,79.53 L505,86.21 L510,93.93 L515,102.35 L520,111.10 L525,119.80 L530,128.08 L535,135.57 L540,141.94 L545,146.91 L550,150.27 L555,151.87 L560,151.64 L565,149.59 L570,145.81 L575,140.47 L580,133.79 L585,126.07 L590,117.65 L595,108.90 L600,100.20 L605,91.92 L610,84.43 L615,78.06 L620,73.09 L625,69.73 L630,68.13 L635,68.36;M35,68.00 L40,68.92 L45,71.63 L50,76.02 L55,81.90 L60,89.00 L65,97.02 L70,105.61 L75,114.39 L80,122.98 L85,131.00 L90,138.10 L95,143.98 L100,148.37 L105,151.08 L110,152.00 L115,151.08 L120,148.37 L125,143.98 L130,138.10 L135,131.00 L140,122.98 L145,114.39 L150,105.61 L155,97.02 L160,89.00 L165,81.90 L170,76.02 L175,71.63 L180,68.92 L185,68.00 L190,68.92 L195,71.63 L200,76.02 L205,81.90 L210,89.00 L215,97.02 L220,105.61 L225,114.39 L230,122.98 L235,131.00 L240,138.10 L245,143.98 L250,148.37 L255,151.08 L260,152.00 L265,151.08 L270,148.37 L275,143.98 L280,138.10 L285,131.00 L290,122.98 L295,114.39 L300,105.61 L305,97.02 L310,89.00 L315,81.90 L320,76.02 L325,71.63 L330,68.92 L335,68.00 L340,68.92 L345,71.63 L350,76.02 L355,81.90 L360,89.00 L365,97.02 L370,105.61 L375,114.39 L380,122.98 L385,131.00 L390,138.10 L395,143.98 L400,148.37 L405,151.08 L410,152.00 L415,151.08 L420,148.37 L425,143.98 L430,138.10 L435,131.00 L440,122.98 L445,114.39 L450,105.61 L455,97.02 L460,89.00 L465,81.90 L470,76.02 L475,71.63 L480,68.92 L485,68.00 L490,68.92 L495,71.63 L500,76.02 L505,81.90 L510,89.00 L515,97.02 L520,105.61 L525,114.39 L530,122.98 L535,131.00 L540,138.10 L545,143.98 L550,148.37 L555,151.08 L560,152.00 L565,151.08 L570,148.37 L575,143.98 L580,138.10 L585,131.00 L590,122.98 L595,114.39 L600,105.61 L605,97.02 L610,89.00 L615,81.90 L620,76.02 L625,71.63 L630,68.92 L635,68.00;M35,68.36 L40,68.13 L45,69.73 L50,73.09 L55,78.06 L60,84.43 L65,91.92 L70,100.20 L75,108.90 L80,117.65 L85,126.07 L90,133.79 L95,140.47 L100,145.81 L105,149.59 L110,151.64 L115,151.87 L120,150.27 L125,146.91 L130,141.94 L135,135.57 L140,128.08 L145,119.80 L150,111.10 L155,102.35 L160,93.93 L165,86.21 L170,79.53 L175,74.19 L180,70.41 L185,68.36 L190,68.13 L195,69.73 L200,73.09 L205,78.06 L210,84.43 L215,91.92 L220,100.20 L225,108.90 L230,117.65 L235,126.07 L240,133.79 L245,140.47 L250,145.81 L255,149.59 L260,151.64 L265,151.87 L270,150.27 L275,146.91 L280,141.94 L285,135.57 L290,128.08 L295,119.80 L300,111.10 L305,102.35 L310,93.93 L315,86.21 L320,79.53 L325,74.19 L330,70.41 L335,68.36 L340,68.13 L345,69.73 L350,73.09 L355,78.06 L360,84.43 L365,91.92 L370,100.20 L375,108.90 L380,117.65 L385,126.07 L390,133.79 L395,140.47 L400,145.81 L405,149.59 L410,151.64 L415,151.87 L420,150.27 L425,146.91 L430,141.94 L435,135.57 L440,128.08 L445,119.80 L450,111.10 L455,102.35 L460,93.93 L465,86.21 L470,79.53 L475,74.19 L480,70.41 L485,68.36 L490,68.13 L495,69.73 L500,73.09 L505,78.06 L510,84.43 L515,91.92 L520,100.20 L525,108.90 L530,117.65 L535,126.07 L540,133.79 L545,140.47 L550,145.81 L555,149.59 L560,151.64 L565,151.87 L570,150.27 L575,146.91 L580,141.94 L585,135.57 L590,128.08 L595,119.80 L600,111.10 L605,102.35 L610,93.93 L615,86.21 L620,79.53 L625,74.19 L630,70.41 L635,68.36;M35,69.43 L40,68.06 L45,68.52 L50,70.79 L55,74.78 L60,80.30 L65,87.13 L70,94.95 L75,103.43 L80,112.20 L85,120.87 L90,129.07 L95,136.43 L100,142.64 L105,147.42 L110,150.57 L115,151.94 L120,151.48 L125,149.21 L130,145.22 L135,139.70 L140,132.87 L145,125.05 L150,116.57 L155,107.80 L160,99.13 L165,90.93 L170,83.57 L175,77.36 L180,72.58 L185,69.43 L190,68.06 L195,68.52 L200,70.79 L205,74.78 L210,80.30 L215,87.13 L220,94.95 L225,103.43 L230,112.20 L235,120.87 L240,129.07 L245,136.43 L250,142.64 L255,147.42 L260,150.57 L265,151.94 L270,151.48 L275,149.21 L280,145.22 L285,139.70 L290,132.87 L295,125.05 L300,116.57 L305,107.80 L310,99.13 L315,90.93 L320,83.57 L325,77.36 L330,72.58 L335,69.43 L340,68.06 L345,68.52 L350,70.79 L355,74.78 L360,80.30 L365,87.13 L370,94.95 L375,103.43 L380,112.20 L385,120.87 L390,129.07 L395,136.43 L400,142.64 L405,147.42 L410,150.57 L415,151.94 L420,151.48 L425,149.21 L430,145.22 L435,139.70 L440,132.87 L445,125.05 L450,116.57 L455,107.80 L460,99.13 L465,90.93 L470,83.57 L475,77.36 L480,72.58 L485,69.43 L490,68.06 L495,68.52 L500,70.79 L505,74.78 L510,80.30 L515,87.13 L520,94.95 L525,103.43 L530,112.20 L535,120.87 L540,129.07 L545,136.43 L550,142.64 L555,147.42 L560,150.57 L565,151.94 L570,151.48 L575,149.21 L580,145.22 L585,139.70 L590,132.87 L595,125.05 L600,116.57 L605,107.80 L610,99.13 L615,90.93 L620,83.57 L625,77.36 L630,72.58 L635,69.43;M35,71.20 L40,68.70 L45,68.01 L50,69.16 L55,72.09 L60,76.68 L65,82.72 L70,89.96 L75,98.07 L80,106.70 L85,115.48 L90,124.02 L95,131.94 L100,138.91 L105,144.61 L110,148.80 L115,151.30 L120,151.99 L125,150.84 L130,147.91 L135,143.32 L140,137.28 L145,130.04 L150,121.93 L155,113.30 L160,104.52 L165,95.98 L170,88.06 L175,81.09 L180,75.39 L185,71.20 L190,68.70 L195,68.01 L200,69.16 L205,72.09 L210,76.68 L215,82.72 L220,89.96 L225,98.07 L230,106.70 L235,115.48 L240,124.02 L245,131.94 L250,138.91 L255,144.61 L260,148.80 L265,151.30 L270,151.99 L275,150.84 L280,147.91 L285,143.32 L290,137.28 L295,130.04 L300,121.93 L305,113.30 L310,104.52 L315,95.98 L320,88.06 L325,81.09 L330,75.39 L335,71.20 L340,68.70 L345,68.01 L350,69.16 L355,72.09 L360,76.68 L365,82.72 L370,89.96 L375,98.07 L380,106.70 L385,115.48 L390,124.02 L395,131.94 L400,138.91 L405,144.61 L410,148.80 L415,151.30 L420,151.99 L425,150.84 L430,147.91 L435,143.32 L440,137.28 L445,130.04 L450,121.93 L455,113.30 L460,104.52 L465,95.98 L470,88.06 L475,81.09 L480,75.39 L485,71.20 L490,68.70 L495,68.01 L500,69.16 L505,72.09 L510,76.68 L515,82.72 L520,89.96 L525,98.07 L530,106.70 L535,115.48 L540,124.02 L545,131.94 L550,138.91 L555,144.61 L560,148.80 L565,151.30 L570,151.99 L575,150.84 L580,147.91 L585,143.32 L590,137.28 L595,130.04 L600,121.93 L605,113.30 L610,104.52 L615,95.98 L620,88.06 L625,81.09 L630,75.39 L635,71.20;M35,73.63 L40,70.06 L45,68.23 L50,68.23 L55,70.06 L60,73.63 L65,78.79 L70,85.31 L75,92.92 L80,101.27 L85,110.00 L90,118.73 L95,127.08 L100,134.69 L105,141.21 L110,146.37 L115,149.94 L120,151.77 L125,151.77 L130,149.94 L135,146.37 L140,141.21 L145,134.69 L150,127.08 L155,118.73 L160,110.00 L165,101.27 L170,92.92 L175,85.31 L180,78.79 L185,73.63 L190,70.06 L195,68.23 L200,68.23 L205,70.06 L210,73.63 L215,78.79 L220,85.31 L225,92.92 L230,101.27 L235,110.00 L240,118.73 L245,127.08 L250,134.69 L255,141.21 L260,146.37 L265,149.94 L270,151.77 L275,151.77 L280,149.94 L285,146.37 L290,141.21 L295,134.69 L300,127.08 L305,118.73 L310,110.00 L315,101.27 L320,92.92 L325,85.31 L330,78.79 L335,73.63 L340,70.06 L345,68.23 L350,68.23 L355,70.06 L360,73.63 L365,78.79 L370,85.31 L375,92.92 L380,101.27 L385,110.00 L390,118.73 L395,127.08 L400,134.69 L405,141.21 L410,146.37 L415,149.94 L420,151.77 L425,151.77 L430,149.94 L435,146.37 L440,141.21 L445,134.69 L450,127.08 L455,118.73 L460,110.00 L465,101.27 L470,92.92 L475,85.31 L480,78.79 L485,73.63 L490,70.06 L495,68.23 L500,68.23 L505,70.06 L510,73.63 L515,78.79 L520,85.31 L525,92.92 L530,101.27 L535,110.00 L540,118.73 L545,127.08 L550,134.69 L555,141.21 L560,146.37 L565,149.94 L570,151.77 L575,151.77 L580,149.94 L585,146.37 L590,141.21 L595,134.69 L600,127.08 L605,118.73 L610,110.00 L615,101.27 L620,92.92 L625,85.31 L630,78.79 L635,73.63;M35,76.68 L40,72.09 L45,69.16 L50,68.01 L55,68.70 L60,71.20 L65,75.39 L70,81.09 L75,88.06 L80,95.98 L85,104.52 L90,113.30 L95,121.93 L100,130.04 L105,137.28 L110,143.32 L115,147.91 L120,150.84 L125,151.99 L130,151.30 L135,148.80 L140,144.61 L145,138.91 L150,131.94 L155,124.02 L160,115.48 L165,106.70 L170,98.07 L175,89.96 L180,82.72 L185,76.68 L190,72.09 L195,69.16 L200,68.01 L205,68.70 L210,71.20 L215,75.39 L220,81.09 L225,88.06 L230,95.98 L235,104.52 L240,113.30 L245,121.93 L250,130.04 L255,137.28 L260,143.32 L265,147.91 L270,150.84 L275,151.99 L280,151.30 L285,148.80 L290,144.61 L295,138.91 L300,131.94 L305,124.02 L310,115.48 L315,106.70 L320,98.07 L325,89.96 L330,82.72 L335,76.68 L340,72.09 L345,69.16 L350,68.01 L355,68.70 L360,71.20 L365,75.39 L370,81.09 L375,88.06 L380,95.98 L385,104.52 L390,113.30 L395,121.93 L400,130.04 L405,137.28 L410,143.32 L415,147.91 L420,150.84 L425,151.99 L430,151.30 L435,148.80 L440,144.61 L445,138.91 L450,131.94 L455,124.02 L460,115.48 L465,106.70 L470,98.07 L475,89.96 L480,82.72 L485,76.68 L490,72.09 L495,69.16 L500,68.01 L505,68.70 L510,71.20 L515,75.39 L520,81.09 L525,88.06 L530,95.98 L535,104.52 L540,113.30 L545,121.93 L550,130.04 L555,137.28 L560,143.32 L565,147.91 L570,150.84 L575,151.99 L580,151.30 L585,148.80 L590,144.61 L595,138.91 L600,131.94 L605,124.02 L610,115.48 L615,106.70 L620,98.07 L625,89.96 L630,82.72 L635,76.68;M35,80.30 L40,74.78 L45,70.79 L50,68.52 L55,68.06 L60,69.43 L65,72.58 L70,77.36 L75,83.57 L80,90.93 L85,99.13 L90,107.80 L95,116.57 L100,125.05 L105,132.87 L110,139.70 L115,145.22 L120,149.21 L125,151.48 L130,151.94 L135,150.57 L140,147.42 L145,142.64 L150,136.43 L155,129.07 L160,120.87 L165,112.20 L170,103.43 L175,94.95 L180,87.13 L185,80.30 L190,74.78 L195,70.79 L200,68.52 L205,68.06 L210,69.43 L215,72.58 L220,77.36 L225,83.57 L230,90.93 L235,99.13 L240,107.80 L245,116.57 L250,125.05 L255,132.87 L260,139.70 L265,145.22 L270,149.21 L275,151.48 L280,151.94 L285,150.57 L290,147.42 L295,142.64 L300,136.43 L305,129.07 L310,120.87 L315,112.20 L320,103.43 L325,94.95 L330,87.13 L335,80.30 L340,74.78 L345,70.79 L350,68.52 L355,68.06 L360,69.43 L365,72.58 L370,77.36 L375,83.57 L380,90.93 L385,99.13 L390,107.80 L395,116.57 L400,125.05 L405,132.87 L410,139.70 L415,145.22 L420,149.21 L425,151.48 L430,151.94 L435,150.57 L440,147.42 L445,142.64 L450,136.43 L455,129.07 L460,120.87 L465,112.20 L470,103.43 L475,94.95 L480,87.13 L485,80.30 L490,74.78 L495,70.79 L500,68.52 L505,68.06 L510,69.43 L515,72.58 L520,77.36 L525,83.57 L530,90.93 L535,99.13 L540,107.80 L545,116.57 L550,125.05 L555,132.87 L560,139.70 L565,145.22 L570,149.21 L575,151.48 L580,151.94 L585,150.57 L590,147.42 L595,142.64 L600,136.43 L605,129.07 L610,120.87 L615,112.20 L620,103.43 L625,94.95 L630,87.13 L635,80.30;M35,84.43 L40,78.06 L45,73.09 L50,69.73 L55,68.13 L60,68.36 L65,70.41 L70,74.19 L75,79.53 L80,86.21 L85,93.93 L90,102.35 L95,111.10 L100,119.80 L105,128.08 L110,135.57 L115,141.94 L120,146.91 L125,150.27 L130,151.87 L135,151.64 L140,149.59 L145,145.81 L150,140.47 L155,133.79 L160,126.07 L165,117.65 L170,108.90 L175,100.20 L180,91.92 L185,84.43 L190,78.06 L195,73.09 L200,69.73 L205,68.13 L210,68.36 L215,70.41 L220,74.19 L225,79.53 L230,86.21 L235,93.93 L240,102.35 L245,111.10 L250,119.80 L255,128.08 L260,135.57 L265,141.94 L270,146.91 L275,150.27 L280,151.87 L285,151.64 L290,149.59 L295,145.81 L300,140.47 L305,133.79 L310,126.07 L315,117.65 L320,108.90 L325,100.20 L330,91.92 L335,84.43 L340,78.06 L345,73.09 L350,69.73 L355,68.13 L360,68.36 L365,70.41 L370,74.19 L375,79.53 L380,86.21 L385,93.93 L390,102.35 L395,111.10 L400,119.80 L405,128.08 L410,135.57 L415,141.94 L420,146.91 L425,150.27 L430,151.87 L435,151.64 L440,149.59 L445,145.81 L450,140.47 L455,133.79 L460,126.07 L465,117.65 L470,108.90 L475,100.20 L480,91.92 L485,84.43 L490,78.06 L495,73.09 L500,69.73 L505,68.13 L510,68.36 L515,70.41 L520,74.19 L525,79.53 L530,86.21 L535,93.93 L540,102.35 L545,111.10 L550,119.80 L555,128.08 L560,135.57 L565,141.94 L570,146.91 L575,150.27 L580,151.87 L585,151.64 L590,149.59 L595,145.81 L600,140.47 L605,133.79 L610,126.07 L615,117.65 L620,108.90 L625,100.20 L630,91.92 L635,84.43;M35,89.00 L40,81.90 L45,76.02 L50,71.63 L55,68.92 L60,68.00 L65,68.92 L70,71.63 L75,76.02 L80,81.90 L85,89.00 L90,97.02 L95,105.61 L100,114.39 L105,122.98 L110,131.00 L115,138.10 L120,143.98 L125,148.37 L130,151.08 L135,152.00 L140,151.08 L145,148.37 L150,143.98 L155,138.10 L160,131.00 L165,122.98 L170,114.39 L175,105.61 L180,97.02 L185,89.00 L190,81.90 L195,76.02 L200,71.63 L205,68.92 L210,68.00 L215,68.92 L220,71.63 L225,76.02 L230,81.90 L235,89.00 L240,97.02 L245,105.61 L250,114.39 L255,122.98 L260,131.00 L265,138.10 L270,143.98 L275,148.37 L280,151.08 L285,152.00 L290,151.08 L295,148.37 L300,143.98 L305,138.10 L310,131.00 L315,122.98 L320,114.39 L325,105.61 L330,97.02 L335,89.00 L340,81.90 L345,76.02 L350,71.63 L355,68.92 L360,68.00 L365,68.92 L370,71.63 L375,76.02 L380,81.90 L385,89.00 L390,97.02 L395,105.61 L400,114.39 L405,122.98 L410,131.00 L415,138.10 L420,143.98 L425,148.37 L430,151.08 L435,152.00 L440,151.08 L445,148.37 L450,143.98 L455,138.10 L460,131.00 L465,122.98 L470,114.39 L475,105.61 L480,97.02 L485,89.00 L490,81.90 L495,76.02 L500,71.63 L505,68.92 L510,68.00 L515,68.92 L520,71.63 L525,76.02 L530,81.90 L535,89.00 L540,97.02 L545,105.61 L550,114.39 L555,122.98 L560,131.00 L565,138.10 L570,143.98 L575,148.37 L580,151.08 L585,152.00 L590,151.08 L595,148.37 L600,143.98 L605,138.10 L610,131.00 L615,122.98 L620,114.39 L625,105.61 L630,97.02 L635,89.00;M35,93.93 L40,86.21 L45,79.53 L50,74.19 L55,70.41 L60,68.36 L65,68.13 L70,69.73 L75,73.09 L80,78.06 L85,84.43 L90,91.92 L95,100.20 L100,108.90 L105,117.65 L110,126.07 L115,133.79 L120,140.47 L125,145.81 L130,149.59 L135,151.64 L140,151.87 L145,150.27 L150,146.91 L155,141.94 L160,135.57 L165,128.08 L170,119.80 L175,111.10 L180,102.35 L185,93.93 L190,86.21 L195,79.53 L200,74.19 L205,70.41 L210,68.36 L215,68.13 L220,69.73 L225,73.09 L230,78.06 L235,84.43 L240,91.92 L245,100.20 L250,108.90 L255,117.65 L260,126.07 L265,133.79 L270,140.47 L275,145.81 L280,149.59 L285,151.64 L290,151.87 L295,150.27 L300,146.91 L305,141.94 L310,135.57 L315,128.08 L320,119.80 L325,111.10 L330,102.35 L335,93.93 L340,86.21 L345,79.53 L350,74.19 L355,70.41 L360,68.36 L365,68.13 L370,69.73 L375,73.09 L380,78.06 L385,84.43 L390,91.92 L395,100.20 L400,108.90 L405,117.65 L410,126.07 L415,133.79 L420,140.47 L425,145.81 L430,149.59 L435,151.64 L440,151.87 L445,150.27 L450,146.91 L455,141.94 L460,135.57 L465,128.08 L470,119.80 L475,111.10 L480,102.35 L485,93.93 L490,86.21 L495,79.53 L500,74.19 L505,70.41 L510,68.36 L515,68.13 L520,69.73 L525,73.09 L530,78.06 L535,84.43 L540,91.92 L545,100.20 L550,108.90 L555,117.65 L560,126.07 L565,133.79 L570,140.47 L575,145.81 L580,149.59 L585,151.64 L590,151.87 L595,150.27 L600,146.91 L605,141.94 L610,135.57 L615,128.08 L620,119.80 L625,111.10 L630,102.35 L635,93.93;M35,99.13 L40,90.93 L45,83.57 L50,77.36 L55,72.58 L60,69.43 L65,68.06 L70,68.52 L75,70.79 L80,74.78 L85,80.30 L90,87.13 L95,94.95 L100,103.43 L105,112.20 L110,120.87 L115,129.07 L120,136.43 L125,142.64 L130,147.42 L135,150.57 L140,151.94 L145,151.48 L150,149.21 L155,145.22 L160,139.70 L165,132.87 L170,125.05 L175,116.57 L180,107.80 L185,99.13 L190,90.93 L195,83.57 L200,77.36 L205,72.58 L210,69.43 L215,68.06 L220,68.52 L225,70.79 L230,74.78 L235,80.30 L240,87.13 L245,94.95 L250,103.43 L255,112.20 L260,120.87 L265,129.07 L270,136.43 L275,142.64 L280,147.42 L285,150.57 L290,151.94 L295,151.48 L300,149.21 L305,145.22 L310,139.70 L315,132.87 L320,125.05 L325,116.57 L330,107.80 L335,99.13 L340,90.93 L345,83.57 L350,77.36 L355,72.58 L360,69.43 L365,68.06 L370,68.52 L375,70.79 L380,74.78 L385,80.30 L390,87.13 L395,94.95 L400,103.43 L405,112.20 L410,120.87 L415,129.07 L420,136.43 L425,142.64 L430,147.42 L435,150.57 L440,151.94 L445,151.48 L450,149.21 L455,145.22 L460,139.70 L465,132.87 L470,125.05 L475,116.57 L480,107.80 L485,99.13 L490,90.93 L495,83.57 L500,77.36 L505,72.58 L510,69.43 L515,68.06 L520,68.52 L525,70.79 L530,74.78 L535,80.30 L540,87.13 L545,94.95 L550,103.43 L555,112.20 L560,120.87 L565,129.07 L570,136.43 L575,142.64 L580,147.42 L585,150.57 L590,151.94 L595,151.48 L600,149.21 L605,145.22 L610,139.70 L615,132.87 L620,125.05 L625,116.57 L630,107.80 L635,99.13;M35,104.52 L40,95.98 L45,88.06 L50,81.09 L55,75.39 L60,71.20 L65,68.70 L70,68.01 L75,69.16 L80,72.09 L85,76.68 L90,82.72 L95,89.96 L100,98.07 L105,106.70 L110,115.48 L115,124.02 L120,131.94 L125,138.91 L130,144.61 L135,148.80 L140,151.30 L145,151.99 L150,150.84 L155,147.91 L160,143.32 L165,137.28 L170,130.04 L175,121.93 L180,113.30 L185,104.52 L190,95.98 L195,88.06 L200,81.09 L205,75.39 L210,71.20 L215,68.70 L220,68.01 L225,69.16 L230,72.09 L235,76.68 L240,82.72 L245,89.96 L250,98.07 L255,106.70 L260,115.48 L265,124.02 L270,131.94 L275,138.91 L280,144.61 L285,148.80 L290,151.30 L295,151.99 L300,150.84 L305,147.91 L310,143.32 L315,137.28 L320,130.04 L325,121.93 L330,113.30 L335,104.52 L340,95.98 L345,88.06 L350,81.09 L355,75.39 L360,71.20 L365,68.70 L370,68.01 L375,69.16 L380,72.09 L385,76.68 L390,82.72 L395,89.96 L400,98.07 L405,106.70 L410,115.48 L415,124.02 L420,131.94 L425,138.91 L430,144.61 L435,148.80 L440,151.30 L445,151.99 L450,150.84 L455,147.91 L460,143.32 L465,137.28 L470,130.04 L475,121.93 L480,113.30 L485,104.52 L490,95.98 L495,88.06 L500,81.09 L505,75.39 L510,71.20 L515,68.70 L520,68.01 L525,69.16 L530,72.09 L535,76.68 L540,82.72 L545,89.96 L550,98.07 L555,106.70 L560,115.48 L565,124.02 L570,131.94 L575,138.91 L580,144.61 L585,148.80 L590,151.30 L595,151.99 L600,150.84 L605,147.91 L610,143.32 L615,137.28 L620,130.04 L625,121.93 L630,113.30 L635,104.52;M35,110.00 L40,101.27 L45,92.92 L50,85.31 L55,78.79 L60,73.63 L65,70.06 L70,68.23 L75,68.23 L80,70.06 L85,73.63 L90,78.79 L95,85.31 L100,92.92 L105,101.27 L110,110.00 L115,118.73 L120,127.08 L125,134.69 L130,141.21 L135,146.37 L140,149.94 L145,151.77 L150,151.77 L155,149.94 L160,146.37 L165,141.21 L170,134.69 L175,127.08 L180,118.73 L185,110.00 L190,101.27 L195,92.92 L200,85.31 L205,78.79 L210,73.63 L215,70.06 L220,68.23 L225,68.23 L230,70.06 L235,73.63 L240,78.79 L245,85.31 L250,92.92 L255,101.27 L260,110.00 L265,118.73 L270,127.08 L275,134.69 L280,141.21 L285,146.37 L290,149.94 L295,151.77 L300,151.77 L305,149.94 L310,146.37 L315,141.21 L320,134.69 L325,127.08 L330,118.73 L335,110.00 L340,101.27 L345,92.92 L350,85.31 L355,78.79 L360,73.63 L365,70.06 L370,68.23 L375,68.23 L380,70.06 L385,73.63 L390,78.79 L395,85.31 L400,92.92 L405,101.27 L410,110.00 L415,118.73 L420,127.08 L425,134.69 L430,141.21 L435,146.37 L440,149.94 L445,151.77 L450,151.77 L455,149.94 L460,146.37 L465,141.21 L470,134.69 L475,127.08 L480,118.73 L485,110.00 L490,101.27 L495,92.92 L500,85.31 L505,78.79 L510,73.63 L515,70.06 L520,68.23 L525,68.23 L530,70.06 L535,73.63 L540,78.79 L545,85.31 L550,92.92 L555,101.27 L560,110.00 L565,118.73 L570,127.08 L575,134.69 L580,141.21 L585,146.37 L590,149.94 L595,151.77 L600,151.77 L605,149.94 L610,146.37 L615,141.21 L620,134.69 L625,127.08 L630,118.73 L635,110.00\" dur=\"2.4s\" repeatCount=\"indefinite\"/></path><path d=\"M35,110.00 L40,101.27 L45,92.92 L50,85.31 L55,78.79 L60,73.63 L65,70.06 L70,68.23 L75,68.23 L80,70.06 L85,73.63 L90,78.79 L95,85.31 L100,92.92 L105,101.27 L110,110.00 L115,118.73 L120,127.08 L125,134.69 L130,141.21 L135,146.37 L140,149.94 L145,151.77 L150,151.77 L155,149.94 L160,146.37 L165,141.21 L170,134.69 L175,127.08 L180,118.73 L185,110.00 L190,101.27 L195,92.92 L200,85.31 L205,78.79 L210,73.63 L215,70.06 L220,68.23 L225,68.23 L230,70.06 L235,73.63 L240,78.79 L245,85.31 L250,92.92 L255,101.27 L260,110.00 L265,118.73 L270,127.08 L275,134.69 L280,141.21 L285,146.37 L290,149.94 L295,151.77 L300,151.77 L305,149.94 L310,146.37 L315,141.21 L320,134.69 L325,127.08 L330,118.73 L335,110.00 L340,101.27 L345,92.92 L350,85.31 L355,78.79 L360,73.63 L365,70.06 L370,68.23 L375,68.23 L380,70.06 L385,73.63 L390,78.79 L395,85.31 L400,92.92 L405,101.27 L410,110.00 L415,118.73 L420,127.08 L425,134.69 L430,141.21 L435,146.37 L440,149.94 L445,151.77 L450,151.77 L455,149.94 L460,146.37 L465,141.21 L470,134.69 L475,127.08 L480,118.73 L485,110.00 L490,101.27 L495,92.92 L500,85.31 L505,78.79 L510,73.63 L515,70.06 L520,68.23 L525,68.23 L530,70.06 L535,73.63 L540,78.79 L545,85.31 L550,92.92 L555,101.27 L560,110.00 L565,118.73 L570,127.08 L575,134.69 L580,141.21 L585,146.37 L590,149.94 L595,151.77 L600,151.77 L605,149.94 L610,146.37 L615,141.21 L620,134.69 L625,127.08 L630,118.73 L635,110.00\" stroke=\"#48b8b4\" stroke-width=\"6\" stroke-linecap=\"round\" fill=\"none\"><animate attributeName=\"d\" values=\"M35,110.00 L40,101.27 L45,92.92 L50,85.31 L55,78.79 L60,73.63 L65,70.06 L70,68.23 L75,68.23 L80,70.06 L85,73.63 L90,78.79 L95,85.31 L100,92.92 L105,101.27 L110,110.00 L115,118.73 L120,127.08 L125,134.69 L130,141.21 L135,146.37 L140,149.94 L145,151.77 L150,151.77 L155,149.94 L160,146.37 L165,141.21 L170,134.69 L175,127.08 L180,118.73 L185,110.00 L190,101.27 L195,92.92 L200,85.31 L205,78.79 L210,73.63 L215,70.06 L220,68.23 L225,68.23 L230,70.06 L235,73.63 L240,78.79 L245,85.31 L250,92.92 L255,101.27 L260,110.00 L265,118.73 L270,127.08 L275,134.69 L280,141.21 L285,146.37 L290,149.94 L295,151.77 L300,151.77 L305,149.94 L310,146.37 L315,141.21 L320,134.69 L325,127.08 L330,118.73 L335,110.00 L340,101.27 L345,92.92 L350,85.31 L355,78.79 L360,73.63 L365,70.06 L370,68.23 L375,68.23 L380,70.06 L385,73.63 L390,78.79 L395,85.31 L400,92.92 L405,101.27 L410,110.00 L415,118.73 L420,127.08 L425,134.69 L430,141.21 L435,146.37 L440,149.94 L445,151.77 L450,151.77 L455,149.94 L460,146.37 L465,141.21 L470,134.69 L475,127.08 L480,118.73 L485,110.00 L490,101.27 L495,92.92 L500,85.31 L505,78.79 L510,73.63 L515,70.06 L520,68.23 L525,68.23 L530,70.06 L535,73.63 L540,78.79 L545,85.31 L550,92.92 L555,101.27 L560,110.00 L565,118.73 L570,127.08 L575,134.69 L580,141.21 L585,146.37 L590,149.94 L595,151.77 L600,151.77 L605,149.94 L610,146.37 L615,141.21 L620,134.69 L625,127.08 L630,118.73 L635,110.00;M35,115.48 L40,106.70 L45,98.07 L50,89.96 L55,82.72 L60,76.68 L65,72.09 L70,69.16 L75,68.01 L80,68.70 L85,71.20 L90,75.39 L95,81.09 L100,88.06 L105,95.98 L110,104.52 L115,113.30 L120,121.93 L125,130.04 L130,137.28 L135,143.32 L140,147.91 L145,150.84 L150,151.99 L155,151.30 L160,148.80 L165,144.61 L170,138.91 L175,131.94 L180,124.02 L185,115.48 L190,106.70 L195,98.07 L200,89.96 L205,82.72 L210,76.68 L215,72.09 L220,69.16 L225,68.01 L230,68.70 L235,71.20 L240,75.39 L245,81.09 L250,88.06 L255,95.98 L260,104.52 L265,113.30 L270,121.93 L275,130.04 L280,137.28 L285,143.32 L290,147.91 L295,150.84 L300,151.99 L305,151.30 L310,148.80 L315,144.61 L320,138.91 L325,131.94 L330,124.02 L335,115.48 L340,106.70 L345,98.07 L350,89.96 L355,82.72 L360,76.68 L365,72.09 L370,69.16 L375,68.01 L380,68.70 L385,71.20 L390,75.39 L395,81.09 L400,88.06 L405,95.98 L410,104.52 L415,113.30 L420,121.93 L425,130.04 L430,137.28 L435,143.32 L440,147.91 L445,150.84 L450,151.99 L455,151.30 L460,148.80 L465,144.61 L470,138.91 L475,131.94 L480,124.02 L485,115.48 L490,106.70 L495,98.07 L500,89.96 L505,82.72 L510,76.68 L515,72.09 L520,69.16 L525,68.01 L530,68.70 L535,71.20 L540,75.39 L545,81.09 L550,88.06 L555,95.98 L560,104.52 L565,113.30 L570,121.93 L575,130.04 L580,137.28 L585,143.32 L590,147.91 L595,150.84 L600,151.99 L605,151.30 L610,148.80 L615,144.61 L620,138.91 L625,131.94 L630,124.02 L635,115.48;M35,120.87 L40,112.20 L45,103.43 L50,94.95 L55,87.13 L60,80.30 L65,74.78 L70,70.79 L75,68.52 L80,68.06 L85,69.43 L90,72.58 L95,77.36 L100,83.57 L105,90.93 L110,99.13 L115,107.80 L120,116.57 L125,125.05 L130,132.87 L135,139.70 L140,145.22 L145,149.21 L150,151.48 L155,151.94 L160,150.57 L165,147.42 L170,142.64 L175,136.43 L180,129.07 L185,120.87 L190,112.20 L195,103.43 L200,94.95 L205,87.13 L210,80.30 L215,74.78 L220,70.79 L225,68.52 L230,68.06 L235,69.43 L240,72.58 L245,77.36 L250,83.57 L255,90.93 L260,99.13 L265,107.80 L270,116.57 L275,125.05 L280,132.87 L285,139.70 L290,145.22 L295,149.21 L300,151.48 L305,151.94 L310,150.57 L315,147.42 L320,142.64 L325,136.43 L330,129.07 L335,120.87 L340,112.20 L345,103.43 L350,94.95 L355,87.13 L360,80.30 L365,74.78 L370,70.79 L375,68.52 L380,68.06 L385,69.43 L390,72.58 L395,77.36 L400,83.57 L405,90.93 L410,99.13 L415,107.80 L420,116.57 L425,125.05 L430,132.87 L435,139.70 L440,145.22 L445,149.21 L450,151.48 L455,151.94 L460,150.57 L465,147.42 L470,142.64 L475,136.43 L480,129.07 L485,120.87 L490,112.20 L495,103.43 L500,94.95 L505,87.13 L510,80.30 L515,74.78 L520,70.79 L525,68.52 L530,68.06 L535,69.43 L540,72.58 L545,77.36 L550,83.57 L555,90.93 L560,99.13 L565,107.80 L570,116.57 L575,125.05 L580,132.87 L585,139.70 L590,145.22 L595,149.21 L600,151.48 L605,151.94 L610,150.57 L615,147.42 L620,142.64 L625,136.43 L630,129.07 L635,120.87;M35,126.07 L40,117.65 L45,108.90 L50,100.20 L55,91.92 L60,84.43 L65,78.06 L70,73.09 L75,69.73 L80,68.13 L85,68.36 L90,70.41 L95,74.19 L100,79.53 L105,86.21 L110,93.93 L115,102.35 L120,111.10 L125,119.80 L130,128.08 L135,135.57 L140,141.94 L145,146.91 L150,150.27 L155,151.87 L160,151.64 L165,149.59 L170,145.81 L175,140.47 L180,133.79 L185,126.07 L190,117.65 L195,108.90 L200,100.20 L205,91.92 L210,84.43 L215,78.06 L220,73.09 L225,69.73 L230,68.13 L235,68.36 L240,70.41 L245,74.19 L250,79.53 L255,86.21 L260,93.93 L265,102.35 L270,111.10 L275,119.80 L280,128.08 L285,135.57 L290,141.94 L295,146.91 L300,150.27 L305,151.87 L310,151.64 L315,149.59 L320,145.81 L325,140.47 L330,133.79 L335,126.07 L340,117.65 L345,108.90 L350,100.20 L355,91.92 L360,84.43 L365,78.06 L370,73.09 L375,69.73 L380,68.13 L385,68.36 L390,70.41 L395,74.19 L400,79.53 L405,86.21 L410,93.93 L415,102.35 L420,111.10 L425,119.80 L430,128.08 L435,135.57 L440,141.94 L445,146.91 L450,150.27 L455,151.87 L460,151.64 L465,149.59 L470,145.81 L475,140.47 L480,133.79 L485,126.07 L490,117.65 L495,108.90 L500,100.20 L505,91.92 L510,84.43 L515,78.06 L520,73.09 L525,69.73 L530,68.13 L535,68.36 L540,70.41 L545,74.19 L550,79.53 L555,86.21 L560,93.93 L565,102.35 L570,111.10 L575,119.80 L580,128.08 L585,135.57 L590,141.94 L595,146.91 L600,150.27 L605,151.87 L610,151.64 L615,149.59 L620,145.81 L625,140.47 L630,133.79 L635,126.07;M35,131.00 L40,122.98 L45,114.39 L50,105.61 L55,97.02 L60,89.00 L65,81.90 L70,76.02 L75,71.63 L80,68.92 L85,68.00 L90,68.92 L95,71.63 L100,76.02 L105,81.90 L110,89.00 L115,97.02 L120,105.61 L125,114.39 L130,122.98 L135,131.00 L140,138.10 L145,143.98 L150,148.37 L155,151.08 L160,152.00 L165,151.08 L170,148.37 L175,143.98 L180,138.10 L185,131.00 L190,122.98 L195,114.39 L200,105.61 L205,97.02 L210,89.00 L215,81.90 L220,76.02 L225,71.63 L230,68.92 L235,68.00 L240,68.92 L245,71.63 L250,76.02 L255,81.90 L260,89.00 L265,97.02 L270,105.61 L275,114.39 L280,122.98 L285,131.00 L290,138.10 L295,143.98 L300,148.37 L305,151.08 L310,152.00 L315,151.08 L320,148.37 L325,143.98 L330,138.10 L335,131.00 L340,122.98 L345,114.39 L350,105.61 L355,97.02 L360,89.00 L365,81.90 L370,76.02 L375,71.63 L380,68.92 L385,68.00 L390,68.92 L395,71.63 L400,76.02 L405,81.90 L410,89.00 L415,97.02 L420,105.61 L425,114.39 L430,122.98 L435,131.00 L440,138.10 L445,143.98 L450,148.37 L455,151.08 L460,152.00 L465,151.08 L470,148.37 L475,143.98 L480,138.10 L485,131.00 L490,122.98 L495,114.39 L500,105.61 L505,97.02 L510,89.00 L515,81.90 L520,76.02 L525,71.63 L530,68.92 L535,68.00 L540,68.92 L545,71.63 L550,76.02 L555,81.90 L560,89.00 L565,97.02 L570,105.61 L575,114.39 L580,122.98 L585,131.00 L590,138.10 L595,143.98 L600,148.37 L605,151.08 L610,152.00 L615,151.08 L620,148.37 L625,143.98 L630,138.10 L635,131.00;M35,135.57 L40,128.08 L45,119.80 L50,111.10 L55,102.35 L60,93.93 L65,86.21 L70,79.53 L75,74.19 L80,70.41 L85,68.36 L90,68.13 L95,69.73 L100,73.09 L105,78.06 L110,84.43 L115,91.92 L120,100.20 L125,108.90 L130,117.65 L135,126.07 L140,133.79 L145,140.47 L150,145.81 L155,149.59 L160,151.64 L165,151.87 L170,150.27 L175,146.91 L180,141.94 L185,135.57 L190,128.08 L195,119.80 L200,111.10 L205,102.35 L210,93.93 L215,86.21 L220,79.53 L225,74.19 L230,70.41 L235,68.36 L240,68.13 L245,69.73 L250,73.09 L255,78.06 L260,84.43 L265,91.92 L270,100.20 L275,108.90 L280,117.65 L285,126.07 L290,133.79 L295,140.47 L300,145.81 L305,149.59 L310,151.64 L315,151.87 L320,150.27 L325,146.91 L330,141.94 L335,135.57 L340,128.08 L345,119.80 L350,111.10 L355,102.35 L360,93.93 L365,86.21 L370,79.53 L375,74.19 L380,70.41 L385,68.36 L390,68.13 L395,69.73 L400,73.09 L405,78.06 L410,84.43 L415,91.92 L420,100.20 L425,108.90 L430,117.65 L435,126.07 L440,133.79 L445,140.47 L450,145.81 L455,149.59 L460,151.64 L465,151.87 L470,150.27 L475,146.91 L480,141.94 L485,135.57 L490,128.08 L495,119.80 L500,111.10 L505,102.35 L510,93.93 L515,86.21 L520,79.53 L525,74.19 L530,70.41 L535,68.36 L540,68.13 L545,69.73 L550,73.09 L555,78.06 L560,84.43 L565,91.92 L570,100.20 L575,108.90 L580,117.65 L585,126.07 L590,133.79 L595,140.47 L600,145.81 L605,149.59 L610,151.64 L615,151.87 L620,150.27 L625,146.91 L630,141.94 L635,135.57;M35,139.70 L40,132.87 L45,125.05 L50,116.57 L55,107.80 L60,99.13 L65,90.93 L70,83.57 L75,77.36 L80,72.58 L85,69.43 L90,68.06 L95,68.52 L100,70.79 L105,74.78 L110,80.30 L115,87.13 L120,94.95 L125,103.43 L130,112.20 L135,120.87 L140,129.07 L145,136.43 L150,142.64 L155,147.42 L160,150.57 L165,151.94 L170,151.48 L175,149.21 L180,145.22 L185,139.70 L190,132.87 L195,125.05 L200,116.57 L205,107.80 L210,99.13 L215,90.93 L220,83.57 L225,77.36 L230,72.58 L235,69.43 L240,68.06 L245,68.52 L250,70.79 L255,74.78 L260,80.30 L265,87.13 L270,94.95 L275,103.43 L280,112.20 L285,120.87 L290,129.07 L295,136.43 L300,142.64 L305,147.42 L310,150.57 L315,151.94 L320,151.48 L325,149.21 L330,145.22 L335,139.70 L340,132.87 L345,125.05 L350,116.57 L355,107.80 L360,99.13 L365,90.93 L370,83.57 L375,77.36 L380,72.58 L385,69.43 L390,68.06 L395,68.52 L400,70.79 L405,74.78 L410,80.30 L415,87.13 L420,94.95 L425,103.43 L430,112.20 L435,120.87 L440,129.07 L445,136.43 L450,142.64 L455,147.42 L460,150.57 L465,151.94 L470,151.48 L475,149.21 L480,145.22 L485,139.70 L490,132.87 L495,125.05 L500,116.57 L505,107.80 L510,99.13 L515,90.93 L520,83.57 L525,77.36 L530,72.58 L535,69.43 L540,68.06 L545,68.52 L550,70.79 L555,74.78 L560,80.30 L565,87.13 L570,94.95 L575,103.43 L580,112.20 L585,120.87 L590,129.07 L595,136.43 L600,142.64 L605,147.42 L610,150.57 L615,151.94 L620,151.48 L625,149.21 L630,145.22 L635,139.70;M35,143.32 L40,137.28 L45,130.04 L50,121.93 L55,113.30 L60,104.52 L65,95.98 L70,88.06 L75,81.09 L80,75.39 L85,71.20 L90,68.70 L95,68.01 L100,69.16 L105,72.09 L110,76.68 L115,82.72 L120,89.96 L125,98.07 L130,106.70 L135,115.48 L140,124.02 L145,131.94 L150,138.91 L155,144.61 L160,148.80 L165,151.30 L170,151.99 L175,150.84 L180,147.91 L185,143.32 L190,137.28 L195,130.04 L200,121.93 L205,113.30 L210,104.52 L215,95.98 L220,88.06 L225,81.09 L230,75.39 L235,71.20 L240,68.70 L245,68.01 L250,69.16 L255,72.09 L260,76.68 L265,82.72 L270,89.96 L275,98.07 L280,106.70 L285,115.48 L290,124.02 L295,131.94 L300,138.91 L305,144.61 L310,148.80 L315,151.30 L320,151.99 L325,150.84 L330,147.91 L335,143.32 L340,137.28 L345,130.04 L350,121.93 L355,113.30 L360,104.52 L365,95.98 L370,88.06 L375,81.09 L380,75.39 L385,71.20 L390,68.70 L395,68.01 L400,69.16 L405,72.09 L410,76.68 L415,82.72 L420,89.96 L425,98.07 L430,106.70 L435,115.48 L440,124.02 L445,131.94 L450,138.91 L455,144.61 L460,148.80 L465,151.30 L470,151.99 L475,150.84 L480,147.91 L485,143.32 L490,137.28 L495,130.04 L500,121.93 L505,113.30 L510,104.52 L515,95.98 L520,88.06 L525,81.09 L530,75.39 L535,71.20 L540,68.70 L545,68.01 L550,69.16 L555,72.09 L560,76.68 L565,82.72 L570,89.96 L575,98.07 L580,106.70 L585,115.48 L590,124.02 L595,131.94 L600,138.91 L605,144.61 L610,148.80 L615,151.30 L620,151.99 L625,150.84 L630,147.91 L635,143.32;M35,146.37 L40,141.21 L45,134.69 L50,127.08 L55,118.73 L60,110.00 L65,101.27 L70,92.92 L75,85.31 L80,78.79 L85,73.63 L90,70.06 L95,68.23 L100,68.23 L105,70.06 L110,73.63 L115,78.79 L120,85.31 L125,92.92 L130,101.27 L135,110.00 L140,118.73 L145,127.08 L150,134.69 L155,141.21 L160,146.37 L165,149.94 L170,151.77 L175,151.77 L180,149.94 L185,146.37 L190,141.21 L195,134.69 L200,127.08 L205,118.73 L210,110.00 L215,101.27 L220,92.92 L225,85.31 L230,78.79 L235,73.63 L240,70.06 L245,68.23 L250,68.23 L255,70.06 L260,73.63 L265,78.79 L270,85.31 L275,92.92 L280,101.27 L285,110.00 L290,118.73 L295,127.08 L300,134.69 L305,141.21 L310,146.37 L315,149.94 L320,151.77 L325,151.77 L330,149.94 L335,146.37 L340,141.21 L345,134.69 L350,127.08 L355,118.73 L360,110.00 L365,101.27 L370,92.92 L375,85.31 L380,78.79 L385,73.63 L390,70.06 L395,68.23 L400,68.23 L405,70.06 L410,73.63 L415,78.79 L420,85.31 L425,92.92 L430,101.27 L435,110.00 L440,118.73 L445,127.08 L450,134.69 L455,141.21 L460,146.37 L465,149.94 L470,151.77 L475,151.77 L480,149.94 L485,146.37 L490,141.21 L495,134.69 L500,127.08 L505,118.73 L510,110.00 L515,101.27 L520,92.92 L525,85.31 L530,78.79 L535,73.63 L540,70.06 L545,68.23 L550,68.23 L555,70.06 L560,73.63 L565,78.79 L570,85.31 L575,92.92 L580,101.27 L585,110.00 L590,118.73 L595,127.08 L600,134.69 L605,141.21 L610,146.37 L615,149.94 L620,151.77 L625,151.77 L630,149.94 L635,146.37;M35,148.80 L40,144.61 L45,138.91 L50,131.94 L55,124.02 L60,115.48 L65,106.70 L70,98.07 L75,89.96 L80,82.72 L85,76.68 L90,72.09 L95,69.16 L100,68.01 L105,68.70 L110,71.20 L115,75.39 L120,81.09 L125,88.06 L130,95.98 L135,104.52 L140,113.30 L145,121.93 L150,130.04 L155,137.28 L160,143.32 L165,147.91 L170,150.84 L175,151.99 L180,151.30 L185,148.80 L190,144.61 L195,138.91 L200,131.94 L205,124.02 L210,115.48 L215,106.70 L220,98.07 L225,89.96 L230,82.72 L235,76.68 L240,72.09 L245,69.16 L250,68.01 L255,68.70 L260,71.20 L265,75.39 L270,81.09 L275,88.06 L280,95.98 L285,104.52 L290,113.30 L295,121.93 L300,130.04 L305,137.28 L310,143.32 L315,147.91 L320,150.84 L325,151.99 L330,151.30 L335,148.80 L340,144.61 L345,138.91 L350,131.94 L355,124.02 L360,115.48 L365,106.70 L370,98.07 L375,89.96 L380,82.72 L385,76.68 L390,72.09 L395,69.16 L400,68.01 L405,68.70 L410,71.20 L415,75.39 L420,81.09 L425,88.06 L430,95.98 L435,104.52 L440,113.30 L445,121.93 L450,130.04 L455,137.28 L460,143.32 L465,147.91 L470,150.84 L475,151.99 L480,151.30 L485,148.80 L490,144.61 L495,138.91 L500,131.94 L505,124.02 L510,115.48 L515,106.70 L520,98.07 L525,89.96 L530,82.72 L535,76.68 L540,72.09 L545,69.16 L550,68.01 L555,68.70 L560,71.20 L565,75.39 L570,81.09 L575,88.06 L580,95.98 L585,104.52 L590,113.30 L595,121.93 L600,130.04 L605,137.28 L610,143.32 L615,147.91 L620,150.84 L625,151.99 L630,151.30 L635,148.80;M35,150.57 L40,147.42 L45,142.64 L50,136.43 L55,129.07 L60,120.87 L65,112.20 L70,103.43 L75,94.95 L80,87.13 L85,80.30 L90,74.78 L95,70.79 L100,68.52 L105,68.06 L110,69.43 L115,72.58 L120,77.36 L125,83.57 L130,90.93 L135,99.13 L140,107.80 L145,116.57 L150,125.05 L155,132.87 L160,139.70 L165,145.22 L170,149.21 L175,151.48 L180,151.94 L185,150.57 L190,147.42 L195,142.64 L200,136.43 L205,129.07 L210,120.87 L215,112.20 L220,103.43 L225,94.95 L230,87.13 L235,80.30 L240,74.78 L245,70.79 L250,68.52 L255,68.06 L260,69.43 L265,72.58 L270,77.36 L275,83.57 L280,90.93 L285,99.13 L290,107.80 L295,116.57 L300,125.05 L305,132.87 L310,139.70 L315,145.22 L320,149.21 L325,151.48 L330,151.94 L335,150.57 L340,147.42 L345,142.64 L350,136.43 L355,129.07 L360,120.87 L365,112.20 L370,103.43 L375,94.95 L380,87.13 L385,80.30 L390,74.78 L395,70.79 L400,68.52 L405,68.06 L410,69.43 L415,72.58 L420,77.36 L425,83.57 L430,90.93 L435,99.13 L440,107.80 L445,116.57 L450,125.05 L455,132.87 L460,139.70 L465,145.22 L470,149.21 L475,151.48 L480,151.94 L485,150.57 L490,147.42 L495,142.64 L500,136.43 L505,129.07 L510,120.87 L515,112.20 L520,103.43 L525,94.95 L530,87.13 L535,80.30 L540,74.78 L545,70.79 L550,68.52 L555,68.06 L560,69.43 L565,72.58 L570,77.36 L575,83.57 L580,90.93 L585,99.13 L590,107.80 L595,116.57 L600,125.05 L605,132.87 L610,139.70 L615,145.22 L620,149.21 L625,151.48 L630,151.94 L635,150.57;M35,151.64 L40,149.59 L45,145.81 L50,140.47 L55,133.79 L60,126.07 L65,117.65 L70,108.90 L75,100.20 L80,91.92 L85,84.43 L90,78.06 L95,73.09 L100,69.73 L105,68.13 L110,68.36 L115,70.41 L120,74.19 L125,79.53 L130,86.21 L135,93.93 L140,102.35 L145,111.10 L150,119.80 L155,128.08 L160,135.57 L165,141.94 L170,146.91 L175,150.27 L180,151.87 L185,151.64 L190,149.59 L195,145.81 L200,140.47 L205,133.79 L210,126.07 L215,117.65 L220,108.90 L225,100.20 L230,91.92 L235,84.43 L240,78.06 L245,73.09 L250,69.73 L255,68.13 L260,68.36 L265,70.41 L270,74.19 L275,79.53 L280,86.21 L285,93.93 L290,102.35 L295,111.10 L300,119.80 L305,128.08 L310,135.57 L315,141.94 L320,146.91 L325,150.27 L330,151.87 L335,151.64 L340,149.59 L345,145.81 L350,140.47 L355,133.79 L360,126.07 L365,117.65 L370,108.90 L375,100.20 L380,91.92 L385,84.43 L390,78.06 L395,73.09 L400,69.73 L405,68.13 L410,68.36 L415,70.41 L420,74.19 L425,79.53 L430,86.21 L435,93.93 L440,102.35 L445,111.10 L450,119.80 L455,128.08 L460,135.57 L465,141.94 L470,146.91 L475,150.27 L480,151.87 L485,151.64 L490,149.59 L495,145.81 L500,140.47 L505,133.79 L510,126.07 L515,117.65 L520,108.90 L525,100.20 L530,91.92 L535,84.43 L540,78.06 L545,73.09 L550,69.73 L555,68.13 L560,68.36 L565,70.41 L570,74.19 L575,79.53 L580,86.21 L585,93.93 L590,102.35 L595,111.10 L600,119.80 L605,128.08 L610,135.57 L615,141.94 L620,146.91 L625,150.27 L630,151.87 L635,151.64;M35,152.00 L40,151.08 L45,148.37 L50,143.98 L55,138.10 L60,131.00 L65,122.98 L70,114.39 L75,105.61 L80,97.02 L85,89.00 L90,81.90 L95,76.02 L100,71.63 L105,68.92 L110,68.00 L115,68.92 L120,71.63 L125,76.02 L130,81.90 L135,89.00 L140,97.02 L145,105.61 L150,114.39 L155,122.98 L160,131.00 L165,138.10 L170,143.98 L175,148.37 L180,151.08 L185,152.00 L190,151.08 L195,148.37 L200,143.98 L205,138.10 L210,131.00 L215,122.98 L220,114.39 L225,105.61 L230,97.02 L235,89.00 L240,81.90 L245,76.02 L250,71.63 L255,68.92 L260,68.00 L265,68.92 L270,71.63 L275,76.02 L280,81.90 L285,89.00 L290,97.02 L295,105.61 L300,114.39 L305,122.98 L310,131.00 L315,138.10 L320,143.98 L325,148.37 L330,151.08 L335,152.00 L340,151.08 L345,148.37 L350,143.98 L355,138.10 L360,131.00 L365,122.98 L370,114.39 L375,105.61 L380,97.02 L385,89.00 L390,81.90 L395,76.02 L400,71.63 L405,68.92 L410,68.00 L415,68.92 L420,71.63 L425,76.02 L430,81.90 L435,89.00 L440,97.02 L445,105.61 L450,114.39 L455,122.98 L460,131.00 L465,138.10 L470,143.98 L475,148.37 L480,151.08 L485,152.00 L490,151.08 L495,148.37 L500,143.98 L505,138.10 L510,131.00 L515,122.98 L520,114.39 L525,105.61 L530,97.02 L535,89.00 L540,81.90 L545,76.02 L550,71.63 L555,68.92 L560,68.00 L565,68.92 L570,71.63 L575,76.02 L580,81.90 L585,89.00 L590,97.02 L595,105.61 L600,114.39 L605,122.98 L610,131.00 L615,138.10 L620,143.98 L625,148.37 L630,151.08 L635,152.00;M35,151.64 L40,151.87 L45,150.27 L50,146.91 L55,141.94 L60,135.57 L65,128.08 L70,119.80 L75,111.10 L80,102.35 L85,93.93 L90,86.21 L95,79.53 L100,74.19 L105,70.41 L110,68.36 L115,68.13 L120,69.73 L125,73.09 L130,78.06 L135,84.43 L140,91.92 L145,100.20 L150,108.90 L155,117.65 L160,126.07 L165,133.79 L170,140.47 L175,145.81 L180,149.59 L185,151.64 L190,151.87 L195,150.27 L200,146.91 L205,141.94 L210,135.57 L215,128.08 L220,119.80 L225,111.10 L230,102.35 L235,93.93 L240,86.21 L245,79.53 L250,74.19 L255,70.41 L260,68.36 L265,68.13 L270,69.73 L275,73.09 L280,78.06 L285,84.43 L290,91.92 L295,100.20 L300,108.90 L305,117.65 L310,126.07 L315,133.79 L320,140.47 L325,145.81 L330,149.59 L335,151.64 L340,151.87 L345,150.27 L350,146.91 L355,141.94 L360,135.57 L365,128.08 L370,119.80 L375,111.10 L380,102.35 L385,93.93 L390,86.21 L395,79.53 L400,74.19 L405,70.41 L410,68.36 L415,68.13 L420,69.73 L425,73.09 L430,78.06 L435,84.43 L440,91.92 L445,100.20 L450,108.90 L455,117.65 L460,126.07 L465,133.79 L470,140.47 L475,145.81 L480,149.59 L485,151.64 L490,151.87 L495,150.27 L500,146.91 L505,141.94 L510,135.57 L515,128.08 L520,119.80 L525,111.10 L530,102.35 L535,93.93 L540,86.21 L545,79.53 L550,74.19 L555,70.41 L560,68.36 L565,68.13 L570,69.73 L575,73.09 L580,78.06 L585,84.43 L590,91.92 L595,100.20 L600,108.90 L605,117.65 L610,126.07 L615,133.79 L620,140.47 L625,145.81 L630,149.59 L635,151.64;M35,150.57 L40,151.94 L45,151.48 L50,149.21 L55,145.22 L60,139.70 L65,132.87 L70,125.05 L75,116.57 L80,107.80 L85,99.13 L90,90.93 L95,83.57 L100,77.36 L105,72.58 L110,69.43 L115,68.06 L120,68.52 L125,70.79 L130,74.78 L135,80.30 L140,87.13 L145,94.95 L150,103.43 L155,112.20 L160,120.87 L165,129.07 L170,136.43 L175,142.64 L180,147.42 L185,150.57 L190,151.94 L195,151.48 L200,149.21 L205,145.22 L210,139.70 L215,132.87 L220,125.05 L225,116.57 L230,107.80 L235,99.13 L240,90.93 L245,83.57 L250,77.36 L255,72.58 L260,69.43 L265,68.06 L270,68.52 L275,70.79 L280,74.78 L285,80.30 L290,87.13 L295,94.95 L300,103.43 L305,112.20 L310,120.87 L315,129.07 L320,136.43 L325,142.64 L330,147.42 L335,150.57 L340,151.94 L345,151.48 L350,149.21 L355,145.22 L360,139.70 L365,132.87 L370,125.05 L375,116.57 L380,107.80 L385,99.13 L390,90.93 L395,83.57 L400,77.36 L405,72.58 L410,69.43 L415,68.06 L420,68.52 L425,70.79 L430,74.78 L435,80.30 L440,87.13 L445,94.95 L450,103.43 L455,112.20 L460,120.87 L465,129.07 L470,136.43 L475,142.64 L480,147.42 L485,150.57 L490,151.94 L495,151.48 L500,149.21 L505,145.22 L510,139.70 L515,132.87 L520,125.05 L525,116.57 L530,107.80 L535,99.13 L540,90.93 L545,83.57 L550,77.36 L555,72.58 L560,69.43 L565,68.06 L570,68.52 L575,70.79 L580,74.78 L585,80.30 L590,87.13 L595,94.95 L600,103.43 L605,112.20 L610,120.87 L615,129.07 L620,136.43 L625,142.64 L630,147.42 L635,150.57;M35,148.80 L40,151.30 L45,151.99 L50,150.84 L55,147.91 L60,143.32 L65,137.28 L70,130.04 L75,121.93 L80,113.30 L85,104.52 L90,95.98 L95,88.06 L100,81.09 L105,75.39 L110,71.20 L115,68.70 L120,68.01 L125,69.16 L130,72.09 L135,76.68 L140,82.72 L145,89.96 L150,98.07 L155,106.70 L160,115.48 L165,124.02 L170,131.94 L175,138.91 L180,144.61 L185,148.80 L190,151.30 L195,151.99 L200,150.84 L205,147.91 L210,143.32 L215,137.28 L220,130.04 L225,121.93 L230,113.30 L235,104.52 L240,95.98 L245,88.06 L250,81.09 L255,75.39 L260,71.20 L265,68.70 L270,68.01 L275,69.16 L280,72.09 L285,76.68 L290,82.72 L295,89.96 L300,98.07 L305,106.70 L310,115.48 L315,124.02 L320,131.94 L325,138.91 L330,144.61 L335,148.80 L340,151.30 L345,151.99 L350,150.84 L355,147.91 L360,143.32 L365,137.28 L370,130.04 L375,121.93 L380,113.30 L385,104.52 L390,95.98 L395,88.06 L400,81.09 L405,75.39 L410,71.20 L415,68.70 L420,68.01 L425,69.16 L430,72.09 L435,76.68 L440,82.72 L445,89.96 L450,98.07 L455,106.70 L460,115.48 L465,124.02 L470,131.94 L475,138.91 L480,144.61 L485,148.80 L490,151.30 L495,151.99 L500,150.84 L505,147.91 L510,143.32 L515,137.28 L520,130.04 L525,121.93 L530,113.30 L535,104.52 L540,95.98 L545,88.06 L550,81.09 L555,75.39 L560,71.20 L565,68.70 L570,68.01 L575,69.16 L580,72.09 L585,76.68 L590,82.72 L595,89.96 L600,98.07 L605,106.70 L610,115.48 L615,124.02 L620,131.94 L625,138.91 L630,144.61 L635,148.80;M35,146.37 L40,149.94 L45,151.77 L50,151.77 L55,149.94 L60,146.37 L65,141.21 L70,134.69 L75,127.08 L80,118.73 L85,110.00 L90,101.27 L95,92.92 L100,85.31 L105,78.79 L110,73.63 L115,70.06 L120,68.23 L125,68.23 L130,70.06 L135,73.63 L140,78.79 L145,85.31 L150,92.92 L155,101.27 L160,110.00 L165,118.73 L170,127.08 L175,134.69 L180,141.21 L185,146.37 L190,149.94 L195,151.77 L200,151.77 L205,149.94 L210,146.37 L215,141.21 L220,134.69 L225,127.08 L230,118.73 L235,110.00 L240,101.27 L245,92.92 L250,85.31 L255,78.79 L260,73.63 L265,70.06 L270,68.23 L275,68.23 L280,70.06 L285,73.63 L290,78.79 L295,85.31 L300,92.92 L305,101.27 L310,110.00 L315,118.73 L320,127.08 L325,134.69 L330,141.21 L335,146.37 L340,149.94 L345,151.77 L350,151.77 L355,149.94 L360,146.37 L365,141.21 L370,134.69 L375,127.08 L380,118.73 L385,110.00 L390,101.27 L395,92.92 L400,85.31 L405,78.79 L410,73.63 L415,70.06 L420,68.23 L425,68.23 L430,70.06 L435,73.63 L440,78.79 L445,85.31 L450,92.92 L455,101.27 L460,110.00 L465,118.73 L470,127.08 L475,134.69 L480,141.21 L485,146.37 L490,149.94 L495,151.77 L500,151.77 L505,149.94 L510,146.37 L515,141.21 L520,134.69 L525,127.08 L530,118.73 L535,110.00 L540,101.27 L545,92.92 L550,85.31 L555,78.79 L560,73.63 L565,70.06 L570,68.23 L575,68.23 L580,70.06 L585,73.63 L590,78.79 L595,85.31 L600,92.92 L605,101.27 L610,110.00 L615,118.73 L620,127.08 L625,134.69 L630,141.21 L635,146.37;M35,143.32 L40,147.91 L45,150.84 L50,151.99 L55,151.30 L60,148.80 L65,144.61 L70,138.91 L75,131.94 L80,124.02 L85,115.48 L90,106.70 L95,98.07 L100,89.96 L105,82.72 L110,76.68 L115,72.09 L120,69.16 L125,68.01 L130,68.70 L135,71.20 L140,75.39 L145,81.09 L150,88.06 L155,95.98 L160,104.52 L165,113.30 L170,121.93 L175,130.04 L180,137.28 L185,143.32 L190,147.91 L195,150.84 L200,151.99 L205,151.30 L210,148.80 L215,144.61 L220,138.91 L225,131.94 L230,124.02 L235,115.48 L240,106.70 L245,98.07 L250,89.96 L255,82.72 L260,76.68 L265,72.09 L270,69.16 L275,68.01 L280,68.70 L285,71.20 L290,75.39 L295,81.09 L300,88.06 L305,95.98 L310,104.52 L315,113.30 L320,121.93 L325,130.04 L330,137.28 L335,143.32 L340,147.91 L345,150.84 L350,151.99 L355,151.30 L360,148.80 L365,144.61 L370,138.91 L375,131.94 L380,124.02 L385,115.48 L390,106.70 L395,98.07 L400,89.96 L405,82.72 L410,76.68 L415,72.09 L420,69.16 L425,68.01 L430,68.70 L435,71.20 L440,75.39 L445,81.09 L450,88.06 L455,95.98 L460,104.52 L465,113.30 L470,121.93 L475,130.04 L480,137.28 L485,143.32 L490,147.91 L495,150.84 L500,151.99 L505,151.30 L510,148.80 L515,144.61 L520,138.91 L525,131.94 L530,124.02 L535,115.48 L540,106.70 L545,98.07 L550,89.96 L555,82.72 L560,76.68 L565,72.09 L570,69.16 L575,68.01 L580,68.70 L585,71.20 L590,75.39 L595,81.09 L600,88.06 L605,95.98 L610,104.52 L615,113.30 L620,121.93 L625,130.04 L630,137.28 L635,143.32;M35,139.70 L40,145.22 L45,149.21 L50,151.48 L55,151.94 L60,150.57 L65,147.42 L70,142.64 L75,136.43 L80,129.07 L85,120.87 L90,112.20 L95,103.43 L100,94.95 L105,87.13 L110,80.30 L115,74.78 L120,70.79 L125,68.52 L130,68.06 L135,69.43 L140,72.58 L145,77.36 L150,83.57 L155,90.93 L160,99.13 L165,107.80 L170,116.57 L175,125.05 L180,132.87 L185,139.70 L190,145.22 L195,149.21 L200,151.48 L205,151.94 L210,150.57 L215,147.42 L220,142.64 L225,136.43 L230,129.07 L235,120.87 L240,112.20 L245,103.43 L250,94.95 L255,87.13 L260,80.30 L265,74.78 L270,70.79 L275,68.52 L280,68.06 L285,69.43 L290,72.58 L295,77.36 L300,83.57 L305,90.93 L310,99.13 L315,107.80 L320,116.57 L325,125.05 L330,132.87 L335,139.70 L340,145.22 L345,149.21 L350,151.48 L355,151.94 L360,150.57 L365,147.42 L370,142.64 L375,136.43 L380,129.07 L385,120.87 L390,112.20 L395,103.43 L400,94.95 L405,87.13 L410,80.30 L415,74.78 L420,70.79 L425,68.52 L430,68.06 L435,69.43 L440,72.58 L445,77.36 L450,83.57 L455,90.93 L460,99.13 L465,107.80 L470,116.57 L475,125.05 L480,132.87 L485,139.70 L490,145.22 L495,149.21 L500,151.48 L505,151.94 L510,150.57 L515,147.42 L520,142.64 L525,136.43 L530,129.07 L535,120.87 L540,112.20 L545,103.43 L550,94.95 L555,87.13 L560,80.30 L565,74.78 L570,70.79 L575,68.52 L580,68.06 L585,69.43 L590,72.58 L595,77.36 L600,83.57 L605,90.93 L610,99.13 L615,107.80 L620,116.57 L625,125.05 L630,132.87 L635,139.70;M35,135.57 L40,141.94 L45,146.91 L50,150.27 L55,151.87 L60,151.64 L65,149.59 L70,145.81 L75,140.47 L80,133.79 L85,126.07 L90,117.65 L95,108.90 L100,100.20 L105,91.92 L110,84.43 L115,78.06 L120,73.09 L125,69.73 L130,68.13 L135,68.36 L140,70.41 L145,74.19 L150,79.53 L155,86.21 L160,93.93 L165,102.35 L170,111.10 L175,119.80 L180,128.08 L185,135.57 L190,141.94 L195,146.91 L200,150.27 L205,151.87 L210,151.64 L215,149.59 L220,145.81 L225,140.47 L230,133.79 L235,126.07 L240,117.65 L245,108.90 L250,100.20 L255,91.92 L260,84.43 L265,78.06 L270,73.09 L275,69.73 L280,68.13 L285,68.36 L290,70.41 L295,74.19 L300,79.53 L305,86.21 L310,93.93 L315,102.35 L320,111.10 L325,119.80 L330,128.08 L335,135.57 L340,141.94 L345,146.91 L350,150.27 L355,151.87 L360,151.64 L365,149.59 L370,145.81 L375,140.47 L380,133.79 L385,126.07 L390,117.65 L395,108.90 L400,100.20 L405,91.92 L410,84.43 L415,78.06 L420,73.09 L425,69.73 L430,68.13 L435,68.36 L440,70.41 L445,74.19 L450,79.53 L455,86.21 L460,93.93 L465,102.35 L470,111.10 L475,119.80 L480,128.08 L485,135.57 L490,141.94 L495,146.91 L500,150.27 L505,151.87 L510,151.64 L515,149.59 L520,145.81 L525,140.47 L530,133.79 L535,126.07 L540,117.65 L545,108.90 L550,100.20 L555,91.92 L560,84.43 L565,78.06 L570,73.09 L575,69.73 L580,68.13 L585,68.36 L590,70.41 L595,74.19 L600,79.53 L605,86.21 L610,93.93 L615,102.35 L620,111.10 L625,119.80 L630,128.08 L635,135.57;M35,131.00 L40,138.10 L45,143.98 L50,148.37 L55,151.08 L60,152.00 L65,151.08 L70,148.37 L75,143.98 L80,138.10 L85,131.00 L90,122.98 L95,114.39 L100,105.61 L105,97.02 L110,89.00 L115,81.90 L120,76.02 L125,71.63 L130,68.92 L135,68.00 L140,68.92 L145,71.63 L150,76.02 L155,81.90 L160,89.00 L165,97.02 L170,105.61 L175,114.39 L180,122.98 L185,131.00 L190,138.10 L195,143.98 L200,148.37 L205,151.08 L210,152.00 L215,151.08 L220,148.37 L225,143.98 L230,138.10 L235,131.00 L240,122.98 L245,114.39 L250,105.61 L255,97.02 L260,89.00 L265,81.90 L270,76.02 L275,71.63 L280,68.92 L285,68.00 L290,68.92 L295,71.63 L300,76.02 L305,81.90 L310,89.00 L315,97.02 L320,105.61 L325,114.39 L330,122.98 L335,131.00 L340,138.10 L345,143.98 L350,148.37 L355,151.08 L360,152.00 L365,151.08 L370,148.37 L375,143.98 L380,138.10 L385,131.00 L390,122.98 L395,114.39 L400,105.61 L405,97.02 L410,89.00 L415,81.90 L420,76.02 L425,71.63 L430,68.92 L435,68.00 L440,68.92 L445,71.63 L450,76.02 L455,81.90 L460,89.00 L465,97.02 L470,105.61 L475,114.39 L480,122.98 L485,131.00 L490,138.10 L495,143.98 L500,148.37 L505,151.08 L510,152.00 L515,151.08 L520,148.37 L525,143.98 L530,138.10 L535,131.00 L540,122.98 L545,114.39 L550,105.61 L555,97.02 L560,89.00 L565,81.90 L570,76.02 L575,71.63 L580,68.92 L585,68.00 L590,68.92 L595,71.63 L600,76.02 L605,81.90 L610,89.00 L615,97.02 L620,105.61 L625,114.39 L630,122.98 L635,131.00;M35,126.07 L40,133.79 L45,140.47 L50,145.81 L55,149.59 L60,151.64 L65,151.87 L70,150.27 L75,146.91 L80,141.94 L85,135.57 L90,128.08 L95,119.80 L100,111.10 L105,102.35 L110,93.93 L115,86.21 L120,79.53 L125,74.19 L130,70.41 L135,68.36 L140,68.13 L145,69.73 L150,73.09 L155,78.06 L160,84.43 L165,91.92 L170,100.20 L175,108.90 L180,117.65 L185,126.07 L190,133.79 L195,140.47 L200,145.81 L205,149.59 L210,151.64 L215,151.87 L220,150.27 L225,146.91 L230,141.94 L235,135.57 L240,128.08 L245,119.80 L250,111.10 L255,102.35 L260,93.93 L265,86.21 L270,79.53 L275,74.19 L280,70.41 L285,68.36 L290,68.13 L295,69.73 L300,73.09 L305,78.06 L310,84.43 L315,91.92 L320,100.20 L325,108.90 L330,117.65 L335,126.07 L340,133.79 L345,140.47 L350,145.81 L355,149.59 L360,151.64 L365,151.87 L370,150.27 L375,146.91 L380,141.94 L385,135.57 L390,128.08 L395,119.80 L400,111.10 L405,102.35 L410,93.93 L415,86.21 L420,79.53 L425,74.19 L430,70.41 L435,68.36 L440,68.13 L445,69.73 L450,73.09 L455,78.06 L460,84.43 L465,91.92 L470,100.20 L475,108.90 L480,117.65 L485,126.07 L490,133.79 L495,140.47 L500,145.81 L505,149.59 L510,151.64 L515,151.87 L520,150.27 L525,146.91 L530,141.94 L535,135.57 L540,128.08 L545,119.80 L550,111.10 L555,102.35 L560,93.93 L565,86.21 L570,79.53 L575,74.19 L580,70.41 L585,68.36 L590,68.13 L595,69.73 L600,73.09 L605,78.06 L610,84.43 L615,91.92 L620,100.20 L625,108.90 L630,117.65 L635,126.07;M35,120.87 L40,129.07 L45,136.43 L50,142.64 L55,147.42 L60,150.57 L65,151.94 L70,151.48 L75,149.21 L80,145.22 L85,139.70 L90,132.87 L95,125.05 L100,116.57 L105,107.80 L110,99.13 L115,90.93 L120,83.57 L125,77.36 L130,72.58 L135,69.43 L140,68.06 L145,68.52 L150,70.79 L155,74.78 L160,80.30 L165,87.13 L170,94.95 L175,103.43 L180,112.20 L185,120.87 L190,129.07 L195,136.43 L200,142.64 L205,147.42 L210,150.57 L215,151.94 L220,151.48 L225,149.21 L230,145.22 L235,139.70 L240,132.87 L245,125.05 L250,116.57 L255,107.80 L260,99.13 L265,90.93 L270,83.57 L275,77.36 L280,72.58 L285,69.43 L290,68.06 L295,68.52 L300,70.79 L305,74.78 L310,80.30 L315,87.13 L320,94.95 L325,103.43 L330,112.20 L335,120.87 L340,129.07 L345,136.43 L350,142.64 L355,147.42 L360,150.57 L365,151.94 L370,151.48 L375,149.21 L380,145.22 L385,139.70 L390,132.87 L395,125.05 L400,116.57 L405,107.80 L410,99.13 L415,90.93 L420,83.57 L425,77.36 L430,72.58 L435,69.43 L440,68.06 L445,68.52 L450,70.79 L455,74.78 L460,80.30 L465,87.13 L470,94.95 L475,103.43 L480,112.20 L485,120.87 L490,129.07 L495,136.43 L500,142.64 L505,147.42 L510,150.57 L515,151.94 L520,151.48 L525,149.21 L530,145.22 L535,139.70 L540,132.87 L545,125.05 L550,116.57 L555,107.80 L560,99.13 L565,90.93 L570,83.57 L575,77.36 L580,72.58 L585,69.43 L590,68.06 L595,68.52 L600,70.79 L605,74.78 L610,80.30 L615,87.13 L620,94.95 L625,103.43 L630,112.20 L635,120.87;M35,115.48 L40,124.02 L45,131.94 L50,138.91 L55,144.61 L60,148.80 L65,151.30 L70,151.99 L75,150.84 L80,147.91 L85,143.32 L90,137.28 L95,130.04 L100,121.93 L105,113.30 L110,104.52 L115,95.98 L120,88.06 L125,81.09 L130,75.39 L135,71.20 L140,68.70 L145,68.01 L150,69.16 L155,72.09 L160,76.68 L165,82.72 L170,89.96 L175,98.07 L180,106.70 L185,115.48 L190,124.02 L195,131.94 L200,138.91 L205,144.61 L210,148.80 L215,151.30 L220,151.99 L225,150.84 L230,147.91 L235,143.32 L240,137.28 L245,130.04 L250,121.93 L255,113.30 L260,104.52 L265,95.98 L270,88.06 L275,81.09 L280,75.39 L285,71.20 L290,68.70 L295,68.01 L300,69.16 L305,72.09 L310,76.68 L315,82.72 L320,89.96 L325,98.07 L330,106.70 L335,115.48 L340,124.02 L345,131.94 L350,138.91 L355,144.61 L360,148.80 L365,151.30 L370,151.99 L375,150.84 L380,147.91 L385,143.32 L390,137.28 L395,130.04 L400,121.93 L405,113.30 L410,104.52 L415,95.98 L420,88.06 L425,81.09 L430,75.39 L435,71.20 L440,68.70 L445,68.01 L450,69.16 L455,72.09 L460,76.68 L465,82.72 L470,89.96 L475,98.07 L480,106.70 L485,115.48 L490,124.02 L495,131.94 L500,138.91 L505,144.61 L510,148.80 L515,151.30 L520,151.99 L525,150.84 L530,147.91 L535,143.32 L540,137.28 L545,130.04 L550,121.93 L555,113.30 L560,104.52 L565,95.98 L570,88.06 L575,81.09 L580,75.39 L585,71.20 L590,68.70 L595,68.01 L600,69.16 L605,72.09 L610,76.68 L615,82.72 L620,89.96 L625,98.07 L630,106.70 L635,115.48;M35,110.00 L40,118.73 L45,127.08 L50,134.69 L55,141.21 L60,146.37 L65,149.94 L70,151.77 L75,151.77 L80,149.94 L85,146.37 L90,141.21 L95,134.69 L100,127.08 L105,118.73 L110,110.00 L115,101.27 L120,92.92 L125,85.31 L130,78.79 L135,73.63 L140,70.06 L145,68.23 L150,68.23 L155,70.06 L160,73.63 L165,78.79 L170,85.31 L175,92.92 L180,101.27 L185,110.00 L190,118.73 L195,127.08 L200,134.69 L205,141.21 L210,146.37 L215,149.94 L220,151.77 L225,151.77 L230,149.94 L235,146.37 L240,141.21 L245,134.69 L250,127.08 L255,118.73 L260,110.00 L265,101.27 L270,92.92 L275,85.31 L280,78.79 L285,73.63 L290,70.06 L295,68.23 L300,68.23 L305,70.06 L310,73.63 L315,78.79 L320,85.31 L325,92.92 L330,101.27 L335,110.00 L340,118.73 L345,127.08 L350,134.69 L355,141.21 L360,146.37 L365,149.94 L370,151.77 L375,151.77 L380,149.94 L385,146.37 L390,141.21 L395,134.69 L400,127.08 L405,118.73 L410,110.00 L415,101.27 L420,92.92 L425,85.31 L430,78.79 L435,73.63 L440,70.06 L445,68.23 L450,68.23 L455,70.06 L460,73.63 L465,78.79 L470,85.31 L475,92.92 L480,101.27 L485,110.00 L490,118.73 L495,127.08 L500,134.69 L505,141.21 L510,146.37 L515,149.94 L520,151.77 L525,151.77 L530,149.94 L535,146.37 L540,141.21 L545,134.69 L550,127.08 L555,118.73 L560,110.00 L565,101.27 L570,92.92 L575,85.31 L580,78.79 L585,73.63 L590,70.06 L595,68.23 L600,68.23 L605,70.06 L610,73.63 L615,78.79 L620,85.31 L625,92.92 L630,101.27 L635,110.00;M35,104.52 L40,113.30 L45,121.93 L50,130.04 L55,137.28 L60,143.32 L65,147.91 L70,150.84 L75,151.99 L80,151.30 L85,148.80 L90,144.61 L95,138.91 L100,131.94 L105,124.02 L110,115.48 L115,106.70 L120,98.07 L125,89.96 L130,82.72 L135,76.68 L140,72.09 L145,69.16 L150,68.01 L155,68.70 L160,71.20 L165,75.39 L170,81.09 L175,88.06 L180,95.98 L185,104.52 L190,113.30 L195,121.93 L200,130.04 L205,137.28 L210,143.32 L215,147.91 L220,150.84 L225,151.99 L230,151.30 L235,148.80 L240,144.61 L245,138.91 L250,131.94 L255,124.02 L260,115.48 L265,106.70 L270,98.07 L275,89.96 L280,82.72 L285,76.68 L290,72.09 L295,69.16 L300,68.01 L305,68.70 L310,71.20 L315,75.39 L320,81.09 L325,88.06 L330,95.98 L335,104.52 L340,113.30 L345,121.93 L350,130.04 L355,137.28 L360,143.32 L365,147.91 L370,150.84 L375,151.99 L380,151.30 L385,148.80 L390,144.61 L395,138.91 L400,131.94 L405,124.02 L410,115.48 L415,106.70 L420,98.07 L425,89.96 L430,82.72 L435,76.68 L440,72.09 L445,69.16 L450,68.01 L455,68.70 L460,71.20 L465,75.39 L470,81.09 L475,88.06 L480,95.98 L485,104.52 L490,113.30 L495,121.93 L500,130.04 L505,137.28 L510,143.32 L515,147.91 L520,150.84 L525,151.99 L530,151.30 L535,148.80 L540,144.61 L545,138.91 L550,131.94 L555,124.02 L560,115.48 L565,106.70 L570,98.07 L575,89.96 L580,82.72 L585,76.68 L590,72.09 L595,69.16 L600,68.01 L605,68.70 L610,71.20 L615,75.39 L620,81.09 L625,88.06 L630,95.98 L635,104.52;M35,99.13 L40,107.80 L45,116.57 L50,125.05 L55,132.87 L60,139.70 L65,145.22 L70,149.21 L75,151.48 L80,151.94 L85,150.57 L90,147.42 L95,142.64 L100,136.43 L105,129.07 L110,120.87 L115,112.20 L120,103.43 L125,94.95 L130,87.13 L135,80.30 L140,74.78 L145,70.79 L150,68.52 L155,68.06 L160,69.43 L165,72.58 L170,77.36 L175,83.57 L180,90.93 L185,99.13 L190,107.80 L195,116.57 L200,125.05 L205,132.87 L210,139.70 L215,145.22 L220,149.21 L225,151.48 L230,151.94 L235,150.57 L240,147.42 L245,142.64 L250,136.43 L255,129.07 L260,120.87 L265,112.20 L270,103.43 L275,94.95 L280,87.13 L285,80.30 L290,74.78 L295,70.79 L300,68.52 L305,68.06 L310,69.43 L315,72.58 L320,77.36 L325,83.57 L330,90.93 L335,99.13 L340,107.80 L345,116.57 L350,125.05 L355,132.87 L360,139.70 L365,145.22 L370,149.21 L375,151.48 L380,151.94 L385,150.57 L390,147.42 L395,142.64 L400,136.43 L405,129.07 L410,120.87 L415,112.20 L420,103.43 L425,94.95 L430,87.13 L435,80.30 L440,74.78 L445,70.79 L450,68.52 L455,68.06 L460,69.43 L465,72.58 L470,77.36 L475,83.57 L480,90.93 L485,99.13 L490,107.80 L495,116.57 L500,125.05 L505,132.87 L510,139.70 L515,145.22 L520,149.21 L525,151.48 L530,151.94 L535,150.57 L540,147.42 L545,142.64 L550,136.43 L555,129.07 L560,120.87 L565,112.20 L570,103.43 L575,94.95 L580,87.13 L585,80.30 L590,74.78 L595,70.79 L600,68.52 L605,68.06 L610,69.43 L615,72.58 L620,77.36 L625,83.57 L630,90.93 L635,99.13;M35,93.93 L40,102.35 L45,111.10 L50,119.80 L55,128.08 L60,135.57 L65,141.94 L70,146.91 L75,150.27 L80,151.87 L85,151.64 L90,149.59 L95,145.81 L100,140.47 L105,133.79 L110,126.07 L115,117.65 L120,108.90 L125,100.20 L130,91.92 L135,84.43 L140,78.06 L145,73.09 L150,69.73 L155,68.13 L160,68.36 L165,70.41 L170,74.19 L175,79.53 L180,86.21 L185,93.93 L190,102.35 L195,111.10 L200,119.80 L205,128.08 L210,135.57 L215,141.94 L220,146.91 L225,150.27 L230,151.87 L235,151.64 L240,149.59 L245,145.81 L250,140.47 L255,133.79 L260,126.07 L265,117.65 L270,108.90 L275,100.20 L280,91.92 L285,84.43 L290,78.06 L295,73.09 L300,69.73 L305,68.13 L310,68.36 L315,70.41 L320,74.19 L325,79.53 L330,86.21 L335,93.93 L340,102.35 L345,111.10 L350,119.80 L355,128.08 L360,135.57 L365,141.94 L370,146.91 L375,150.27 L380,151.87 L385,151.64 L390,149.59 L395,145.81 L400,140.47 L405,133.79 L410,126.07 L415,117.65 L420,108.90 L425,100.20 L430,91.92 L435,84.43 L440,78.06 L445,73.09 L450,69.73 L455,68.13 L460,68.36 L465,70.41 L470,74.19 L475,79.53 L480,86.21 L485,93.93 L490,102.35 L495,111.10 L500,119.80 L505,128.08 L510,135.57 L515,141.94 L520,146.91 L525,150.27 L530,151.87 L535,151.64 L540,149.59 L545,145.81 L550,140.47 L555,133.79 L560,126.07 L565,117.65 L570,108.90 L575,100.20 L580,91.92 L585,84.43 L590,78.06 L595,73.09 L600,69.73 L605,68.13 L610,68.36 L615,70.41 L620,74.19 L625,79.53 L630,86.21 L635,93.93;M35,89.00 L40,97.02 L45,105.61 L50,114.39 L55,122.98 L60,131.00 L65,138.10 L70,143.98 L75,148.37 L80,151.08 L85,152.00 L90,151.08 L95,148.37 L100,143.98 L105,138.10 L110,131.00 L115,122.98 L120,114.39 L125,105.61 L130,97.02 L135,89.00 L140,81.90 L145,76.02 L150,71.63 L155,68.92 L160,68.00 L165,68.92 L170,71.63 L175,76.02 L180,81.90 L185,89.00 L190,97.02 L195,105.61 L200,114.39 L205,122.98 L210,131.00 L215,138.10 L220,143.98 L225,148.37 L230,151.08 L235,152.00 L240,151.08 L245,148.37 L250,143.98 L255,138.10 L260,131.00 L265,122.98 L270,114.39 L275,105.61 L280,97.02 L285,89.00 L290,81.90 L295,76.02 L300,71.63 L305,68.92 L310,68.00 L315,68.92 L320,71.63 L325,76.02 L330,81.90 L335,89.00 L340,97.02 L345,105.61 L350,114.39 L355,122.98 L360,131.00 L365,138.10 L370,143.98 L375,148.37 L380,151.08 L385,152.00 L390,151.08 L395,148.37 L400,143.98 L405,138.10 L410,131.00 L415,122.98 L420,114.39 L425,105.61 L430,97.02 L435,89.00 L440,81.90 L445,76.02 L450,71.63 L455,68.92 L460,68.00 L465,68.92 L470,71.63 L475,76.02 L480,81.90 L485,89.00 L490,97.02 L495,105.61 L500,114.39 L505,122.98 L510,131.00 L515,138.10 L520,143.98 L525,148.37 L530,151.08 L535,152.00 L540,151.08 L545,148.37 L550,143.98 L555,138.10 L560,131.00 L565,122.98 L570,114.39 L575,105.61 L580,97.02 L585,89.00 L590,81.90 L595,76.02 L600,71.63 L605,68.92 L610,68.00 L615,68.92 L620,71.63 L625,76.02 L630,81.90 L635,89.00;M35,84.43 L40,91.92 L45,100.20 L50,108.90 L55,117.65 L60,126.07 L65,133.79 L70,140.47 L75,145.81 L80,149.59 L85,151.64 L90,151.87 L95,150.27 L100,146.91 L105,141.94 L110,135.57 L115,128.08 L120,119.80 L125,111.10 L130,102.35 L135,93.93 L140,86.21 L145,79.53 L150,74.19 L155,70.41 L160,68.36 L165,68.13 L170,69.73 L175,73.09 L180,78.06 L185,84.43 L190,91.92 L195,100.20 L200,108.90 L205,117.65 L210,126.07 L215,133.79 L220,140.47 L225,145.81 L230,149.59 L235,151.64 L240,151.87 L245,150.27 L250,146.91 L255,141.94 L260,135.57 L265,128.08 L270,119.80 L275,111.10 L280,102.35 L285,93.93 L290,86.21 L295,79.53 L300,74.19 L305,70.41 L310,68.36 L315,68.13 L320,69.73 L325,73.09 L330,78.06 L335,84.43 L340,91.92 L345,100.20 L350,108.90 L355,117.65 L360,126.07 L365,133.79 L370,140.47 L375,145.81 L380,149.59 L385,151.64 L390,151.87 L395,150.27 L400,146.91 L405,141.94 L410,135.57 L415,128.08 L420,119.80 L425,111.10 L430,102.35 L435,93.93 L440,86.21 L445,79.53 L450,74.19 L455,70.41 L460,68.36 L465,68.13 L470,69.73 L475,73.09 L480,78.06 L485,84.43 L490,91.92 L495,100.20 L500,108.90 L505,117.65 L510,126.07 L515,133.79 L520,140.47 L525,145.81 L530,149.59 L535,151.64 L540,151.87 L545,150.27 L550,146.91 L555,141.94 L560,135.57 L565,128.08 L570,119.80 L575,111.10 L580,102.35 L585,93.93 L590,86.21 L595,79.53 L600,74.19 L605,70.41 L610,68.36 L615,68.13 L620,69.73 L625,73.09 L630,78.06 L635,84.43;M35,80.30 L40,87.13 L45,94.95 L50,103.43 L55,112.20 L60,120.87 L65,129.07 L70,136.43 L75,142.64 L80,147.42 L85,150.57 L90,151.94 L95,151.48 L100,149.21 L105,145.22 L110,139.70 L115,132.87 L120,125.05 L125,116.57 L130,107.80 L135,99.13 L140,90.93 L145,83.57 L150,77.36 L155,72.58 L160,69.43 L165,68.06 L170,68.52 L175,70.79 L180,74.78 L185,80.30 L190,87.13 L195,94.95 L200,103.43 L205,112.20 L210,120.87 L215,129.07 L220,136.43 L225,142.64 L230,147.42 L235,150.57 L240,151.94 L245,151.48 L250,149.21 L255,145.22 L260,139.70 L265,132.87 L270,125.05 L275,116.57 L280,107.80 L285,99.13 L290,90.93 L295,83.57 L300,77.36 L305,72.58 L310,69.43 L315,68.06 L320,68.52 L325,70.79 L330,74.78 L335,80.30 L340,87.13 L345,94.95 L350,103.43 L355,112.20 L360,120.87 L365,129.07 L370,136.43 L375,142.64 L380,147.42 L385,150.57 L390,151.94 L395,151.48 L400,149.21 L405,145.22 L410,139.70 L415,132.87 L420,125.05 L425,116.57 L430,107.80 L435,99.13 L440,90.93 L445,83.57 L450,77.36 L455,72.58 L460,69.43 L465,68.06 L470,68.52 L475,70.79 L480,74.78 L485,80.30 L490,87.13 L495,94.95 L500,103.43 L505,112.20 L510,120.87 L515,129.07 L520,136.43 L525,142.64 L530,147.42 L535,150.57 L540,151.94 L545,151.48 L550,149.21 L555,145.22 L560,139.70 L565,132.87 L570,125.05 L575,116.57 L580,107.80 L585,99.13 L590,90.93 L595,83.57 L600,77.36 L605,72.58 L610,69.43 L615,68.06 L620,68.52 L625,70.79 L630,74.78 L635,80.30;M35,76.68 L40,82.72 L45,89.96 L50,98.07 L55,106.70 L60,115.48 L65,124.02 L70,131.94 L75,138.91 L80,144.61 L85,148.80 L90,151.30 L95,151.99 L100,150.84 L105,147.91 L110,143.32 L115,137.28 L120,130.04 L125,121.93 L130,113.30 L135,104.52 L140,95.98 L145,88.06 L150,81.09 L155,75.39 L160,71.20 L165,68.70 L170,68.01 L175,69.16 L180,72.09 L185,76.68 L190,82.72 L195,89.96 L200,98.07 L205,106.70 L210,115.48 L215,124.02 L220,131.94 L225,138.91 L230,144.61 L235,148.80 L240,151.30 L245,151.99 L250,150.84 L255,147.91 L260,143.32 L265,137.28 L270,130.04 L275,121.93 L280,113.30 L285,104.52 L290,95.98 L295,88.06 L300,81.09 L305,75.39 L310,71.20 L315,68.70 L320,68.01 L325,69.16 L330,72.09 L335,76.68 L340,82.72 L345,89.96 L350,98.07 L355,106.70 L360,115.48 L365,124.02 L370,131.94 L375,138.91 L380,144.61 L385,148.80 L390,151.30 L395,151.99 L400,150.84 L405,147.91 L410,143.32 L415,137.28 L420,130.04 L425,121.93 L430,113.30 L435,104.52 L440,95.98 L445,88.06 L450,81.09 L455,75.39 L460,71.20 L465,68.70 L470,68.01 L475,69.16 L480,72.09 L485,76.68 L490,82.72 L495,89.96 L500,98.07 L505,106.70 L510,115.48 L515,124.02 L520,131.94 L525,138.91 L530,144.61 L535,148.80 L540,151.30 L545,151.99 L550,150.84 L555,147.91 L560,143.32 L565,137.28 L570,130.04 L575,121.93 L580,113.30 L585,104.52 L590,95.98 L595,88.06 L600,81.09 L605,75.39 L610,71.20 L615,68.70 L620,68.01 L625,69.16 L630,72.09 L635,76.68;M35,73.63 L40,78.79 L45,85.31 L50,92.92 L55,101.27 L60,110.00 L65,118.73 L70,127.08 L75,134.69 L80,141.21 L85,146.37 L90,149.94 L95,151.77 L100,151.77 L105,149.94 L110,146.37 L115,141.21 L120,134.69 L125,127.08 L130,118.73 L135,110.00 L140,101.27 L145,92.92 L150,85.31 L155,78.79 L160,73.63 L165,70.06 L170,68.23 L175,68.23 L180,70.06 L185,73.63 L190,78.79 L195,85.31 L200,92.92 L205,101.27 L210,110.00 L215,118.73 L220,127.08 L225,134.69 L230,141.21 L235,146.37 L240,149.94 L245,151.77 L250,151.77 L255,149.94 L260,146.37 L265,141.21 L270,134.69 L275,127.08 L280,118.73 L285,110.00 L290,101.27 L295,92.92 L300,85.31 L305,78.79 L310,73.63 L315,70.06 L320,68.23 L325,68.23 L330,70.06 L335,73.63 L340,78.79 L345,85.31 L350,92.92 L355,101.27 L360,110.00 L365,118.73 L370,127.08 L375,134.69 L380,141.21 L385,146.37 L390,149.94 L395,151.77 L400,151.77 L405,149.94 L410,146.37 L415,141.21 L420,134.69 L425,127.08 L430,118.73 L435,110.00 L440,101.27 L445,92.92 L450,85.31 L455,78.79 L460,73.63 L465,70.06 L470,68.23 L475,68.23 L480,70.06 L485,73.63 L490,78.79 L495,85.31 L500,92.92 L505,101.27 L510,110.00 L515,118.73 L520,127.08 L525,134.69 L530,141.21 L535,146.37 L540,149.94 L545,151.77 L550,151.77 L555,149.94 L560,146.37 L565,141.21 L570,134.69 L575,127.08 L580,118.73 L585,110.00 L590,101.27 L595,92.92 L600,85.31 L605,78.79 L610,73.63 L615,70.06 L620,68.23 L625,68.23 L630,70.06 L635,73.63;M35,71.20 L40,75.39 L45,81.09 L50,88.06 L55,95.98 L60,104.52 L65,113.30 L70,121.93 L75,130.04 L80,137.28 L85,143.32 L90,147.91 L95,150.84 L100,151.99 L105,151.30 L110,148.80 L115,144.61 L120,138.91 L125,131.94 L130,124.02 L135,115.48 L140,106.70 L145,98.07 L150,89.96 L155,82.72 L160,76.68 L165,72.09 L170,69.16 L175,68.01 L180,68.70 L185,71.20 L190,75.39 L195,81.09 L200,88.06 L205,95.98 L210,104.52 L215,113.30 L220,121.93 L225,130.04 L230,137.28 L235,143.32 L240,147.91 L245,150.84 L250,151.99 L255,151.30 L260,148.80 L265,144.61 L270,138.91 L275,131.94 L280,124.02 L285,115.48 L290,106.70 L295,98.07 L300,89.96 L305,82.72 L310,76.68 L315,72.09 L320,69.16 L325,68.01 L330,68.70 L335,71.20 L340,75.39 L345,81.09 L350,88.06 L355,95.98 L360,104.52 L365,113.30 L370,121.93 L375,130.04 L380,137.28 L385,143.32 L390,147.91 L395,150.84 L400,151.99 L405,151.30 L410,148.80 L415,144.61 L420,138.91 L425,131.94 L430,124.02 L435,115.48 L440,106.70 L445,98.07 L450,89.96 L455,82.72 L460,76.68 L465,72.09 L470,69.16 L475,68.01 L480,68.70 L485,71.20 L490,75.39 L495,81.09 L500,88.06 L505,95.98 L510,104.52 L515,113.30 L520,121.93 L525,130.04 L530,137.28 L535,143.32 L540,147.91 L545,150.84 L550,151.99 L555,151.30 L560,148.80 L565,144.61 L570,138.91 L575,131.94 L580,124.02 L585,115.48 L590,106.70 L595,98.07 L600,89.96 L605,82.72 L610,76.68 L615,72.09 L620,69.16 L625,68.01 L630,68.70 L635,71.20;M35,69.43 L40,72.58 L45,77.36 L50,83.57 L55,90.93 L60,99.13 L65,107.80 L70,116.57 L75,125.05 L80,132.87 L85,139.70 L90,145.22 L95,149.21 L100,151.48 L105,151.94 L110,150.57 L115,147.42 L120,142.64 L125,136.43 L130,129.07 L135,120.87 L140,112.20 L145,103.43 L150,94.95 L155,87.13 L160,80.30 L165,74.78 L170,70.79 L175,68.52 L180,68.06 L185,69.43 L190,72.58 L195,77.36 L200,83.57 L205,90.93 L210,99.13 L215,107.80 L220,116.57 L225,125.05 L230,132.87 L235,139.70 L240,145.22 L245,149.21 L250,151.48 L255,151.94 L260,150.57 L265,147.42 L270,142.64 L275,136.43 L280,129.07 L285,120.87 L290,112.20 L295,103.43 L300,94.95 L305,87.13 L310,80.30 L315,74.78 L320,70.79 L325,68.52 L330,68.06 L335,69.43 L340,72.58 L345,77.36 L350,83.57 L355,90.93 L360,99.13 L365,107.80 L370,116.57 L375,125.05 L380,132.87 L385,139.70 L390,145.22 L395,149.21 L400,151.48 L405,151.94 L410,150.57 L415,147.42 L420,142.64 L425,136.43 L430,129.07 L435,120.87 L440,112.20 L445,103.43 L450,94.95 L455,87.13 L460,80.30 L465,74.78 L470,70.79 L475,68.52 L480,68.06 L485,69.43 L490,72.58 L495,77.36 L500,83.57 L505,90.93 L510,99.13 L515,107.80 L520,116.57 L525,125.05 L530,132.87 L535,139.70 L540,145.22 L545,149.21 L550,151.48 L555,151.94 L560,150.57 L565,147.42 L570,142.64 L575,136.43 L580,129.07 L585,120.87 L590,112.20 L595,103.43 L600,94.95 L605,87.13 L610,80.30 L615,74.78 L620,70.79 L625,68.52 L630,68.06 L635,69.43;M35,68.36 L40,70.41 L45,74.19 L50,79.53 L55,86.21 L60,93.93 L65,102.35 L70,111.10 L75,119.80 L80,128.08 L85,135.57 L90,141.94 L95,146.91 L100,150.27 L105,151.87 L110,151.64 L115,149.59 L120,145.81 L125,140.47 L130,133.79 L135,126.07 L140,117.65 L145,108.90 L150,100.20 L155,91.92 L160,84.43 L165,78.06 L170,73.09 L175,69.73 L180,68.13 L185,68.36 L190,70.41 L195,74.19 L200,79.53 L205,86.21 L210,93.93 L215,102.35 L220,111.10 L225,119.80 L230,128.08 L235,135.57 L240,141.94 L245,146.91 L250,150.27 L255,151.87 L260,151.64 L265,149.59 L270,145.81 L275,140.47 L280,133.79 L285,126.07 L290,117.65 L295,108.90 L300,100.20 L305,91.92 L310,84.43 L315,78.06 L320,73.09 L325,69.73 L330,68.13 L335,68.36 L340,70.41 L345,74.19 L350,79.53 L355,86.21 L360,93.93 L365,102.35 L370,111.10 L375,119.80 L380,128.08 L385,135.57 L390,141.94 L395,146.91 L400,150.27 L405,151.87 L410,151.64 L415,149.59 L420,145.81 L425,140.47 L430,133.79 L435,126.07 L440,117.65 L445,108.90 L450,100.20 L455,91.92 L460,84.43 L465,78.06 L470,73.09 L475,69.73 L480,68.13 L485,68.36 L490,70.41 L495,74.19 L500,79.53 L505,86.21 L510,93.93 L515,102.35 L520,111.10 L525,119.80 L530,128.08 L535,135.57 L540,141.94 L545,146.91 L550,150.27 L555,151.87 L560,151.64 L565,149.59 L570,145.81 L575,140.47 L580,133.79 L585,126.07 L590,117.65 L595,108.90 L600,100.20 L605,91.92 L610,84.43 L615,78.06 L620,73.09 L625,69.73 L630,68.13 L635,68.36;M35,68.00 L40,68.92 L45,71.63 L50,76.02 L55,81.90 L60,89.00 L65,97.02 L70,105.61 L75,114.39 L80,122.98 L85,131.00 L90,138.10 L95,143.98 L100,148.37 L105,151.08 L110,152.00 L115,151.08 L120,148.37 L125,143.98 L130,138.10 L135,131.00 L140,122.98 L145,114.39 L150,105.61 L155,97.02 L160,89.00 L165,81.90 L170,76.02 L175,71.63 L180,68.92 L185,68.00 L190,68.92 L195,71.63 L200,76.02 L205,81.90 L210,89.00 L215,97.02 L220,105.61 L225,114.39 L230,122.98 L235,131.00 L240,138.10 L245,143.98 L250,148.37 L255,151.08 L260,152.00 L265,151.08 L270,148.37 L275,143.98 L280,138.10 L285,131.00 L290,122.98 L295,114.39 L300,105.61 L305,97.02 L310,89.00 L315,81.90 L320,76.02 L325,71.63 L330,68.92 L335,68.00 L340,68.92 L345,71.63 L350,76.02 L355,81.90 L360,89.00 L365,97.02 L370,105.61 L375,114.39 L380,122.98 L385,131.00 L390,138.10 L395,143.98 L400,148.37 L405,151.08 L410,152.00 L415,151.08 L420,148.37 L425,143.98 L430,138.10 L435,131.00 L440,122.98 L445,114.39 L450,105.61 L455,97.02 L460,89.00 L465,81.90 L470,76.02 L475,71.63 L480,68.92 L485,68.00 L490,68.92 L495,71.63 L500,76.02 L505,81.90 L510,89.00 L515,97.02 L520,105.61 L525,114.39 L530,122.98 L535,131.00 L540,138.10 L545,143.98 L550,148.37 L555,151.08 L560,152.00 L565,151.08 L570,148.37 L575,143.98 L580,138.10 L585,131.00 L590,122.98 L595,114.39 L600,105.61 L605,97.02 L610,89.00 L615,81.90 L620,76.02 L625,71.63 L630,68.92 L635,68.00;M35,68.36 L40,68.13 L45,69.73 L50,73.09 L55,78.06 L60,84.43 L65,91.92 L70,100.20 L75,108.90 L80,117.65 L85,126.07 L90,133.79 L95,140.47 L100,145.81 L105,149.59 L110,151.64 L115,151.87 L120,150.27 L125,146.91 L130,141.94 L135,135.57 L140,128.08 L145,119.80 L150,111.10 L155,102.35 L160,93.93 L165,86.21 L170,79.53 L175,74.19 L180,70.41 L185,68.36 L190,68.13 L195,69.73 L200,73.09 L205,78.06 L210,84.43 L215,91.92 L220,100.20 L225,108.90 L230,117.65 L235,126.07 L240,133.79 L245,140.47 L250,145.81 L255,149.59 L260,151.64 L265,151.87 L270,150.27 L275,146.91 L280,141.94 L285,135.57 L290,128.08 L295,119.80 L300,111.10 L305,102.35 L310,93.93 L315,86.21 L320,79.53 L325,74.19 L330,70.41 L335,68.36 L340,68.13 L345,69.73 L350,73.09 L355,78.06 L360,84.43 L365,91.92 L370,100.20 L375,108.90 L380,117.65 L385,126.07 L390,133.79 L395,140.47 L400,145.81 L405,149.59 L410,151.64 L415,151.87 L420,150.27 L425,146.91 L430,141.94 L435,135.57 L440,128.08 L445,119.80 L450,111.10 L455,102.35 L460,93.93 L465,86.21 L470,79.53 L475,74.19 L480,70.41 L485,68.36 L490,68.13 L495,69.73 L500,73.09 L505,78.06 L510,84.43 L515,91.92 L520,100.20 L525,108.90 L530,117.65 L535,126.07 L540,133.79 L545,140.47 L550,145.81 L555,149.59 L560,151.64 L565,151.87 L570,150.27 L575,146.91 L580,141.94 L585,135.57 L590,128.08 L595,119.80 L600,111.10 L605,102.35 L610,93.93 L615,86.21 L620,79.53 L625,74.19 L630,70.41 L635,68.36;M35,69.43 L40,68.06 L45,68.52 L50,70.79 L55,74.78 L60,80.30 L65,87.13 L70,94.95 L75,103.43 L80,112.20 L85,120.87 L90,129.07 L95,136.43 L100,142.64 L105,147.42 L110,150.57 L115,151.94 L120,151.48 L125,149.21 L130,145.22 L135,139.70 L140,132.87 L145,125.05 L150,116.57 L155,107.80 L160,99.13 L165,90.93 L170,83.57 L175,77.36 L180,72.58 L185,69.43 L190,68.06 L195,68.52 L200,70.79 L205,74.78 L210,80.30 L215,87.13 L220,94.95 L225,103.43 L230,112.20 L235,120.87 L240,129.07 L245,136.43 L250,142.64 L255,147.42 L260,150.57 L265,151.94 L270,151.48 L275,149.21 L280,145.22 L285,139.70 L290,132.87 L295,125.05 L300,116.57 L305,107.80 L310,99.13 L315,90.93 L320,83.57 L325,77.36 L330,72.58 L335,69.43 L340,68.06 L345,68.52 L350,70.79 L355,74.78 L360,80.30 L365,87.13 L370,94.95 L375,103.43 L380,112.20 L385,120.87 L390,129.07 L395,136.43 L400,142.64 L405,147.42 L410,150.57 L415,151.94 L420,151.48 L425,149.21 L430,145.22 L435,139.70 L440,132.87 L445,125.05 L450,116.57 L455,107.80 L460,99.13 L465,90.93 L470,83.57 L475,77.36 L480,72.58 L485,69.43 L490,68.06 L495,68.52 L500,70.79 L505,74.78 L510,80.30 L515,87.13 L520,94.95 L525,103.43 L530,112.20 L535,120.87 L540,129.07 L545,136.43 L550,142.64 L555,147.42 L560,150.57 L565,151.94 L570,151.48 L575,149.21 L580,145.22 L585,139.70 L590,132.87 L595,125.05 L600,116.57 L605,107.80 L610,99.13 L615,90.93 L620,83.57 L625,77.36 L630,72.58 L635,69.43;M35,71.20 L40,68.70 L45,68.01 L50,69.16 L55,72.09 L60,76.68 L65,82.72 L70,89.96 L75,98.07 L80,106.70 L85,115.48 L90,124.02 L95,131.94 L100,138.91 L105,144.61 L110,148.80 L115,151.30 L120,151.99 L125,150.84 L130,147.91 L135,143.32 L140,137.28 L145,130.04 L150,121.93 L155,113.30 L160,104.52 L165,95.98 L170,88.06 L175,81.09 L180,75.39 L185,71.20 L190,68.70 L195,68.01 L200,69.16 L205,72.09 L210,76.68 L215,82.72 L220,89.96 L225,98.07 L230,106.70 L235,115.48 L240,124.02 L245,131.94 L250,138.91 L255,144.61 L260,148.80 L265,151.30 L270,151.99 L275,150.84 L280,147.91 L285,143.32 L290,137.28 L295,130.04 L300,121.93 L305,113.30 L310,104.52 L315,95.98 L320,88.06 L325,81.09 L330,75.39 L335,71.20 L340,68.70 L345,68.01 L350,69.16 L355,72.09 L360,76.68 L365,82.72 L370,89.96 L375,98.07 L380,106.70 L385,115.48 L390,124.02 L395,131.94 L400,138.91 L405,144.61 L410,148.80 L415,151.30 L420,151.99 L425,150.84 L430,147.91 L435,143.32 L440,137.28 L445,130.04 L450,121.93 L455,113.30 L460,104.52 L465,95.98 L470,88.06 L475,81.09 L480,75.39 L485,71.20 L490,68.70 L495,68.01 L500,69.16 L505,72.09 L510,76.68 L515,82.72 L520,89.96 L525,98.07 L530,106.70 L535,115.48 L540,124.02 L545,131.94 L550,138.91 L555,144.61 L560,148.80 L565,151.30 L570,151.99 L575,150.84 L580,147.91 L585,143.32 L590,137.28 L595,130.04 L600,121.93 L605,113.30 L610,104.52 L615,95.98 L620,88.06 L625,81.09 L630,75.39 L635,71.20;M35,73.63 L40,70.06 L45,68.23 L50,68.23 L55,70.06 L60,73.63 L65,78.79 L70,85.31 L75,92.92 L80,101.27 L85,110.00 L90,118.73 L95,127.08 L100,134.69 L105,141.21 L110,146.37 L115,149.94 L120,151.77 L125,151.77 L130,149.94 L135,146.37 L140,141.21 L145,134.69 L150,127.08 L155,118.73 L160,110.00 L165,101.27 L170,92.92 L175,85.31 L180,78.79 L185,73.63 L190,70.06 L195,68.23 L200,68.23 L205,70.06 L210,73.63 L215,78.79 L220,85.31 L225,92.92 L230,101.27 L235,110.00 L240,118.73 L245,127.08 L250,134.69 L255,141.21 L260,146.37 L265,149.94 L270,151.77 L275,151.77 L280,149.94 L285,146.37 L290,141.21 L295,134.69 L300,127.08 L305,118.73 L310,110.00 L315,101.27 L320,92.92 L325,85.31 L330,78.79 L335,73.63 L340,70.06 L345,68.23 L350,68.23 L355,70.06 L360,73.63 L365,78.79 L370,85.31 L375,92.92 L380,101.27 L385,110.00 L390,118.73 L395,127.08 L400,134.69 L405,141.21 L410,146.37 L415,149.94 L420,151.77 L425,151.77 L430,149.94 L435,146.37 L440,141.21 L445,134.69 L450,127.08 L455,118.73 L460,110.00 L465,101.27 L470,92.92 L475,85.31 L480,78.79 L485,73.63 L490,70.06 L495,68.23 L500,68.23 L505,70.06 L510,73.63 L515,78.79 L520,85.31 L525,92.92 L530,101.27 L535,110.00 L540,118.73 L545,127.08 L550,134.69 L555,141.21 L560,146.37 L565,149.94 L570,151.77 L575,151.77 L580,149.94 L585,146.37 L590,141.21 L595,134.69 L600,127.08 L605,118.73 L610,110.00 L615,101.27 L620,92.92 L625,85.31 L630,78.79 L635,73.63;M35,76.68 L40,72.09 L45,69.16 L50,68.01 L55,68.70 L60,71.20 L65,75.39 L70,81.09 L75,88.06 L80,95.98 L85,104.52 L90,113.30 L95,121.93 L100,130.04 L105,137.28 L110,143.32 L115,147.91 L120,150.84 L125,151.99 L130,151.30 L135,148.80 L140,144.61 L145,138.91 L150,131.94 L155,124.02 L160,115.48 L165,106.70 L170,98.07 L175,89.96 L180,82.72 L185,76.68 L190,72.09 L195,69.16 L200,68.01 L205,68.70 L210,71.20 L215,75.39 L220,81.09 L225,88.06 L230,95.98 L235,104.52 L240,113.30 L245,121.93 L250,130.04 L255,137.28 L260,143.32 L265,147.91 L270,150.84 L275,151.99 L280,151.30 L285,148.80 L290,144.61 L295,138.91 L300,131.94 L305,124.02 L310,115.48 L315,106.70 L320,98.07 L325,89.96 L330,82.72 L335,76.68 L340,72.09 L345,69.16 L350,68.01 L355,68.70 L360,71.20 L365,75.39 L370,81.09 L375,88.06 L380,95.98 L385,104.52 L390,113.30 L395,121.93 L400,130.04 L405,137.28 L410,143.32 L415,147.91 L420,150.84 L425,151.99 L430,151.30 L435,148.80 L440,144.61 L445,138.91 L450,131.94 L455,124.02 L460,115.48 L465,106.70 L470,98.07 L475,89.96 L480,82.72 L485,76.68 L490,72.09 L495,69.16 L500,68.01 L505,68.70 L510,71.20 L515,75.39 L520,81.09 L525,88.06 L530,95.98 L535,104.52 L540,113.30 L545,121.93 L550,130.04 L555,137.28 L560,143.32 L565,147.91 L570,150.84 L575,151.99 L580,151.30 L585,148.80 L590,144.61 L595,138.91 L600,131.94 L605,124.02 L610,115.48 L615,106.70 L620,98.07 L625,89.96 L630,82.72 L635,76.68;M35,80.30 L40,74.78 L45,70.79 L50,68.52 L55,68.06 L60,69.43 L65,72.58 L70,77.36 L75,83.57 L80,90.93 L85,99.13 L90,107.80 L95,116.57 L100,125.05 L105,132.87 L110,139.70 L115,145.22 L120,149.21 L125,151.48 L130,151.94 L135,150.57 L140,147.42 L145,142.64 L150,136.43 L155,129.07 L160,120.87 L165,112.20 L170,103.43 L175,94.95 L180,87.13 L185,80.30 L190,74.78 L195,70.79 L200,68.52 L205,68.06 L210,69.43 L215,72.58 L220,77.36 L225,83.57 L230,90.93 L235,99.13 L240,107.80 L245,116.57 L250,125.05 L255,132.87 L260,139.70 L265,145.22 L270,149.21 L275,151.48 L280,151.94 L285,150.57 L290,147.42 L295,142.64 L300,136.43 L305,129.07 L310,120.87 L315,112.20 L320,103.43 L325,94.95 L330,87.13 L335,80.30 L340,74.78 L345,70.79 L350,68.52 L355,68.06 L360,69.43 L365,72.58 L370,77.36 L375,83.57 L380,90.93 L385,99.13 L390,107.80 L395,116.57 L400,125.05 L405,132.87 L410,139.70 L415,145.22 L420,149.21 L425,151.48 L430,151.94 L435,150.57 L440,147.42 L445,142.64 L450,136.43 L455,129.07 L460,120.87 L465,112.20 L470,103.43 L475,94.95 L480,87.13 L485,80.30 L490,74.78 L495,70.79 L500,68.52 L505,68.06 L510,69.43 L515,72.58 L520,77.36 L525,83.57 L530,90.93 L535,99.13 L540,107.80 L545,116.57 L550,125.05 L555,132.87 L560,139.70 L565,145.22 L570,149.21 L575,151.48 L580,151.94 L585,150.57 L590,147.42 L595,142.64 L600,136.43 L605,129.07 L610,120.87 L615,112.20 L620,103.43 L625,94.95 L630,87.13 L635,80.30;M35,84.43 L40,78.06 L45,73.09 L50,69.73 L55,68.13 L60,68.36 L65,70.41 L70,74.19 L75,79.53 L80,86.21 L85,93.93 L90,102.35 L95,111.10 L100,119.80 L105,128.08 L110,135.57 L115,141.94 L120,146.91 L125,150.27 L130,151.87 L135,151.64 L140,149.59 L145,145.81 L150,140.47 L155,133.79 L160,126.07 L165,117.65 L170,108.90 L175,100.20 L180,91.92 L185,84.43 L190,78.06 L195,73.09 L200,69.73 L205,68.13 L210,68.36 L215,70.41 L220,74.19 L225,79.53 L230,86.21 L235,93.93 L240,102.35 L245,111.10 L250,119.80 L255,128.08 L260,135.57 L265,141.94 L270,146.91 L275,150.27 L280,151.87 L285,151.64 L290,149.59 L295,145.81 L300,140.47 L305,133.79 L310,126.07 L315,117.65 L320,108.90 L325,100.20 L330,91.92 L335,84.43 L340,78.06 L345,73.09 L350,69.73 L355,68.13 L360,68.36 L365,70.41 L370,74.19 L375,79.53 L380,86.21 L385,93.93 L390,102.35 L395,111.10 L400,119.80 L405,128.08 L410,135.57 L415,141.94 L420,146.91 L425,150.27 L430,151.87 L435,151.64 L440,149.59 L445,145.81 L450,140.47 L455,133.79 L460,126.07 L465,117.65 L470,108.90 L475,100.20 L480,91.92 L485,84.43 L490,78.06 L495,73.09 L500,69.73 L505,68.13 L510,68.36 L515,70.41 L520,74.19 L525,79.53 L530,86.21 L535,93.93 L540,102.35 L545,111.10 L550,119.80 L555,128.08 L560,135.57 L565,141.94 L570,146.91 L575,150.27 L580,151.87 L585,151.64 L590,149.59 L595,145.81 L600,140.47 L605,133.79 L610,126.07 L615,117.65 L620,108.90 L625,100.20 L630,91.92 L635,84.43;M35,89.00 L40,81.90 L45,76.02 L50,71.63 L55,68.92 L60,68.00 L65,68.92 L70,71.63 L75,76.02 L80,81.90 L85,89.00 L90,97.02 L95,105.61 L100,114.39 L105,122.98 L110,131.00 L115,138.10 L120,143.98 L125,148.37 L130,151.08 L135,152.00 L140,151.08 L145,148.37 L150,143.98 L155,138.10 L160,131.00 L165,122.98 L170,114.39 L175,105.61 L180,97.02 L185,89.00 L190,81.90 L195,76.02 L200,71.63 L205,68.92 L210,68.00 L215,68.92 L220,71.63 L225,76.02 L230,81.90 L235,89.00 L240,97.02 L245,105.61 L250,114.39 L255,122.98 L260,131.00 L265,138.10 L270,143.98 L275,148.37 L280,151.08 L285,152.00 L290,151.08 L295,148.37 L300,143.98 L305,138.10 L310,131.00 L315,122.98 L320,114.39 L325,105.61 L330,97.02 L335,89.00 L340,81.90 L345,76.02 L350,71.63 L355,68.92 L360,68.00 L365,68.92 L370,71.63 L375,76.02 L380,81.90 L385,89.00 L390,97.02 L395,105.61 L400,114.39 L405,122.98 L410,131.00 L415,138.10 L420,143.98 L425,148.37 L430,151.08 L435,152.00 L440,151.08 L445,148.37 L450,143.98 L455,138.10 L460,131.00 L465,122.98 L470,114.39 L475,105.61 L480,97.02 L485,89.00 L490,81.90 L495,76.02 L500,71.63 L505,68.92 L510,68.00 L515,68.92 L520,71.63 L525,76.02 L530,81.90 L535,89.00 L540,97.02 L545,105.61 L550,114.39 L555,122.98 L560,131.00 L565,138.10 L570,143.98 L575,148.37 L580,151.08 L585,152.00 L590,151.08 L595,148.37 L600,143.98 L605,138.10 L610,131.00 L615,122.98 L620,114.39 L625,105.61 L630,97.02 L635,89.00;M35,93.93 L40,86.21 L45,79.53 L50,74.19 L55,70.41 L60,68.36 L65,68.13 L70,69.73 L75,73.09 L80,78.06 L85,84.43 L90,91.92 L95,100.20 L100,108.90 L105,117.65 L110,126.07 L115,133.79 L120,140.47 L125,145.81 L130,149.59 L135,151.64 L140,151.87 L145,150.27 L150,146.91 L155,141.94 L160,135.57 L165,128.08 L170,119.80 L175,111.10 L180,102.35 L185,93.93 L190,86.21 L195,79.53 L200,74.19 L205,70.41 L210,68.36 L215,68.13 L220,69.73 L225,73.09 L230,78.06 L235,84.43 L240,91.92 L245,100.20 L250,108.90 L255,117.65 L260,126.07 L265,133.79 L270,140.47 L275,145.81 L280,149.59 L285,151.64 L290,151.87 L295,150.27 L300,146.91 L305,141.94 L310,135.57 L315,128.08 L320,119.80 L325,111.10 L330,102.35 L335,93.93 L340,86.21 L345,79.53 L350,74.19 L355,70.41 L360,68.36 L365,68.13 L370,69.73 L375,73.09 L380,78.06 L385,84.43 L390,91.92 L395,100.20 L400,108.90 L405,117.65 L410,126.07 L415,133.79 L420,140.47 L425,145.81 L430,149.59 L435,151.64 L440,151.87 L445,150.27 L450,146.91 L455,141.94 L460,135.57 L465,128.08 L470,119.80 L475,111.10 L480,102.35 L485,93.93 L490,86.21 L495,79.53 L500,74.19 L505,70.41 L510,68.36 L515,68.13 L520,69.73 L525,73.09 L530,78.06 L535,84.43 L540,91.92 L545,100.20 L550,108.90 L555,117.65 L560,126.07 L565,133.79 L570,140.47 L575,145.81 L580,149.59 L585,151.64 L590,151.87 L595,150.27 L600,146.91 L605,141.94 L610,135.57 L615,128.08 L620,119.80 L625,111.10 L630,102.35 L635,93.93;M35,99.13 L40,90.93 L45,83.57 L50,77.36 L55,72.58 L60,69.43 L65,68.06 L70,68.52 L75,70.79 L80,74.78 L85,80.30 L90,87.13 L95,94.95 L100,103.43 L105,112.20 L110,120.87 L115,129.07 L120,136.43 L125,142.64 L130,147.42 L135,150.57 L140,151.94 L145,151.48 L150,149.21 L155,145.22 L160,139.70 L165,132.87 L170,125.05 L175,116.57 L180,107.80 L185,99.13 L190,90.93 L195,83.57 L200,77.36 L205,72.58 L210,69.43 L215,68.06 L220,68.52 L225,70.79 L230,74.78 L235,80.30 L240,87.13 L245,94.95 L250,103.43 L255,112.20 L260,120.87 L265,129.07 L270,136.43 L275,142.64 L280,147.42 L285,150.57 L290,151.94 L295,151.48 L300,149.21 L305,145.22 L310,139.70 L315,132.87 L320,125.05 L325,116.57 L330,107.80 L335,99.13 L340,90.93 L345,83.57 L350,77.36 L355,72.58 L360,69.43 L365,68.06 L370,68.52 L375,70.79 L380,74.78 L385,80.30 L390,87.13 L395,94.95 L400,103.43 L405,112.20 L410,120.87 L415,129.07 L420,136.43 L425,142.64 L430,147.42 L435,150.57 L440,151.94 L445,151.48 L450,149.21 L455,145.22 L460,139.70 L465,132.87 L470,125.05 L475,116.57 L480,107.80 L485,99.13 L490,90.93 L495,83.57 L500,77.36 L505,72.58 L510,69.43 L515,68.06 L520,68.52 L525,70.79 L530,74.78 L535,80.30 L540,87.13 L545,94.95 L550,103.43 L555,112.20 L560,120.87 L565,129.07 L570,136.43 L575,142.64 L580,147.42 L585,150.57 L590,151.94 L595,151.48 L600,149.21 L605,145.22 L610,139.70 L615,132.87 L620,125.05 L625,116.57 L630,107.80 L635,99.13;M35,104.52 L40,95.98 L45,88.06 L50,81.09 L55,75.39 L60,71.20 L65,68.70 L70,68.01 L75,69.16 L80,72.09 L85,76.68 L90,82.72 L95,89.96 L100,98.07 L105,106.70 L110,115.48 L115,124.02 L120,131.94 L125,138.91 L130,144.61 L135,148.80 L140,151.30 L145,151.99 L150,150.84 L155,147.91 L160,143.32 L165,137.28 L170,130.04 L175,121.93 L180,113.30 L185,104.52 L190,95.98 L195,88.06 L200,81.09 L205,75.39 L210,71.20 L215,68.70 L220,68.01 L225,69.16 L230,72.09 L235,76.68 L240,82.72 L245,89.96 L250,98.07 L255,106.70 L260,115.48 L265,124.02 L270,131.94 L275,138.91 L280,144.61 L285,148.80 L290,151.30 L295,151.99 L300,150.84 L305,147.91 L310,143.32 L315,137.28 L320,130.04 L325,121.93 L330,113.30 L335,104.52 L340,95.98 L345,88.06 L350,81.09 L355,75.39 L360,71.20 L365,68.70 L370,68.01 L375,69.16 L380,72.09 L385,76.68 L390,82.72 L395,89.96 L400,98.07 L405,106.70 L410,115.48 L415,124.02 L420,131.94 L425,138.91 L430,144.61 L435,148.80 L440,151.30 L445,151.99 L450,150.84 L455,147.91 L460,143.32 L465,137.28 L470,130.04 L475,121.93 L480,113.30 L485,104.52 L490,95.98 L495,88.06 L500,81.09 L505,75.39 L510,71.20 L515,68.70 L520,68.01 L525,69.16 L530,72.09 L535,76.68 L540,82.72 L545,89.96 L550,98.07 L555,106.70 L560,115.48 L565,124.02 L570,131.94 L575,138.91 L580,144.61 L585,148.80 L590,151.30 L595,151.99 L600,150.84 L605,147.91 L610,143.32 L615,137.28 L620,130.04 L625,121.93 L630,113.30 L635,104.52;M35,110.00 L40,101.27 L45,92.92 L50,85.31 L55,78.79 L60,73.63 L65,70.06 L70,68.23 L75,68.23 L80,70.06 L85,73.63 L90,78.79 L95,85.31 L100,92.92 L105,101.27 L110,110.00 L115,118.73 L120,127.08 L125,134.69 L130,141.21 L135,146.37 L140,149.94 L145,151.77 L150,151.77 L155,149.94 L160,146.37 L165,141.21 L170,134.69 L175,127.08 L180,118.73 L185,110.00 L190,101.27 L195,92.92 L200,85.31 L205,78.79 L210,73.63 L215,70.06 L220,68.23 L225,68.23 L230,70.06 L235,73.63 L240,78.79 L245,85.31 L250,92.92 L255,101.27 L260,110.00 L265,118.73 L270,127.08 L275,134.69 L280,141.21 L285,146.37 L290,149.94 L295,151.77 L300,151.77 L305,149.94 L310,146.37 L315,141.21 L320,134.69 L325,127.08 L330,118.73 L335,110.00 L340,101.27 L345,92.92 L350,85.31 L355,78.79 L360,73.63 L365,70.06 L370,68.23 L375,68.23 L380,70.06 L385,73.63 L390,78.79 L395,85.31 L400,92.92 L405,101.27 L410,110.00 L415,118.73 L420,127.08 L425,134.69 L430,141.21 L435,146.37 L440,149.94 L445,151.77 L450,151.77 L455,149.94 L460,146.37 L465,141.21 L470,134.69 L475,127.08 L480,118.73 L485,110.00 L490,101.27 L495,92.92 L500,85.31 L505,78.79 L510,73.63 L515,70.06 L520,68.23 L525,68.23 L530,70.06 L535,73.63 L540,78.79 L545,85.31 L550,92.92 L555,101.27 L560,110.00 L565,118.73 L570,127.08 L575,134.69 L580,141.21 L585,146.37 L590,149.94 L595,151.77 L600,151.77 L605,149.94 L610,146.37 L615,141.21 L620,134.69 L625,127.08 L630,118.73 L635,110.00\" dur=\"2.4s\" repeatCount=\"indefinite\"/></path><circle cx=\"260\" cy=\"110.00\" r=\"7\" fill=\"#f59e0b\" stroke=\"white\" stroke-width=\"2\"><animate attributeName=\"cy\" values=\"110.00;104.52;99.13;93.93;89.00;84.43;80.30;76.68;73.63;71.20;69.43;68.36;68.00;68.36;69.43;71.20;73.63;76.68;80.30;84.43;89.00;93.93;99.13;104.52;110.00;115.48;120.87;126.07;131.00;135.57;139.70;143.32;146.37;148.80;150.57;151.64;152.00;151.64;150.57;148.80;146.37;143.32;139.70;135.57;131.00;126.07;120.87;115.48;110.00\" dur=\"2.4s\" repeatCount=\"indefinite\"/></circle><text x=\"260\" y=\"181\" text-anchor=\"middle\">Titik tali bergetar naik-turun</text><text x=\"335\" y=\"210\" text-anchor=\"middle\">Arah getar tegak lurus terhadap arah rambat</text></g></svg><figcaption style=\"font-size:.85rem;text-align:center\">Amati titik kuning: titik tali tidak ikut berpindah ke kanan.</figcaption></figure></div></article>\n    <h3 class=\"wm-chip\">Gelombang Longitudinal</h3>\n    <article class=\"wm-card wm-wide-card\"><h3>🔎 Coba Perhatikan!</h3><p>\"Pernahkah kamu bermain dengan pegas atau mainan slinky? Ketika pegas didorong dan ditarik searah panjangnya, akan terbentuk bagian yang merapat dan merenggang. Nah, tahukah kamu bahwa gerakan tersebut merupakan contoh gelombang longitudinal?\"</p><div class=\"wm-orange\">Gelombang longitudinal adalah gelombang yang arah getaran partikel mediumnya sejajar dengan arah perambatan gelombang.</div><div class=\"wm-grid-2 wm-visual-text\"><div><h3>Ciri-ciri gelombang longitudinal:</h3><ul><li>Memiliki rapatan dan renggangan.</li><li>Arah getaran sejajar dengan arah rambat.</li><li>Contohnya adalah gelombang bunyi di udara dan gelombang longitudinal pada pegas.</li></ul></div><figure class=\"wm-image\"><img src=\"./assets/images/images-031.webp\" alt=\"Ilustrasi gelombang longitudinal: rapatan, renggangan, arah rambat\" loading=\"lazy\"></figure></div></article>\n    <article class=\"wm-card\" id=\"wmSpeakerExample\"><h3>Contoh Gelombang Bunyi: Pengeras Suara</h3><div style=\"display:flex;flex-wrap:wrap;align-items:center;gap:16px\"><img alt=\"Animasi pengeras suara\" style=\"width:360px;max-width:100%;border-radius:12px;display:block\" src=\"./assets/images/images-032.gif\"><div style=\"flex:1 1 230px;min-width:0\"><p>Pengeras suara menghasilkan bunyi melalui getaran membran. Getaran ini menimbulkan rapatan dan renggangan udara yang merambat hingga ke telinga.</p><p><strong>Gelombang bunyi di udara termasuk gelombang longitudinal</strong> karena arah getaran partikel udara sejajar dengan arah rambat gelombang.</p></div></div></article><article class=\"wm-card wm-question\" id=\"wmQuizArah\"><p>Sekarang kamu sudah mengetahui dua jenis gelombang berdasarkan arah getarannya. Coba ingat kembali! Jika sebuah tali digerakkan naik-turun, sedangkan gelombangnya merambat ke samping, termasuk jenis gelombang apakah itu?</p><h3>Ayo, pilih jawabanmu!</h3><fieldset class=\"wm-options\"><legend class=\"wm-sr-only\">Jenis gelombang berdasarkan arah getaran</legend><label><input type=\"radio\" name=\"wmArahAnswer\" value=\"transversal\"> Gelombang transversal</label><label><input type=\"radio\" name=\"wmArahAnswer\" value=\"longitudinal\"> Gelombang longitudinal</label><label><input type=\"radio\" name=\"wmArahAnswer\" value=\"elektromagnetik\"> Gelombang elektromagnetik</label></fieldset><button class=\"wm-check\" type=\"button\" onclick=\"wmCheckQuiz('arah')\">Periksa Jawaban</button><div class=\"wm-feedback\" role=\"status\" aria-live=\"polite\" hidden></div></article>\n  </section>\n\n  <!-- Gambar 8: bagian-bagian gelombang -->\n  <section class=\"wm-section\" data-wm-section=\"bagian\" id=\"wmBagian\">\n    <div class=\"wm-section-banner\">PUNCAK, LEMBAH, AMPLITUDO, DAN PANJANG GELOMBANG</div>\n    <article class=\"wm-card wm-wide-card\"><p><strong>Gelombang transversal memiliki beberapa bagian penting yang harus dipahami.</strong></p><div class=\"wm-grid-2 wm-visual-text\"><div><h3>Puncak Gelombang</h3><p>Puncak gelombang adalah titik tertinggi gelombang di atas posisi keseimbangan.</p><h3>Lembah Gelombang</h3><p>Lembah gelombang adalah titik terendah gelombang di bawah posisi keseimbangan.</p><h3>Amplitudo Gelombang</h3><p>Amplitudo adalah simpangan maksimum dari posisi keseimbangan.</p><p>Amplitudo dilambangkan dengan huruf A dan memiliki satuan meter (m) dalam Sistem Internasional.</p><h3>Panjang Gelombang</h3><p>Panjang gelombang adalah jarak antara dua titik terdekat yang memiliki fase getaran sama.</p><p>Panjang gelombang dilambangkan dengan huruf Yunani λ (lambda) dengan satuan meter (m).</p></div><figure class=\"wm-image\"><img src=\"./assets/images/images-033.webp\" alt=\"Puncak, lembah, amplitudo A, panjang gelombang lambda dan garis keseimbangan\" loading=\"lazy\"></figure></div></article>\n  </section>\n\n  <!-- Gambar 9, 10 dan 11: rumus dan contoh soal -->\n  <section class=\"wm-section\" data-wm-section=\"rumus\" id=\"wmRumus\">\n    <div class=\"wm-section-banner\">FREKUENSI, PERIODE, DAN CEPAT RAMBAT GELOMBANG</div>\n    <h3 class=\"wm-chip\">Frekuensi Gelombang</h3>\n    <article class=\"wm-card wm-text-card\"><p>Bayangkan kamu menggerakkan ujung tali naik-turun sebanyak 10 getaran lengkap dalam waktu 5 detik. Menurutmu, berapa getaran yang terjadi setiap detiknya? Nah, untuk mengetahuinya, kita dapat menggunakan rumus frekuensi!</p></article>\n    <div class=\"wm-orange\">Frekuensi adalah banyaknya getaran atau gelombang lengkap yang terjadi dalam satu detik.</div>\n    <div class=\"wm-grid-2\"><article class=\"wm-card wm-formula-card\"><h3>Rumus :</h3><img src=\"./assets/images/images-034.webp\" alt=\"Rumus frekuensi f = n dibagi t\" loading=\"lazy\"><p>Keterangan:</p><ul><li>f = frekuensi (Hz)</li><li>n = jumlah getaran atau gelombang lengkap</li><li>t = waktu (s)</li></ul></article><article class=\"wm-card wm-formula-card\"><h3>Contoh soal</h3><p>Sebuah tali menghasilkan 20 gelombang lengkap dalam waktu 5 detik. Berapakah frekuensinya?</p><p>Diketahui: <em>n</em> = 20, <em>t</em> = 5 detik.</p><img src=\"./assets/images/images-035.webp\" alt=\"f = 20 dibagi 5 = 4 Hz\" loading=\"lazy\"></article></div>\n    <h3 class=\"wm-chip\">Frekuensi Periode</h3>\n    <article class=\"wm-card wm-text-card\"><p>Jika frekuensi menunjukkan banyaknya getaran setiap detik, lalu bagaimana cara mengetahui waktu yang dibutuhkan untuk melakukan satu getaran? Tenang, kita bisa menghitungnya menggunakan rumus periode. Yuk, coba contoh soalnya !!</p></article>\n    <div class=\"wm-orange\">Periode adalah waktu yang dibutuhkan untuk melakukan satu getaran atau menghasilkan satu gelombang lengkap.</div>\n    <div class=\"wm-grid-2\"><article class=\"wm-card wm-formula-card\"><h3>Rumus :</h3><img src=\"./assets/images/images-036.webp\" alt=\"Rumus periode T = t dibagi n = 1 dibagi f\" loading=\"lazy\"><p>Keterangan:</p><ul><li>T = periode (s)</li><li>t = waktu (s)</li><li>n = jumlah getaran</li><li>f = frekuensi (Hz)</li><li>Contoh soal:</li></ul></article><article class=\"wm-card wm-formula-card\"><h3>Contoh soal</h3><p>Sebuah gelombang memiliki frekuensi 5 Hz. Berapakah periodenya?</p><img src=\"./assets/images/images-037.webp\" alt=\"T = 1 dibagi 5 = 0,2 s\" loading=\"lazy\"><p>Jadi, periode gelombang adalah 0,2 detik.</p></article></div>\n    <h3 class=\"wm-chip\">Cepat Rambat Gelombang</h3>\n    <article class=\"wm-card wm-text-card\"><p>Pernahkah kamu memperhatikan riak air yang menyebar setelah sebuah batu dijatuhkan? Riak tersebut membutuhkan waktu untuk bergerak dari satu tempat ke tempat lain. Nah, seberapa cepat gelombang itu merambat? Kita bisa menghitungnya dengan rumus cepat rambat gelombang !!</p></article>\n    <div class=\"wm-orange\">Cepat rambat gelombang adalah jarak yang ditempuh gelombang dalam setiap satuan waktu.</div>\n    <div class=\"wm-grid-2\"><article class=\"wm-card wm-formula-card\"><h3>Keterangan :</h3><ul><li>v = cepat rambat gelombang (m/s)</li><li>λ = panjang gelombang (m)</li><li>f = frekuensi (Hz)</li></ul></article><article class=\"wm-card wm-formula-card\"><h3>Contoh soal</h3><p>Sebuah gelombang memiliki panjang gelombang 2 meter dan frekuensi 3 Hz. Tentukan cepat rambat gelombang tersebut!</p><p>Diketahui: λ = 2 m dan <em>f</em> = 3 Hz.</p><img src=\"./assets/images/images-038.webp\" alt=\"v = 2 kali 3 = 6 meter per detik\" loading=\"lazy\"><p>Jadi, periode gelombang adalah 0,2 detik.</p></article></div>\n  </section>\n\n  <!-- Gambar 12: latihan dan ajakan bereksperimen -->\n  <section class=\"wm-section\" data-wm-section=\"latihan\" id=\"wmLatihan\">\n    <article class=\"wm-card wm-question\" id=\"wmQuizFrekuensi\"><h3>✎ Sekarang Giliranmu!</h3><p>Sebuah tali menghasilkan 12 getaran lengkap dalam waktu 4 detik. Berapakah frekuensi getarannya?</p><fieldset class=\"wm-options\"><legend class=\"wm-sr-only\">Jawaban frekuensi gelombang</legend><label><input type=\"radio\" name=\"wmFrekuensiAnswer\" value=\"2\"> 2 Hz</label><label><input type=\"radio\" name=\"wmFrekuensiAnswer\" value=\"3\"> 3 Hz</label><label><input type=\"radio\" name=\"wmFrekuensiAnswer\" value=\"4\"> 4 Hz</label><label><input type=\"radio\" name=\"wmFrekuensiAnswer\" value=\"6\"> 6 Hz</label></fieldset><button class=\"wm-check\" type=\"button\" onclick=\"wmCheckQuiz('frekuensi')\">Periksa Jawaban</button><div class=\"wm-feedback\" role=\"status\" aria-live=\"polite\" hidden></div></article>\n    <h3 class=\"wm-chip wm-experiment-chip\">▶ Saatnya Bereksperimen</h3>\n    <article class=\"wm-card wm-text-card\"><p>Setelah mempelajari pengertian dan jenis-jenis gelombang, sekarang saatnya kamu mencoba sendiri! Melalui simulasi SainsLab, kamu dapat menggerakkan tali, mengubah amplitudo, mengatur frekuensi, dan mengamati bagaimana gelombang merambat. Siap untuk mencoba?</p><button type=\"button\" class=\"wm-sim-button\" onclick=\"openTopic('simulasi','gelombang')\">Buka Simulasi Gelombang <span aria-hidden=\"true\">→</span></button></article>\n  </section>\n  <div class=\"wm-end\"><button type=\"button\" onclick=\"wmFilter('all')\">↺ Tampilkan Semua Materi Gelombang</button></div>\n</div>\n";}

function wmFilter(section){
  const root=document.getElementById('wmRoot');
  if(!root)return;
  root.querySelectorAll('[data-wm-section]').forEach(el=>{
    el.hidden=section!=='all'&&el.getAttribute('data-wm-section')!==section;
  });
  const select=root.querySelector('.wm-nav-select');
  if(select)select.value=section;
  root.querySelectorAll('[data-wm-filter]').forEach(btn=>{
    const selected=btn.getAttribute('data-wm-filter')===section;
    btn.classList.toggle('active',selected);
    btn.setAttribute('aria-pressed',selected?'true':'false');
  });
  root.querySelector('.wm-nav').scrollIntoView({behavior:'smooth',block:'start'});
}
function wmCheckQuiz(kind){
  const box=document.getElementById(kind==='arah'?'wmQuizArah':'wmQuizFrekuensi');
  if(!box)return;
  const name=kind==='arah'?'wmArahAnswer':'wmFrekuensiAnswer';
  const answer=box.querySelector('input[name="'+name+'"]:checked');
  const feedback=box.querySelector('.wm-feedback');
  feedback.hidden=false;
  feedback.className='wm-feedback';
  if(!answer){
    feedback.classList.add('pending');
    feedback.textContent='Pilih salah satu jawaban terlebih dahulu.';
    return;
  }
  if(kind==='arah'){
    const correct=answer.value==='transversal';
    feedback.classList.add(correct?'correct':'incorrect');
    feedback.textContent=(correct?'✓ Tepat! ':'Belum tepat. ')+ 'Arah getaran tali tegak lurus terhadap arah rambat gelombang.';
  }else{
    const correct=answer.value==='3';
    feedback.classList.add(correct?'correct':'incorrect');
    feedback.textContent=(correct?'✓ Tepat!':'Belum tepat, yuk pelajari pembahasannya!')+'\nFrekuensi = jumlah getaran ÷ waktu = 12 ÷ 4 = 3 Hz.';
  }
}

function gmFilter(section){if(section!=='all'&&section!=='pengertian')ggStop();
  const root=document.getElementById('gmRoot');
  if(!root)return;
  const allowed=['all','tokoh','pengertian','amplitudo','frekuensi','contoh'];
  if(!allowed.includes(section))section='all';
  root.querySelectorAll('[data-gm-section]').forEach(el=>{
    el.hidden=section!=='all'&&el.getAttribute('data-gm-section')!==section;
  });
  const select=root.querySelector('.wm-nav-select');
  if(select)select.value=section;
  root.querySelectorAll('[data-gm-filter]').forEach(btn=>{
    const selected=btn.getAttribute('data-gm-filter')===section;
    btn.classList.toggle('active',selected);
    btn.setAttribute('aria-pressed',selected?'true':'false');
  });
  const nav=root.querySelector('.wm-nav');
  if(nav)nav.scrollIntoView({behavior:'smooth',block:'start'});
}

function getGetaranMaterial(){return `
<div class="wm-root gm-root" id="gmRoot">
  <div class="wm-intro">
    <div><h2>Belajar Getaran</h2><p>Geser ke bawah untuk membaca seluruh materi getaran yang sudah disusun</p></div>
    <span class="wm-scroll-hint">↓ Gulir untuk belajar</span>
  </div>
  <div class="wm-nav" id="gmNav" aria-label="Pilih submateri getaran">
    <div class="wm-nav-label">Pilih materi yang ingin dipelajari:</div>
    <select class="wm-nav-select" aria-label="Pilih submateri getaran" onchange="gmFilter(this.value)">
      <option value="all">Semua Materi</option>
      <option value="tokoh">Tokoh Getaran</option>
      <option value="pengertian">Pengertian Getaran</option>
      <option value="amplitudo">Amplitudo &amp; Periode</option>
      <option value="frekuensi">Frekuensi &amp; Hubungan Periode</option>
      <option value="contoh">Contoh Soal Getaran</option>
    </select>
    <div class="wm-nav-options">
      <button type="button" class="wm-nav-btn active" data-gm-filter="all" aria-pressed="true" onclick="gmFilter('all')">Semua Materi</button>
      <button type="button" class="wm-nav-btn" data-gm-filter="tokoh" aria-pressed="false" onclick="gmFilter('tokoh')">Tokoh Getaran</button>
      <button type="button" class="wm-nav-btn" data-gm-filter="pengertian" aria-pressed="false" onclick="gmFilter('pengertian')">Pengertian Getaran</button>
      <button type="button" class="wm-nav-btn" data-gm-filter="amplitudo" aria-pressed="false" onclick="gmFilter('amplitudo')">Amplitudo &amp; Periode</button>
      <button type="button" class="wm-nav-btn" data-gm-filter="frekuensi" aria-pressed="false" onclick="gmFilter('frekuensi')">Frekuensi &amp; Hubungan Periode</button>
      <button type="button" class="wm-nav-btn" data-gm-filter="contoh" aria-pressed="false" onclick="gmFilter('contoh')">Contoh Soal Getaran</button>
    </div>
  </div>
  <div class="material-story gm-story">

  <section data-gm-section="tokoh" id="tokohGetaran" class="material-section">
    <article class="story-card story-soft">
      <div class="story-chip">GETARAN</div>
      <h2>Galileo Galilei – Getaran dan Bandul</h2>
      <p>Salah satu tokoh penting dalam perkembangan kajian getaran adalah <b>Galileo Galilei (1564–1642)</b>. Galileo mengamati gerakan bandul dan mempelajari keteraturan waktu ayunannya.</p>
      <p>Dari pengamatannya berkembang konsep <b>isokronisme bandul</b>, yaitu bahwa untuk simpangan kecil, waktu yang diperlukan bandul untuk berayun relatif tetap. Kajian tersebut menjadi salah satu dasar penting dalam pembahasan gerak periodik dan pengukuran waktu menggunakan bandul.</p>
      <div class="caption-box">Tokoh ini membantu menjelaskan bahwa gerak ayunan bandul merupakan contoh nyata getaran yang dapat diamati dalam kehidupan sehari-hari.</div>
    </article>
    <article class="story-card scientist-wrap">
      <div class="scientist-frame">
        <img class="scientist-photo" src="./assets/images/images-039.jpg" alt="Potret Galileo Galilei">
        <div class="scientist-caption">Galileo Galilei (1564–1642)</div>
      </div>
    </article>
  </section>

  <section data-gm-section="pengertian" id="pengertianGetaran" class="material-section">
    <article class="story-card story-soft">
      <div class="story-chip">GETARAN</div>
      <h2>Pengertian Getaran</h2>
      <p><b>Getaran</b> adalah gerak bolak-balik secara teratur melalui titik keseimbangan. Benda yang bergetar akan bergerak berulang kali melewati posisi keseimbangannya.</p>
      <h3>Contoh</h3>
      <p>Contoh getaran dalam kehidupan sehari-hari antara lain senar gitar yang dipetik, ayunan yang bergerak bolak-balik, penggaris yang salah satu ujungnya dijepit kemudian digetarkan, dan bandul jam yang bergerak ke kanan dan kiri.</p>
    </article>
<article class="story-card guitar-game" id="guitarGame"><div class="story-chip">BELAJAR SAMBIL BERMAIN</div><h2>Tebak Lagu dari Getaran Senar Gitar</h2><div class="gg-layout"><button type="button" id="ggPlayer" class="gg-player" onclick="ggPlay()" aria-expanded="false"><img id="ggStudentImage" src="./assets/images/images-008.gif" alt="Animasi pemain gitar"><span>Klik animasi gitar</span></button><div><p>Senar gitar yang dipetik bergetar dan menghasilkan gelombang bunyi. Frekuensi getaran menentukan tinggi rendahnya nada.</p><p id="ggStatus" role="status" aria-live="polite"></p><div id="ggColors" hidden><button type="button" style="background:#15803d;color:white" onclick="ggColor(1)">Hijau</button><button type="button" style="background:#facc15;color:#332600" onclick="ggColor(2)">Kuning</button><button type="button" style="background:#dc2626;color:white" onclick="ggColor(0)">Merah</button><button type="button" onclick="ggStop()">Hentikan audio</button></div><div id="ggAnswers" hidden><p>Apa judul lagu ini?</p><div class="gg-options"><button onclick="ggGuess(0)">Anugerah Terindah</button><button onclick="ggGuess(1)">Teh Hijau</button><button onclick="ggGuess(2)">Negoro Angin</button></div></div><p id="ggScore">Skor: 0/3</p><button onclick="ggReset()">Ulangi permainan</button></div></div></article>
    <article class="story-card pendulum-showcase">
      <div class="center-eq" style="font-size:28px">A → B → C → B → A</div>
      <div>
        <b>Keterangan:</b>
        <ul>
          <li><b>A</b> = titik simpangan maksimum kiri</li>
          <li><b>B</b> = titik keseimbangan</li>
          <li><b>C</b> = titik simpangan maksimum kanan</li>
        </ul>
        <p>Gerakan <b>A → B → C → B → A</b> disebut <b>satu getaran penuh</b>.</p>
      </div>
      <div class="swing-path" style="height:auto;min-height:0;display:block">
        <svg viewBox="0 0 340 245" role="img" aria-label="Bandul bergerak dari A kiri melalui B keseimbangan ke C kanan dan kembali ke A" style="display:block;width:100%;max-width:460px;height:auto;margin:auto">
          <rect x="65" y="20" width="210" height="13" rx="2" fill="#0e428c"/>
          <g stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="5 5" fill="none">
            <path d="M170 33 L87.4 151 M170 33 L170 177 M170 33 L252.6 151"/>
            <path d="M87.4 151 A144 144 0 0 0 252.6 151"/>
            <circle cx="87.4" cy="151" r="13"/><circle cx="170" cy="177" r="13"/><circle cx="252.6" cy="151" r="13"/>
          </g>
          <g transform="rotate(35 170 33)">
            <animateTransform attributeName="transform" type="rotate" values="35 170 33;0 170 33;-35 170 33;0 170 33;35 170 33" keyTimes="0;0.25;0.5;0.75;1" calcMode="spline" keySplines="0.42 0 1 1;0 0 0.58 1;0.42 0 1 1;0 0 0.58 1" dur="3s" repeatCount="indefinite"/>
            <line x1="170" y1="33" x2="170" y2="177" stroke="#555" stroke-width="3"/><circle cx="170" cy="177" r="13" fill="#ff9d48"/>
          </g>
          <circle cx="170" cy="33" r="4" fill="#0e428c"/>
          <g font-size="17" font-weight="bold" text-anchor="middle" fill="#154681"><text x="87.4" y="183">A</text><text x="170" y="209">B</text><text x="252.6" y="183">C</text></g>
          <text x="170" y="230" font-size="11" text-anchor="middle" fill="#475569">A → B → C → B → A</text>
        </svg>
      </div>
      <div class="caption-box">Bandul animasi di atas menunjukkan <b>satu bandul yang bergerak bolak-balik</b> sebagai contoh getaran.</div>
    </article>
  </section>

  <section data-gm-section="amplitudo" id="amplitudoGetaran" class="prototype-pair">
    <article class="prototype-card amplitude">
      <h2>Amplitudo</h2>
      <p>Amplitudo adalah simpangan maksimum atau jarak terjauh suatu benda yang bergetar dari titik keseimbangannya.</p>
      <p>Jika titik B merupakan titik keseimbangan, sedangkan A dan C merupakan titik terjauh, maka:</p>
      <div class="proto-strong">Amplitudo = BA atau BC</div>
      <p>Semakin besar amplitudo, semakin jauh benda bergerak dari titik keseimbangannya.</p>
    </article>
    <article class="prototype-card period">
      <h2>Periode Getaran</h2>
      <p>Periode (T) adalah waktu yang diperlukan suatu benda untuk melakukan satu getaran penuh.</p>
      <div class="proto-formula-row"><span>Rumus:</span><span style="font-family:Georgia,'Times New Roman',serif;font-style:italic;font-size:34px">T =</span><span class="proto-frac"><span class="top">t</span><span class="bottom">n</span></span></div>
      <div class="proto-label">Keterangan:</div>
      <ul>
        <li>T = periode (sekon/s)</li>
        <li>t = waktu getaran (s)</li>
        <li>n = jumlah getaran</li>
      </ul>
      <div class="proto-example">Contoh:<br>Sebuah bandul melakukan 20 getaran selama 10 sekon. Berapakah periodenya?</div>
      <div class="proto-eq"><span>T =</span><span class="proto-frac"><span class="top">10</span><span class="bottom">20</span></span></div>
      <div class="proto-eq"><span>T = 0,5 s</span></div>
      <div class="proto-conclusion">Jadi, periode bandul adalah 0,5 secon.</div>
    </article>
  </section>

  <section data-gm-section="frekuensi" id="frekuensiGetaran" class="prototype-pair">
    <article class="prototype-card frequency">
      <h2>Frekuensi Getaran</h2>
      <p>Frekuensi (f) adalah banyaknya getaran yang terjadi setiap satu sekon.</p>
      <div class="proto-label">Rumus :</div>
      <div class="proto-eq"><span>f =</span><span class="proto-frac"><span class="top">n</span><span class="bottom">t</span></span></div>
      <div class="proto-label">Keterangan:</div>
      <ul>
        <li>f = frekuensi (Hertz/Hz)</li>
        <li>n = jumlah getaran</li>
        <li>t = waktu (s)</li>
      </ul>
      <div class="proto-example">Contoh:<br>Sebuah benda melakukan 40 getaran dalam waktu 10 sekon.</div>
      <div class="proto-eq"><span>f =</span><span class="proto-frac"><span class="top">40</span><span class="bottom">10</span></span></div>
      <div class="proto-eq"><span>f = 4 Hz</span></div>
      <div class="proto-conclusion">Artinya benda melakukan 4 getaran setiap sekon.</div>
    </article>
    <article class="prototype-card relation">
      <h2>Hubungan Frekuensi dan Periode</h2>
      <p>Frekuensi dan periode memiliki hubungan :</p>
      <div class="proto-eq"><span>T =</span><span class="proto-frac"><span class="top">1</span><span class="bottom">f</span></span></div>
      <div class="proto-eq"><span>f =</span><span class="proto-frac"><span class="top">1</span><span class="bottom">T</span></span></div>
      <p class="proto-tight">Semakin besar frekuensi suatu getaran, semakin kecil periodenya.</p>
      <div class="proto-example">Contoh:<br>Sebuah benda memiliki frekuensi 5 Hz.</div>
      <div class="proto-eq"><span>T =</span><span class="proto-frac"><span class="top">1</span><span class="bottom">5</span></span><span>= 0,2 s</span></div>
      <div class="proto-conclusion">Jadi periodenya adalah <b>0,2 sekon.</b></div>
    </article>
  </section>

  <section data-gm-section="contoh" id="contohSoalGetaran" class="example-problems-section">
    <div class="example-problems-head">
      <h2>Contoh Soal Getaran</h2>
      <p>Pelajari contoh soal secara bertahap dari tingkat mudah, sedang, hingga sulit. Tekan <b>Lihat Pembahasan</b> untuk melihat rumus dan langkah penyelesaiannya.</p>
    </div>

    <div class="example-problems-grid">
      <article class="example-problem-card">
        <span class="difficulty-badge easy">● Mudah</span>
        <h3>1. Menghitung Frekuensi</h3>
        <p class="problem-text">Sebuah bandul melakukan <b>20 getaran dalam waktu 10 sekon</b>. Berapakah frekuensi getaran bandul tersebut?</p>
        <details class="problem-discussion">
          <summary>Lihat Pembahasan</summary>
          <div class="discussion-body">
            <p><b>Diketahui:</b><br>n = 20 getaran<br>t = 10 sekon</p>
            <p><b>Ditanya:</b> frekuensi (f)</p>
            <p><b>Rumus:</b></p>
            <span class="formula-line">f = n / t</span>
            <p><b>Penyelesaian:</b></p>
            <span class="formula-line">f = 20 / 10 = 2 Hz</span>
            <p class="discussion-answer">Jadi, frekuensi bandul tersebut adalah 2 Hz.</p>
          </div>
        </details>
      </article>

      <article class="example-problem-card">
        <span class="difficulty-badge medium">● Sedang</span>
        <h3>2. Menghitung Periode dan Frekuensi</h3>
        <p class="problem-text">Sebuah benda melakukan <b>60 getaran dalam waktu 30 sekon</b>. Tentukan periode dan frekuensi getaran benda tersebut.</p>
        <details class="problem-discussion">
          <summary>Lihat Pembahasan</summary>
          <div class="discussion-body">
            <p><b>Diketahui:</b><br>n = 60 getaran<br>t = 30 sekon</p>
            <p><b>Ditanya:</b> periode (T) dan frekuensi (f)</p>
            <p><b>Rumus:</b></p>
            <span class="formula-line">T = t / n &nbsp;&nbsp; dan &nbsp;&nbsp; f = n / t</span>
            <p><b>Penyelesaian periode:</b></p>
            <span class="formula-line">T = 30 / 60 = 0,5 s</span>
            <p><b>Penyelesaian frekuensi:</b></p>
            <span class="formula-line">f = 60 / 30 = 2 Hz</span>
            <p class="discussion-answer">Jadi, periode = 0,5 sekon dan frekuensi = 2 Hz.</p>
          </div>
        </details>
      </article>

      <article class="example-problem-card">
        <span class="difficulty-badge hard">● Sulit</span>
        <h3>3. Frekuensi, Periode, dan Jumlah Getaran</h3>
        <p class="problem-text">Sebuah bandul melakukan <b>75 getaran selama 30 sekon</b>. Jika bergerak dengan frekuensi yang sama, tentukan frekuensi, periode, dan jumlah getaran selama <b>2 menit</b>.</p>
        <details class="problem-discussion">
          <summary>Lihat Pembahasan</summary>
          <div class="discussion-body">
            <p><b>Diketahui:</b><br>n = 75 getaran<br>t = 30 sekon<br>2 menit = 120 sekon</p>
            <p><b>a. Menghitung frekuensi</b></p>
            <span class="formula-line">f = n / t = 75 / 30 = 2,5 Hz</span>
            <p><b>b. Menghitung periode</b></p>
            <span class="formula-line">T = 1 / f = 1 / 2,5 = 0,4 s</span>
            <p><b>c. Menghitung jumlah getaran selama 120 sekon</b></p>
            <span class="formula-line">n = f × t = 2,5 × 120 = 300 getaran</span>
            <p class="discussion-answer">Jadi, frekuensi = 2,5 Hz, periode = 0,4 sekon, dan jumlah getaran selama 2 menit = 300 getaran.</p>
          </div>
        </details>
      </article>
    </div>
  </section>
</div>
</div>`}

function renderAnimasi(t){
  currentTopic=t;
  cleanupAnimationObjectUrls();
  topicButtons(document.getElementById('animasiTabs'),'renderAnimasi',t);

  document.getElementById('animasiContent').innerHTML=`
    <section class="teacher-animation-section">
      <div id="teacherAnimationVideoList" class="animation-video-grid">
        <div class="animation-video-loading">Memeriksa video animasi...</div>
      </div>
    </section>`;

  renderStudentTeacherAnimations(t);
}

async function renderStudentTeacherAnimations(topic){
  const box=document.getElementById('teacherAnimationVideoList');
  if(!box)return;
  const list=teacherAnimations().filter(v=>v.topic===topic&&v.status==='published');

  if(!list.length){
    box.innerHTML=`<div class="animation-video-empty" style="grid-column:1/-1">
      <b>Video animasi belum tersedia.</b><br>
      Guru belum menambahkan atau menerbitkan video animasi untuk materi ${escapeHtml(topicData[topic].name)}.
    </div>`;
    return;
  }

  box.innerHTML=list.map(v=>`
    <article class="animation-video-card">
      <div id="animationVideoHolder_${v.id}" class="animation-video-loading">Memuat video...</div>
      <div class="animation-video-info">
        <h4>${escapeHtml(v.title)}</h4>
        <p>${escapeHtml(v.description||'Video animasi pembelajaran dari guru.')}</p>
        ${animationCredit(v)}
      </div>
    </article>
  `).join('');

  for(const v of list){
    const holder=document.getElementById('animationVideoHolder_'+v.id);
    if(!holder)continue;
    try{
      const blob=await getAnimationBlob(v.blobId||v.id);
      if(!holder.isConnected||document.getElementById('pageAnimasi')?.classList.contains('hidden'))continue;
      if(!blob){
        holder.innerHTML='<div class="animation-video-empty">File video tidak ditemukan pada perangkat ini.</div>';
        continue;
      }
      const url=URL.createObjectURL(blob);
      activeAnimationObjectUrls.push(url);
      holder.className='';
      const player=document.createElement('video');
      player.controls=true;player.preload='metadata';player.playsInline=true;
      player.addEventListener('error',()=>{
        if(!holder.isConnected||holder.querySelector('video')!==player)return;
        holder.innerHTML='<div class="animation-video-empty">Format atau codec video tidak dapat diputar di browser ini. Minta guru mengunggah ulang sebagai MP4 (H.264/AAC).</div>';
        URL.revokeObjectURL(url);
        activeAnimationObjectUrls=activeAnimationObjectUrls.filter(x=>x!==url);
      },{once:true});
      holder.replaceChildren(player);player.src=url;
    }catch(e){
      holder.innerHTML='<div class="animation-video-empty">Video tidak dapat dimuat.</div>';
    }
  }
}
function getWaveStringSimulationHTML(){return `
<div class="wave-string-lab">
  <section class="wave-string-stage">
    <div class="wave-string-head">
      <div>
        <h3>Simulasi Gelombang pada Tali</h3>
        <p>Gunakan Manual, Osilasi, atau Pulsa. Amati perambatan, superposisi, dan pemantulan pada ujung terikat, ujung bebas, atau tanpa ujung.</p>
      </div>
      <span id="waveStringState" class="wave-string-state"><i></i><span id="waveStringStateText">Siap</span></span>
    </div>

    <div id="waveCanvasWrap" class="wave-canvas-wrap">
      <canvas id="waveStringCanvas" width="900" height="430" tabindex="0" aria-label="Simulasi gelombang transversal pada tali. Mode manual dapat dikendalikan dengan drag atau slider."></canvas>
      <div id="waveDragHint" class="wave-drag-hint">Manual: tarik pegangan kiri ↑ ↓</div>
      <div id="waveMarkerLabel" class="wave-v2-marker-label hidden">● Titik medium bergerak vertikal</div>
      <div id="waveStopwatch" class="wave-stopwatch hidden">
        <div id="waveStopwatchDisplay" class="wave-stopwatch-display">00:00.00</div>
        <div class="wave-stopwatch-actions"><button id="waveStopwatchStart" type="button">Mulai</button><button id="waveStopwatchReset" type="button">Reset</button></div>
      </div>
    </div>

    <div class="wave-v2-metrics">
      <div class="wave-v2-metric"><span>Mode</span><b id="waveModeLabel">Manual</b></div>
      <div class="wave-v2-metric"><span>Kondisi ujung</span><b id="waveBoundaryLabel">Ujung Terikat</b></div>
      <div class="wave-v2-metric"><span>Kecepatan teori</span><b id="waveSpeedLabel">– m/s</b></div>
      <div class="wave-v2-metric"><span>Courant</span><b id="waveCourantLabel">r = –</b></div>
    </div>
  </section>

  <div class="wave-string-controls">
    <section class="wave-string-panel">
      <h3>Penggerak Gelombang</h3>
      <div class="wave-v2-source-modes">
        <label class="wave-v2-mode"><input type="radio" name="waveSourceMode" value="manual" checked> Manual</label>
        <label class="wave-v2-mode"><input type="radio" name="waveSourceMode" value="oscillation"> Osilasi</label>
        <label class="wave-v2-mode"><input type="radio" name="waveSourceMode" value="pulse"> Pulsa</label>
      </div>

      <div class="wave-v2-control">
        <div class="wave-v2-source-row"><label for="waveAmplitude">Amplitudo</label><output id="waveAmplitudeOut">60%</output></div>
        <input id="waveAmplitude" class="wave-v2-range" type="range" min="0" max="100" step="1" value="60">
      </div>
      <div id="waveFrequencyControl" class="wave-v2-control hidden">
        <div class="wave-v2-source-row"><label for="waveFrequency">Frekuensi</label><output id="waveFrequencyOut">1.50 Hz</output></div>
        <input id="waveFrequency" class="wave-v2-range" type="range" min="0.25" max="4" step="0.05" value="1.5">
      </div>
      <div id="wavePulseWidthControl" class="wave-v2-control hidden">
        <div class="wave-v2-source-row"><label for="wavePulseWidth">Lebar Pulsa</label><output id="wavePulseWidthOut">0.55 s</output></div>
        <input id="wavePulseWidth" class="wave-v2-range" type="range" min="0.20" max="1.40" step="0.05" value="0.55">
        <button id="wavePulseBtn" class="wave-v2-pulse-btn" type="button">Kirim Pulsa</button>
      </div>
      <div id="waveManualControl" class="wave-v2-control wave-manual-alt">
        <label for="waveManualSlider">Alternatif akses: posisi sumber manual</label>
        <input id="waveManualSlider" type="range" min="-100" max="100" step="1" value="0">
      </div>

      <div class="wave-v2-group">
        <div class="wave-v2-group-title">Kondisi Ujung Tali</div>
        <div class="wave-boundary-options">
          <label><input type="radio" name="waveBoundary" value="fixed" checked> Ujung Terikat</label>
          <label><input type="radio" name="waveBoundary" value="free"> Ujung Bebas</label>
          <label><input type="radio" name="waveBoundary" value="open"> Tanpa Ujung</label>
        </div>
        <div id="waveBoundaryExplain" class="wave-boundary-explain"><b>Ujung Terikat:</b> y(L,t)=0 dan pantulan berbalik fase.</div>
      </div>

      <div class="wave-v2-group">
        <div class="wave-slider-row"><div class="wave-slider-label"><label for="waveDamping">Redaman</label><output id="waveDampingOut">20%</output></div><input id="waveDamping" type="range" min="0" max="100" step="1" value="20"><div class="wave-slider-scale"><span>Rendah</span><span>Tinggi</span></div></div>
        <div class="wave-slider-row"><div class="wave-slider-label"><label for="waveTension">Tegangan</label><output id="waveTensionOut">80%</output></div><input id="waveTension" type="range" min="10" max="100" step="1" value="80"><div class="wave-slider-scale"><span>Rendah</span><span>Tinggi</span></div></div>
      </div>

      <div class="wave-tools-grid">
        <label class="wave-tool-check"><input id="waveToolRuler" type="checkbox"> Penggaris</label>
        <label class="wave-tool-check"><input id="waveToolTimer" type="checkbox"> Jam Randik</label>
        <label class="wave-tool-check"><input id="waveToolMarker" type="checkbox"> Garis Penanda</label>
      </div>

      <div class="wave-v2-actions">
        <button id="wavePauseBtn" class="main" type="button">Mulai</button>
        <button id="waveStepBtn" class="step" type="button">Langkah</button>
        <button id="waveRepeatBtn" class="repeat" type="button">Ulangi</button>
        <button id="waveResetBtn" class="reset" type="button">Reset</button>
      </div>
      <div id="waveStringStatus" class="wave-status-box">Pilih mode penggerak, lalu mulai simulasi.</div>
      <div class="wave-v2-testnote">Mesin fisika menggunakan finite difference dengan timestep tetap; nilai Courant ditampilkan untuk memantau kestabilan numerik.</div>
    </section>

    <section class="wave-string-panel wave-calc-preserved">
      <h3>Kalkulator Gelombang</h3>
      <label>Panjang gelombang λ (m)</label><input id="lambda" type="number" value="2">
      <label>Frekuensi f (Hz)</label><input id="freqCalc" type="number" value="5">
      <button class="calc-btn" onclick="calcWave()">Hitung</button>
      <div id="resWave" class="result">v = λ × f</div>
      <div class="wave-theory-note"><b>Hubungan simulasi:</b> c = √(T/μ). Frekuensi mengubah jarak antar puncak, tegangan mengubah cepat rambat, dan redaman mengurangi energi secara bertahap.</div>
    </section>
  </div>
</div>`}
function getLightWaveSimulationHTML(){return `
<div class="light-wave-lab">
  <section class="light-stage-card">
    <div class="light-stage-head">
      <div>
        <h3>Simulasi Pemantulan dan Pembiasan Cahaya</h3>
        <p>Geser atau klik senter untuk menyalakan cahaya. Amati sinar datang, pantul, dan bias. Pembiasan menjelaskan mengapa pensil di dalam air tampak bengkok.</p>
      </div>
      <div class="light-view-switch" aria-label="Mode tampilan cahaya">
        <label><input type="radio" name="lightViewMode" value="ray" checked> Sinar</label>
        <label><input type="radio" name="lightViewMode" value="wave"> Gelombang</label>
      </div>
    </div>
    <div class="light-power-bar">
      <div id="lightPowerStatus" class="light-power-status">● Senter mati — klik atau geser senter pada area simulasi</div>
      <button id="lightPowerBtn" type="button">Nyalakan Senter</button>
    </div>
    <div class="light-canvas-wrap">
      <canvas id="lightBendingCanvas" width="900" height="460" aria-label="Area interaktif pembiasan cahaya. Klik atau geser senter untuk menyalakannya."></canvas>
      <div id="lightViewBadge" class="light-overlay-badge">Mode: Sinar</div>
    </div>
    <p class="light-drag-tip">Petunjuk: klik senter di area atas untuk menyalakan atau mematikan. Tarik senter untuk mengubah sudut datang. Dalam mode Gelombang, muka gelombang bergerak otomatis saat senter menyala.</p>
    <div class="light-metrics">
      <div class="light-metric"><span>Sudut datang (i)</span><b id="lightTheta1Label">40,0°</b></div>
      <div class="light-metric"><span>Sudut pantul</span><b id="lightReflectedAngle">40,0°</b></div>
      <div class="light-metric"><span>Sudut bias</span><b id="lightTheta2Label">25,4°</b></div>
      <div class="light-metric"><span>Kecepatan medium 1 (pengayaan)</span><b id="lightSpeed1Label">3,00 × 10⁸ m/s</b></div>
      <div class="light-metric"><span>Kecepatan medium 2 (pengayaan)</span><b id="lightSpeed2Label">2,00 × 10⁸ m/s</b></div>
    </div>
  </section>
  <div class="light-controls-stack">
    <section class="light-control-card">
      <h3>Pengaturan Simulasi</h3>
      <div class="light-field">
        <label for="lightMedium1">Material atas <output id="lightN1Out">n = 1,00</output></label>
        <select id="lightMedium1"><option value="1.00">Udara (n = 1,00)</option><option value="1.33">Air (n = 1,33)</option><option value="1.50">Kaca (n = 1,50)</option><option value="2.42">Berlian (n = 2,42)</option><option value="custom">Material khusus</option></select>
        <input id="lightCustomN1" class="light-custom-n" type="number" min="1" max="3" step="0.01" value="1.20" aria-label="Indeks bias khusus material atas" hidden>
      </div>
      <div class="light-field">
        <label for="lightMedium2">Material bawah <output id="lightN2Out">n = 1,33</output></label>
        <select id="lightMedium2"><option value="1.00">Udara (n = 1,00)</option><option value="1.33" selected>Air (n = 1,33)</option><option value="1.50">Kaca (n = 1,50)</option><option value="2.42">Berlian (n = 2,42)</option><option value="custom">Material khusus</option></select>
        <input id="lightCustomN2" class="light-custom-n" type="number" min="1" max="3" step="0.01" value="1.60" aria-label="Indeks bias khusus material bawah" hidden>
      </div>
      <div class="light-field">
        <label for="lightIncidentAngle">Sudut datang <output id="lightIncidentAngleOut">40°</output></label>
        <input id="lightIncidentAngle" type="range" min="0" max="80" step="1" value="40">
        <div class="light-scale"><span>0°</span><span>80°</span></div>
      </div>
      <div class="light-field">
        <label for="lightWavelength">Panjang gelombang di vakum <output id="lightWavelengthOut">650 nm</output></label>
        <input id="lightWavelength" type="range" min="380" max="700" step="1" value="650">
        <div class="light-scale"><span>380 nm</span><span>700 nm</span></div>
      </div>
      <div class="light-instruments">
        <label><input type="checkbox" id="lightShowNormal" checked> Garis normal</label>
        <label><input type="checkbox" id="lightShowProtractor"> Busur derajat</label>
        <label><input type="checkbox" id="lightShowIntensity"> Pengukur intensitas</label>
      </div>
      <button id="lightResetBtn" class="light-reset-btn" type="button">↻ Reset Simulasi Cahaya</button>
    </section>
    <section class="light-control-card">
      <h3>Perhitungan Otomatis (Pengayaan)</h3>
      <div class="light-formula">n₁ sin i = n₂ sin r</div>
      <div class="light-formula">v = c / n &nbsp; | &nbsp; λ = λ₀ / n</div>
      <div id="lightCalcDetail" class="light-calc-detail"></div>
      <p class="light-note">Hasil adalah perhitungan model ideal berdasarkan indeks bias. Besar intensitas pantul dan bias dihitung menggunakan pendekatan Fresnel untuk cahaya tak terpolarisasi.</p>
    </section>
  </div>
</div>

`}

/* SainsLab: independent, interactive paraxial optics laboratory. */
function renderLightSimulationType(type='refraction'){
  if(!['refraction','mirror','lens'].includes(type))type='refraction';
  stopPendulumLab();stopWaveStringLab();stopLightBendingLab();
  currentTopic='cahaya';
  simulationTopicButtons(document.getElementById('simTabs'),'cahaya');
  const box=document.getElementById('simContent');
  const options=[['refraction','Pemantulan & Pembiasan'],['mirror','Jenis-jenis Cermin'],['lens','Lensa & Alat Optik']];
  box.innerHTML=`<div class="sains-optics-nav wave-sim-subtabs" aria-label="Pilihan simulasi cahaya">${options.map(([k,label])=>`<button type="button" class="${k===type?'active':''}" aria-pressed="${k===type}" onclick="renderLightSimulationType('${k}')">${label}</button>`).join('')}</div><div id="sainsLightContent"></div>`;
  const target=document.getElementById('sainsLightContent');
  if(type==='refraction'){
    target.innerHTML=getLightWaveSimulationHTML();initLightBendingLab();
  }else initSainsOptics(target,type);
  if(window.g2cLKPD)window.g2cLKPD.render(type==='mirror'?'cermin':type==='lens'?'lensa':'cahaya',true);
  try{markProgress('cahaya',60);logActivity('Membuka simulasi cahaya: '+options.find(x=>x[0]===type)[1]);}catch(e){}
}
function initSainsOptics(root,mode){
 const mirror=mode==='mirror';
 const kinds=mirror?[['plane','Cermin datar'],['concave','Cermin cekung'],['convex','Cermin cembung']]:[['converging','Lensa cembung'],['diverging','Lensa cekung']];
 const applications=[['lup','Lup','Benda di antara lensa cembung dan fokus. Bayangan maya, tegak, diperbesar.'],['kamera','Kamera','Lensa cembung membentuk bayangan nyata dan terbalik pada sensor.'],['mikroskop','Mikroskop','Lensa objektif membentuk bayangan antara yang nyata, terbalik, dan diperbesar. Lensa okuler memperbesarnya lagi; tidak dimodelkan di sini.'],['mata','Mata manusia','Sistem optik mata membentuk bayangan nyata dan terbalik pada retina. Model ini menyederhanakan kornea dan lensa menjadi satu lensa tipis.']];
 let app='';
 root.innerHTML=`<div class="sains-optics-lab"><section class="sains-optics-stage"><h3>${mirror?'Laboratorium Cermin':'Laboratorium Lensa'}</h3><p>Ubah jenis ${mirror?'cermin':'lensa'} dan jarak benda. Pilih objek, lalu geser gambarnya atau gunakan penggeser jarak benda. Amati perubahan ukuran dan orientasi bayangan.</p><div class="sains-optics-legend"><span><i style="background:#1266c5"></i>Benda</span><span><i style="background:#bf3979"></i>Bayangan</span><span><i style="background:#d88a09"></i>Sinar nyata</span><span><i class="dashed"></i>Perpanjangan sinar</span></div><svg id="sainsOpticsDiagram" viewBox="0 0 820 400" role="img" aria-label="Diagram pembentukan bayangan interaktif"></svg><div id="sainsOpticsResult" class="sains-optics-result" aria-live="polite"></div><p id="sainsOpticsExplain" class="sains-optics-note"></p></section><aside class="sains-optics-controls"><h3>Pengaturan Simulasi</h3><label for="sainsOpticsKind">Jenis ${mirror?'cermin':'lensa'}</label><select id="sainsOpticsKind">${kinds.map(([k,n])=>`<option value="${k}">${n}</option>`).join('')}</select><label for="sainsOpticsObject">Pilihan objek</label><select id="sainsOpticsObject"><option value="pencil">Pensil</option><option value="penguin">Penguin</option><option value="human">Manusia</option></select><label for="sainsOpticsU">Jarak benda <output id="sainsOpticsUOut"></output></label><input id="sainsOpticsU" type="range" min="5" max="80" step="1" value="40"><div class="sains-optics-scale"><span>5 cm</span><span>80 cm</span></div><div id="sainsOpticsFocus"><label for="sainsOpticsF">Jarak fokus (besar) <output id="sainsOpticsFOut"></output></label><input id="sainsOpticsF" type="range" min="10" max="30" step="1" value="20"><div class="sains-optics-scale"><span>10 cm</span><span>30 cm</span></div></div><label class="sains-optics-check"><input type="checkbox" id="sainsOpticsRays" checked> Tampilkan sinar istimewa</label><label class="sains-optics-check"><input type="checkbox" id="sainsOpticsMarks" checked> Tampilkan titik fokus</label><button type="button" id="sainsOpticsReset" class="g2c-lkpd-secondary">Reset Simulasi</button><div class="sains-optics-tip"><b>Petunjuk pengamatan</b><p>${mirror?'Bandingkan bayangan cermin datar, cekung, dan cembung. Coba posisi benda di dalam fokus, tepat pada fokus, dan di luar fokus cermin cekung.':'Bandingkan lensa cembung dan cekung. Coba posisi benda di dalam fokus, tepat pada fokus, dan di luar fokus lensa cembung.'}</p></div></aside></div>${mirror?'<div class="sains-optics-apps"><h3>Cermin dalam kehidupan sehari-hari</h3><div class="sains-optics-examples"><div><b>Datar</b><p>Cermin rias: bayangan tegak dan sama besar.</p></div><div><b>Cekung</b><p>Cermin rias pembesar: benda dekat menghasilkan bayangan tegak dan diperbesar.</p></div><div><b>Cembung</b><p>Spion: bayangan tegak, diperkecil, dan bidang pandang lebih luas.</p></div></div></div>':`<div class="sains-optics-apps"><h3>Penerapan pada Alat Optik</h3><p>Pilih contoh untuk mengatur lensa dan posisi benda secara otomatis.</p><div class="sains-optics-examples">${applications.map(([k,n,d])=>`<button type="button" data-optic-app="${k}" aria-pressed="false"><b>${n}</b><span>${d}</span></button>`).join('')}</div><p id="sainsOpticsAppNote" class="sains-optics-note">Model lensa tipis ideal. Kamera, mata, dan mikroskop asli dapat memiliki lebih dari satu komponen optik.</p></div>`}`;
 const $=id=>root.querySelector('#'+id),svg=$('sainsOpticsDiagram'),kind=$('sainsOpticsKind'),uEl=$('sainsOpticsU'),fEl=$('sainsOpticsF'),objectEl=$('sainsOpticsObject');
 let scale=3,drag=false,dragScale=3;
 const fmt=n=>Number(n).toLocaleString('id-ID',{maximumFractionDigits:1});
 // Original vector illustrations. Their top centre is the ray origin, and their base lies on the principal axis.
 const objectArt={
   pencil:`<path d="M-12-74 L0-100 12-74 V-12 Q12-8 8-8 H-8 Q-12-8-12-12Z" fill="#f5bd36" stroke="#71532c" stroke-width="1.6" stroke-linejoin="round"/><path d="M-12-74 L0-100 12-74 4-70 0-74-4-70Z" fill="#f1d4a0" stroke="#71532c" stroke-width="1.3"/><path d="M-4-91 L0-100 4-91Z" fill="#303743"/><path d="M-5-70V-17 M5-70V-17" stroke="#bd831c" stroke-width="1.7"/><path d="M-12-17H12V-8H-12Z" fill="#a6b2bd" stroke="#667581" stroke-width="1.2"/><rect x="-12" y="-8" width="24" height="8" rx="4" fill="#ed849f" stroke="#9e526b" stroke-width="1.2"/>`,
   penguin:`<path d="M-12-18 Q-32-6-30-2 Q-27 2-5 0 L0-12 M12-18 Q32-6 30-2 Q27 2 5 0 L0-12" fill="#f0a637" stroke="#a86b1b" stroke-width="1.2"/><path d="M-17-61 Q-37-49-31-21 Q-22-23-14-40 M17-61 Q37-49 31-21 Q22-23 14-40" fill="#34465a" stroke="#172d41" stroke-width="1.6"/><path d="M0-100 C-17-100-24-88-23-70 C-38-43-28-8 0-6 C28-8 38-43 23-70 C24-88 17-100 0-100Z" fill="#26394d" stroke="#162a3b" stroke-width="1.5"/><ellipse cx="0" cy="-39" rx="21" ry="29" fill="#f7f8f2"/><ellipse cx="-9" cy="-80" rx="9" ry="12" fill="#fff"/><ellipse cx="9" cy="-80" rx="9" ry="12" fill="#fff"/><circle cx="-6" cy="-81" r="3.1" fill="#172d41"/><circle cx="6" cy="-81" r="3.1" fill="#172d41"/><path d="M-9-72 Q0-77 9-72 L0-63Z" fill="#f4a62b" stroke="#ac6c21" stroke-width="1.1"/>`,
   human:`<path d="M-13-43 L-14-5 -2-5 0-34 2-5 14-5 13-43Z" fill="#344e76" stroke="#243a5c" stroke-width="1.3"/><path d="M-14-7 L-19-1 Q-19 0-16 0H-2V-7 M14-7 L19-1 Q19 0 16 0H2V-7" fill="#253445"/><path d="M-13-69 Q-21-67-25-56 L-31-36 Q-31-32-27-31 Q-24-30-22-34 L-13-51 M13-69 Q21-67 25-56 L31-36 Q31-32 27-31 Q24-30 22-34 L13-51" fill="#efbb8c" stroke="#a97852" stroke-width="1.2"/><path d="M-7-74 L-7-68 -15-68 -20-59 -14-53 -13-42 H13 L14-53 20-59 15-68 7-68 7-74Z" fill="#3490ce" stroke="#205e90" stroke-width="1.4"/><path d="M-7-69 Q0-61 7-69" fill="none" stroke="#dbefff" stroke-width="2"/><ellipse cx="0" cy="-85" rx="12" ry="14" fill="#efbb8c" stroke="#a97852" stroke-width="1.2"/><path d="M-12-86 Q-15-99 0-100 Q14-100 13-86 L8-91 Q0-87-7-92Z" fill="#3d302c"/><circle cx="-4.5" cy="-85" r="1.25" fill="#302923"/><circle cx="4.5" cy="-85" r="1.25" fill="#302923"/><path d="M-3-79 Q0-77 3-79" stroke="#a15c47" stroke-width="1.2" fill="none"/>`
 };
 const objectGraphic=(x,y,height,color,label,virtual=false)=>{
   const key=objectEl.value,sz=Math.abs(height)/100,flip=height<0?-1:1;
   return `<g data-optics-figure="${label==='Benda'?'object':'image'}" data-object-type="${key}" data-orientation="${flip===1?'upright':'inverted'}" transform="translate(${x} ${y})"><g transform="scale(${sz} ${sz*flip})" opacity="${virtual?.76:1}">${objectArt[key]}</g><text x="0" y="${-height+(flip===1?-12:20)}" fill="${color}" text-anchor="middle" font-weight="700" font-size="13">${label}</text></g>`;
 };
 function draw(){
   const k=kind.value,u=+uEl.value,absF=+fEl.value,plane=k==='plane',f=plane?Infinity:(k==='convex'||k==='diverging'?-absF:absF),infinite=!plane&&u===f;
   const v=plane?-u:infinite?Infinity:f*u/(u-f),m=-v/u,xi=mirror?-v:v,real=v>0&&!infinite,orientation=infinite?'—':m>0?'Tegak':'Terbalik',size=infinite?'—':Math.abs(Math.abs(m)-1)<1e-8?'Sama besar':Math.abs(m)>1?'Diperbesar':'Diperkecil';
   $('sainsOpticsUOut').textContent=fmt(u)+' cm';$('sainsOpticsFOut').textContent=fmt(absF)+' cm';$('sainsOpticsFocus').hidden=plane;
   const showRays=$('sainsOpticsRays').checked,marks=$('sainsOpticsMarks').checked;
   const h=14,extent=Math.max(42,u,plane?0:absF*2,Number.isFinite(xi)?Math.min(120,Math.abs(xi)):0,Number.isFinite(m)?Math.min(90,Math.abs(m*h)*2):0);
   scale=drag?dragScale:Math.min(6.8,365/extent,145/Math.max(h,Number.isFinite(m)?Math.min(90,Math.abs(m*h)):h));const X=x=>410+x*scale,Y=y=>200-y*scale;
   const line=(x1,y1,x2,y2,color,width=2,dash='')=>`<line x1="${X(x1)}" y1="${Y(y1)}" x2="${X(x2)}" y2="${Y(y2)}" stroke="${color}" stroke-width="${width}" ${dash?'stroke-dasharray="'+dash+'"':''} stroke-linecap="round"/>`;
   const limit=390/scale,dir=mirror?-1:1;
   let s=`<defs><clipPath id="sainsOpticsClip"><rect x="12" y="14" width="796" height="370" rx="12"/></clipPath><linearGradient id="sainsOpticsGlass"><stop stop-color="#d2f1ff"/><stop offset=".5" stop-color="#87c7e7"/><stop offset="1" stop-color="#d2f1ff"/></linearGradient></defs><rect x="1" y="1" width="818" height="398" rx="16" fill="#f3f8fc" stroke="#d3e3ef"/><g clip-path="url(#sainsOpticsClip)"><line x1="16" y1="200" x2="804" y2="200" stroke="#879db0" stroke-dasharray="6 5"/><text x="25" y="190" fill="#526b82" font-size="12">Sumbu utama</text>`;
   if(marks&&!plane){const pts=mirror?[[-f,'F'],[-2*f,'2F']]:[[-absF,'F₁'],[absF,'F₂'],[-2*absF,'2F₁'],[2*absF,'2F₂']];for(const [x,label] of pts)s+=`<circle cx="${X(x)}" cy="200" r="3.5" fill="#516b84"/><text x="${X(x)}" y="220" fill="#526b82" font-size="12" text-anchor="middle">${label}</text>`;}
   if(showRays){
     const color='#d88a09',dash='6 5';
     s+=line(-u,h,0,h,color,2.6)+line(-u,h,0,0,color,2.6);
     const slope1=plane?0:mirror?h/f:-h/f,slope2=mirror?h/u:-h/u;
     s+=line(0,h,dir*limit,h+slope1*dir*limit,color,2.6)+line(0,0,dir*limit,slope2*dir*limit,color,2.6);
     if(!infinite&&!real){const end=-dir*Math.min(limit,Math.abs(xi));s+=line(0,h,end,h+slope1*end,'#b67a21',2,dash)+line(0,0,end,slope2*end,'#b67a21',2,dash);}
   }
   if(mirror){const curve=plane?0:k==='concave'?-26:26;s+=`<path d="M${410+curve} 48 Q${410-curve} 200 ${410+curve} 352" stroke="#526e87" stroke-width="7" fill="none"/><path d="M${417+curve} 48 Q${417-curve} 200 ${417+curve} 352" stroke="#9fb7ca" stroke-width="3" fill="none" stroke-dasharray="4 4"/>`;}
   else if(k==='converging')s+=`<path d="M410 44 Q370 200 410 356 Q450 200 410 44Z" fill="url(#sainsOpticsGlass)" fill-opacity=".75" stroke="#4a90ba" stroke-width="2"/>`;
   else s+=`<path d="M389 44 L431 44 Q403 200 431 356 L389 356 Q417 200 389 44Z" fill="url(#sainsOpticsGlass)" fill-opacity=".75" stroke="#4a90ba" stroke-width="2"/>`;
   s+=`<text x="410" y="30" fill="#35536e" font-size="13" text-anchor="middle" font-weight="700">${kinds.find(a=>a[0]===k)[1]}</text>`;
   const visibleImage=!infinite&&Math.abs(xi)<=limit&&Math.abs(m*h*scale)<165;
   if(visibleImage)s+=objectGraphic(X(xi),200,m*h*scale,'#bf3979','Bayangan',!real);
   s+=`<g id="sainsOpticsDrag" style="cursor:ew-resize;touch-action:none">${objectGraphic(X(-u),200,h*scale,'#1266c5','Benda')}<rect x="${X(-u)-Math.max(18,h*scale*.35)}" y="${Y(h)-16}" width="${Math.max(36,h*scale*.7)}" height="${h*scale+26}" fill="transparent"/></g></g>`;
   svg.innerHTML=s;
   const position=infinite?'Di tak terhingga (ideal)':fmt(Math.abs(v))+' cm '+(mirror?(real?'di depan cermin':'di belakang cermin'):(real?'di sisi berlawanan':'di sisi benda'));
   $('sainsOpticsResult').innerHTML=[['Jenis bayangan',infinite?'Tidak terbentuk pada jarak terbatas':real?'Nyata':'Maya'],['Orientasi',orientation],['Ukuran',size],['Jarak bayangan',position]].map(([a,b])=>`<div><span>${a}</span><b>${b}</b></div>`).join('');
   let explanation=infinite?'Benda tepat di fokus: sinar keluar sejajar. Tidak ada bayangan pada jarak terbatas.':plane?'Cermin datar menghasilkan bayangan maya, tegak, sama besar, dengan jarak bayangan sama dengan jarak benda.':real?'Sinar nyata bertemu sehingga bayangan dapat ditangkap layar. Bayangan terbalik.':'Sinar nyata menyebar; perpanjangan sinar (putus-putus) bertemu. Bayangan maya tidak dapat ditangkap layar.';
   if(!infinite&&!visibleImage)explanation+=' Bayangan berada di luar area gambar; baca hasil pada panel.';
   $('sainsOpticsExplain').textContent=explanation+' Diagram sinar menggunakan pendekatan paraaksial (model ideal).';
   root.dataset.opticsKind=kinds.find(a=>a[0]===k)[1];root.dataset.opticsU=String(u);root.dataset.opticsF=plane?'—':String(absF);root.dataset.opticsImage=infinite?'Tidak terbentuk pada jarak terbatas':real?'Nyata':'Maya';root.dataset.opticsOrientation=orientation;root.dataset.opticsSize=size;
 }
 function clearApp(){app='';root.querySelectorAll('[data-optic-app]').forEach(b=>b.setAttribute('aria-pressed','false'));if($('sainsOpticsAppNote'))$('sainsOpticsAppNote').textContent='Model lensa tipis ideal. Kamera, mata, dan mikroskop asli dapat memiliki lebih dari satu komponen optik.';}
 objectEl.addEventListener('change',draw);
 [kind,uEl,fEl].forEach(el=>el.addEventListener('input',()=>{clearApp();draw()}));
 [$('sainsOpticsRays'),$('sainsOpticsMarks')].forEach(el=>el.addEventListener('change',draw));
 $('sainsOpticsReset').onclick=()=>{kind.value=kinds[0][0];objectEl.value='pencil';uEl.value=40;fEl.value=20;$('sainsOpticsRays').checked=true;$('sainsOpticsMarks').checked=true;clearApp();draw()};
 root.querySelectorAll('[data-optic-app]').forEach(b=>b.onclick=()=>{app=b.dataset.opticApp;kind.value='converging';fEl.value=20;uEl.value={lup:10,kamera:70,mikroskop:25,mata:70}[app];root.querySelectorAll('[data-optic-app]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));$('sainsOpticsAppNote').textContent=applications.find(a=>a[0]===app)[2]+' Model sederhana, bukan ukuran alat sebenarnya.';draw()});
 svg.addEventListener('pointerdown',e=>{if(!e.target.closest('#sainsOpticsDrag'))return;drag=true;dragScale=scale;svg.setPointerCapture(e.pointerId);e.preventDefault()});
 svg.addEventListener('pointermove',e=>{if(!drag)return;const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const x=p.matrixTransform(svg.getScreenCTM().inverse()).x;uEl.value=Math.max(5,Math.min(80,Math.round((410-x)/dragScale)));clearApp();draw()});
 function endDrag(){if(drag){drag=false;draw()}}svg.addEventListener('pointerup',endDrag);svg.addEventListener('pointercancel',endDrag);svg.addEventListener('lostpointercapture',endDrag);
 draw();
}

function renderSim(t,waveType){
  const selectedSimulationTopic=t;
  if(t==='cahaya'||(t==='gelombang'&&waveType==='light')){renderLightSimulationType('refraction');return;}
  if(t==='gelombang')waveType='string';

  if(t!=='getaran')stopPendulumLab();
  if(t!=='gelombang'||waveType==='light')stopWaveStringLab();
  if(t!=='gelombang'||waveType==='string')stopLightBendingLab();

  currentTopic=t;
  simulationTopicButtons(document.getElementById('simTabs'),selectedSimulationTopic);

  let html='';
  if(t==='getaran'){
    html=`
<div class="pendulum-lab">
  <section class="pendulum-stage-card">
    <div class="pendulum-stage-head">
      <div>
        <h3>Simulasi Ayunan Bandul</h3>
        <p>Pilih 1 atau 2 bandul. Tarik bola bandul lalu lepaskan, atau atur sudut awal dari panel kontrol.</p>
        <div class="pendulum-legend">
          <span><i class="pendulum-color-dot p1"></i>Bandul 1</span>
          <span id="pendulumLegend2"><i class="pendulum-color-dot p2"></i>Bandul 2</span>
        </div>
      </div>
      <span id="pendulumLiveBadge" class="pendulum-live-badge">
        <span class="pendulum-live-dot"></span><span id="pendulumStateText">Siap ditarik</span>
      </span>
    </div>

    <div id="pendulumSvgWrap" class="pendulum-svg-wrap">
      <svg id="pendulumInteractiveSvg" viewBox="0 0 620 520" role="img" aria-label="Simulasi ayunan satu atau dua bandul interaktif">
        <line x1="100" y1="58" x2="520" y2="58" stroke="#315b7f" stroke-width="14" stroke-linecap="round"/>

        <g id="pendulumRulerGroup" class="pendulum-ruler hidden"></g>
        <g id="pendulumMarker1" class="pendulum-marker hidden"></g>
        <g id="pendulumMarker2" class="pendulum-marker hidden"></g>

        <g id="pendulumGroup1">
          <circle id="pendulumPivot1" cx="310" cy="58" r="10" fill="#163f62"/>
          <line id="pendulumString1" x1="310" y1="58" x2="310" y2="333" stroke="#526a80" stroke-width="5" stroke-linecap="round"/>
          <circle id="pendulumBob1" cx="310" cy="333" r="31" fill="#1265b6" stroke="#fff" stroke-width="6" tabindex="0" aria-label="Bandul 1. Tarik lalu lepaskan."/>
          <text id="pendulumAngleText1" x="325" y="92" fill="#155f9f" font-size="16" font-weight="800">25°</text>
        </g>

        <g id="pendulumGroup2" style="display:none">
          <circle id="pendulumPivot2" cx="310" cy="58" r="10" fill="#602020"/>
          <line id="pendulumString2" x1="310" y1="58" x2="310" y2="303" stroke="#7c5757" stroke-width="5" stroke-linecap="round"/>
          <circle id="pendulumBob2" cx="310" cy="303" r="31" fill="#e53e3e" stroke="#fff" stroke-width="6" tabindex="0" aria-label="Bandul 2. Tarik lalu lepaskan."/>
          <text id="pendulumAngleText2" x="405" y="112" fill="#c83a3a" font-size="16" font-weight="800">-20°</text>
        </g>
      </svg>

      <div id="pendulumHint" class="pendulum-hint">Tarik bola bandul lalu lepaskan</div>

      <div id="pendulumStopwatch" class="pendulum-stopwatch hidden">
        <div class="pendulum-stopwatch-display" id="pendulumStopwatchDisplay">00:00.00</div>
        <div class="pendulum-stopwatch-actions">
          <button id="pendulumStopwatchStart" type="button">Mulai</button>
          <button id="pendulumStopwatchReset" type="button">Reset</button>
        </div>
      </div>
    </div>

    <div class="pendulum-stats-wrap">
      <div id="pendulumStats1" class="pendulum-stats-panel">
        <div class="pendulum-stats-title"><i class="pendulum-color-dot p1"></i>Hasil Bandul 1</div>
        <div class="pendulum-data-grid">
          <div class="pendulum-data"><span>Jumlah getaran</span><b id="pendulumN1">0</b><small>n₁</small></div>
          <div class="pendulum-data"><span>Waktu</span><b id="pendulumTime1">0.00 s</b><small>t₁</small></div>
          <div class="pendulum-data"><span>Frekuensi</span><b id="pendulumF1">0.00 Hz</b><small>f₁ = n₁/t₁</small></div>
          <div class="pendulum-data"><span>Periode</span><b id="pendulumT1">–</b><small>T₁ = t₁/n₁</small></div>
        </div>
      </div>

      <div id="pendulumStats2" class="pendulum-stats-panel hidden">
        <div class="pendulum-stats-title"><i class="pendulum-color-dot p2"></i>Hasil Bandul 2</div>
        <div class="pendulum-data-grid">
          <div class="pendulum-data"><span>Jumlah getaran</span><b id="pendulumN2">0</b><small>n₂</small></div>
          <div class="pendulum-data"><span>Waktu</span><b id="pendulumTime2">0.00 s</b><small>t₂</small></div>
          <div class="pendulum-data"><span>Frekuensi</span><b id="pendulumF2">0.00 Hz</b><small>f₂ = n₂/t₂</small></div>
          <div class="pendulum-data"><span>Periode</span><b id="pendulumT2">–</b><small>T₂ = t₂/n₂</small></div>
        </div>
      </div>
    </div>
  </section>

  <div class="pendulum-controls-stack">
    <section class="pendulum-control-card">
      <h3>Pengaturan Simulasi</h3>

      <div class="pendulum-mode-switch" aria-label="Jumlah bandul">
        <label><input type="radio" name="pendulumCount" value="1" checked> 1 Bandul</label>
        <label><input type="radio" name="pendulumCount" value="2"> 2 Bandul</label>
      </div>

      <div class="pendulum-tools">
        <label class="pendulum-tool-toggle"><input id="toolRuler" type="checkbox"> Pembaris</label>
        <label class="pendulum-tool-toggle"><input id="toolStopwatch" type="checkbox"> Jam Randik</label>
        <label class="pendulum-tool-toggle"><input id="toolMarker" type="checkbox"> Penanda Ayunan</label>
      </div>

      <div class="pendulum-control-row">
        <div class="pendulum-control-label">
          <label for="pendulumGravity">Gravitasi (g)</label>
          <output id="pendulumGravityOut">9.81 m/s²</output>
        </div>
        <input id="pendulumGravity" type="range" min="1.62" max="24.79" step="0.01" value="9.81">
        <div class="pendulum-control-sub"><span>1.62</span><span>24.79 m/s²</span></div>
      </div>

      <div class="pendulum-control-row">
        <div class="pendulum-control-label">
          <label for="pendulumFriction">Gesekan</label>
          <output id="pendulumFrictionOut">0.030</output>
        </div>
        <input id="pendulumFriction" type="range" min="0" max="0.25" step="0.005" value="0.03">
        <div class="pendulum-control-sub"><span>Tiada</span><span>Tinggi</span></div>
      </div>

      <div class="pendulum-bob-controls">
        <h4><i class="pendulum-color-dot p1"></i>Bandul 1</h4>
        <div class="pendulum-control-row">
          <div class="pendulum-control-label">
            <label for="pendulumLength1">Panjang tali 1</label>
            <output id="pendulumLengthOut1">1.00 m</output>
          </div>
          <input id="pendulumLength1" type="range" min="0.40" max="2.00" step="0.05" value="1.00">
        </div>
        <div class="pendulum-angle-tools">
          <label for="pendulumAngleSlider1">Sudut awal 1 <span id="pendulumAngleSliderOut1">25°</span></label>
          <input id="pendulumAngleSlider1" type="range" min="-70" max="70" step="1" value="25">
        </div>
      </div>

      <div id="pendulum2Controls" class="pendulum-bob-controls hidden">
        <h4><i class="pendulum-color-dot p2"></i>Bandul 2</h4>
        <div class="pendulum-control-row">
          <div class="pendulum-control-label">
            <label for="pendulumLength2">Panjang tali 2</label>
            <output id="pendulumLengthOut2">0.80 m</output>
          </div>
          <input id="pendulumLength2" type="range" min="0.40" max="2.00" step="0.05" value="0.80">
        </div>
        <div class="pendulum-angle-tools">
          <label for="pendulumAngleSlider2">Sudut awal 2 <span id="pendulumAngleSliderOut2">-20°</span></label>
          <input id="pendulumAngleSlider2" type="range" min="-70" max="70" step="1" value="-20">
        </div>
      </div>

      <div class="pendulum-action-row">
        <button id="pendulumReleaseBtn" class="pendulum-action primary" type="button">Lepaskan</button>
        <button id="pendulumPauseBtn" class="pendulum-action secondary" type="button">Jeda</button>
        <button id="pendulumResetBtn" class="pendulum-action danger" type="button">Reset</button>
      </div>

      <div id="pendulumStatus" class="pendulum-status">
        Pilih jumlah bandul, atur variabel, lalu tarik bandul atau tekan “Lepaskan”.
      </div>
    </section>

    <section class="pendulum-formula-card">
      <h3>Rumus & Perhitungan Otomatis</h3>
      <div class="pendulum-formula-box">T = 2π √(L / g)</div>
      <div class="pendulum-formula-box">f = 1 / T &nbsp;&nbsp; | &nbsp;&nbsp; f aktual = n / t</div>
      <div id="pendulumTheoryCalc" class="pendulum-formula-table"></div>
      <p class="pendulum-note">Gravitasi dan panjang tali memengaruhi periode. Gesekan menyebabkan amplitudo berangsur mengecil. Rumus teori bandul sederhana paling baik untuk sudut yang tidak terlalu besar.</p>
    </section>
  </div>
</div>`;
  }else if(t==='gelombang'){
    currentWaveSimulationType=waveType||currentWaveSimulationType||'string';
    html=`
      <div id="waveSubContent" class="wave-subcontent"></div>`;
  }

  document.getElementById('simContent').innerHTML=html;

  if(t==='getaran'){
    initPendulumLab();
    if(window.g2cLKPD)window.g2cLKPD.render('getaran',true);
  }else if(t==='gelombang'){
    renderWaveSimulationType(currentWaveSimulationType);
  }
}

function renderWaveSimulationType(type){
  if(type==='light'){renderLightSimulationType('refraction');return;}
  currentWaveSimulationType='string';stopWaveStringLab();stopLightBendingLab();
  const box=document.getElementById('waveSubContent');if(!box)return;
  box.innerHTML=getWaveStringSimulationHTML();initWaveStringLab();
  currentTopic='gelombang';simulationTopicButtons(document.getElementById('simTabs'),'gelombang');
  if(window.g2cLKPD)window.g2cLKPD.render('gelombang',true);
}


let lightBendingLabState=null;
function stopLightBendingLab(){
  if(lightBendingLabState?.raf)cancelAnimationFrame(lightBendingLabState.raf);
  lightBendingLabState=null;
}
function initLightBendingLab(){
  stopLightBendingLab();
  const canvas=document.getElementById('lightBendingCanvas');
  if(!canvas)return;
  const ctx=canvas.getContext('2d');
  const $=id=>document.getElementById(id);
  const e={
    m1:$('lightMedium1'),m2:$('lightMedium2'),custom1:$('lightCustomN1'),custom2:$('lightCustomN2'),
    angle:$('lightIncidentAngle'),wl:$('lightWavelength'),
    n1out:$('lightN1Out'),n2out:$('lightN2Out'),angleOut:$('lightIncidentAngleOut'),wlOut:$('lightWavelengthOut'),
    theta1:$('lightTheta1Label'),theta2:$('lightTheta2Label'),speed1:$('lightSpeed1Label'),speed2:$('lightSpeed2Label'),
    calc:$('lightCalcDetail'),badge:$('lightViewBadge'),power:$('lightPowerBtn'),status:$('lightPowerStatus'),
    reset:$('lightResetBtn'),normal:$('lightShowNormal'),protractor:$('lightShowProtractor'),intensity:$('lightShowIntensity')
  };
  const S={power:false,mode:'ray',n1:1,n2:1.33,angle:40,wl:650,phase:0,raf:0,last:performance.now(),drag:null,downX:0,downY:0,moved:false,meterX:.83,meterY:.30,geom:null};
  lightBendingLabState=S;
  const C=299792458;
  const deg=x=>x*180/Math.PI;
  const rad=x=>x*Math.PI/180;
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  const num=v=>Number(v).toFixed(2).replace('.',',');

  function nValue(select,custom){
    return select.value==='custom'?clamp(Number(custom.value)||1,1,3):Number(select.value);
  }
  function physics(){
    const a=rad(S.angle),ratio=S.n1*Math.sin(a)/S.n2;
    const tir=Math.abs(ratio)>1;
    const b=tir?null:Math.asin(clamp(ratio,-1,1));
    let R=1;
    if(!tir){
      const ci=Math.cos(a),ct=Math.cos(b);
      const rs=(S.n1*ci-S.n2*ct)/(S.n1*ci+S.n2*ct);
      const rp=(S.n2*ci-S.n1*ct)/(S.n2*ci+S.n1*ct);
      R=clamp((rs*rs+rp*rp)/2,0,1);
    }
    return {a,b,tir,R,T:1-R};
  }
  function colorOfWavelength(w){
    let r=0,g=0,b=0;
    if(w<440){r=(440-w)/60;b=1}
    else if(w<490){g=(w-440)/50;b=1}
    else if(w<510){g=1;b=(510-w)/20}
    else if(w<580){r=(w-510)/70;g=1}
    else if(w<645){r=1;g=(645-w)/65}
    else r=1;
    const f=w<420?.35+.65*(w-380)/40:w>645?.35+.65*(700-w)/55:1;
    return `rgb(${Math.round(r*f*255)},${Math.round(g*f*255)},${Math.round(b*f*255)})`;
  }
  function dims(){
    const rect=canvas.getBoundingClientRect();
    const dpr=Math.min(2,window.devicePixelRatio||1);
    const W=Math.max(320,Math.round(rect.width*dpr)),H=Math.max(300,Math.round(rect.height*dpr));
    if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H}
    return {W,H,dpr};
  }
  function segment(a,b,color,width,opacity=1){
    ctx.save();ctx.globalAlpha=opacity;ctx.strokeStyle=color;ctx.lineWidth=width;
    ctx.lineCap='round';ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();ctx.restore();
  }
  function beam(a,b,color,width,opacity){
    ctx.save();ctx.shadowColor=color;ctx.shadowBlur=width*3;
    segment(a,b,color,width,opacity);
    ctx.restore();
    const ang=Math.atan2(b.y-a.y,b.x-a.x),sz=Math.max(5,width*2.2);
    ctx.save();ctx.globalAlpha=opacity;ctx.fillStyle=color;ctx.beginPath();
    ctx.moveTo(b.x,b.y);ctx.lineTo(b.x-sz*Math.cos(ang-.45),b.y-sz*Math.sin(ang-.45));
    ctx.lineTo(b.x-sz*Math.cos(ang+.45),b.y-sz*Math.sin(ang+.45));ctx.closePath();ctx.fill();ctx.restore();
  }
  function waveTrain(a,b,spacing,phase,width,color,opacity,dpr){
    const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
    if(len<1)return;
    const ux=dx/len,uy=dy/len,nx=-uy,ny=ux;
    const waveWidth=width*dpr;
    ctx.save();ctx.globalAlpha=opacity;ctx.strokeStyle=color;ctx.lineWidth=2.5*dpr;
    ctx.shadowColor=color;ctx.shadowBlur=5*dpr;
    // animated wave fronts travel along the direction of the ray
    for(let d=((phase%spacing)+spacing)%spacing;d<len;d+=spacing){
      const x=a.x+ux*d,y=a.y+uy*d;
      ctx.beginPath();ctx.moveTo(x-nx*waveWidth,y-ny*waveWidth);
      ctx.lineTo(x+nx*waveWidth,y+ny*waveWidth);ctx.stroke();
    }
    ctx.restore();
  }
  function laser(source,dir,dpr,on){
    const angle=Math.atan2(dir.y,dir.x);
    ctx.save();ctx.translate(source.x,source.y);ctx.rotate(angle);
    const scale=dpr;
    ctx.fillStyle='#3f4e5d';ctx.strokeStyle='#243443';ctx.lineWidth=2*scale;
    ctx.beginPath();ctx.roundRect(-38*scale,-15*scale,72*scale,30*scale,8*scale);ctx.fill();ctx.stroke();
    ctx.fillStyle='#74879b';ctx.fillRect(-25*scale,-10*scale,15*scale,20*scale);
    ctx.fillStyle=on?'#ff3f53':'#aab4c1';ctx.fillRect(25*scale,-8*scale,15*scale,16*scale);
    ctx.fillStyle=on?'#ffdf4d':'#728194';ctx.beginPath();ctx.arc(-16*scale,0,4*scale,0,Math.PI*2);ctx.fill();
    ctx.restore();
  }
  function drawProtractor(o,g){
    ctx.save();ctx.strokeStyle='rgba(42,74,105,.62)';ctx.lineWidth=1.3*g.dpr;
    const radius=88*g.dpr;
    ctx.beginPath();ctx.arc(o.x,o.y,radius,Math.PI,Math.PI*2);ctx.stroke();
    for(let i=0;i<=180;i+=10){
      const a=Math.PI+i*Math.PI/180;
      const r1=radius-(i%30===0?12:6)*g.dpr;
      segment({x:o.x+Math.cos(a)*r1,y:o.y+Math.sin(a)*r1},{x:o.x+Math.cos(a)*radius,y:o.y+Math.sin(a)*radius},'#42617d',1*g.dpr,.75);
    }
    ctx.restore();
  }
  function distanceToSegment(p,a,b){
    const dx=b.x-a.x,dy=b.y-a.y;
    const t=clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1),0,1);
    return Math.hypot(p.x-(a.x+t*dx),p.y-(a.y+t*dy));
  }
  function draw(){
    const g=dims(),P=physics(),color=colorOfWavelength(S.wl);
    const boundary=g.H*.53;
    const o={x:g.W*.52,y:boundary};
    const len=Math.min(g.H*.43,g.W*.36);
    const sin=Math.sin(P.a),cos=Math.cos(P.a);
    const source={x:o.x-sin*len,y:o.y-cos*len};
    const reflect={x:o.x+sin*len,y:o.y-cos*len};
    const end=P.tir?null:{x:o.x+Math.sin(P.b)*len,y:o.y+Math.cos(P.b)*len};
    S.geom={o,source,reflect,end,dpr:g.dpr,W:g.W,H:g.H};

    const n1tone=Math.min(40,Math.round((S.n1-1)*18));
    const n2tone=Math.min(90,Math.round((S.n2-1)*36));
    ctx.fillStyle=`rgb(${246-n1tone},${250-n1tone},255)`;
    ctx.fillRect(0,0,g.W,boundary);
    ctx.fillStyle=`rgb(${221-n2tone},${241-n2tone},255)`;
    ctx.fillRect(0,boundary,g.W,g.H-boundary);
    segment({x:0,y:boundary},{x:g.W,y:boundary},'#6c9ec2',2*g.dpr);
    if(e.normal.checked){
      ctx.save();ctx.setLineDash([7*g.dpr,7*g.dpr]);
      segment({x:o.x,y:0},{x:o.x,y:g.H},'#6d7b89',1.5*g.dpr,.7);
      ctx.restore();
    }
    if(e.protractor.checked)drawProtractor(o,g);

    ctx.fillStyle='#2d506e';ctx.font=`bold ${13*g.dpr}px sans-serif`;
    ctx.fillText(`Material atas  n=${num(S.n1)}`,18*g.dpr,26*g.dpr);
    ctx.fillText(`Material bawah  n=${num(S.n2)}`,18*g.dpr,boundary+27*g.dpr);
    if(!S.power){
      ctx.save();ctx.fillStyle='rgba(255,255,255,.92)';ctx.font=`bold ${13*g.dpr}px sans-serif`;
      ctx.textAlign='center';ctx.fillText('Klik atau geser senter untuk menyalakan cahaya',g.W*.5,g.H*.85);ctx.restore();
    }else if(S.mode==='ray'){
      beam(source,o,color,4.8*g.dpr,1);
      if(P.R>.0003)beam(o,reflect,color,Math.max(1.5,4*Math.sqrt(P.R))*g.dpr,clamp(.25+Math.sqrt(P.R),.2,1));
      if(end)beam(o,end,color,Math.max(1.5,4.8*Math.sqrt(P.T))*g.dpr,clamp(.3+P.T,.3,1));
      ctx.save();ctx.font=`bold ${13*g.dpr}px sans-serif`;ctx.fillStyle='#355a78';
      ctx.fillText(`i = ${S.angle}°`,o.x-82*g.dpr,o.y-22*g.dpr);
      if(end)ctx.fillText(`r = ${num(deg(P.b))}°`,o.x+18*g.dpr,o.y+32*g.dpr);
      else ctx.fillText('Pemantulan total internal',o.x+14*g.dpr,o.y+30*g.dpr);
      ctx.restore();
    }else{
      // Wave fronts: phase speed and separation decrease with larger refractive index.
      const s1=42*g.dpr/S.n1,s2=42*g.dpr/S.n2;
      segment(source,o,color,1*g.dpr,.18);
      waveTrain(source,o,s1,S.phase/S.n1,42,color,.92,g.dpr);
      if(P.R>.002){
        waveTrain(o,reflect,s1,S.phase/S.n1,32,color,clamp(Math.sqrt(P.R),.18,.8),g.dpr);
      }
      if(end){
        segment(o,end,color,1*g.dpr,.14);
        waveTrain(o,end,s2,S.phase/S.n2,42,color,clamp(.4+P.T,.45,1),g.dpr);
      }
    }
    laser(source,{x:sin,y:cos},g.dpr,S.power);
    if(e.intensity.checked){
      const p={x:S.meterX*g.W,y:S.meterY*g.H};
      const threshold=22*g.dpr;
      let reading=0;
      if(S.power){
        if(distanceToSegment(p,source,o)<threshold)reading=100;
        else if(distanceToSegment(p,o,reflect)<threshold)reading=P.R*100;
        else if(end&&distanceToSegment(p,o,end)<threshold)reading=P.T*100;
      }
      ctx.save();ctx.fillStyle='#20805c';ctx.strokeStyle='#0d553d';ctx.lineWidth=2*g.dpr;
      ctx.beginPath();ctx.roundRect(p.x-55*g.dpr,p.y-23*g.dpr,110*g.dpr,47*g.dpr,12*g.dpr);ctx.fill();ctx.stroke();
      ctx.fillStyle='#fff';ctx.font=`bold ${12*g.dpr}px sans-serif`;ctx.textAlign='center';
      ctx.fillText('Intensitas',p.x,p.y-4*g.dpr);
      ctx.fillText(num(reading)+'%',p.x,p.y+13*g.dpr);ctx.restore();
    }
  }
  function updateInfo(){
    const P=physics();
    e.n1out.textContent='n = '+num(S.n1);
    e.n2out.textContent='n = '+num(S.n2);
    e.angleOut.textContent=S.angle+'°';e.wlOut.textContent=S.wl+' nm';
    e.theta1.textContent=num(S.angle)+'°';
    $('lightReflectedAngle').textContent=num(S.angle)+'°';
    e.theta2.textContent=P.tir?'Pemantulan total':num(deg(P.b))+'°';
    e.speed1.textContent=num(C/S.n1/1e8)+' × 10⁸ m/s';
    e.speed2.textContent=num(C/S.n2/1e8)+' × 10⁸ m/s';
    e.badge.textContent='Mode: '+(S.mode==='ray'?'Sinar':'Gelombang');
    e.power.textContent=S.power?'Matikan Senter':'Nyalakan Senter';
    e.status.textContent=S.power?'● Senter menyala — geser untuk mengubah arah':'● Senter mati — klik atau geser senter pada area simulasi';
    e.status.classList.toggle('on',S.power);
    const lambda1=S.wl/S.n1,lambda2=S.wl/S.n2;
    e.calc.innerHTML=`<b>Indeks bias:</b> n₁ = ${num(S.n1)}, n₂ = ${num(S.n2)}<br>`+
      `<b>Sudut datang:</b> ${S.angle}°<br>`+
      (P.tir?`<b>Pemantulan total internal</b> (tidak ada sinar bias).<br>`:
       `<b>Sudut bias:</b> r = arcsin((${num(S.n1)}/${num(S.n2)}) × sin ${S.angle}°) = ${num(deg(P.b))}°<br>`)+
      `<b>Panjang gelombang medium atas:</b> ${num(lambda1)} nm<br>`+
      `<b>Panjang gelombang medium bawah:</b> ${num(lambda2)} nm<br>`+
      `<b>Intensitas pantul ideal:</b> ${num(P.R*100)}%<br>`+
      `<b>Intensitas transmisi ideal:</b> ${num(P.T*100)}%`;
  }
  function sync(){
    e.custom1.hidden=e.m1.value!=='custom';e.custom2.hidden=e.m2.value!=='custom';
    S.n1=nValue(e.m1,e.custom1);S.n2=nValue(e.m2,e.custom2);
    S.angle=+e.angle.value;S.wl=+e.wl.value;
    updateInfo();draw();
  }
  function togglePower(){S.power=!S.power;updateInfo();draw()}
  function pointerPos(ev){
    const r=canvas.getBoundingClientRect();
    return {x:(ev.clientX-r.left)*(canvas.width/r.width),y:(ev.clientY-r.top)*(canvas.height/r.height)};
  }
  function dragAngle(p){
    const o=S.geom.o;
    const x=clamp(o.x-p.x,0,S.geom.W);
    const y=Math.max(8*S.geom.dpr,o.y-p.y);
    const a=clamp(Math.round(deg(Math.atan2(x,y))),0,80);
    e.angle.value=String(a);
    S.power=true;sync();
  }
  canvas.addEventListener('pointerdown',ev=>{
    const p=pointerPos(ev);if(!S.geom)return;
    const source=S.geom.source;
    const dist=Math.hypot(p.x-source.x,p.y-source.y);
    const mp={x:S.meterX*S.geom.W,y:S.meterY*S.geom.H};
    if(e.intensity.checked&&Math.hypot(p.x-mp.x,p.y-mp.y)<70*S.geom.dpr)S.drag='meter';
    else if(dist<65*S.geom.dpr)S.drag='torch';
    else return;
    S.downX=p.x;S.downY=p.y;S.moved=false;
    canvas.setPointerCapture(ev.pointerId);
    ev.preventDefault();
  });
  canvas.addEventListener('pointermove',ev=>{
    if(!S.drag)return;
    const p=pointerPos(ev);
    if(Math.hypot(p.x-S.downX,p.y-S.downY)>5*S.geom.dpr)S.moved=true;
    if(S.drag==='meter'){
      S.meterX=clamp(p.x/S.geom.W,.08,.92);
      S.meterY=clamp(p.y/S.geom.H,.08,.91);draw();
    }else if(S.drag==='torch'&&S.moved){dragAngle(p)}
  });
  canvas.addEventListener('pointerup',ev=>{
    if(S.drag==='torch'&&!S.moved)togglePower();
    S.drag=null;
    try{canvas.releasePointerCapture(ev.pointerId)}catch(e){}
  });
  canvas.addEventListener('pointercancel',()=>{S.drag=null});
  canvas.style.touchAction='none';
  document.querySelectorAll('input[name="lightViewMode"]').forEach(r=>r.addEventListener('change',()=>{S.mode=r.value;updateInfo();draw()}));
  [e.m1,e.m2,e.custom1,e.custom2,e.angle,e.wl].forEach(el=>{
    el.addEventListener('input',sync);el.addEventListener('change',sync);
  });
  [e.normal,e.protractor,e.intensity].forEach(el=>el.addEventListener('change',draw));
  e.power.addEventListener('click',togglePower);
  e.reset.addEventListener('click',()=>{
    e.m1.value='1.00';e.m2.value='1.33';e.angle.value='40';e.wl.value='650';
    e.normal.checked=true;e.protractor.checked=false;e.intensity.checked=false;
    const ray=document.querySelector('input[name="lightViewMode"][value="ray"]');if(ray)ray.checked=true;
    S.mode='ray';S.power=false;S.phase=0;sync();
  });
  function tick(ts){
    if(lightBendingLabState!==S)return;
    const dt=clamp((ts-S.last)/1000,0,.05);S.last=ts;
    if(S.power&&S.mode==='wave'){S.phase+=dt*110;draw()}
    S.raf=requestAnimationFrame(tick);
  }
  sync();S.raf=requestAnimationFrame(tick);
}


let pendulumLabState=null;

function stopPendulumLab(){
  if(pendulumLabState?.raf)cancelAnimationFrame(pendulumLabState.raf);
  pendulumLabState=null;
}

function initPendulumLab(){
  stopPendulumLab();

  const svg=document.getElementById('pendulumInteractiveSvg');
  if(!svg)return;

  const els={
    bob1:document.getElementById('pendulumBob1'),
    bob2:document.getElementById('pendulumBob2'),
    string1:document.getElementById('pendulumString1'),
    string2:document.getElementById('pendulumString2'),
    pivot1:document.getElementById('pendulumPivot1'),
    pivot2:document.getElementById('pendulumPivot2'),
    group2:document.getElementById('pendulumGroup2'),
    angleText1:document.getElementById('pendulumAngleText1'),
    angleText2:document.getElementById('pendulumAngleText2'),
    gravity:document.getElementById('pendulumGravity'),
    friction:document.getElementById('pendulumFriction'),
    length1:document.getElementById('pendulumLength1'),
    length2:document.getElementById('pendulumLength2'),
    angle1:document.getElementById('pendulumAngleSlider1'),
    angle2:document.getElementById('pendulumAngleSlider2'),
    release:document.getElementById('pendulumReleaseBtn'),
    pause:document.getElementById('pendulumPauseBtn'),
    reset:document.getElementById('pendulumResetBtn'),
    toolRuler:document.getElementById('toolRuler'),
    toolStopwatch:document.getElementById('toolStopwatch'),
    toolMarker:document.getElementById('toolMarker'),
    ruler:document.getElementById('pendulumRulerGroup'),
    marker1:document.getElementById('pendulumMarker1'),
    marker2:document.getElementById('pendulumMarker2'),
    stopwatch:document.getElementById('pendulumStopwatch'),
    stopwatchDisplay:document.getElementById('pendulumStopwatchDisplay'),
    stopwatchStart:document.getElementById('pendulumStopwatchStart'),
    stopwatchReset:document.getElementById('pendulumStopwatchReset'),
    controls2:document.getElementById('pendulum2Controls'),
    stats2:document.getElementById('pendulumStats2'),
    legend2:document.getElementById('pendulumLegend2')
  };

  const makePend=(theta,L)=>({
    theta,omega:0,L,running:false,dragging:false,elapsed:0,cycles:0,
    initialSide:Math.sign(theta)||1,lastOmega:0,lastTs:0
  });

  const S={
    mode:1,
    g:+els.gravity.value,
    damping:+els.friction.value,
    paused:false,
    raf:0,
    lastTs:performance.now(),
    p:[makePend(25*Math.PI/180,+els.length1.value),makePend(-20*Math.PI/180,+els.length2.value)],
    draggingIndex:-1,
    activityLogged:false,
    stopwatch:{running:false,elapsed:0,lastTs:performance.now()}
  };
  pendulumLabState=S;

  const NS='http://www.w3.org/2000/svg';
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const pivotFor=i=>{
    return {x:310,y:58};
  };
  const theory=i=>2*Math.PI*Math.sqrt(S.p[i].L/S.g);

  function setStatus(msg){
    const el=document.getElementById('pendulumStatus');if(el)el.textContent=msg;
  }

  function renderRuler(){
    els.ruler.innerHTML='';
    const x=35,y0=78,height=350;
    const bg=document.createElementNS(NS,'rect');
    bg.setAttribute('x',x-12);bg.setAttribute('y',y0-12);bg.setAttribute('width',58);bg.setAttribute('height',height+24);
    bg.setAttribute('rx','6');bg.setAttribute('fill','#f5df69');bg.setAttribute('stroke','#5e5a34');
    els.ruler.appendChild(bg);
    const main=document.createElementNS(NS,'line');
    main.setAttribute('x1',x+30);main.setAttribute('x2',x+30);main.setAttribute('y1',y0);main.setAttribute('y2',y0+height);
    main.setAttribute('stroke','#554f26');main.setAttribute('stroke-width','2');
    els.ruler.appendChild(main);
    for(let k=0;k<=20;k++){
      const y=y0+(k/20)*height;
      const major=k%5===0;
      const tick=document.createElementNS(NS,'line');
      tick.setAttribute('x1',major?x+5:x+16);tick.setAttribute('x2',x+30);tick.setAttribute('y1',y);tick.setAttribute('y2',y);
      tick.setAttribute('stroke','#554f26');tick.setAttribute('stroke-width',major?'2':'1');
      els.ruler.appendChild(tick);
      if(major){
        const label=document.createElementNS(NS,'text');
        label.setAttribute('x',x-2);label.setAttribute('y',y+4);
        label.textContent=(k/10).toFixed(1)+' m';
        els.ruler.appendChild(label);
      }
    }
  }

  function renderMarker(group,i){
    group.innerHTML='';
    const p=pivotFor(i),r=78;
    for(let deg=-60;deg<=60;deg+=10){
      const rad=deg*Math.PI/180;
      const major=deg%30===0;
      const r1=major?r-13:r-8;
      const x1=p.x+r1*Math.sin(rad),y1=p.y+r1*Math.cos(rad);
      const x2=p.x+r*Math.sin(rad),y2=p.y+r*Math.cos(rad);
      const line=document.createElementNS(NS,'line');
      line.setAttribute('x1',x1);line.setAttribute('y1',y1);line.setAttribute('x2',x2);line.setAttribute('y2',y2);
      if(major)line.setAttribute('class','major');
      if(deg===0)line.setAttribute('class','center-mark');
      group.appendChild(line);
      if(major && deg!==0){
        const tx=p.x+(r+15)*Math.sin(rad),ty=p.y+(r+15)*Math.cos(rad);
        const t=document.createElementNS(NS,'text');
        t.setAttribute('x',tx-8);t.setAttribute('y',ty+3);t.textContent=Math.abs(deg)+'°';
        group.appendChild(t);
      }
    }
    const center=document.createElementNS(NS,'line');
    center.setAttribute('x1',p.x);center.setAttribute('x2',p.x);center.setAttribute('y1',p.y+20);center.setAttribute('y2',480);
    center.setAttribute('class','center-mark');center.setAttribute('stroke-dasharray','6 7');center.setAttribute('opacity','.35');
    group.appendChild(center);
  }

  function updateTools(){
    els.ruler.classList.toggle('hidden',!els.toolRuler.checked);
    els.stopwatch.classList.toggle('hidden',!els.toolStopwatch.checked);
    els.marker1.classList.toggle('hidden',!els.toolMarker.checked);
    els.marker2.classList.toggle('hidden',!els.toolMarker.checked||S.mode!==2);
  }

  function updateTheory(){
    let html='';
    for(let i=0;i<S.mode;i++){
      const T=theory(i),f=1/T,p=S.p[i],cls=i===1?' p2':'';
      html+=`<div class="pendulum-formula-row${cls}">
        <b>Bandul ${i+1}</b><br>
        L = ${p.L.toFixed(2)} m, g = ${S.g.toFixed(2)} m/s²<br>
        T = 2π√(${p.L.toFixed(2)}/${S.g.toFixed(2)}) = <b>${T.toFixed(3)} s</b><br>
        f = 1/${T.toFixed(3)} = <b>${f.toFixed(3)} Hz</b>
      </div>`;
    }
    document.getElementById('pendulumTheoryCalc').innerHTML=html;
  }

  function updateData(i){
    const p=S.p[i],n=i+1;
    document.getElementById('pendulumN'+n).textContent=p.cycles;
    document.getElementById('pendulumTime'+n).textContent=p.elapsed.toFixed(2)+' s';
    const f=p.elapsed>0&&p.cycles>0?p.cycles/p.elapsed:0;
    const T=p.cycles>0?p.elapsed/p.cycles:null;
    document.getElementById('pendulumF'+n).textContent=f.toFixed(2)+' Hz';
    document.getElementById('pendulumT'+n).textContent=T?T.toFixed(2)+' s':'–';
  }

  function drawPendulum(i){
    if(i>=S.mode)return;
    const p=S.p[i],pivot=pivotFor(i),pxPerMeter=175,r=Math.min(350,p.L*pxPerMeter);
    const x=pivot.x+r*Math.sin(p.theta),y=pivot.y+r*Math.cos(p.theta);
    const bob=i===0?els.bob1:els.bob2;
    const line=i===0?els.string1:els.string2;
    const piv=i===0?els.pivot1:els.pivot2;
    const at=i===0?els.angleText1:els.angleText2;

    piv.setAttribute('cx',pivot.x);piv.setAttribute('cy',pivot.y);
    line.setAttribute('x1',pivot.x);line.setAttribute('y1',pivot.y);line.setAttribute('x2',x);line.setAttribute('y2',y);
    bob.setAttribute('cx',x);bob.setAttribute('cy',y);
    at.setAttribute('x',pivot.x+(i===0?-72:26));at.setAttribute('y',pivot.y+(i===0?34:54));
    at.textContent=(p.theta*180/Math.PI).toFixed(1)+'°';
    updateData(i);
  }

  function draw(){
    if(S.mode===1){
      els.group2.style.display='none';
      els.controls2.classList.add('hidden');
      els.stats2.classList.add('hidden');
      els.legend2.style.display='none';
    }else{
      els.group2.style.display='';
      els.controls2.classList.remove('hidden');
      els.stats2.classList.remove('hidden');
      els.legend2.style.display='inline-flex';
    }

    drawPendulum(0);
    if(S.mode===2)drawPendulum(1);

    const anyDragging=S.p.slice(0,S.mode).some(p=>p.dragging);
    const anyRunning=S.p.slice(0,S.mode).some(p=>p.running);
    const badge=document.getElementById('pendulumLiveBadge');
    const txt=document.getElementById('pendulumStateText');
    badge.classList.toggle('running',anyRunning&&!S.paused);
    txt.textContent=anyDragging?'Sedang ditarik':anyRunning?(S.paused?'Dijeda':'Bergerak'):'Siap ditarik';
  }

  function setAngle(i,rad,fromSlider=false){
    const p=S.p[i];
    p.theta=clamp(rad,-70*Math.PI/180,70*Math.PI/180);
    p.omega=0;p.running=false;p.elapsed=0;p.cycles=0;p.initialSide=Math.sign(p.theta)||1;p.lastOmega=0;
    const slider=i===0?els.angle1:els.angle2;
    const out=document.getElementById('pendulumAngleSliderOut'+(i+1));
    if(!fromSlider)slider.value=Math.round(p.theta*180/Math.PI);
    out.textContent=Math.round(p.theta*180/Math.PI)+'°';
    draw();
  }

  function startPendulum(i){
    const p=S.p[i];
    if(Math.abs(p.theta)<2*Math.PI/180)return false;
    p.running=true;p.elapsed=0;p.cycles=0;p.omega=0;p.lastOmega=0;p.initialSide=Math.sign(p.theta)||1;
    return true;
  }

  function releaseAll(){
    let started=0;
    for(let i=0;i<S.mode;i++)if(startPendulum(i))started++;
    if(!started){
      setStatus('Atur atau tarik bandul minimal sekitar 2° terlebih dahulu.');
      return;
    }
    S.paused=false;els.pause.textContent='Jeda';S.lastTs=performance.now();
    setStatus(S.mode===2?'Kedua bandul dilepaskan. Sistem menghitung hasil masing-masing secara otomatis.':'Bandul dilepaskan. Sistem menghitung jumlah getaran dan waktu secara otomatis.');
    if(!S.activityLogged){
      S.activityLogged=true;
      try{markProgress('getaran',75);logActivity('Mencoba simulasi ayunan bandul interaktif')}catch(e){}
    }
  }

  function pointerTheta(ev,i){
    const pt=svg.createSVGPoint();pt.x=ev.clientX;pt.y=ev.clientY;
    const ctm=svg.getScreenCTM();if(!ctm)return S.p[i].theta;
    const q=pt.matrixTransform(ctm.inverse()),p=pivotFor(i);
    return Math.atan2(q.x-p.x,q.y-p.y);
  }

  function bindBob(bob,i){
    bob.style.cursor='grab';
    bob.addEventListener('pointerdown',ev=>{
      S.p[i].dragging=true;S.p[i].running=false;S.p[i].elapsed=0;S.p[i].cycles=0;S.p[i].omega=0;
      S.draggingIndex=i;
      bob.setPointerCapture?.(ev.pointerId);
      setAngle(i,pointerTheta(ev,i));
      setStatus(`Bandul ${i+1} sedang ditarik. Lepaskan untuk memulai ayunan.`);
    });
    bob.addEventListener('pointermove',ev=>{
      if(!S.p[i].dragging)return;
      setAngle(i,pointerTheta(ev,i));
    });
    const end=ev=>{
      if(!S.p[i].dragging)return;
      S.p[i].dragging=false;S.draggingIndex=-1;
      try{bob.releasePointerCapture?.(ev.pointerId)}catch(e){}
      if(startPendulum(i)){
        S.paused=false;S.lastTs=performance.now();els.pause.textContent='Jeda';
        setStatus(`Bandul ${i+1} dilepaskan. Penghitungan otomatis dimulai.`);
      }
    };
    bob.addEventListener('pointerup',end);
    bob.addEventListener('pointercancel',end);
  }

  function setMode(mode){
    S.mode=mode;

    if(mode===1){
      // Hanya Bandul 1 yang aktif dan terlihat.
      S.p[1].running=false;
      S.p[1].dragging=false;
      els.group2.style.display='none';
      els.controls2.classList.add('hidden');
      els.stats2.classList.add('hidden');
      els.legend2.style.display='none';
      els.marker2.classList.add('hidden');
      setStatus('Mode 1 bandul aktif. Hanya Bandul 1 yang ditampilkan.');
    }else{
      // Bandul 2 ditambahkan pada titik gantung yang sama dengan Bandul 1.
      els.group2.style.display='';
      els.controls2.classList.remove('hidden');
      els.stats2.classList.remove('hidden');
      els.legend2.style.display='inline-flex';
      if(els.toolMarker.checked)els.marker2.classList.remove('hidden');
      setStatus('Mode 2 bandul aktif. Bandul 2 ditambahkan pada titik gantung yang sama.');
    }

    S.paused=false;
    els.pause.textContent='Jeda';
    renderMarker(els.marker1,0);
    renderMarker(els.marker2,1);
    updateTools();
    updateTheory();
    draw();
  }

  function resetAll(){
    S.g=9.81;S.damping=.03;S.paused=false;
    els.gravity.value='9.81';els.friction.value='0.03';
    document.getElementById('pendulumGravityOut').textContent='9.81 m/s²';
    document.getElementById('pendulumFrictionOut').textContent='0.030';

    S.p[0]=makePend(25*Math.PI/180,1.00);
    S.p[1]=makePend(-20*Math.PI/180,.80);
    els.length1.value='1.00';els.length2.value='.80';
    els.angle1.value='25';els.angle2.value='-20';
    document.getElementById('pendulumLengthOut1').textContent='1.00 m';
    document.getElementById('pendulumLengthOut2').textContent='0.80 m';
    document.getElementById('pendulumAngleSliderOut1').textContent='25°';
    document.getElementById('pendulumAngleSliderOut2').textContent='-20°';
    els.pause.textContent='Jeda';
    S.stopwatch.running=false;
    S.stopwatch.elapsed=0;
    S.stopwatch.lastTs=performance.now();
    els.stopwatchStart.textContent='Mulai';
    els.stopwatchDisplay.textContent='00:00.00';
    setStatus('Simulasi direset. Pilih jumlah bandul, atur variabel, lalu mulai.');
    updateTheory();draw();
  }

  function formatStopwatch(sec){
    const m=Math.floor(sec/60),s=Math.floor(sec%60),cs=Math.floor((sec-Math.floor(sec))*100);
    return String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')+'.'+String(cs).padStart(2,'0');
  }

  document.querySelectorAll('input[name="pendulumCount"]').forEach(r=>{
    r.addEventListener('change',()=>setMode(+r.value));
  });
  els.toolRuler.addEventListener('change',updateTools);
  els.toolStopwatch.addEventListener('change',updateTools);
  els.toolMarker.addEventListener('change',()=>{
    renderMarker(els.marker1,0);
    renderMarker(els.marker2,1);
    updateTools();draw();
  });

  els.gravity.addEventListener('input',()=>{
    S.g=+els.gravity.value;
    document.getElementById('pendulumGravityOut').textContent=S.g.toFixed(2)+' m/s²';
    updateTheory();
  });
  els.friction.addEventListener('input',()=>{
    S.damping=+els.friction.value;
    document.getElementById('pendulumFrictionOut').textContent=S.damping.toFixed(3);
  });

  els.length1.addEventListener('input',()=>{
    S.p[0].L=+els.length1.value;
    document.getElementById('pendulumLengthOut1').textContent=S.p[0].L.toFixed(2)+' m';
    updateTheory();draw();
  });
  els.length2.addEventListener('input',()=>{
    S.p[1].L=+els.length2.value;
    document.getElementById('pendulumLengthOut2').textContent=S.p[1].L.toFixed(2)+' m';
    updateTheory();draw();
  });

  els.angle1.addEventListener('input',()=>{setAngle(0,+els.angle1.value*Math.PI/180,true)});
  els.angle2.addEventListener('input',()=>{setAngle(1,+els.angle2.value*Math.PI/180,true)});

  els.release.addEventListener('click',releaseAll);
  els.pause.addEventListener('click',()=>{
    if(!S.p.slice(0,S.mode).some(p=>p.running))return;
    S.paused=!S.paused;els.pause.textContent=S.paused?'Lanjutkan':'Jeda';
    if(!S.paused)S.lastTs=performance.now();
    setStatus(S.paused?'Simulasi dijeda.':'Simulasi dilanjutkan.');
  });
  els.reset.addEventListener('click',resetAll);

  els.stopwatchStart.addEventListener('click',()=>{
    S.stopwatch.running=!S.stopwatch.running;
    S.stopwatch.lastTs=performance.now();
    els.stopwatchStart.textContent=S.stopwatch.running?'Jeda':'Mulai';
  });
  els.stopwatchReset.addEventListener('click',()=>{
    S.stopwatch.running=false;S.stopwatch.elapsed=0;
    els.stopwatchStart.textContent='Mulai';els.stopwatchDisplay.textContent='00:00.00';
  });

  bindBob(els.bob1,0);bindBob(els.bob2,1);
  renderRuler();
  renderMarker(els.marker1,0);renderMarker(els.marker2,1);

  function tick(ts){
    if(pendulumLabState!==S)return;
    let dt=Math.min(.03,Math.max(0,(ts-S.lastTs)/1000));S.lastTs=ts;

    if(S.stopwatch.running){
      let sdt=Math.min(.05,Math.max(0,(ts-S.stopwatch.lastTs)/1000));
      S.stopwatch.elapsed+=sdt;
    }
    S.stopwatch.lastTs=ts;
    els.stopwatchDisplay.textContent=formatStopwatch(S.stopwatch.elapsed);

    if(!S.paused){
      for(let i=0;i<S.mode;i++){
        const p=S.p[i];
        if(!p.running||p.dragging)continue;

        const prevOmega=p.omega;
        const alpha=-(S.g/p.L)*Math.sin(p.theta)-S.damping*p.omega;
        p.omega+=alpha*dt;
        p.theta+=p.omega*dt;
        p.elapsed+=dt;

        const minElapsed=.45*theory(i);
        if(p.initialSide>0 && prevOmega>0 && p.omega<=0 && p.theta>0 && p.elapsed>minElapsed){
          p.cycles++;
        }else if(p.initialSide<0 && prevOmega<0 && p.omega>=0 && p.theta<0 && p.elapsed>minElapsed){
          p.cycles++;
        }

        if(p.elapsed>1 && Math.abs(p.theta)<.004 && Math.abs(p.omega)<.008){
          p.theta=0;p.omega=0;p.running=false;
        }
      }
    }

    draw();
    S.raf=requestAnimationFrame(tick);
  }

  updateTheory();updateTools();draw();
  S.raf=requestAnimationFrame(tick);
}

function calcGetaran(){let n=+document.getElementById('nGet').value,t=+document.getElementById('tGet').value;if(n<=0||t<=0)return;let f=n/t,T=t/n;document.getElementById('resGet').innerHTML=`f = ${n}/${t} = <b>${f.toFixed(2)} Hz</b><br>T = ${t}/${n} = <b>${T.toFixed(2)} s</b>`;markProgress('getaran',75);logActivity('Menghitung rumus getaran')}


let waveStringLabState=null;

function stopWaveStringLab(){
  if(waveStringLabState&&typeof waveStringLabState.destroy==='function')waveStringLabState.destroy();
  waveStringLabState=null;
}

/* WAVE_PHYSICS_MODULE_START */
class SainslabWavePhysics{
  constructor(){
    this.N=241;
    this.length=8.0;
    this.dx=this.length/(this.N-1);
    this.mu=0.05;
    this.dt=0.002;
    this.prev=new Float64Array(this.N);
    this.now=new Float64Array(this.N);
    this.next=new Float64Array(this.N);
    this.boundary='fixed';
    this.mode='manual';
    this.tensionPct=80;
    this.dampingPct=20;
    this.amplitudePct=60;
    this.frequency=1.5;
    this.pulseWidth=.55;
    this.phase=0;
    this.manualTarget=0;
    this.manualSource=0;
    this.pulseActive=false;
    this.pulseElapsed=0;
    this.time=0;
    this.lastSource=0;
    this.manualRecord=[];
    this.manualReplay=null;
  }
  amplitude(){return .75*(this.amplitudePct/100)}
  tension(){return .8+6.4*(this.tensionPct/100)}
  c(){return Math.sqrt(this.tension()/this.mu)}
  gamma(){return 1.25*(this.dampingPct/100)}
  courant(){return this.c()*this.dt/this.dx}
  setBoundary(v){this.boundary=v}
  setMode(v){
    this.mode=v;
    this.manualTarget=0;
    this.manualSource=0;
    this.pulseActive=false;
    this.manualReplay=null;
  }
  setManualNormalized(v){
    const n=Math.max(-1,Math.min(1,Number(v)||0));
    this.manualTarget=n*this.amplitude();
  }
  startPulse(){this.pulseActive=true;this.pulseElapsed=0}
  resetEnergy(){
    this.prev.fill(0);this.now.fill(0);this.next.fill(0);
    this.phase=0;this.manualTarget=0;this.manualSource=0;
    this.pulseActive=false;this.pulseElapsed=0;this.time=0;this.lastSource=0;
    this.manualReplay=null;
  }
  sourceNext(){
    const A=this.amplitude();
    if(this.mode==='oscillation'){
      this.phase=(this.phase+2*Math.PI*this.frequency*this.dt)%(2*Math.PI);
      return A*Math.sin(this.phase);
    }
    if(this.mode==='pulse'){
      if(!this.pulseActive)return 0;
      this.pulseElapsed+=this.dt;
      if(this.pulseElapsed>=this.pulseWidth){this.pulseActive=false;return 0}
      return A*Math.sin(Math.PI*this.pulseElapsed/this.pulseWidth);
    }
    if(this.manualReplay){
      const idx=Math.floor(this.manualReplay.t/this.dt);
      const value=idx<this.manualReplay.values.length?this.manualReplay.values[idx]:0;
      this.manualReplay.t+=this.dt;
      if(idx>=this.manualReplay.values.length){this.manualReplay=null;this.manualTarget=0}
      this.manualSource=value;
      return value;
    }
    const k=Math.min(1,this.dt/.022);
    this.manualSource+=(this.manualTarget-this.manualSource)*k;
    return this.manualSource;
  }
  recordManual(){
    if(this.mode!=='manual'||this.manualReplay)return;
    this.manualRecord.push(this.manualSource);
    if(this.manualRecord.length>6000)this.manualRecord.shift();
  }
  replayCurrent(){
    if(this.mode==='manual'){
      if(!this.manualRecord.length)return false;
      const values=this.manualRecord.slice();
      this.resetEnergy();
      this.mode='manual';
      this.manualReplay={values,t:0};
      return true;
    }
    this.resetEnergy();
    if(this.mode==='pulse')this.startPulse();
    return true;
  }
  step(){
    const c=this.c();
    const r=c*this.dt/this.dx;
    const r2=r*r;
    const gamma=this.gamma();
    const gd=gamma*this.dt;
    const den=1+gd;
    const src=this.sourceNext();

    this.now[0]=this.lastSource;
    this.next[0]=src;

    const spongeStart=Math.floor(this.N*.80);
    for(let i=1;i<this.N-1;i++){
      let localGamma=gamma;
      if(this.boundary==='open'&&i>=spongeStart){
        const q=(i-spongeStart)/(this.N-1-spongeStart);
        localGamma+=5.2*q*q;
      }
      const lgd=localGamma*this.dt;
      const lden=1+lgd;
      const lap=this.now[i+1]-2*this.now[i]+this.now[i-1];
      this.next[i]=(2*this.now[i]-(1-lgd)*this.prev[i]+r2*lap)/lden;
    }

    if(this.boundary==='fixed'){
      this.next[this.N-1]=0;
    }else if(this.boundary==='free'){
      const i=this.N-1;
      const lap=2*(this.now[i-1]-this.now[i]);
      this.next[i]=(2*this.now[i]-(1-gd)*this.prev[i]+r2*lap)/den;
    }else{
      const i=this.N-1;
      const q=(r-1)/(r+1);
      this.next[i]=this.now[i-1]+q*(this.next[i-1]-this.now[i]);
    }

    const tmp=this.prev;this.prev=this.now;this.now=this.next;this.next=tmp;
    this.lastSource=src;
    this.time+=this.dt;
    this.recordManual();
  }
  advance(seconds){
    const steps=Math.max(1,Math.round(seconds/this.dt));
    for(let i=0;i<steps;i++)this.step();
  }
}
/* WAVE_PHYSICS_MODULE_END */

/* WAVE_RENDERER_MODULE_START */
class SainslabWaveRenderer{
  constructor(canvas,physics,tools){
    this.canvas=canvas;this.ctx=canvas.getContext('2d');this.p=physics;this.tools=tools;
  }
  resize(){
    const rect=this.canvas.getBoundingClientRect(),dpr=Math.min(2,window.devicePixelRatio||1);
    const w=Math.max(320,Math.round(rect.width*dpr)),h=Math.max(300,Math.round(rect.height*dpr));
    if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h}
  }
  geo(){
    const dpr=Math.min(2,window.devicePixelRatio||1),W=this.canvas.width,H=this.canvas.height;
    return {W,H,dpr,left:W*.10,right:W*.82,openRight:W*1.06,mid:H*.48,yScale:H*.22,rulerY:H*.87};
  }
  xFor(i,g){const end=this.p.boundary==='open'?g.openRight:g.right;return g.left+(end-g.left)*i/(this.p.N-1)}
  yFor(i,g){return g.mid-this.p.now[i]*g.yScale}
  drawBackground(g){const c=this.ctx;c.clearRect(0,0,g.W,g.H);c.fillStyle='#fbfdff';c.fillRect(0,0,g.W,g.H)}
  drawReference(g){
    if(!this.tools.marker.checked)return;
    const c=this.ctx;c.save();c.setLineDash([8*g.dpr,8*g.dpr]);c.strokeStyle='rgba(72,89,107,.55)';c.lineWidth=1.4*g.dpr;c.beginPath();c.moveTo(g.left,g.mid);c.lineTo(g.right,g.mid);c.stroke();
    const idx=Math.floor(this.p.N*.55),x=this.xFor(idx,g),y=this.yFor(idx,g);c.setLineDash([5*g.dpr,6*g.dpr]);c.strokeStyle='rgba(18,101,182,.45)';c.beginPath();c.moveTo(x,g.mid-g.H*.30);c.lineTo(x,g.mid+g.H*.30);c.stroke();c.setLineDash([]);c.fillStyle='#1265b6';c.beginPath();c.arc(x,y,7*g.dpr,0,Math.PI*2);c.fill();c.restore();
  }
  drawRuler(g){
    if(!this.tools.ruler.checked)return;const c=this.ctx,x0=g.left,x1=g.right,y=g.rulerY,h=34*g.dpr;c.save();c.fillStyle='rgba(250,230,95,.94)';c.strokeStyle='#665f2a';c.lineWidth=1.4*g.dpr;c.fillRect(x0,y-h/2,x1-x0,h);c.strokeRect(x0,y-h/2,x1-x0,h);c.fillStyle='#514c26';c.font=`${10*g.dpr}px sans-serif`;c.textAlign='center';for(let i=0;i<=8;i++){const x=x0+(x1-x0)*i/8,major=i%2===0;c.beginPath();c.moveTo(x,y-h/2);c.lineTo(x,y-h/2+(major?17:10)*g.dpr);c.stroke();if(major)c.fillText(i+' m',x,y+11*g.dpr)}c.restore();
  }
  drawString(g){
    const c=this.ctx;c.save();c.strokeStyle='#b32833';c.lineWidth=2.5*g.dpr;c.beginPath();for(let i=0;i<this.p.N;i++){const x=this.xFor(i,g),y=this.yFor(i,g);if(i===0)c.moveTo(x,y);else c.lineTo(x,y)}c.stroke();
    for(let i=0;i<this.p.N;i+=3){const x=this.xFor(i,g);if(x>g.W+12*g.dpr)continue;const y=this.yFor(i,g);c.beginPath();c.fillStyle=i%18===0?'#6fd4e8':'#ef3038';c.strokeStyle='rgba(130,20,30,.65)';c.lineWidth=.8*g.dpr;c.arc(x,y,4.4*g.dpr,0,Math.PI*2);c.fill();c.stroke()}c.restore();
  }
  drawHandle(g){
    const c=this.ctx,y=this.yFor(0,g),x=g.left-34*g.dpr;c.save();c.fillStyle='#e84a4c';c.strokeStyle='#8b2f31';c.lineWidth=3*g.dpr;c.beginPath();c.roundRect?.(x-12*g.dpr,y-48*g.dpr,25*g.dpr,96*g.dpr,10*g.dpr);if(c.roundRect){c.fill();c.stroke()}else{c.fillRect(x-12*g.dpr,y-48*g.dpr,25*g.dpr,96*g.dpr);c.strokeRect(x-12*g.dpr,y-48*g.dpr,25*g.dpr,96*g.dpr)}c.fillStyle='#f2df76';c.beginPath();c.arc(x,y+31*g.dpr,6*g.dpr,0,Math.PI*2);c.fill();c.stroke();c.restore();
  }
  drawFixed(g){
    const c=this.ctx,x=g.right,cx=x+58*g.dpr;c.save();c.strokeStyle='#20262c';c.lineWidth=18*g.dpr;c.lineCap='round';c.beginPath();c.moveTo(cx+18*g.dpr,g.mid-72*g.dpr);c.bezierCurveTo(cx+55*g.dpr,g.mid-72*g.dpr,cx+55*g.dpr,g.mid+72*g.dpr,cx+18*g.dpr,g.mid+72*g.dpr);c.stroke();c.strokeStyle='#59636b';c.lineWidth=5*g.dpr;c.beginPath();c.moveTo(x,g.mid);c.lineTo(cx-3*g.dpr,g.mid);c.stroke();c.fillStyle='#dfe9f2';c.strokeStyle='#25384a';c.lineWidth=2*g.dpr;c.beginPath();c.arc(x,g.mid,6*g.dpr,0,Math.PI*2);c.fill();c.stroke();c.restore();
  }
  drawFree(g){
    const c=this.ctx,x=g.right,railX=x+48*g.dpr,endY=this.yFor(this.p.N-1,g);c.save();
    const railHalf=Math.max(g.H*.38,2.25*this.p.amplitude()*g.yScale);c.strokeStyle='#5f6b74';c.lineWidth=6*g.dpr;c.beginPath();c.moveTo(railX,g.mid-railHalf);c.lineTo(railX,g.mid+railHalf);c.stroke();c.strokeStyle='#8d989f';c.lineWidth=3*g.dpr;c.beginPath();c.moveTo(railX-20*g.dpr,g.mid+railHalf);c.lineTo(railX+20*g.dpr,g.mid+railHalf);c.stroke();c.fillStyle='#d9e1e7';c.strokeStyle='#53616c';c.lineWidth=2*g.dpr;c.fillRect(railX-10*g.dpr,endY-14*g.dpr,20*g.dpr,28*g.dpr);c.strokeRect(railX-10*g.dpr,endY-14*g.dpr,20*g.dpr,28*g.dpr);c.strokeStyle='#6d7880';c.lineWidth=3*g.dpr;c.beginPath();c.moveTo(x,endY);c.lineTo(railX,endY);c.stroke();c.strokeStyle='#e33f58';c.lineWidth=2.8*g.dpr;c.beginPath();c.ellipse(railX,endY,18*g.dpr,6.5*g.dpr,0,0,Math.PI*2);c.stroke();c.restore();
  }
  drawOpen(g){
    const c=this.ctx,x=g.right,wx=x+22*g.dpr,wy=g.mid-112*g.dpr,ww=102*g.dpr,wh=224*g.dpr;c.save();c.fillStyle='#70c7e7';c.fillRect(wx+7*g.dpr,wy+7*g.dpr,ww-14*g.dpr,wh*.58);c.fillStyle='#69b94a';c.fillRect(wx+7*g.dpr,wy+7*g.dpr+wh*.58,ww-14*g.dpr,wh*.35);c.fillStyle='#7a8790';c.beginPath();c.moveTo(wx+10*g.dpr,wy+wh*.58);c.lineTo(wx+ww*.49,wy+wh*.38);c.lineTo(wx+ww*.75,wy+wh*.58);c.closePath();c.fill();c.fillStyle='#f5dc55';c.beginPath();c.arc(wx+ww*.73,wy+wh*.23,13*g.dpr,0,Math.PI*2);c.fill();c.strokeStyle='#a47b4c';c.lineWidth=8*g.dpr;c.strokeRect(wx,wy,ww,wh);c.restore();
  }
  drawBoundary(g){if(this.p.boundary==='fixed')this.drawFixed(g);else if(this.p.boundary==='free')this.drawFree(g);else this.drawOpen(g)}
  render(){this.resize();const g=this.geo();this.drawBackground(g);this.drawReference(g);this.drawRuler(g);if(this.p.boundary==='open'){this.drawOpen(g);this.drawString(g);this.drawOpenFrame(g)}else{this.drawBoundary(g);this.drawString(g)}this.drawHandle(g)}
  drawOpenFrame(g){const c=this.ctx,x=g.right,wx=x+22*g.dpr,wy=g.mid-112*g.dpr,ww=102*g.dpr,wh=224*g.dpr;c.save();c.strokeStyle='#a47b4c';c.lineWidth=8*g.dpr;c.strokeRect(wx,wy,ww,wh);c.restore()}
}
/* WAVE_RENDERER_MODULE_END */

/* WAVE_CONTROLS_MODULE_START */
class SainslabWaveController{
  constructor(){
    this.canvas=document.getElementById('waveStringCanvas');if(!this.canvas)return;
    this.p=new SainslabWavePhysics();
    this.els={
      wrap:document.getElementById('waveCanvasWrap'),modeLabel:document.getElementById('waveModeLabel'),boundaryLabel:document.getElementById('waveBoundaryLabel'),boundaryExplain:document.getElementById('waveBoundaryExplain'),speedLabel:document.getElementById('waveSpeedLabel'),courantLabel:document.getElementById('waveCourantLabel'),state:document.getElementById('waveStringState'),stateText:document.getElementById('waveStringStateText'),status:document.getElementById('waveStringStatus'),dragHint:document.getElementById('waveDragHint'),markerLabel:document.getElementById('waveMarkerLabel'),amplitude:document.getElementById('waveAmplitude'),amplitudeOut:document.getElementById('waveAmplitudeOut'),frequency:document.getElementById('waveFrequency'),frequencyOut:document.getElementById('waveFrequencyOut'),freqCtrl:document.getElementById('waveFrequencyControl'),pulseWidth:document.getElementById('wavePulseWidth'),pulseWidthOut:document.getElementById('wavePulseWidthOut'),pulseCtrl:document.getElementById('wavePulseWidthControl'),pulseBtn:document.getElementById('wavePulseBtn'),manualCtrl:document.getElementById('waveManualControl'),manualSlider:document.getElementById('waveManualSlider'),damping:document.getElementById('waveDamping'),dampingOut:document.getElementById('waveDampingOut'),tension:document.getElementById('waveTension'),tensionOut:document.getElementById('waveTensionOut'),ruler:document.getElementById('waveToolRuler'),timerTool:document.getElementById('waveToolTimer'),marker:document.getElementById('waveToolMarker'),stopwatch:document.getElementById('waveStopwatch'),stopwatchDisplay:document.getElementById('waveStopwatchDisplay'),stopwatchStart:document.getElementById('waveStopwatchStart'),stopwatchReset:document.getElementById('waveStopwatchReset'),pause:document.getElementById('wavePauseBtn'),step:document.getElementById('waveStepBtn'),repeat:document.getElementById('waveRepeatBtn'),reset:document.getElementById('waveResetBtn')
    };
    this.renderer=new SainslabWaveRenderer(this.canvas,this.p,{ruler:this.els.ruler,marker:this.els.marker});
    this.running=false;this.destroyed=false;this.raf=0;this.lastTs=performance.now();this.acc=0;this.maxCatchup=12;this.dragging=false;this.logged=false;
    this.stopwatch={running:false,time:0};
    this.bind();this.updateUI();this.renderer.render();this.loop=this.loop.bind(this);this.raf=requestAnimationFrame(this.loop);
  }
  status(s){if(this.els.status)this.els.status.textContent=s}
  boundaryText(){return this.p.boundary==='fixed'?'Ujung Terikat':this.p.boundary==='free'?'Ujung Bebas':'Tanpa Ujung'}
  modeText(){return this.p.mode==='manual'?'Manual':this.p.mode==='oscillation'?'Osilasi':'Pulsa'}
  updateBoundaryExplain(){
    if(this.p.boundary==='fixed')this.els.boundaryExplain.innerHTML='<b>Ujung Terikat:</b> titik terakhir selalu y(L,t)=0. Puncak dipantulkan menjadi lembah dan sebaliknya.';
    else if(this.p.boundary==='free')this.els.boundaryExplain.innerHTML='<b>Ujung Bebas:</b> digunakan syarat ∂y/∂x(L,t)=0. Cincin bergerak vertikal mengikuti titik terakhir tali; pantulan tidak membalik fase.';
    else this.els.boundaryExplain.innerHTML='<b>Tanpa Ujung:</b> tali diteruskan melewati area kanan dan memakai lapisan penyerap untuk meminimalkan refleksi numerik.';
  }
  updateUI(){
    this.els.modeLabel.textContent=this.modeText();this.els.boundaryLabel.textContent=this.boundaryText();this.els.speedLabel.textContent=this.p.c().toFixed(2)+' m/s';this.els.courantLabel.textContent='r = '+this.p.courant().toFixed(3);this.els.amplitudeOut.textContent=Math.round(this.p.amplitudePct)+'%';this.els.frequencyOut.textContent=this.p.frequency.toFixed(2)+' Hz';this.els.pulseWidthOut.textContent=this.p.pulseWidth.toFixed(2)+' s';this.els.dampingOut.textContent=Math.round(this.p.dampingPct)+'%';this.els.tensionOut.textContent=Math.round(this.p.tensionPct)+'%';
    this.els.freqCtrl.classList.toggle('hidden',this.p.mode!=='oscillation');this.els.pulseCtrl.classList.toggle('hidden',this.p.mode!=='pulse');this.els.manualCtrl.classList.toggle('hidden',this.p.mode!=='manual');this.els.dragHint.textContent=this.p.mode==='manual'?'Manual: tarik pegangan kiri ↑ ↓':this.p.mode==='oscillation'?'Osilasi otomatis dari sumber kiri':'Pulsa tunggal dari sumber kiri';this.els.markerLabel.classList.toggle('hidden',!this.els.marker.checked);this.els.stopwatch.classList.toggle('hidden',!this.els.timerTool.checked);this.els.pause.textContent=this.running?'Jeda':'Mulai';this.updateBoundaryExplain();
  }
  markActivity(){if(this.logged)return;this.logged=true;try{markProgress('gelombang',75);logActivity('Mencoba simulasi gelombang finite-difference')}catch(e){}}
  bind(){
    document.querySelectorAll('input[name="waveSourceMode"]').forEach(r=>r.addEventListener('change',()=>{this.p.setMode(r.value);this.updateUI();this.status('Mode '+this.modeText()+' aktif.');this.renderer.render()}));
    document.querySelectorAll('input[name="waveBoundary"]').forEach(r=>r.addEventListener('change',()=>{this.p.setBoundary(r.value);this.updateUI();this.status(this.boundaryText()+' aktif.');this.renderer.render()}));
    this.els.amplitude.addEventListener('input',()=>{this.p.amplitudePct=+this.els.amplitude.value;this.updateUI()});
    this.els.frequency.addEventListener('input',()=>{this.p.frequency=+this.els.frequency.value;this.updateUI()});
    this.els.pulseWidth.addEventListener('input',()=>{this.p.pulseWidth=+this.els.pulseWidth.value;this.updateUI()});
    this.els.damping.addEventListener('input',()=>{this.p.dampingPct=+this.els.damping.value;this.updateUI()});
    this.els.tension.addEventListener('input',()=>{this.p.tensionPct=+this.els.tension.value;this.updateUI();if(this.p.courant()>.8)this.status('Peringatan: rasio Courant melewati batas aman.');});
    this.els.ruler.addEventListener('change',()=>this.renderer.render());this.els.marker.addEventListener('change',()=>{this.updateUI();this.renderer.render()});this.els.timerTool.addEventListener('change',()=>this.updateUI());
    this.els.manualSlider.addEventListener('input',()=>{if(this.p.mode!=='manual')return;this.p.setManualNormalized(+this.els.manualSlider.value/100);this.markActivity();if(!this.running)this.start()});this.els.manualSlider.addEventListener('change',()=>{this.p.setManualNormalized(0);this.els.manualSlider.value='0'});
    this.els.pulseBtn.addEventListener('click',()=>{if(this.p.mode!=='pulse')return;this.p.startPulse();this.markActivity();if(!this.running)this.start();this.status('Satu pulsa half-sine dikirim dari sumber kiri.')});
    this.els.pause.addEventListener('click',()=>this.running?this.pause():this.start());this.els.step.addEventListener('click',()=>this.stepFrame());this.els.repeat.addEventListener('click',()=>this.repeat());this.els.reset.addEventListener('click',()=>this.reset());
    this.els.stopwatchStart.addEventListener('click',()=>{this.stopwatch.running=!this.stopwatch.running;this.els.stopwatchStart.textContent=this.stopwatch.running?'Jeda':'Mulai'});this.els.stopwatchReset.addEventListener('click',()=>{this.stopwatch.running=false;this.stopwatch.time=0;this.els.stopwatchStart.textContent='Mulai';this.renderStopwatch()});
    this.canvas.addEventListener('pointerdown',e=>this.pointerDown(e));this.canvas.addEventListener('pointermove',e=>this.pointerMove(e));this.canvas.addEventListener('pointerup',e=>this.pointerUp(e));this.canvas.addEventListener('pointercancel',e=>this.pointerUp(e));
    this.canvas.addEventListener('keydown',e=>{if(this.p.mode!=='manual')return;if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();const delta=e.key==='ArrowUp'?.08:-.08;const cur=+this.els.manualSlider.value/100,next=Math.max(-1,Math.min(1,cur+delta));this.els.manualSlider.value=Math.round(next*100);this.p.setManualNormalized(next);this.markActivity();if(!this.running)this.start()}if(e.key===' '){e.preventDefault();this.p.setManualNormalized(0);this.els.manualSlider.value='0'}});
  }
  pointerNorm(e){const rect=this.canvas.getBoundingClientRect(),g=this.renderer.geo();const dpr=g.dpr,y=(e.clientY-rect.top)*dpr;const physical=(g.mid-y)/g.yScale;return Math.max(-1,Math.min(1,physical/Math.max(.001,this.p.amplitude())))}
  pointerDown(e){if(this.p.mode!=='manual')return;const rect=this.canvas.getBoundingClientRect(),g=this.renderer.geo(),x=(e.clientX-rect.left)*g.dpr;if(x>g.left+60*g.dpr)return;this.dragging=true;this.canvas.setPointerCapture?.(e.pointerId);const n=this.pointerNorm(e);this.p.setManualNormalized(n);this.els.manualSlider.value=Math.round(n*100);this.markActivity();if(!this.running)this.start();this.status('Sumber manual sedang digerakkan.')}
  pointerMove(e){if(!this.dragging||this.p.mode!=='manual')return;const n=this.pointerNorm(e);this.p.setManualNormalized(n);this.els.manualSlider.value=Math.round(n*100)}
  pointerUp(e){if(!this.dragging)return;this.dragging=false;try{this.canvas.releasePointerCapture?.(e.pointerId)}catch(_e){}this.p.setManualNormalized(0);this.els.manualSlider.value='0';this.status('Sumber kembali menuju posisi setimbang.')}
  start(){this.running=true;this.lastTs=performance.now();this.updateUI();this.status('Simulasi berjalan.');this.markActivity()}
  pause(){this.running=false;this.updateUI();this.status('Simulasi dijeda. Posisi tali dan stopwatch berhenti.')}
  stepFrame(){if(this.running)this.pause();const frame=1/60,steps=Math.round(frame/this.p.dt);for(let i=0;i<steps;i++)this.p.step();if(this.stopwatch.running)this.stopwatch.time+=steps*this.p.dt;this.renderStopwatch();this.renderer.render();this.status('Maju satu frame simulasi ('+(steps*this.p.dt).toFixed(3)+' s).')}
  repeat(){const mode=this.p.mode,ok=this.p.replayCurrent();if(!ok){this.status('Belum ada gerakan manual yang dapat diulangi.');return}this.p.mode=mode;if(mode==='oscillation')this.p.phase=0;if(mode==='pulse')this.p.startPulse();this.start();this.status(mode==='manual'?'Mengulangi gerakan manual terakhir.':mode==='oscillation'?'Osilasi diulang dari fase awal.':'Pulsa dikirim ulang.')}
  reset(){const mode=this.p.mode,boundary=this.p.boundary;this.p.resetEnergy();this.p.mode=mode;this.p.boundary=boundary;this.running=false;this.stopwatch.running=false;this.stopwatch.time=0;this.els.stopwatchStart.textContent='Mulai';this.els.manualSlider.value='0';this.renderStopwatch();this.updateUI();this.renderer.render();this.status('Energi gelombang dibersihkan dan kondisi awal dikembalikan.')}
  renderStopwatch(){const sec=this.stopwatch.time,m=Math.floor(sec/60),s=Math.floor(sec%60),cs=Math.floor((sec-Math.floor(sec))*100);this.els.stopwatchDisplay.textContent=String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')+'.'+String(cs).padStart(2,'0')}
  loop(ts){if(this.destroyed)return;let elapsed=Math.min(.10,Math.max(0,(ts-this.lastTs)/1000));this.lastTs=ts;if(this.running){this.acc+=elapsed;let n=0;while(this.acc>=this.p.dt&&n<this.maxCatchup){this.p.step();this.acc-=this.p.dt;if(this.stopwatch.running)this.stopwatch.time+=this.p.dt;n++}if(n===this.maxCatchup)this.acc=0}this.renderStopwatch();this.els.state.classList.toggle('running',this.running);this.els.stateText.textContent=this.running?'Bergerak':'Dijeda';this.els.speedLabel.textContent=this.p.c().toFixed(2)+' m/s';this.els.courantLabel.textContent='r = '+this.p.courant().toFixed(3);this.renderer.render();this.raf=requestAnimationFrame(this.loop)}
  destroy(){this.destroyed=true;if(this.raf)cancelAnimationFrame(this.raf)}
}
function initWaveStringLab(){stopWaveStringLab();waveStringLabState=new SainslabWaveController()}
/* WAVE_CONTROLS_MODULE_END */

/* WAVE_TESTS_MODULE_START */
function runSainslabWaveSelfTests(){
  const results=[];
  const probeReflection=(boundary)=>{
    const p=new SainslabWavePhysics();
    p.boundary=boundary;p.tensionPct=100;p.dampingPct=0;p.mode='pulse';p.amplitudePct=80;p.pulseWidth=.18;p.startPulse();
    const idx=p.N-40;let min=Infinity,max=-Infinity,maxGrad=0;
    for(let k=0;k<700;k++){
      p.step();
      if(p.time>.75){min=Math.min(min,p.now[idx]);max=Math.max(max,p.now[idx])}
      maxGrad=Math.max(maxGrad,Math.abs(p.now[p.N-1]-p.now[p.N-2]));
    }
    return {min,max,maxGrad,end:p.now[p.N-1]};
  };
  const p=new SainslabWavePhysics();
  results.push({name:'Courant <= 0.8',pass:p.courant()<=.8,value:+p.courant().toFixed(4)});
  p.tensionPct=100;results.push({name:'Courant maksimum <= 0.8',pass:p.courant()<=.8,value:+p.courant().toFixed(4)});
  const fixed=probeReflection('fixed');
  results.push({name:'Fixed end y(L,t)=0',pass:Math.abs(fixed.end)<1e-10,value:fixed.end});
  results.push({name:'Pulsa positif fixed memantul negatif',pass:fixed.min<-.20,value:+fixed.min.toFixed(4)});
  const free=probeReflection('free');
  results.push({name:'Pulsa positif free memantul positif',pass:free.max>.20,value:+free.max.toFixed(4)});
  results.push({name:'Gradien free end mendekati nol',pass:free.maxGrad<.01,value:+free.maxGrad.toFixed(5)});
  const open=probeReflection('open');
  const fixedRef=Math.max(Math.abs(fixed.min),Math.abs(fixed.max));
  const openRef=Math.max(Math.abs(open.min),Math.abs(open.max));
  results.push({name:'No End meminimalkan refleksi',pass:openRef<fixedRef*.25,value:+(openRef/fixedRef).toFixed(3)});
  const low=new SainslabWavePhysics();low.tensionPct=10;const high=new SainslabWavePhysics();high.tensionPct=100;
  results.push({name:'Tegangan menaikkan cepat rambat',pass:high.c()>low.c(),value:[+low.c().toFixed(2),+high.c().toFixed(2)]});
  return results;
}
window.runSainslabWaveSelfTests=runSainslabWaveSelfTests;
/* WAVE_TESTS_MODULE_END */

function drawWave(){let a=+document.getElementById('amp').value,f=+document.getElementById('freq').value;document.getElementById('ampTxt').textContent=a;document.getElementById('freqTxt').textContent=f;let pts=[];for(let x=0;x<=600;x+=4){let y=125-a*Math.sin((x/600)*Math.PI*2*f);pts.push((x===0?'M':'L')+x+' '+y.toFixed(1))}document.getElementById('wavePath').setAttribute('d',pts.join(' '))}
function calcWave(){let l=+document.getElementById('lambda').value,f=+document.getElementById('freqCalc').value;if(l<=0||f<=0)return;document.getElementById('resWave').innerHTML=`v = ${l} × ${f} = <b>${(l*f).toFixed(2)} m/s</b>`;markProgress('gelombang',75);logActivity('Menghitung rumus gelombang')}
function drawRay(){let a=+document.getElementById('angle').value;document.getElementById('angleTxt').textContent=a+'°';let rad=a*Math.PI/180,len=175,x=300-len*Math.sin(rad),y=125-len*Math.cos(rad),xo=300+len*Math.sin(rad),yo=125-len*Math.cos(rad);document.getElementById('inRay').setAttribute('x1',x);document.getElementById('inRay').setAttribute('y1',y);document.getElementById('outRay').setAttribute('x2',xo);document.getElementById('outRay').setAttribute('y2',yo)}
function calcLight(){let n1=+document.getElementById('n1').value,n2=+document.getElementById('n2').value,t1=+document.getElementById('theta1').value,ratio=n1*Math.sin(t1*Math.PI/180)/n2;if(Math.abs(ratio)>1){document.getElementById('resLight').textContent='Tidak ada sudut bias nyata untuk nilai ini (terjadi kondisi menuju pemantulan total).';return}let t2=Math.asin(ratio)*180/Math.PI;document.getElementById('resLight').innerHTML=`sin θ₂ = (${n1}/${n2}) sin ${t1}°<br>θ₂ = <b>${t2.toFixed(2)}°</b>`;markProgress('cahaya',75);logActivity('Menghitung pembiasan cahaya')}
// Kuis Evaluasi: pilihan materi -> persiapan -> pengerjaan -> evaluasi.
let qePhase='lobby',qeQuestions=[],qeDeadline=0;
const QE_SECONDS=20*60;
function qeMinutes(t){try{const n=Number(JSON.parse(localStorage.getItem('g2c_quiz_minutes_v1')||'{}')[t]);return Number.isInteger(n)&&n>=1&&n<=120?n:20}catch{return 20}}
function qmLoadTimes(){for(const t of ['getaran','gelombang','cahaya'])document.getElementById('qmTime_'+t).value=qeMinutes(t)}
function qmSaveTimes(){if(currentUser?.role!=='teacher')return;const d={};for(const t of ['getaran','gelombang','cahaya']){const n=Number(document.getElementById('qmTime_'+t).value);if(!Number.isInteger(n)||n<1||n>120){alert('Masukkan durasi 1–120 menit.');return}d[t]=n}localStorage.setItem('g2c_quiz_minutes_v1',JSON.stringify(d));document.getElementById('qmTimeMsg').textContent='Durasi tersimpan untuk kuis berikutnya.'}

function qeEl(id){return document.getElementById(id)}
function qeSetPhase(phase){qePhase=phase;qeEl('qeLobby').classList.toggle('hidden',phase!=='lobby');qeEl('qePlay').classList.toggle('hidden',phase!=='active');qeEl('qeResult').classList.toggle('hidden',phase!=='result');qeEl('qeCancel').classList.toggle('hidden',phase!=='active')}
function qeStop(){clearInterval(timerId);timerId=null;qeDeadline=0;qeMusicStop();}
function qeReset(){qeStop();qeQuestions=[];quizAnswers=[];quizFinished=false;quizTimedOut=false;timerSec=QE_SECONDS;qIndex=0;qScore=0;qeSetPhase('lobby');qeEl('qeReady').classList.add('hidden');qeEl('quizDesc').textContent='Pilih materi yang ingin kamu kerjakan.';renderTimer()}
function qeConfirmExit(){if(qePhase!=='active')return true;if(!confirm('Batalkan kuis? Semua jawaban pada pengerjaan ini akan dihapus dan nilai tidak akan disimpan.'))return false;qeReset();return true}
function qeRenderTopics(selected){const icons={getaran:'<path d="M4 4h16M12 4l5 11"/><circle cx="17" cy="17" r="3"/><path d="M5 18q7 6 15 0" stroke-dasharray="2 3"/>',gelombang:'<path d="M2 12c3-10 7-10 10 0s7 10 10 0"/>',cahaya:'<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>'};qeEl('quizTabs').innerHTML=['getaran','gelombang','cahaya'].map(t=>`<button type="button" class="qe-topic ${selected===t?'active':''}" aria-pressed="${selected===t}" onclick="selectQuizTopic('${t}')"><span class="qe-icon"><svg viewBox="0 0 24 24" aria-hidden="true">${icons[t]}</svg></span><span><strong>${topicData[t].name}</strong><small>${getQuizQuestions(t).length} soal · ${qeMinutes(t)} menit</small></span></button>`).join('')}
function openQuiz(t){if(currentUser?.role!=='student'){alert('Masuk sebagai siswa untuk mengerjakan kuis.');return}showPage('quiz');if(qePhase==='active')return;qeReset();qeRenderTopics(null);if(t&&topicData[t])selectQuizTopic(t);window.scrollTo({top:0,behavior:'instant'})}
function selectQuizTopic(t){if(qePhase!=='lobby'||!['getaran','gelombang','cahaya'].includes(t))return;currentQuizTopic=t;qeRenderTopics(t);qeEl('qeReadyTitle').textContent='Kuis '+topicData[t].name;qeEl('qeReadyInfo').textContent=getQuizQuestions(t).length+' soal pilihan ganda • '+qeMinutes(t)+' menit • Waktu belum berjalan';qeEl('qeReady').classList.remove('hidden')}
function cancelQuiz(){if(!qeConfirmExit())return;qeRenderTopics(null);window.scrollTo({top:0,behavior:'instant'})}
function qeStartActual(t){if(currentUser?.role!=='student'||qePhase!=='lobby'||qeEl('qeReady').classList.contains('hidden')||!['getaran','gelombang','cahaya'].includes(t)||t!==currentQuizTopic)return;qeQuestions=getQuizQuestions(t).map(q=>({...q,o:[...q.o]}));for(let i=qeQuestions.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[qeQuestions[i],qeQuestions[j]]=[qeQuestions[j],qeQuestions[i]];}if(!qeQuestions.length){alert('Belum ada soal pada materi ini.');return}qeStop();g2cQuizStart();qIndex=0;qScore=0;answered=false;quizFinished=false;quizTimedOut=false;quizAnswers=Array(qeQuestions.length).fill(null);timerSec=qeMinutes(t)*60;qeDeadline=Date.now()+timerSec*1000;qeSetPhase('active');qeMusicPlay();qeEl('quizDesc').textContent=`Kuis ${topicData[t].name} — ${qeQuestions.length} soal pilihan ganda`;renderQuestion();renderTimer();timerId=setInterval(qeTick,250);logActivity('Memulai kuis '+topicData[t].name);window.scrollTo({top:0,behavior:'instant'})}
function qeTick(){if(qePhase!=='active')return;timerSec=Math.max(0,Math.ceil((qeDeadline-Date.now())/1000));renderTimer();if(timerSec<=0){quizTimedOut=true;finishQuiz(true)}}
function qeDrawIllustration(q){const el=qeEl('qeIllustration');el.replaceChildren();el.hidden=!q.image;if(q.image){const img=document.createElement('img');img.src=q.image;img.alt='Ilustrasi soal';el.append(img)}}
function renderQuestion(){if(qePhase!=='active')return;let qs=qeQuestions,q=qs[qIndex];if(!q)return;let chosen=quizAnswers[qIndex];qeEl('questionText').textContent=q.q;qeDrawIllustration(q);qeEl('qeStep').textContent=`Soal ${qIndex+1} / ${qs.length}`;qeEl('options').innerHTML=q.o.map((x,i)=>`<button type="button" class="option ${chosen===i?'selected':''}" aria-pressed="${chosen===i}" onclick="answer(${i})"><span class="qe-letter">${String.fromCharCode(65+i)}</span><span>${escapeHtml(x)}</span></button>`).join('');let fb=qeEl('feedback');fb.className='feedback';fb.textContent='';let next=qeEl('nextBtn');next.classList.remove('hidden');next.textContent=qIndex===qs.length-1?'Periksa Soal Kembali':'Soal Berikutnya';renderQuestionNumbers()}
function renderQuestionNumbers(){qeEl('qNumbers').innerHTML=qeQuestions.map((_,i)=>`<button type="button" onclick="jumpQuestion(${i})" aria-label="Soal ${i+1}, ${quizAnswers[i]===null?'belum dijawab':'sudah dijawab'}" ${i===qIndex?'aria-current="step"':''} class="${quizAnswers[i]!==null?'answered ':''}${i===qIndex?'current':''}">${i+1}</button>`).join('');qeEl('qeFill').style.width=(100*quizAnswers.filter(v=>v!==null).length/qeQuestions.length)+'%';qeEl('qeProgress').textContent=`${quizAnswers.filter(v=>v!==null).length} dari ${qeQuestions.length} soal dijawab`}
function answer(i){if(qePhase!=='active'||Date.now()>=qeDeadline){qeTick();return}if(!Number.isInteger(i)||i<0||i>=qeQuestions[qIndex].o.length)return;quizAnswers[qIndex]=i;renderQuestion()}
function jumpQuestion(i){if(qePhase!=='active'||!Number.isInteger(i)||i<0||i>=qeQuestions.length)return;qIndex=i;renderQuestion()}
function nextQuestion(){if(qePhase!=='active')return;if(qIndex<qeQuestions.length-1){qIndex++}else{let unanswered=quizAnswers.findIndex(v=>v===null);qIndex=unanswered>=0?unanswered:0}renderQuestion()}
function finishQuiz(fromTimer=false){if(qePhase!=='active'||quizFinished)return;let qs=qeQuestions,unanswered=quizAnswers.filter(v=>v===null).length;fromTimer=fromTimer||Date.now()>=qeDeadline;if(!fromTimer&&!confirm(unanswered?`Masih ada ${unanswered} soal belum dijawab. Kumpulkan sekarang? Soal kosong dihitung salah dan jawaban tidak dapat diubah.`:'Kumpulkan kuis dan lihat hasil evaluasi? Jawaban tidak dapat diubah setelah dikumpulkan.')){qeTick();return}fromTimer=fromTimer||Date.now()>=qeDeadline;quizTimedOut=fromTimer;quizFinished=true;qeStop();qScore=quizAnswers.reduce((n,ans,i)=>n+(ans===qs[i].a?1:0),0);let total=qs.length,score=Math.round(qScore/total*100),allAnswered=unanswered===0,minimum=quizPassMinimum(total),pass=qScore>=minimum&&allAnswered,s=state();s.scores[currentQuizTopic]=Math.max(s.scores[currentQuizTopic]||0,score);s.progress[currentQuizTopic]=pass?100:Math.max(s.progress[currentQuizTopic]||0,85);s.activities.unshift({label:`Menyelesaikan kuis ${topicData[currentQuizTopic].name} — ${qScore}/${total} benar${pass?' (tuntas)':' (remidi)'}`,time:new Date().toLocaleString('id-ID')});saveState(s);g2cRecordQuizAttempt({topic:currentQuizTopic,correct:qScore,total,answers:quizAnswers,questions:qs});qeSetPhase('result');qeEl('quizDesc').textContent='Hasil dan pembahasan kuis '+topicData[currentQuizTopic].name;qeEl('qeResultContent').innerHTML=`<h2>Hasil Kuis ${topicData[currentQuizTopic].name}</h2><div class="qe-result-metrics"><div><small>Nilai</small><strong>${score}/100</strong></div><div><small>Benar</small><strong>${qScore}</strong></div><div><small>Salah</small><strong>${total-qScore-unanswered}</strong></div><div><small>Tidak dijawab</small><strong>${unanswered}</strong></div></div><div class="result-box ${pass?'pass':'remedial'}"><b>${pass?'Tuntas':'Perlu Remidi'}</b><br>${fromTimer?'Waktu habis. Kuis telah dikumpulkan otomatis. ':''}${pass?'Bagus! Kamu telah memenuhi batas ketuntasan.':`Batas ketuntasan adalah minimal ${minimum} jawaban benar dari ${total} soal dan seluruh soal terjawab. Pelajari pembahasan sebelum mencoba kembali.`}</div>`;qeEl('qeRetry').textContent=pass?'Ulangi Kuis':'Persiapan Remidi';qeEl('qeReview').innerHTML=buildQuizReview(qs);updateStats();if(!qeEl('pageQuiz').classList.contains('hidden'))window.scrollTo({top:0,behavior:'instant'})}
function buildQuizReview(qs){return `<div class="review-wrap"><h3 class="qe-review-title">Evaluasi — Jawaban Benar &amp; Pembahasan</h3>${qs.map((q,i)=>{let ans=quizAnswers[i],ok=ans===q.a,user=ans===null?'Tidak dijawab':`${String.fromCharCode(65+ans)}. ${q.o[ans]}`,correct=`${String.fromCharCode(65+q.a)}. ${q.o[q.a]}`;return `<div class="review-card ${ok?'good':'bad'}"><h4>Soal ${i+1} — ${ok?'Benar':ans===null?'Tidak dijawab':'Salah'}</h4><div class="review-line"><b>Soal:</b> ${escapeHtml(q.q)}</div><div class="review-line"><b>Jawaban kamu:</b> ${escapeHtml(user)}</div><div class="review-line"><b>Jawaban benar:</b> ${escapeHtml(correct)}</div><div class="review-explain"><b>Pembahasan:</b> ${escapeHtml(q.e)}</div></div>`}).join('')}</div>`}
function startRemedial(){openQuiz(currentQuizTopic)}
window.addEventListener('beforeunload',e=>{if(qePhase==='active'){e.preventDefault();e.returnValue=''}});
function renderTimer(){let m=Math.max(0,Math.floor(timerSec/60)),s=Math.max(0,timerSec%60),el=document.getElementById('timer');el.textContent=String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');el.classList.toggle('warning',timerSec<=300);el.classList.toggle('critical',timerSec<=60)}
function updateStats(){if(!currentUser||currentUser.role==='teacher')return;let s=state(),p=Math.round((s.progress.getaran+s.progress.gelombang+s.progress.cahaya)/3),scores=Object.values(s.scores).filter(v=>v>0),avg=scores.length?Math.round(scores.reduce((a,b)=>a+b,0)/scores.length):0;let a=document.getElementById('activityDonut'),b=document.getElementById('scoreDonut');if(a){a.style.setProperty('--p',p);a.textContent=p+'%'}if(b){b.style.setProperty('--p',avg);b.textContent=avg+'%'}let map=[['actGetaran',s.progress.getaran],['actGelombang',s.progress.gelombang],['actCahaya',s.progress.cahaya],['scoreGetaran',s.scores.getaran||0],['scoreGelombang',s.scores.gelombang||0],['scoreCahaya',s.scores.cahaya||0]];map.forEach(([id,v])=>{let el=document.getElementById(id);if(el)el.textContent=Math.round(v)+'%'})}

function resolveProfileAvatar(value){
  if(!value)return '';
  if(BUILTIN_PROFILE_AVATARS[value])return BUILTIN_PROFILE_AVATARS[value];
  if(/^data:image\//.test(value))return value;
  return '';
}
function setProfileImage(containerId,imgId,fallbackId,avatarValue){
  let container=document.getElementById(containerId),
      img=document.getElementById(imgId),
      fallback=document.getElementById(fallbackId),
      src=resolveProfileAvatar(avatarValue);
  if(!container||!img)return;
  if(src){
    img.src=src;
    container.classList.add('has-photo');
    if(fallback)fallback.style.display='none';
  }else{
    img.removeAttribute('src');
    container.classList.remove('has-photo');
    if(fallback)fallback.style.display='';
  }
}
function applyProfileIdentity(){
  if(!currentUser)return;
  ['headerName','dashName','profName'].forEach(id=>{
    let e=document.getElementById(id);if(e)e.textContent=currentUser.name||currentUser.username;
  });
  ['headerClass','profClass'].forEach(id=>{
    let e=document.getElementById(id);if(e)e.textContent=currentUser.className||'Belum memilih kelas';
  });
  let pu=document.getElementById('profUser');if(pu)pu.textContent=currentUser.username||'';
  setProfileImage('headerAvatar','headerAvatarImg','headerAvatarFallback',currentUser.avatar);
  setProfileImage('profileAvatarBig','profileAvatarImg','profileAvatarFallback',currentUser.avatar);
}
function renderProfileAvatarChoices(){
  let box=document.getElementById('profileAvatarChoices');if(!box)return;
  let selected=pendingProfileAvatar??currentUser?.avatar??'';
  box.innerHTML=Object.entries(BUILTIN_PROFILE_AVATARS).map(([key,src])=>`
    <button type="button" class="avatar-option ${selected===key?'selected':''}" onclick="selectBuiltinAvatar('${key}')">
      <img src="${src}" alt="Pilihan avatar siswa">
      <span class="check">✓</span>
    </button>`).join('');
}
function openProfileEditor(){
  if(!currentUser||currentUser.role==='teacher')return;
  pendingProfileAvatar=currentUser.avatar||'builtin:1';
  let panel=document.getElementById('profileEditPanel');
  if(panel)panel.classList.remove('hidden');
  document.getElementById('profileEditName').value=currentUser.name||currentUser.username||'';
  document.getElementById('profileEditClass').value=validStudentClass(currentUser.className);
  document.getElementById('profileEditUsername').value=currentUser.username||'';
  document.getElementById('profileSaveMessage').textContent='';
  document.getElementById('profileGalleryStatus').textContent='Belum memilih foto dari galeri.';
  renderProfileAvatarChoices();
  panel?.scrollIntoView({behavior:'smooth',block:'center'});
}
function closeProfileEditor(){
  pendingProfileAvatar=null;
  let panel=document.getElementById('profileEditPanel');
  if(panel)panel.classList.add('hidden');
  let input=document.getElementById('profileGalleryInput');if(input)input.value='';
  let msg=document.getElementById('profileSaveMessage');if(msg)msg.textContent='';
  applyProfileIdentity();
}
function selectBuiltinAvatar(key){
  pendingProfileAvatar=key;
  document.getElementById('profileGalleryStatus').textContent='Avatar bawaan dipilih.';
  renderProfileAvatarChoices();
  setProfileImage('profileAvatarBig','profileAvatarImg','profileAvatarFallback',pendingProfileAvatar);
}
function compressProfileImage(file,callback){
  let reader=new FileReader();
  reader.onload=ev=>{
    let img=new Image();
    img.onload=()=>{
      let max=360,scale=Math.min(1,max/Math.max(img.width,img.height)),
          w=Math.max(1,Math.round(img.width*scale)),
          h=Math.max(1,Math.round(img.height*scale)),
          canvas=document.createElement('canvas');
      canvas.width=w;canvas.height=h;
      let ctx=canvas.getContext('2d');
      ctx.drawImage(img,0,0,w,h);
      let data=canvas.toDataURL('image/jpeg',.82);
      callback(data);
    };
    img.onerror=()=>callback('');
    img.src=ev.target.result;
  };
  reader.onerror=()=>callback('');
  reader.readAsDataURL(file);
}
function handleProfileGallery(event){
  let file=event.target.files?.[0];
  if(!file)return;
  if(!file.type.startsWith('image/')){
    document.getElementById('profileGalleryStatus').textContent='File harus berupa gambar.';
    return;
  }
  document.getElementById('profileGalleryStatus').textContent='Memproses foto...';
  compressProfileImage(file,data=>{
    if(!data){
      document.getElementById('profileGalleryStatus').textContent='Foto tidak dapat dibaca.';
      return;
    }
    pendingProfileAvatar=data;
    document.getElementById('profileGalleryStatus').textContent='Foto dari galeri siap digunakan.';
    renderProfileAvatarChoices();
    setProfileImage('profileAvatarBig','profileAvatarImg','profileAvatarFallback',pendingProfileAvatar);
  });
}
function saveProfileChanges(){
  if(!currentUser||currentUser.role==='teacher')return;
  let name=document.getElementById('profileEditName').value.trim(),
      className=document.getElementById('profileEditClass').value.trim(),
      msg=document.getElementById('profileSaveMessage');
  if(name.length<2){msg.style.color='#b4233c';msg.textContent='Nama minimal 2 karakter.';return}
  if(!validStudentClass(className)){msg.style.color='#b4233c';msg.textContent='Silakan pilih kelas VIII A atau VIII B.';return}
  let us=users(),record=us[currentUser.username];
  if(!record){msg.style.color='#b4233c';msg.textContent='Data akun tidak ditemukan.';return}
  record.name=name;
  record.className=className;
  record.avatar=pendingProfileAvatar||record.avatar||'builtin:1';
  us[currentUser.username]=record;
  localStorage.setItem(USERS_KEY,JSON.stringify(us));
  currentUser={username:currentUser.username,...record};
  localStorage.setItem(CURRENT_KEY,JSON.stringify(currentUser));
  msg.style.color='#1f7a3c';
  msg.textContent='Profil berhasil disimpan.';
  applyProfileIdentity();
  renderProfileAvatarChoices();
  setTimeout(()=>{let p=document.getElementById('profileEditPanel');if(p)p.classList.add('hidden')},450);
}
function renderProfile(){
  if(currentUser?.role==='teacher'){showPage('teacher');return}
  applyProfileIdentity();
  let s=state(),
      box=document.getElementById('profileProgress');
  box.innerHTML=['getaran','gelombang','cahaya'].map(t=>`<div class="progress-item"><b>${topicData[t].name}</b><div class="track"><div class="fill" style="width:${s.progress[t]}%"></div></div><span>${s.progress[t]}%</span></div>`).join('');
  let h=document.getElementById('activityHistory');
  h.innerHTML=s.activities.length?s.activities.slice(0,6).map(a=>`<div class="activity-row"><b>${a.label}</b><br><small>${a.time}</small></div>`).join(''):'<div class="activity-row">Belum ada aktivitas tersimpan.</div>';
}
function teacherStudentsData(){
  let us=users();
  return Object.entries(us).filter(([_,u])=>u.role==='student').map(([username,u])=>{
    let s=state(username);
    let progress=Math.round((Number(s.progress.getaran||0)+Number(s.progress.gelombang||0)+Number(s.progress.cahaya||0))/3);
    let getaran=Number(s.scores.getaran||0);
    let latest=s.activities&&s.activities.length?s.activities[0]:null;
    let quizActivity=(s.activities||[]).find(a=>/Menyelesaikan (?:remidi )?kuis Getaran|Menyelesaikan kuis Getaran/i.test(a.label||''));
    let match=quizActivity?.label?.match(/(\d+)\s*\/\s*(\d+)\s*benar/i);
    let totalQuestions=match?Number(match[2]):15;
    let correct=match?Number(match[1]):(getaran?Math.round(getaran*totalQuestions/100):null);
    let minimum=quizPassMinimum(totalQuestions);
    let status=correct==null?'Belum Mengerjakan':(correct>=minimum?'Tuntas':'Remidi');
    return {username,...u,s,progress,getaran,correct,totalQuestions,status,latest};
  });
}
function teacherStatus(status){
  if(status==='Tuntas')return '<span class="teacher-status pass">Tuntas</span>';
  if(status==='Remidi')return '<span class="teacher-status remedial">Remidi</span>';
  return '<span class="teacher-status none">Belum Mengerjakan</span>';
}
function teacherView(view){
  if(currentUser?.role!=='teacher')return;
  teacherViewBusy=true;showPage('teacher');teacherViewBusy=false;
  ['Dashboard','Students','Quiz','Activity','Questions','Animations','Materials','GameSettings','Detail'].forEach(v=>{
    let e=document.getElementById('teacherView'+v);if(e)e.classList.add('hidden');
  });
  let target=document.getElementById('teacherView'+view.charAt(0).toUpperCase()+view.slice(1));
  if(target)target.classList.remove('hidden');
  ['Dashboard','Students','Quiz','Activity','Questions','Animations','Materials','GameSettings'].forEach(v=>{
    let b=document.getElementById('teacherNav'+v);if(b)b.classList.toggle('active',v.toLowerCase()===view);
  });
  if(view==='dashboard')renderTeacher();
  if(view==='students')renderTeacherStudents();
  if(view==='quiz')renderTeacherQuiz();
  if(view==='activity'){renderTeacherActivity();if(window.g2cLKPDteacherRender)window.g2cLKPDteacherRender();}
  if(view==='questions')renderTeacherQuestionManager();
  if(view==='animations')renderTeacherAnimationManager();
  
  if(view==='gameSettings')renderScienceAdventureTeacher();
}


function renderTeacherAnimationManager(){
  if(currentUser?.role!=='teacher')return;
  renderTeacherAnimationStats();
  renderTeacherAnimationBank();
  updateAnimationStorageInfo();
}
function renderTeacherAnimationStats(){
  let items=teacherAnimations(),
      published=items.filter(x=>x.status==='published').length;
  let total=document.getElementById('animationTotal'),
      pub=document.getElementById('animationPublished'),
      draft=document.getElementById('animationDraft');
  if(total)total.textContent=items.length;
  if(pub)pub.textContent=published;
  if(draft)draft.textContent=items.length-published;
}
async function saveTeacherAnimation(status){
  if(currentUser?.role!=='teacher'||animationSaveBusy)return;
  const title=document.getElementById('animationTitle').value.trim(),
        topic=document.getElementById('animationTopic').value,
        description=document.getElementById('animationDescription').value.trim(),
        source=document.getElementById('animationSource').value.trim(),
        sourceUrl=document.getElementById('animationSourceUrl').value.trim(),
        license=document.getElementById('animationLicense').value.trim(),
        file=document.getElementById('animationVideoFile').files?.[0]||null,
        editId=document.getElementById('animationEditId').value,
        msg=document.getElementById('animationManagerMessage');
  const fail=text=>{msg.style.color='#b4233c';msg.textContent=text;};
  if(!title){fail('Judul video animasi belum diisi.');return;}
  if(sourceUrl&&!safeAnimationSourceUrl(sourceUrl)){fail('Tautan sumber harus berupa URL HTTP atau HTTPS yang valid.');return;}
  const mime=file?animationMime(file):'';
  if(file&&(!mime||!file.size)){fail('Pilih file video yang valid dan tidak kosong (MP4, MOV, WebM, atau format video lain).');return;}
  if(!editId&&!file){fail('Pilih file video animasi terlebih dahulu.');return;}
  const items=teacherAnimations(),i=editId?items.findIndex(x=>x.id===editId):-1;
  if(editId&&i<0){fail('Video tidak ditemukan. Buka ulang daftar video.');return;}
  const previous=i>=0?items[i]:null;
  const id=previous?.id||'anim_'+Date.now()+'_'+Math.random().toString(36).slice(2,9);
  const record={...(previous||{id,createdAt:new Date().toISOString()}),topic,title,description,source,sourceUrl,license,status,updatedAt:new Date().toISOString()};
  const controls=[...document.querySelectorAll('#teacherViewAnimations input,#teacherViewAnimations select,#teacherViewAnimations textarea,#teacherViewAnimations button')];
  const disabled=controls.map(el=>el.disabled);
  animationSaveBusy=true;controls.forEach(el=>el.disabled=true);
  let newBlobId=null,committed=false;
  try{
    if(file){
      msg.style.color='#526a80';
      msg.textContent='Menyimpan video '+animationFileSize(file.size)+' ke browser. Mohon tunggu dan jangan tutup halaman.';
      // Store a new blob before updating metadata, so an unsuccessful replacement leaves the old video intact.
      newBlobId=id+'_file_'+Date.now()+'_'+Math.random().toString(36).slice(2,9);
      const blob=file.type===mime?file:file.slice(0,file.size,mime);
      await putAnimationBlob(newBlobId,blob);
      Object.assign(record,{blobId:newBlobId,fileName:file.name,mime,size:file.size});
    }
    const latest=teacherAnimations();
    if(previous){const index=latest.findIndex(x=>x.id===id);if(index<0)throw new Error('Video tidak ditemukan');latest[index]=record;}
    else latest.unshift(record);
    saveTeacherAnimationsMeta(latest);committed=true;
    if(previous&&newBlobId)await deleteAnimationBlob(previous.blobId||previous.id);
    msg.style.color='#23753b';
    msg.textContent=status==='published'?'Video animasi berhasil diterbitkan dan tersedia pada akun Student di browser ini.':'Video animasi berhasil disimpan sebagai Draft.';
    if(/\.mov$/i.test(record.fileName||''))msg.textContent+=' Jika MOV tidak dapat diputar, gunakan MP4 (H.264/AAC).';
    resetAnimationForm(false);
    renderTeacherAnimationManager();
  }catch(e){
    if(newBlobId&&!committed)await deleteAnimationBlob(newBlobId);
    fail(animationStorageError(e));
  }finally{
    animationSaveBusy=false;controls.forEach((el,index)=>el.disabled=disabled[index]);
    updateAnimationStorageInfo();
  }
}
function resetAnimationForm(clearMessage=true){
  let ids=['animationTitle','animationDescription','animationSource','animationSourceUrl','animationLicense','animationEditId'];
  ids.forEach(id=>{let e=document.getElementById(id);if(e)e.value=''});
  let topic=document.getElementById('animationTopic'),
      file=document.getElementById('animationVideoFile'),
      title=document.getElementById('animationFormTitle'),
      badge=document.getElementById('animationEditBadge'),
      cancel=document.getElementById('animationCancelEdit'),
      current=document.getElementById('animationCurrentFile'),
      msg=document.getElementById('animationManagerMessage');
  if(topic)topic.value='getaran';
  if(file)file.value='';
  if(title)title.textContent='Tambah Video Animasi';
  if(badge)badge.classList.remove('show');
  if(cancel)cancel.classList.add('hidden');
  if(current){current.classList.remove('show');current.textContent=''}
  if(clearMessage&&msg)msg.textContent='';
  updateAnimationStorageInfo();
}
function editTeacherAnimation(id){
  if(animationSaveBusy||currentUser?.role!=='teacher')return;
  let v=teacherAnimations().find(x=>x.id===id);if(!v)return;
  document.getElementById('animationEditId').value=v.id;
  document.getElementById('animationTopic').value=v.topic;
  document.getElementById('animationTitle').value=v.title||'';
  document.getElementById('animationDescription').value=v.description||'';
  document.getElementById('animationSource').value=v.source||'';
  document.getElementById('animationSourceUrl').value=v.sourceUrl||'';
  document.getElementById('animationLicense').value=v.license||'';
  document.getElementById('animationVideoFile').value='';
  document.getElementById('animationFormTitle').textContent='Edit Video Animasi';
  document.getElementById('animationEditBadge').classList.add('show');
  document.getElementById('animationCancelEdit').classList.remove('hidden');
  let current=document.getElementById('animationCurrentFile');
  current.classList.add('show');
  current.textContent='File saat ini: '+(v.fileName||'video tersimpan')+'. Pilih file baru hanya jika ingin mengganti videonya.';
  document.getElementById('animationManagerMessage').textContent='';
  updateAnimationStorageInfo();
  document.getElementById('teacherViewAnimations').scrollIntoView({behavior:'smooth',block:'start'});
}
function toggleTeacherAnimationStatus(id){
  if(animationSaveBusy||currentUser?.role!=='teacher')return;
  let items=teacherAnimations(),i=items.findIndex(x=>x.id===id);if(i<0)return;
  items[i].status=items[i].status==='published'?'draft':'published';
  items[i].updatedAt=new Date().toISOString();
  saveTeacherAnimationsMeta(items);
  renderTeacherAnimationManager();
}
async function deleteTeacherAnimation(id){
  if(animationSaveBusy||currentUser?.role!=='teacher')return;
  if(!confirm('Hapus video animasi ini?'))return;
  const previous=teacherAnimations().find(x=>x.id===id);if(!previous)return;
  let items=teacherAnimations().filter(x=>x.id!==id);
  saveTeacherAnimationsMeta(items);
  await deleteAnimationBlob(previous.blobId||id);
  updateAnimationStorageInfo();
  if(document.getElementById('animationEditId')?.value===id)resetAnimationForm();
  renderTeacherAnimationManager();
}
function renderTeacherAnimationBank(){
  const topic=document.getElementById('animationFilterTopic')?.value||'all',
        status=document.getElementById('animationFilterStatus')?.value||'all',
        search=(document.getElementById('animationSearch')?.value||'').toLowerCase();
  let items=teacherAnimations().filter(v=>
    (topic==='all'||v.topic===topic)&&
    (status==='all'||v.status===status)&&
    (!search||(v.title||'').toLowerCase().includes(search))
  );

  let rows=document.getElementById('animationBankRows');if(!rows)return;
  rows.innerHTML=items.length?items.map(v=>`
    <tr>
      <td><b>${escapeHtml(topicData[v.topic]?.name||v.topic)}</b></td>
      <td>${escapeHtml(v.title||'-')}<br><small>${escapeHtml(v.description||'')}</small>${animationCredit(v)}</td>
      <td>${escapeHtml(v.fileName||'Video tersimpan')}<br><small>${animationFileSize(v.size)}</small></td>
      <td><span class="animation-status ${v.status}">${v.status==='published'?'Terbit':'Draft'}</span></td>
      <td>
        <div class="animation-bank-actions">
          <button class="animation-mini-btn edit" onclick="editTeacherAnimation('${v.id}')">Edit</button>
          <button class="animation-mini-btn toggle" onclick="toggleTeacherAnimationStatus('${v.id}')">${v.status==='published'?'Nonaktifkan':'Terbitkan'}</button>
          <button class="animation-mini-btn delete" onclick="deleteTeacherAnimation('${v.id}')">Hapus</button>
        </div>
      </td>
    </tr>`).join('')
    :`<tr><td colspan="5" class="qm-empty">Belum ada video animasi yang ditambahkan guru.</td></tr>`;

  renderTeacherAnimationStats();
}

function renderTeacherQuestionManager(){
  if(currentUser?.role!=='teacher')return;
  qmLoadTimes();
  renderTeacherQuestionStats();
  renderTeacherQuestionBank();
}
function allQuestionBankRows(){
  let rows=[];
  ['getaran','gelombang','cahaya'].forEach(topic=>{
    effectiveBaseQuestions(topic).forEach((q,index)=>{
      rows.push({
        rowId:`base:${topic}:${index}`,
        origin:'base',
        topic,
        number:index+1,
        baseIndex:index,
        q:q.q,o:q.o,a:Number(q.a),e:q.e||'',
        status:'published',
        overridden:!!q.overridden
      });
    });
    let baseCount=(quizBank[topic]||[]).length;
    teacherQuestions().filter(x=>x.topic===topic).forEach((q,i)=>{
      rows.push({
        ...q,
        rowId:`custom:${q.id}`,
        origin:'custom',
        number:baseCount+i+1,
        a:Number(q.a)
      });
    });
  });
  return rows;
}
function renderTeacherQuestionStats(){
  let custom=teacherQuestions(),
      overrides=baseQuestionOverrides(),
      baseTotal=Object.values(quizBank).reduce((n,arr)=>n+arr.length,0),
      publishedCustom=custom.filter(x=>x.status==='published').length,
      draftCustom=custom.filter(x=>x.status==='draft').length,
      total=document.getElementById('qmTotal'),
      pub=document.getElementById('qmPublished'),
      draft=document.getElementById('qmDraft');
  if(total)total.textContent=baseTotal+custom.length;
  if(pub)pub.textContent=baseTotal+publishedCustom;
  if(draft)draft.textContent=draftCustom;
}
let qmImage=null,qmImageVersion=0;
function qmSetImage(src){qmImageVersion++;qmImage=src;const img=document.getElementById('qmImagePreview');if(img){img.hidden=!src;if(src)img.src=src;else img.removeAttribute('src')}const f=document.getElementById('qmImageFile');if(f)f.value=''}
function qmReadImage(input){const f=input.files[0];if(!f)return;if(!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>2097152){alert('Pilih PNG, JPG atau WebP maksimal 2 MB.');input.value='';return}const version=++qmImageVersion;const reader=new FileReader();reader.onload=()=>{const img=new Image();img.onload=()=>{if(version!==qmImageVersion)return;const c=document.createElement('canvas'),scale=Math.min(1,800/Math.max(img.width,img.height));c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));c.getContext('2d').drawImage(img,0,0,c.width,c.height);qmSetImage(c.toDataURL('image/webp',.75))};img.onerror=()=>alert('Gambar tidak dapat dibaca.');img.src=reader.result};reader.readAsDataURL(f)}
function questionFormData(){
  return {
    topic:document.getElementById('qmTopic').value,
    q:document.getElementById('qmQuestion').value.trim(),
    o:[
      document.getElementById('qmA').value.trim(),
      document.getElementById('qmB').value.trim(),
      document.getElementById('qmC').value.trim(),
      document.getElementById('qmD').value.trim()
    ],
    a:Number(document.getElementById('qmCorrect').value),
    e:document.getElementById('qmExplanation').value.trim(),image:qmImage
  };
}
function validateTeacherQuestion(data){
  if(!data.q)return 'Pertanyaan belum diisi.';
  if(data.o.some(x=>!x))return 'Pilihan A, B, C, dan D harus diisi semuanya.';
  if(!data.e)return 'Pembahasan atau rumus belum diisi.';
  return '';
}
function saveTeacherQuestion(status){
  if(currentUser?.role!=='teacher')return;
  let data=questionFormData(),
      msg=document.getElementById('qmMessage'),
      error=validateTeacherQuestion(data),
      origin=document.getElementById('qmEditOrigin').value,
      baseIndex=document.getElementById('qmBaseIndex').value,
      editId=document.getElementById('qmEditId').value;

  if(error){msg.style.color='#b4233c';msg.textContent=error;return}

  /* Edit soal bawaan berdasarkan nomor */
  if(origin==='base' && baseIndex!==''){
    let overrides=baseQuestionOverrides(),
        key=baseQuestionKey(data.topic,Number(baseIndex));
    overrides[key]={q:data.q,o:data.o,a:data.a,e:data.e,image:data.image,updatedAt:new Date().toISOString()};
    try{saveBaseQuestionOverrides(overrides)}catch(e){msg.style.color='#b4233c';msg.textContent='Penyimpanan penuh. Kurangi ukuran atau jumlah gambar.';return}
    msg.style.color='#1d7a38';
    msg.textContent=`Soal nomor ${Number(baseIndex)+1} materi ${topicData[data.topic].name} berhasil diganti dan langsung aktif di kuis siswa.`;
    resetQuestionForm(false);
    renderTeacherQuestionManager();
    return;
  }

  /* Edit / tambah soal buatan guru */
  let items=teacherQuestions();
  if(editId){
    let i=items.findIndex(x=>x.id===editId);
    if(i>=0)items[i]={...items[i],...data,status,updatedAt:new Date().toISOString()};
    msg.textContent=status==='published'?'Perubahan disimpan dan soal diterbitkan.':'Perubahan disimpan sebagai draft.';
  }else{
    items.push({
      id:'qg_'+Date.now()+'_'+Math.random().toString(36).slice(2,7),
      ...data,status,
      createdAt:new Date().toISOString(),
      updatedAt:new Date().toISOString()
    });
    msg.textContent=status==='published'?'Soal baru berhasil ditambahkan ke kuis siswa.':'Soal baru berhasil disimpan sebagai draft.';
  }
  msg.style.color='#1d7a38';
  try{saveTeacherQuestions(items)}catch(e){msg.style.color='#b4233c';msg.textContent='Penyimpanan penuh. Kurangi ukuran atau jumlah gambar.';return}
  resetQuestionForm(false);
  renderTeacherQuestionManager();
}
function resetQuestionForm(clearMessage=true){
  qmSetImage(null);
  ['qmQuestion','qmA','qmB','qmC','qmD','qmExplanation','qmEditId','qmBaseIndex','qmEditOrigin'].forEach(id=>{
    let e=document.getElementById(id);if(e)e.value='';
  });
  let topic=document.getElementById('qmTopic'),
      correct=document.getElementById('qmCorrect'),
      title=document.getElementById('qmFormTitle'),
      badge=document.getElementById('qmEditBadge'),
      cancel=document.getElementById('qmCancelEdit'),
      note=document.getElementById('qmEditNote'),
      draftBtn=document.getElementById('qmDraftBtn'),
      publishBtn=document.getElementById('qmPublishBtn');
  if(topic){topic.value='getaran';topic.disabled=false}
  if(correct)correct.value='0';
  if(title)title.textContent='Buat Soal Baru';
  if(badge)badge.classList.remove('show');
  if(cancel)cancel.classList.add('hidden');
  if(note){note.classList.remove('show');note.textContent=''}
  if(draftBtn){draftBtn.classList.remove('hidden');draftBtn.textContent='Simpan Draft'}
  if(publishBtn)publishBtn.textContent='Terbitkan Soal';
  if(clearMessage){let msg=document.getElementById('qmMessage');if(msg)msg.textContent=''}
}
function fillQuestionForm(q){
  qmSetImage(q.image||null);
  document.getElementById('qmTopic').value=q.topic;
  document.getElementById('qmQuestion').value=q.q;
  document.getElementById('qmA').value=q.o[0]||'';
  document.getElementById('qmB').value=q.o[1]||'';
  document.getElementById('qmC').value=q.o[2]||'';
  document.getElementById('qmD').value=q.o[3]||'';
  document.getElementById('qmCorrect').value=String(q.a);
  document.getElementById('qmExplanation').value=q.e||'';
}
function editBaseQuestion(topic,index){
  let q=effectiveBaseQuestions(topic)[index];if(!q)return;
  resetQuestionForm();
  fillQuestionForm({...q,topic});
  document.getElementById('qmEditOrigin').value='base';
  document.getElementById('qmBaseIndex').value=String(index);
  document.getElementById('qmTopic').disabled=true;
  document.getElementById('qmFormTitle').textContent=`Edit Soal Nomor ${index+1}`;
  document.getElementById('qmEditBadge').classList.add('show');
  document.getElementById('qmCancelEdit').classList.remove('hidden');
  document.getElementById('qmDraftBtn').classList.add('hidden');
  document.getElementById('qmPublishBtn').textContent='Simpan Perubahan';
  let note=document.getElementById('qmEditNote');
  note.classList.add('show');
  note.innerHTML=`Kamu sedang mengubah <b>soal nomor ${index+1}</b> materi <b>${topicData[topic].name}</b>. Setelah disimpan, nomor soal tetap sama dan soal baru langsung digunakan siswa.`;
  document.getElementById('qmMessage').textContent='';
  document.getElementById('teacherViewQuestions').scrollIntoView({behavior:'smooth',block:'start'});
}
function editTeacherQuestion(id){
  let q=teacherQuestions().find(x=>x.id===id);if(!q)return;
  resetQuestionForm();
  fillQuestionForm(q);
  document.getElementById('qmEditId').value=q.id;
  document.getElementById('qmEditOrigin').value='custom';
  document.getElementById('qmFormTitle').textContent='Edit Soal Buatan Guru';
  document.getElementById('qmEditBadge').classList.add('show');
  document.getElementById('qmCancelEdit').classList.remove('hidden');
  document.getElementById('qmMessage').textContent='';
  document.getElementById('teacherViewQuestions').scrollIntoView({behavior:'smooth',block:'start'});
}
function resetBaseQuestion(topic,index){
  if(!confirm(`Kembalikan soal nomor ${index+1} materi ${topicData[topic].name} ke soal bawaan awal?`))return;
  let overrides=baseQuestionOverrides();
  delete overrides[baseQuestionKey(topic,index)];
  saveBaseQuestionOverrides(overrides);
  resetQuestionForm();
  renderTeacherQuestionManager();
}
function toggleTeacherQuestion(id){
  let items=teacherQuestions(),i=items.findIndex(x=>x.id===id);if(i<0)return;
  items[i].status=items[i].status==='published'?'draft':'published';
  items[i].updatedAt=new Date().toISOString();
  saveTeacherQuestions(items);
  renderTeacherQuestionManager();
}
function deleteTeacherQuestion(id){
  if(!confirm('Hapus soal buatan guru ini dari Bank Soal?'))return;
  let items=teacherQuestions().filter(x=>x.id!==id);
  saveTeacherQuestions(items);
  if(document.getElementById('qmEditId').value===id)resetQuestionForm();
  renderTeacherQuestionManager();
}
function renderTeacherQuestionBank(){
  let topic=document.getElementById('qmFilterTopic')?.value||'all',
      status=document.getElementById('qmFilterStatus')?.value||'all',
      search=(document.getElementById('qmSearch')?.value||'').toLowerCase();

  let items=allQuestionBankRows().filter(x=>
    (topic==='all'||x.topic===topic)&&
    (status==='all'||x.status===status)&&
    (!search||x.q.toLowerCase().includes(search)||String(x.number)===search)
  );

  let tbody=document.getElementById('qmQuestionRows');if(!tbody)return;
  tbody.innerHTML=items.length?items.map(x=>{
    let ans=['A','B','C','D'][Number(x.a)]||'-',
        topicName=topicData[x.topic]?.name||x.topic,
        isBase=x.origin==='base',
        statusLabel=isBase?(x.overridden?'Aktif • Diubah':'Aktif • Bawaan'):(x.status==='published'?'Terbit':'Draft'),
        statusClass=isBase?'published':x.status,
        actions=isBase
          ? `<button class="qm-mini-btn edit" onclick="editBaseQuestion('${x.topic}',${x.baseIndex})">Edit No. ${x.number}</button>
             ${x.overridden?`<button class="qm-mini-btn reset" onclick="resetBaseQuestion('${x.topic}',${x.baseIndex})">Reset</button>`:''}`
          : `<button class="qm-mini-btn edit" onclick="editTeacherQuestion('${x.id}')">Edit</button>
             <button class="qm-mini-btn toggle" onclick="toggleTeacherQuestion('${x.id}')">${x.status==='published'?'Nonaktifkan':'Terbitkan'}</button>
             <button class="qm-mini-btn delete" onclick="deleteTeacherQuestion('${x.id}')">Hapus</button>`;

    return `<tr>
      <td><div class="qm-number">${x.number}</div><span class="qm-type ${isBase?'base':'custom'}">${isBase?'Soal Bawaan':'Buatan Guru'}</span></td>
      <td><b>${topicName}</b></td>
      <td class="qm-question-text">${escapeHtml(x.q)}</td>
      <td class="qm-answer">${ans}. ${escapeHtml(x.o[Number(x.a)]||'')}</td>
      <td><span class="qm-status ${statusClass}">${statusLabel}</span></td>
      <td><div class="qm-action-row">${actions}</div></td>
    </tr>`;
  }).join(''):`<tr><td colspan="6" class="qm-empty">Soal tidak ditemukan.</td></tr>`;

  renderTeacherQuestionStats();
}
function escapeHtml(value){
  return String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}

function renderTeacher(){
  if(currentUser?.role!=='teacher'){showPage('dashboard');return}
  let students=teacherStudentsData(),totalScore=0,scoreCount=0,tuntas=0,remidi=0;
  students.forEach(s=>{if(s.getaran>0){totalScore+=s.getaran;scoreCount++}if(s.status==='Tuntas')tuntas++;if(s.status==='Remidi')remidi++});
  let avgScore=scoreCount?Math.round(totalScore/scoreCount):0;
  document.getElementById('teacherSummary').innerHTML=
    `<div class="teacher-mini"><span>Jumlah Siswa</span><b>${students.length}</b></div>
     <div class="teacher-mini avg"><span>Rata-rata Nilai</span><b>${avgScore}</b></div>
     <div class="teacher-mini pass"><span>Siswa Tuntas</span><b>${tuntas}</b></div>
     <div class="teacher-mini remedial"><span>Siswa Remidi</span><b>${remidi}</b></div>`;
  let rows=students.map(s=>{
    let last=s.latest?`${s.latest.label}<br><small>${s.latest.time||''}</small>`:'Belum ada aktivitas';
    return `<tr>
      <td><b>${s.name}</b><br><small>@${s.username}</small></td>
      <td>${s.className}</td>
      <td>${s.progress}%<div class="teacher-progress-track"><i style="width:${s.progress}%"></i></div></td>
      <td>${s.getaran||'-'}</td>
      <td>${s.correct==null?'-':s.correct+'/'+(s.totalQuestions||15)}</td>
      <td>${teacherStatus(s.status)}</td>
      <td>${last}</td>
      <td><button class="teacher-detail-btn" onclick="openTeacherDetail('${s.username}')">Lihat Data</button></td>
    </tr>`;
  }).join('');
  document.getElementById('teacherRows').innerHTML=rows||`<tr><td colspan="8" class="teacher-empty">Belum ada akun siswa. Buat akun siswa terlebih dahulu untuk melihat data di dashboard guru.</td></tr>`;
}
function renderTeacherStudents(){
 const q=(document.getElementById('teacherStudentSearch')?.value||'').toLowerCase();
 const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const students=teacherStudentsData().filter(s=>String(s.name).toLowerCase().includes(q)||s.username.toLowerCase().includes(q));
 document.getElementById('teacherStudentRows').innerHTML=students.map(s=>`<tr><td>${e(s.name)}</td><td>${e(s.username)}</td><td>${e(s.className||'Belum memilih kelas')}</td><td><span class="sa-account">Aktif</span></td></tr>`).join('')||'<tr><td colspan="4">Data siswa tidak ditemukan.</td></tr>';
}
function renderTeacherQuiz(){
  let students=teacherStudentsData();
  document.getElementById('teacherQuizRows').innerHTML=students.map(s=>{
    let wrong=s.correct==null?'-':(s.totalQuestions||15)-s.correct;
    let lastQuiz=(s.s.activities||[]).find(a=>/Menyelesaikan/i.test(a.label||'')&&/kuis Getaran/i.test(a.label||''));
    return `<tr><td><b>${s.name}</b></td><td>${s.className}</td>
      <td>${s.correct==null?'-':s.correct+'/'+(s.totalQuestions||15)}</td><td>${wrong}</td><td>${s.getaran||'-'}</td>
      <td>${teacherStatus(s.status)}</td>
      <td>${lastQuiz?lastQuiz.label+'<br><small>'+(lastQuiz.time||'')+'</small>':'Belum mengerjakan'}</td>
      <td><button class="teacher-detail-btn" onclick="openTeacherDetail('${s.username}')">Lihat Data</button></td></tr>`;
  }).join('')||`<tr><td colspan="8" class="teacher-empty">Belum ada hasil kuis siswa.</td></tr>`;
}
function renderTeacherActivity(){
  let students=teacherStudentsData(),items=[];
  students.forEach(s=>(s.s.activities||[]).forEach(a=>items.push({name:s.name,username:s.username,...a})));
  items=items.slice(0,80);
  document.getElementById('teacherActivityList').innerHTML=items.length?items.map(a=>`
    <div class="teacher-activity-item"><time>${a.time||''}</time><div><b>${a.name}</b> <small>@${a.username}</small><br>${a.label}</div></div>`).join('')
    :'<div class="teacher-empty">Belum ada aktivitas siswa yang tersimpan.</div>';
}
function openTeacherDetail(username){
  let s=teacherStudentsData().find(x=>x.username===username);if(!s)return;
  teacherView('detail');
  document.getElementById('teacherDetailName').textContent=s.name;
  document.getElementById('teacherDetailMeta').textContent=`${s.className} • @${s.username}`;
  document.getElementById('teacherDetailCards').innerHTML=
    `<div class="teacher-detail-card"><span>Progres Keseluruhan</span><b>${s.progress}%</b></div>
     <div class="teacher-detail-card"><span>Nilai Getaran</span><b>${s.getaran||0}</b></div>
     <div class="teacher-detail-card"><span>Jawaban Benar</span><b>${s.correct==null?'-':s.correct+'/'+(s.totalQuestions||15)}</b></div>
     <div class="teacher-detail-card"><span>Status</span><b style="font-size:20px">${s.status}</b></div>`;
  let acts=s.s.activities||[];
  document.getElementById('teacherDetailActivity').innerHTML=acts.length?acts.map(a=>`
    <div class="teacher-activity-item"><time>${a.time||''}</time><div>${a.label}</div></div>`).join('')
    :'<div class="teacher-empty">Belum ada aktivitas siswa.</div>';
}
function exportTeacherData(){
  if(currentUser?.role!=='teacher')return;
  let lines=[['Nama','Username','Kelas','Progres','Nilai Getaran','Benar','Status','Aktivitas Terakhir']];
  teacherStudentsData().forEach(s=>lines.push([s.name,s.username,s.className,s.progress,s.getaran||'',s.correct==null?'':s.correct,s.status,s.latest?.label||'']));
  let csv=lines.map(r=>r.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\n'),
  blob=new Blob([csv],{type:'text/csv'}),a=document.createElement('a');
  a.href=URL.createObjectURL(blob);a.download='rekap-sains-lab-guru.csv';a.click();URL.revokeObjectURL(a.href);
}
function friendStudents(query=''){
  if(!currentUser||currentUser.role!=='student')return [];
  let q=query.trim().toLowerCase(),us=users();
  return Object.entries(us)
    .filter(([username,u])=>u.role==='student'&&username!==currentUser.username)
    .map(([username,u])=>({username,...u}))
    .filter(u=>!q||
      (u.name||'').toLowerCase().includes(q)||
      u.username.toLowerCase().includes(q)||
      (u.className||'').toLowerCase().includes(q))
    .slice(0,12);
}
function friendAvatarMarkup(user,cls='friend-result-avatar'){
  let src=resolveProfileAvatar(user.avatar);
  if(src)return `<div class="${cls}"><img src="${src}" alt="Foto profil ${escapeHtml(user.name||user.username)}"></div>`;
  let initial=(user.name||user.username||'?').trim().charAt(0).toUpperCase();
  return `<div class="${cls}">${escapeHtml(initial)}</div>`;
}
function renderFriendSearch(query,forceShow=false){
  let box=document.getElementById('friendSearchResults');
  if(!box)return;
  let q=(query??'').trim();
  if(!q&&!forceShow){
    box.classList.add('hidden');
    box.innerHTML='';
    return;
  }
  let list=friendStudents(q);
  box.classList.remove('hidden');
  if(!list.length){
    box.innerHTML=`<div class="friend-search-empty">Teman dengan nama/username <b>${escapeHtml(q||'tersebut')}</b> belum ditemukan. Teman akan muncul jika sudah memiliki akun siswa pada SAINS LAB ini.</div>`;
    return;
  }
  box.innerHTML=list.map(u=>`
    <div class="friend-result-card">
      ${friendAvatarMarkup(u)}
      <div class="friend-result-info">
        <b>${escapeHtml(u.name||u.username)}</b>
        <span>@${escapeHtml(u.username)} • ${escapeHtml(u.className||'Belum memilih kelas')}</span>
      </div>
      <button class="friend-view-btn" onclick="openFriendProfile('${escapeHtml(u.username)}')">Lihat Profil</button>
    </div>
  `).join('');
}
function searchFriendsLive(){
  let q=document.getElementById('searchBox')?.value||'';
  renderFriendSearch(q,false);
}
function doSearch(){
  let q=document.getElementById('searchBox')?.value||'';
  renderFriendSearch(q,true);
}
function openFriendProfile(username){
  if(!currentUser||currentUser.role!=='student')return;
  let us=users(),u=us[username];
  if(!u||u.role!=='student'||username===currentUser.username)return;

  let s=state(username);
  if(showPage('friend')===false)return;

  let avatar=document.getElementById('friendProfileAvatar');
  let src=resolveProfileAvatar(u.avatar);
  avatar.innerHTML=src
    ?`<img src="${src}" alt="Foto profil ${escapeHtml(u.name||username)}">`
    :escapeHtml((u.name||username).charAt(0).toUpperCase());

  document.getElementById('friendProfileName').textContent=u.name||username;
  document.getElementById('friendProfileUsername').textContent='@'+username;
  document.getElementById('friendProfileClass').textContent=u.className||'Belum memilih kelas';

  document.getElementById('friendProgressGrid').innerHTML=['getaran','gelombang','cahaya'].map(t=>{
    let val=Math.max(0,Math.min(100,Number(s.progress?.[t]||0)));
    return `<div class="friend-progress-card">
      <div class="top"><span>${topicData[t].name}</span><span>${val}%</span></div>
      <div class="friend-progress-bar"><i style="width:${val}%"></i></div>
    </div>`;
  }).join('');

  document.getElementById('friendScoreGrid').innerHTML=['getaran','gelombang','cahaya'].map(t=>{
    let val=Math.max(0,Math.min(100,Number(s.scores?.[t]||0)));
    return `<div class="friend-score-card"><small>${topicData[t].name}</small><b>${val}%</b></div>`;
  }).join('');

  let activities=(s.activities||[]).slice(0,10);
  document.getElementById('friendActivityList').innerHTML=activities.length
    ?activities.map(a=>`<div class="friend-activity-row"><time>${escapeHtml(a.time||'')}</time><div>${escapeHtml(a.label||'Aktivitas belajar')}</div></div>`).join('')
    :'<div class="friend-search-empty">Belum ada aktivitas belajar yang tersimpan.</div>';
}
// swipe dari tepi kiri untuk membuka hamburger menu pada layar sentuh
let touchStartX=0,touchStartY=0;document.addEventListener('touchstart',e=>{touchStartX=e.changedTouches[0].screenX;touchStartY=e.changedTouches[0].screenY},{passive:true});document.addEventListener('touchend',e=>{let dx=e.changedTouches[0].screenX-touchStartX,dy=Math.abs(e.changedTouches[0].screenY-touchStartY);if(touchStartX<35&&dx>70&&dy<80)toggleSide();if(document.getElementById('sidebar').classList.contains('open')&&dx<-70&&dy<80)closeSide()},{passive:true});
window.addEventListener('load',()=>{if(window.g2cBoot)window.g2cBoot();else showAuth('landing')})



;/* Navigasi tidak menghalangi bacaan: saat membaca Materi, header naik ketika
   menggulir ke bawah dan muncul kembali ketika menggulir ke atas. */
(function(){
  let previousY=window.scrollY;
  let direction=0,travel=0;
  window.addEventListener('scroll',function(){
    const app=document.getElementById('app');
    const page=document.getElementById('pageMateri');
    const y=window.scrollY;
    const isReading=app && page && !app.classList.contains('hidden') && !page.classList.contains('hidden');
    if(!isReading || y<150){
      if(app)app.classList.remove('material-scroll-down');
      previousY=y;direction=0;travel=0;
      return;
    }
    const delta=y-previousY;
    previousY=y;
    if(Math.abs(delta)<0.5)return;
    const nextDirection=delta>0?1:-1;
    travel=nextDirection===direction?travel+Math.abs(delta):Math.abs(delta);
    direction=nextDirection;
    if(travel>=16){
      app.classList.toggle('material-scroll-down',direction>0);
      travel=0;
    }
  },{passive:true});
})();
