// X流量助手后台：代理 Ask AI 与翻译请求，Key 只存本地 chrome.storage.local
chrome.runtime.onMessage.addListener(function(msg,sender,sendResponse){
  if(msg.type==='xv-ai'){
    chrome.storage.local.get(['aiBase','aiKey','aiModel'],function(cfg){
      if(!cfg.aiKey){ sendResponse({ok:false,error:'no-key'}); return; }
      var base=(cfg.aiBase||'https://api.openai.com/v1').replace(/\/+$/,'');
      fetch(base+'/chat/completions',{
        method:'POST',
        headers:{'Content-Type':'application/json','Authorization':'Bearer '+cfg.aiKey},
        body:JSON.stringify({model:cfg.aiModel||'gpt-4o-mini',temperature:0.8,messages:[
          {role:'system',content:'你是X中文回复写手。只输出回复正文，一句话一个点，口语自然，不带链接和话题标签，不解释。'},
          {role:'user',content:msg.prompt}
        ]})
      }).then(function(r){return r.json().then(function(j){return {status:r.status,j:j};});})
      .then(function(x){
        var t=x.j&&x.j.choices&&x.j.choices[0]&&x.j.choices[0].message&&x.j.choices[0].message.content;
        if(t) sendResponse({ok:true,text:t.trim()});
        else sendResponse({ok:false,error:(x.j&&x.j.error&&x.j.error.message)||('HTTP '+x.status)});
      }).catch(function(e){ sendResponse({ok:false,error:String(e)}); });
    });
    return true;
  }
  if(msg.type==='xv-translate'){
    // 主：Google 免费翻译接口（免 Key）；备：MyMemory。任一成功即可
    var g='https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl='+msg.to+'&dt=t&q='+encodeURIComponent(msg.text);
    fetch(g).then(function(r){return r.json();}).then(function(j){
      var t=(j&&j[0]||[]).map(function(x){return x&&x[0]||'';}).join('');
      if(t) sendResponse({ok:true,text:t}); else throw new Error('empty');
    }).catch(function(){
      var url='https://api.mymemory.translated.net/get?q='+encodeURIComponent(msg.text)+'&langpair='+encodeURIComponent('auto|'+msg.to);
      fetch(url).then(function(r){return r.json();}).then(function(j){
        var t=j&&j.responseData&&j.responseData.translatedText;
        if(t&&t.indexOf('MYMEMORY WARNING')<0) sendResponse({ok:true,text:t});
        else sendResponse({ok:false,error:'翻译接口暂时不可用'});
      }).catch(function(e){ sendResponse({ok:false,error:String(e)}); });
    });
    return true;
  }
});
