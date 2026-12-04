
/* SAINSLAB — local theme preferences, isolated from scores, media and game state. */
(function(){
 'use strict';
 const KEY='g2c_sains_theme_v1';
 const root=document.documentElement, app=document.getElementById('app'), trigger=document.getElementById('sainsProfileTrigger'), menu=document.getElementById('sainsProfileMenu');
 const dialog=document.getElementById('sainsTeacherProfileDialog');
 let theme='light';try{theme=localStorage.getItem(KEY)==='dark'?'dark':'light'}catch(e){}
 function apply(){
   if(!app.classList.contains('hidden'))root.dataset.sainsTheme=theme;else delete root.dataset.sainsTheme;
   menu.querySelectorAll('[data-theme-choice]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.themeChoice===theme)));
 }
 function close(restore=false){menu.hidden=true;trigger.setAttribute('aria-expanded','false');if(restore)trigger.focus()}
 trigger.addEventListener('click',()=>{if(!menu.hidden){close();return}if(typeof closeSide==='function')closeSide();menu.hidden=false;trigger.setAttribute('aria-expanded','true');apply()});
 menu.querySelectorAll('[data-theme-choice]').forEach(b=>b.addEventListener('click',()=>{theme=b.dataset.themeChoice;try{localStorage.setItem(KEY,theme)}catch(e){}apply()}));
 document.addEventListener('pointerdown',e=>{if(!menu.hidden&&!menu.contains(e.target)&&!trigger.contains(e.target))close()});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!menu.hidden){e.preventDefault();close(true)}});
 document.addEventListener('scroll',()=>{if(!menu.hidden)close()},{passive:true});
 // Profile editing uses the existing student editor. Teacher has a small identity-only form.
 document.getElementById('sainsProfileEditAction').addEventListener('click',()=>{
   close();if(!currentUser)return;
   if(currentUser.role==='teacher'){
     document.getElementById('sainsTeacherName').value=currentUser.name||currentUser.username;
     document.getElementById('sainsTeacherSchool').value=currentUser.className||'';
     document.getElementById('sainsTeacherPhoto').value='';document.getElementById('sainsTeacherProfileStatus').textContent='';
     dialog.showModal();
   }else{if(showPage('profile')!==false)openProfileEditor()}
 });
 document.getElementById('sainsTeacherProfileCancel').addEventListener('click',()=>dialog.close());
 document.getElementById('sainsTeacherProfileForm').addEventListener('submit',e=>{
   e.preventDefault();if(!currentUser||currentUser.role!=='teacher')return;
   const name=document.getElementById('sainsTeacherName').value.trim(),school=document.getElementById('sainsTeacherSchool').value.trim(),file=document.getElementById('sainsTeacherPhoto').files[0],status=document.getElementById('sainsTeacherProfileStatus'),username=currentUser.username,save=document.getElementById('sainsTeacherProfileSave');
   if(name.length<2||school.length<2){status.textContent='Isi nama dan nama sekolah dengan benar.';return}
   function commit(avatar){
     save.disabled=false;if(!currentUser||currentUser.username!==username||currentUser.role!=='teacher'||!dialog.open)return;
     try{const us=users(),record=us[username];if(!record)throw Error('Akun tidak ditemukan');record.name=name;record.className=school;if(avatar)record.avatar=avatar;localStorage.setItem(USERS_KEY,JSON.stringify(us));currentUser={username,...record};localStorage.setItem(CURRENT_KEY,JSON.stringify(currentUser));applyProfileIdentity();dialog.close()}
     catch(err){status.textContent='Profil belum dapat disimpan. Periksa penyimpanan browser.'}
   }
   if(file){if(!file.type.startsWith('image/')){status.textContent='Pilih file gambar.';return}save.disabled=true;status.textContent='Memproses foto...';compressProfileImage(file,avatar=>{if(!avatar){save.disabled=false;status.textContent='Foto tidak dapat dibaca.';return}commit(avatar)})}else commit('');
 });
 new MutationObserver(()=>{apply();if(app.classList.contains('hidden')){close();if(dialog.open)dialog.close()}}).observe(app,{attributes:true,attributeFilter:['class']});
 apply();
})();

