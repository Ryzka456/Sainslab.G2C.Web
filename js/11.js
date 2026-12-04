
let qeMusic=null,qeMuted=false,qeCounting=false;
function qeMusicPlay(){if(!qeMusic){qeMusic=new Audio('./assets/audio/audio-082.mp3');qeMusic.loop=true;qeMusic.volume=.22}if(!qeMuted)qeMusic.play().catch(()=>{qeEl('qeMusicToggle').textContent='♫ Putar musik'});}
function qeMusicStop(){if(qeMusic){qeMusic.pause();qeMusic.currentTime=0}}
function qeToggleMusic(){if(qeMusic&&!qeMusic.paused){qeMuted=true;qeMusic.pause()}else{qeMuted=false;qeMusicPlay()}qeEl('qeMusicToggle').textContent=qeMuted?'♫ Musik nonaktif':'♫ Musik aktif'}
function startQuiz(t){if(qeCounting||qePhase!=='lobby'||currentUser?.role!=='student'||t!==currentQuizTopic||qeEl('qeReady').classList.contains('hidden'))return;qeCounting=true;const el=qeEl('qeCountdown');el.hidden=false;let n=3;el.textContent=n;qeMusicPlay();const tick=setInterval(()=>{n--;if(n>0){el.textContent=n;return}clearInterval(tick);el.hidden=true;qeCounting=false;qeStartActual(t)},1000)}
