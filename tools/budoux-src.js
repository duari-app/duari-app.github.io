import {loadDefaultJapaneseParser} from 'budoux';
const P=loadDefaultJapaneseParser();
const SEL='p,li,h1,h2,h3,.lead,.empty,.sub,.md,label,#dlgMsg,.warn,.tnum,dd,dt,figcaption,.nm b,.nm div,.rules span,.bioc span,.hint,.srw b,.sheet .red span,.ptx';
function run(root){root.querySelectorAll(SEL).forEach(el=>{const t=el.textContent;if(el.dataset.bx===t||el.closest('textarea,input,[contenteditable],.nobx'))return;if(el.parentElement&&el.parentElement.closest('[data-bx]'))return;if(!/[ぁ-んァ-ヶ一-龠]/.test(t))return;try{P.applyToElement(el)}catch(e){}el.dataset.bx=el.textContent;})}
let q=false;const mo=new MutationObserver(()=>{if(q)return;q=true;requestAnimationFrame(()=>{q=false;mo.disconnect();run(document.body);mo.observe(document.body,{childList:true,subtree:true,characterData:true})})});
window.phraseNow=run;window.phraseSplit=t=>P.parse(t);
run(document.body);mo.observe(document.body,{childList:true,subtree:true,characterData:true});
