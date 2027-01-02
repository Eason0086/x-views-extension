// X流量助手后台：代理 Ask AI 与翻译请求，Key 只存本地 chrome.storage.local
// Ask AI 默认最快小模型 Liquid LFM3-1.7B 免费（1.7B，关推理防先想后答拖慢首字），失败回退 Gemma4-26B-A4B 免费；流式输出。免费队列排队是瓶颈，换模型治不了排队。
var XV_FAST_MODEL='google/gemma-4-26b-a4b-it:free';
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
  if(base.indexOf('api.groq.com')>=0&&isGptOss) return {max_tokens:60,reasoning_effort:'low',include_reasoning:false};
  if(base.indexOf('openrouter.ai')>=0&&isGptOss) return {max_tokens:60,reasoning:{effort:'low',exclude:true}};
  if(base.indexOf('generativelanguage.googleapis.com')>=0) return {max_tokens:60}; // 不带 reasoning_effort，2.5 lite 不认 minimal 会报错
  if(model===XV_FAST_MODEL) return {reasoning:{effort:'none',exclude:true}};
  return {};
}
function xvAiStream(cfg,prompt,model,onChunk,mode){
  var base=(cfg.aiBase||'https://openrouter.ai/api/v1').replace(/\/+$/,'');
  var ctrl=new AbortController(); var timer=setTimeout(function(){ctrl.abort();},25000);
  return fetch(base+'/chat/completions',{signal:ctrl.signal,
    method:'POST',
    headers:{'Content-Type':'application/json','Authorization':'Bearer '+cfg.aiKey},
    body:JSON.stringify(Object.assign({model:model,temperature:1.0,max_tokens:(mode==='en'?800:60),stream:true},xvExtra(base,model),{messages:[
      {role:'system',content:(mode==='en'?'Rewrite the Chinese post as a native English X post. Short lines, one idea per line, blank line between blocks. Lead with the result or number, no warm-up. Casual native words: just, actually, turns out. Ban translationese: in order to, it is worth noting, furthermore, delve, leverage. Keep numbers, links, @handles and hashtags exactly. Keep the meaning and tone, add nothing new. Output only the English post.':'学真人随口打字只写一句话，10到18字，不用逗号句号问号表情，连着说一口气说完，不许第二句不许换行。不要工整：不刻意分句，允许啰嗦重复口语碎片不完整感，像真人打字没改过。分句只许后半截是短落点，禁止分句解释，禁止编个人经历，禁止先共鸣后补充的两段结构。多用了啊吧呗收尾，多加一点了才真实。偶尔带随口情绪词妈的我靠，不是每条，不骂具体人。可用有点加口语词收尾如有点东西有点香有点离谱。偶尔用X就X顺带还Y或X干我放心Y还是自己来的分工句。偶尔用守住就继续用破了就先撤／收藏得了到时候还是会翻聊天记录／看着还挺远的结果也就差一点／额度都花完了才反应过来该留点啊／收藏夹又要多十个吃灰的／万一吵起来谁劝啊／这功能越强越得先把刹车装好这类条件双分支和事后才反应的糙句式。偶尔用有种发工资的错觉／也开始抢客服的活干了／终于有人替我跑完了／这数字看着真舒服／这活让给AI我是挺乐意的／听着跟涨停一样谁顶得住这类日常类比。偶尔用这按钮是个摆设啊／报错删了问题就算解决了／嘴上说改好了手上还照着旧版抄／天天刷一条都不发／缺的不是工具是能用起来的人／这数字听着有点揪心／免费的这个最抓人这类短定性和嘴上X手上Y的糙句式。偶尔用免费的省的是钱亏的是时间／备选一多说话都理直气壮了／以后是不是还得自己交电费／有道理但我连消息都忍不住回／那我就是那个只看不发的／这精度是拿尺子量的吧／说好免费转头就收费这操作挺熟这类省亏对照和转头就反水的糙句式。句式学这类糙的：连更新日志都翻完了这版有点东西／把免费额度当工资花迟早要还的／砍一半我信砍到只剩一层就离谱了／额度重置就重置顺带还催我一句／查资料AI干我放心下单还是我自己来／知道跟能用之间隔着好几个客服／不花钱不囤货那基本只能靠手搓了。开头直接咬原帖具体词或数字不铺垫不夸人不总结，一个判断直给，反问不带问号。禁：确实真的其实说实话这波拉满绝了太真实了值得关注我上次我也碰到过。只输出回复。')},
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
      xvAiStream(cfg,msg.prompt,model,chunk,msg.mode).then(function(full){
        if(full&&full.trim()) port.postMessage({type:'done',text:full.trim(),model:model});
        else throw new Error('empty');
      }).catch(function(e){
        if(model!==XV_FAST_MODEL||sent){ port.postMessage({type:'error',error:String(e&&e.message||e)}); return; }
        // 快模型失败且还没出字：回退 Gemma 免费再试一次（不用 openrouter/free 随机大模型，更慢）
        xvAiStream(cfg,msg.prompt,XV_FALLBACK_MODEL,chunk,msg.mode).then(function(full){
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
