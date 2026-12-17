var sw=document.getElementById('sw');
var aiBase=document.getElementById('aiBase'),aiKey=document.getElementById('aiKey'),aiModel=document.getElementById('aiModel');
chrome.storage.local.get(['enabled','aiBase','aiKey','aiModel'],function(r){
  sw.checked=r.enabled!==false;
  aiBase.value=r.aiBase||'https://openrouter.ai/api/v1';
  aiKey.value=r.aiKey||'';
  aiModel.value=(!r.aiModel||r.aiModel==='openrouter/free'||r.aiModel==='google/gemma-4-26b-a4b-it:free')?'liquid/lfm-3-1.7b:free':r.aiModel;
});
sw.addEventListener('change',function(){chrome.storage.local.set({enabled:sw.checked});});
document.querySelectorAll('.preset').forEach(function(b){
  b.addEventListener('click',function(){
    aiBase.value=b.dataset.base; aiModel.value=b.dataset.model;
    document.getElementById('msg').textContent='已填预设，换上对应服务的 Key 再点保存';
  });
});
document.getElementById('save').addEventListener('click',function(){
  chrome.storage.local.set({aiBase:aiBase.value.trim(),aiKey:aiKey.value.trim(),aiModel:aiModel.value.trim()},function(){
    document.getElementById('msg').textContent=aiKey.value.trim()?'已保存，回 X 页面点 ✨ Ask AI':'已保存（Key 还没填，Ask AI 会提示）';
  });
});

// ---- 蓝V进度看板 ----
var bvToday=document.getElementById('bvToday'),bvTarget=document.getElementById('bvTarget'),bvDeadline=document.getElementById('bvDeadline');
function bvFmt(n){return Number(n||0).toLocaleString('en-US');}
function bvDateStr(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function bvRender(cfg){
  var target=cfg.bvTarget||500000, hist=(cfg.bvHistory||[]).slice().sort(function(a,b){return a.date<b.date?-1:1;});
  bvTarget.value=target; bvDeadline.value=cfg.bvDeadline||'';
  var cur=hist.length?hist[hist.length-1].value:0;
  var pct=target?Math.min(100,cur/target*100):0;
  document.getElementById('bvFill').style.width=pct+'%';
  var gap=Math.max(0,target-cur), days=null, daily=null;
  if(cfg.bvDeadline){
    var end=new Date(cfg.bvDeadline+'T23:59:59'), now=new Date();
    days=Math.max(0,Math.ceil((end-now)/86400000));
    daily=days>0?Math.ceil(gap/days):gap;
  }
  document.getElementById('bvStats').innerHTML=hist.length?
    '已验证 <b>'+bvFmt(cur)+'</b> / '+bvFmt(target)+'（<b>'+pct.toFixed(1)+'%</b>）<br>还差 <b>'+bvFmt(gap)+'</b>'+
    (days!==null?'<br>剩 <b>'+days+'</b> 天，每天需 <b>'+bvFmt(daily)+'</b>':'<br>填截止日期后算每天需多少')
    :'还没记录，先填今天的已验证曝光。';
  var recent=hist.slice(-14), max=Math.max.apply(null,recent.map(function(x){return x.value;}).concat([1]));
  document.getElementById('bvChart').innerHTML=recent.map(function(x){
    return '<div class="bvcol" title="'+x.date+' '+bvFmt(x.value)+'" style="height:'+Math.max(4,x.value/max*100)+'%"></div>';
  }).join('');
  document.getElementById('bvHist').innerHTML=hist.slice(-14).reverse().map(function(x,i,arr){
    var prev=hist[hist.length-2-(arr.length-1-i)] ;
    return x.date+'　'+bvFmt(x.value);
  }).join('<br>');
  if(hist.length&&hist[hist.length-1].date===bvDateStr(new Date())) bvToday.value=hist[hist.length-1].value;
}
function bvLoad(){chrome.storage.local.get(['bvTarget','bvDeadline','bvHistory'],bvRender);}
document.getElementById('bvSave').addEventListener('click',function(){
  var v=parseInt(bvToday.value,10);
  if(isNaN(v)||v<0){document.getElementById('bvMsg').textContent='先填今天的已验证曝光数字';return;}
  chrome.storage.local.get(['bvHistory'],function(r){
    var hist=r.bvHistory||[], today=bvDateStr(new Date()), found=false;
    hist=hist.map(function(x){if(x.date===today){found=true;return{date:today,value:v};}return x;});
    if(!found)hist.push({date:today,value:v});
    chrome.storage.local.set({bvHistory:hist},function(){document.getElementById('bvMsg').textContent='已记下 '+today;bvLoad();});
  });
});
document.getElementById('bvCfgSave').addEventListener('click',function(){
  var t=parseInt(bvTarget.value,10);
  chrome.storage.local.set({bvTarget:isNaN(t)||t<=0?500000:t,bvDeadline:bvDeadline.value||''},function(){
    document.getElementById('bvMsg').textContent='目标和截止日已保存';bvLoad();
  });
});
bvLoad();
