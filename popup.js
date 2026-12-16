var sw=document.getElementById('sw');
var aiBase=document.getElementById('aiBase'),aiKey=document.getElementById('aiKey'),aiModel=document.getElementById('aiModel');
chrome.storage.local.get(['enabled','aiBase','aiKey','aiModel'],function(r){
  sw.checked=r.enabled!==false;
  aiBase.value=r.aiBase||'https://api.openai.com/v1';
  aiKey.value=r.aiKey||'';
  aiModel.value=r.aiModel||'gpt-4o-mini';
});
sw.addEventListener('change',function(){chrome.storage.local.set({enabled:sw.checked});});
document.getElementById('save').addEventListener('click',function(){
  chrome.storage.local.set({aiBase:aiBase.value.trim(),aiKey:aiKey.value.trim(),aiModel:aiModel.value.trim()},function(){
    document.getElementById('msg').textContent=aiKey.value.trim()?'已保存，回 X 页面点 ✨ Ask AI':'已保存（Key 还没填，Ask AI 会提示）';
  });
});
