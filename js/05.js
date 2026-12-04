
/* Game Education: tautan Science Adventure dan QR di browser yang sama. */
const G2C_ADVENTURE_KEY='g2c_science_adventure_v1';
const G2C_ADVENTURE_DEFAULT_URL='https://quiz.zep.us/id/play/NJBgKo';
const G2C_ADVENTURE_DEFAULT_QR=document.getElementById('g2cAdventureQr').getAttribute('src');
let g2cAdventurePendingQr=null;
let g2cAdventureForceAuto=false;
function g2cAdventureSettings(){
 let data=null;
 try{data=JSON.parse(localStorage.getItem(G2C_ADVENTURE_KEY)||'null')}catch(e){}
 if(!data||typeof data.url!=='string'||!/^https:\/\//i.test(data.url))return {url:G2C_ADVENTURE_DEFAULT_URL,mode:'default',qrImage:null,qrForUrl:G2C_ADVENTURE_DEFAULT_URL};
 return {url:data.url,mode:data.mode||'auto',qrImage:typeof data.qrImage==='string'?data.qrImage:null,qrForUrl:data.qrForUrl||''};
}
function g2cAdventureValidUrl(raw){
 try{const url=new URL(raw);return url.protocol==='https:'&&!!url.hostname&&raw.length<=500}catch(e){return false}
}
function g2cAdventureQrFor(url,settings){
 if(settings.mode==='manual'&&settings.qrImage&&settings.qrForUrl===url)return settings.qrImage;
 if(url===G2C_ADVENTURE_DEFAULT_URL&&settings.mode==='default')return G2C_ADVENTURE_DEFAULT_QR;
 try{return window.g2cMakeQrImage(url)}catch(e){console.error('Gagal membuat QR',e);return ''}
}
function openGameEducation(){
 if(!currentUser)return;
 if(showPage('gameEducation')===false)return;
 document.getElementById('g2cEduTeacherManage').classList.toggle('hidden',currentUser.role!=='teacher');
 closeSide();window.scrollTo({top:0,behavior:'instant'});
}
function returnFromGameEducation(){
 if(currentUser?.role==='teacher')teacherView('dashboard');else showPage('dashboard');
}
function openScienceAdventure(){
 if(!currentUser)return;
 if(showPage('scienceAdventure')===false)return;
 renderScienceAdventure();closeSide();window.scrollTo({top:0,behavior:'instant'});
}
function renderScienceAdventure(){
 const settings=g2cAdventureSettings();
 const qr=document.getElementById('g2cAdventureQr');
 const src=g2cAdventureQrFor(settings.url,settings);
 if(src)qr.src=src;
 document.getElementById('g2cAdventureLaunch').href=settings.url;
 const link=document.getElementById('g2cAdventureUrlText');link.href=settings.url;link.textContent=settings.url;
 document.getElementById('g2cAdventureCopyStatus').textContent='';
}
function copyScienceAdventureLink(){
 const url=g2cAdventureSettings().url;
 const status=document.getElementById('g2cAdventureCopyStatus');
 if(navigator.clipboard&&window.isSecureContext){navigator.clipboard.writeText(url).then(()=>{status.textContent='Tautan berhasil disalin.'}).catch(()=>{status.textContent='Salin tautan dari bagian TAUTAN GAME di atas.'})}
 else{const input=document.createElement('textarea');input.value=url;input.style.position='fixed';input.style.opacity='0';document.body.appendChild(input);input.select();try{const ok=document.execCommand('copy');status.textContent=ok?'Tautan berhasil disalin.':'Silakan salin tautan pada bagian TAUTAN GAME.'}catch(e){status.textContent='Silakan salin tautan pada bagian TAUTAN GAME.'}input.remove()}
}
function g2cAdventureTeacherMessage(message,error){
 const el=document.getElementById('g2cAdventureTeacherStatus');if(!el)return;
 el.textContent=message;el.classList.toggle('error',!!error);
}
function renderScienceAdventureTeacher(){
 if(currentUser?.role!=='teacher')return;
 const settings=g2cAdventureSettings();
 document.getElementById('g2cAdventureUrlInput').value=settings.url;
 document.getElementById('g2cAdventureQrFile').value='';
 g2cAdventurePendingQr=null;g2cAdventureForceAuto=false;
 g2cAdventureTeacherMessage('');previewScienceAdventureTeacher();
}
function previewScienceAdventureTeacher(){
 if(currentUser?.role!=='teacher')return;
 const raw=document.getElementById('g2cAdventureUrlInput').value.trim();
 const current=g2cAdventureSettings();
 const img=document.getElementById('g2cAdventureTeacherQr');
 const link=document.getElementById('g2cAdventureTeacherLink');
 if(!g2cAdventureValidUrl(raw)){
   img.removeAttribute('src');link.removeAttribute('href');link.textContent='Masukkan tautan HTTPS yang valid.';return;
 }
 let preview;
 if(g2cAdventurePendingQr)preview={url:raw,mode:'manual',qrImage:g2cAdventurePendingQr,qrForUrl:raw};
 else if(g2cAdventureForceAuto)preview={url:raw,mode:'auto',qrImage:null};
 else if(raw!==current.url)preview={url:raw,mode:'auto',qrImage:null};
 else preview=current;
 img.src=g2cAdventureQrFor(raw,preview);
 link.href=raw;link.textContent=raw;
}
function g2cAdventureQrPicked(input){
 if(currentUser?.role!=='teacher')return;
 const file=input.files&&input.files[0];if(!file)return;
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)){
  input.value='';g2cAdventureTeacherMessage('Gunakan gambar QR PNG, JPG, atau WebP.',true);return;
 }
 if(file.size>900*1024){input.value='';g2cAdventureTeacherMessage('Gambar terlalu besar. Maksimal 900 KB.',true);return;}
 const reader=new FileReader();reader.onload=()=>{
  g2cAdventurePendingQr=String(reader.result||'');g2cAdventureForceAuto=false;
  g2cAdventureTeacherMessage('QR baru siap. Klik Simpan Perubahan untuk menerbitkannya.');previewScienceAdventureTeacher();
 };reader.onerror=()=>g2cAdventureTeacherMessage('Gagal membaca gambar QR.',true);
 reader.readAsDataURL(file);
}
function useAutoScienceAdventureQr(){
 if(currentUser?.role!=='teacher')return;
 g2cAdventurePendingQr=null;g2cAdventureForceAuto=true;
 document.getElementById('g2cAdventureQrFile').value='';
 previewScienceAdventureTeacher();g2cAdventureTeacherMessage('QR otomatis siap. Klik Simpan Perubahan untuk menerbitkannya.');
}
function saveScienceAdventureSettings(){
 if(currentUser?.role!=='teacher')return;
 const raw=document.getElementById('g2cAdventureUrlInput').value.trim();
 if(!g2cAdventureValidUrl(raw)){g2cAdventureTeacherMessage('Tautan harus berupa URL HTTPS yang valid (maksimal 500 karakter).',true);return;}
 const previous=g2cAdventureSettings();
 let next={url:raw,mode:'auto',qrImage:null,qrForUrl:raw,updatedAt:new Date().toISOString()};
 if(g2cAdventurePendingQr){next.mode='manual';next.qrImage=g2cAdventurePendingQr;}
 else if(!g2cAdventureForceAuto&&raw===previous.url){next.mode=previous.mode;next.qrImage=previous.qrImage;next.qrForUrl=previous.qrForUrl;}
 try{localStorage.setItem(G2C_ADVENTURE_KEY,JSON.stringify(next))}
 catch(e){g2cAdventureTeacherMessage('Penyimpanan gagal. Periksa kapasitas penyimpanan browser atau gunakan QR otomatis.',true);return;}
 g2cAdventurePendingQr=null;g2cAdventureForceAuto=false;
 document.getElementById('g2cAdventureQrFile').value='';
 g2cAdventureTeacherMessage('Perubahan berhasil disimpan. Link dan QR pada halaman siswa sudah diperbarui.');
 previewScienceAdventureTeacher();
}
function resetScienceAdventureSettings(){
 if(currentUser?.role!=='teacher')return;
 if(!confirm('Kembalikan tautan dan QR Science Adventure ke versi bawaan?'))return;
 localStorage.removeItem(G2C_ADVENTURE_KEY);
 renderScienceAdventureTeacher();
 g2cAdventureTeacherMessage('Tautan dan QR bawaan berhasil dipulihkan.');
}
