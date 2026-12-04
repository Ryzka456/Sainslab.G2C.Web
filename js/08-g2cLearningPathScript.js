
function g2cLearningNavigate(section){
  if(currentUser?.role!=='student')return;
  if(section==='game')openGameEducation();
  else if(section==='quiz')openQuiz();
  else if(['materi','animasi','simulasi'].includes(section))openTopic(section,'getaran');
  window.scrollTo({top:0,behavior:'instant'});
}
function g2cToggleLearningMotion(button){
  const path=document.getElementById('g2cLearningPath'),paused=path.dataset.paused!=='true';
  path.dataset.paused=String(paused);button.setAttribute('aria-pressed',String(paused));
  button.setAttribute('aria-label',paused?'Putar animasi alur':'Jeda animasi alur');
  button.querySelector('span').textContent=paused?'Putar animasi':'Jeda animasi';
  button.querySelector('path').setAttribute('d',paused?'M8 5l12 7-12 7z':'M9 5v14m6-14v14');
}
