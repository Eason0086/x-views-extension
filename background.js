// X流量助手后台：代理 Ask AI 与翻译请求，Key 只存本地 chrome.storage.local
// Ask AI 默认最快小模型 Liquid LFM3-1.7B 免费（1.7B，关推理防先想后答拖慢首字），失败回退 Gemma4-26B-A4B 免费；流式输出。免费队列排队是瓶颈，换模型治不了排队。
var XV_FAST_MODEL='liquid/lfm-3-1.7b:free';
var XV_FALLBACK_MODEL='google/gemma-4-26b-a4b-it:free';
var XV_OLD_DEFAULTS=['openrouter/free','google/gemma-4-26b-a4b-it:free'];
function xvPickModel(cfg){
  var m=(cfg.aiModel||'').trim();
  var base=cfg.aiBase||'';
  // 接口和模型必须配对：Gemini 接口只认 gemini-*，填错/旧默认一律换快模型，不然请求挂住
  if(base.indexOf('generativelanguage.googleapis.com')>=0) return (m.indexOf('gemini-3')===0)?m:'gemini-3.5-flash-lite'; // 2.5 lite 对新用户已下线404
  if(base.indexOf('api.groq.com')>=0&&(!m||XV_OLD_DEFAULTS.indexOf(m)>=0)) return 'openai/gpt-oss-20b';
  if(!m||XV_OLD_DEFAULTS.indexOf(m)>=0) return XV_FAST_MODEL; // 旧默认换最快小模型；用户自填的模型不动
  return m;
}
// 按服务商补参数：gpt-oss 是推理模型，不压推理会先想半天、还吃光 max_tokens 导致空回复
function xvExtra(base,model){
  var isGptOss=model.indexOf('gpt-oss')>=0;
  if(base.indexOf('api.groq.com')>=0&&isGptOss) return {max_tokens:400,reasoning_effort:'low',include_reasoning:false};
  if(base.indexOf('openrouter.ai')>=0&&isGptOss) return {max_tokens:400,reasoning:{effort:'low',exclude:true}};
  if(base.indexOf('generativelanguage.googleapis.com')>=0) return {max_tokens:400}; // 不带 reasoning_effort，2.5 lite 不认 minimal 会报错
  if(model===XV_FAST_MODEL) return {reasoning:{effort:'none',exclude:true}};
  return {};
}
function xvAiStream(cfg,prompt,model,onChunk){
  var base=(cfg.aiBase||'https://openrouter.ai/api/v1').replace(/\/+$/,'');
  var ctrl=new AbortController(); var timer=setTimeout(function(){ctrl.abort();},25000);
  return fetch(base+'/chat/completions',{signal:ctrl.signal,
    method:'POST',
    headers:{'Content-Type':'application/json','Authorization':'Bearer '+cfg.aiKey},
    body:JSON.stringify(Object.assign({model:model,temperature:0.7,max_tokens:180,stream:true},xvExtra(base,model),{messages:[
      {role:'system',content:'你是在X上活跃的真实用户，按指定回复类型写评论。像真人随手打的：自然短小有网感，绝不要客服腔营销号腔AI模板句（这太重要了/归根结底/不仅如此/非常有道理/让我们一起）。紧扣原帖具体细节数据场景情绪，反讽玩梗先看懂语境别说教。学喵老师@ohouhou717回帖：极短优先，多数1句20到40字，最多2句；先下判断再补一句理由或具体数字，不铺垫不总结；口语带一点吐槽和表情但最多1个；不每条提问，问题只在真好奇时问；像刷到随手回，不像写小作文。跟随原帖语言。不引战不攻击，专业判断不装权威。排版：超过两句提行，每一到两句换一行不留空行，短回复一行。只输出可直接发布的评论文本，不要分类名前缀引号解释。去AI味：每句带新信息，不复述背景，长短句混，禁不是X而是Y、排比三连、结尾升华、装深沉、硬凑口语、空夸。'},
      {role:'user',content:prompt}
    ]}))
  }).then(function(r){
    if(!r.ok||!r.body) return r.text().then(function(t){throw new Error('HTTP '+r.status+' '+t.slice(0,120));});
    var reader=r.body.getReader(),dec=new TextDecoder(),buf='',full='';
    function pump(){
      return reader.read().then(function(x){
        if(x.done) return full;
        buf+=dec.decode(x.value,{stream:true});
        var lines=buf.split('\n'); buf=lines.pop();
        lines.forEach(function(line){
          line=line.trim(); if(line.indexOf('data:')!==0) return;
          var data=line.slice(5).trim(); if(data==='[DONE]') return;
          try{
            var j=JSON.parse(data);
            var d=j.choices&&j.choices[0]&&j.choices[0].delta&&j.choices[0].delta.content;
            if(d){ full+=d; onChunk(full); }
          }catch(e){}
        });
        return pump();
      });
    }
    return pump().then(function(f){clearTimeout(timer);return f;},function(e){clearTimeout(timer);throw e;});
  }).catch(function(e){clearTimeout(timer); if(e&&e.name==='AbortError') throw new Error('接口25秒没响应，Key或模型或网络卡住了，换个预设试'); throw e;});
}
chrome.runtime.onConnect.addListener(function(port){
  if(port.name!=='xv-ai-stream') return;
  port.onMessage.addListener(function(msg){
    chrome.storage.local.get(['aiBase','aiKey','aiModel'],function(cfg){
      if(!cfg.aiKey){ port.postMessage({type:'error',error:'no-key'}); return; }
      var model=xvPickModel(cfg), sent=false;
      function chunk(t){ sent=true; try{port.postMessage({type:'chunk',text:t});}catch(e){} }
      xvAiStream(cfg,msg.prompt,model,chunk).then(function(full){
        if(full&&full.trim()) port.postMessage({type:'done',text:full.trim(),model:model});
        else throw new Error('empty');
      }).catch(function(e){
        if(model!==XV_FAST_MODEL||sent){ port.postMessage({type:'error',error:String(e&&e.message||e)}); return; }
        // 快模型失败且还没出字：回退 Gemma 免费再试一次（不用 openrouter/free 随机大模型，更慢）
        xvAiStream(cfg,msg.prompt,XV_FALLBACK_MODEL,chunk).then(function(full){
          if(full&&full.trim()) port.postMessage({type:'done',text:full.trim(),model:XV_FALLBACK_MODEL});
          else port.postMessage({type:'error',error:'empty'});
        }).catch(function(e2){ port.postMessage({type:'error',error:String(e2&&e2.message||e2)}); });
      });
    });
  });
});
chrome.runtime.onMessage.addListener(function(msg,sender,sendResponse){
  if(msg.type==='xv-download'){
    chrome.downloads.download({url:msg.url,filename:msg.filename,saveAs:false},function(did){
      sendResponse({ok:!!did,err:chrome.runtime.lastError&&chrome.runtime.lastError.message});
    });
    return true;
  }
  if(msg.type==='xv-translate'){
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
