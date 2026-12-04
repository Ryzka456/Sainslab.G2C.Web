
/* Tab jenis cermin: ganti penjelasan dan gambar di tempat yang sama, tanpa scroll. */
function cmJumpMirror(id){
 const root=document.getElementById('cmRoot');
 if(!root)return;
 const panels=Array.from(root.querySelectorAll('.cm-mirror-panel'));
 if(!panels.some(panel=>panel.id===id))return;
 root.querySelectorAll('[data-cm-mirror]').forEach(button=>{
   const active=button.getAttribute('data-cm-mirror')===id;
   button.classList.toggle('active',active);
   button.setAttribute('aria-pressed',String(active));
 });
 panels.forEach(panel=>{
   panel.hidden=panel.id!==id;
 });
}
