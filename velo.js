(function(){
  // X Velo 功能：Ask AI 回复 / 页内翻译可撤销 / 复制 Markdown / 常用 emoji
  var lastArticle=null, lastCompose=null;
  var style=document.createElement('style');
  style.textContent='.xv-tools{display:flex;gap:6px;margin:4px 0 2px 52px}.xv-tbtn{border:1px solid #2f3336;background:transparent;color:#71767b;border-radius:999px;padding:2px 10px;font-size:12px;cursor:pointer}.xv-tbtn:hover{color:#00897b;border-color:#00897b}.xv-bar{display:flex;gap:6px;margin:6px 0}.xv-abtn{border:0;background:#00897b;color:#fff;border-radius:999px;padding:5px 14px;font-size:13px;font-weight:700;cursor:pointer}.xv-abtn.ghost{background:transparent;color:#00897b;border:1px solid #00897b}.xv-panel{position:fixed;z-index:10000;background:#000;border:1px solid #2f3336;border-radius:16px;color:#e7e9ea;padding:12px;width:320px;box-shadow:0 4px 24px rgba(0,0,0,.6);font-size:14px}.xv-panel button{margin:3px}.xv-emoji{font-size:20px;background:none;border:0;cursor:pointer;padding:4px}.xv-trans{color:#00897b;font-size:12px;margin-top:2px}';
  document.head.appendChild(style);
  document.addEventListener('click',function(e){
    var a=e.target.closest&&e.target.closest('article'); if(a) lastArticle=a;
    var c=e.target.closest&&e.target.closest('[data-testid="tweetTextarea_0"]'); if(c) lastCompose=c;
  },true);
  document.addEventListener('focusin',function(e){
    if(e.target&&e.target.getAttribute&&e.target.getAttribute('data-testid')==='tweetTextarea_0') lastCompose=e.target;
  });
  function toast(txt){
    var t=document.createElement('div'); t.textContent=txt;
    t.style.cssText='position:fixed;left:50%;bottom:40px;transform:translateX(-50%);background:#00897b;color:#fff;padding:8px 18px;border-radius:999px;z-index:10001;font-size:14px;font-weight:700;';
    document.body.appendChild(t); setTimeout(function(){t.remove();},2200);
  }
  function postText(a){
    var el=a&&a.querySelector('[data-testid="tweetText"]');
    return el?el.innerText.trim():'';
  }
  function insertText(txt){
    var box=lastCompose||document.querySelector('[data-testid="tweetTextarea_0"]');
    if(!box){ toast('先点一下回复输入框'); return false; }
    box.focus();
    document.execCommand('insertText',false,txt);
    box.dispatchEvent(new InputEvent('input',{bubbles:true}));
    return true;
  }
  // ---- 复制 Markdown ----
  function copyMarkdown(a){
    var nameEl=a.querySelector('[data-testid="User-Name"]');
    var name=nameEl?nameEl.innerText.replace(/\n/g,' '):'';
    var time=a.querySelector('time');
    var link=time&&time.closest('a')?time.closest('a').href:location.href;
    var imgs=[]; a.querySelectorAll('img[src*="media"]').forEach(function(i){imgs.push('![]('+i.src+')');});
    var md='> '+postText(a).replace(/\n/g,'\n> ')+'\n>\n> — '+name+'\n> '+link+(imgs.length?'\n\n'+imgs.join('\n'):'');
    function done(){ toast('已复制 Markdown'); }
    if(navigator.clipboard&&navigator.clipboard.writeText) navigator.clipboard.writeText(md).then(done,function(){fallback();});
    else fallback();
    function fallback(){
      var ta=document.createElement('textarea'); ta.value=md; document.body.appendChild(ta);
      ta.select(); document.execCommand('copy'); ta.remove(); done();
    }
  }
  // ---- 页内翻译（覆盖原文，可撤销）----
  function translatePost(a,btn){
    var el=a.querySelector('[data-testid="tweetText"]');
    if(!el) return;
    if(el.dataset.xvOrig!==undefined){
      el.innerHTML=el.dataset.xvOrig; delete el.dataset.xvOrig;
      btn.textContent='🌐 翻译'; return;
    }
    var text=el.innerText.trim(); if(!text) return;
    var cjk=(text.match(/[\u4e00-\u9fff]/g)||[]).length;
    var to=cjk>text.length*0.2?'en':'zh-CN';
    btn.textContent='翻译中…';
    var chunks=[]; for(var i=0;i<text.length;i+=400) chunks.push(text.slice(i,i+400));
    var out=[],idx=0;
    function next(){
      if(idx>=chunks.length){
        el.dataset.xvOrig=el.innerHTML;
        el.textContent=out.join('');
        var tag=document.createElement('div'); tag.className='xv-trans'; tag.textContent='已翻译，点「还原」看原文';
        el.appendChild(tag);
        btn.textContent='↩ 还原'; return;
      }
      chrome.runtime.sendMessage({type:'xv-translate',text:chunks[idx],from:'auto',to:to},function(r){
        if(r&&r.ok) out.push(r.text); else out.push(chunks[idx]);
        idx++; next();
      });
    }
    next();
  }
  // ---- Ask AI 回复：4 个角度 ----
  var ANGLES=[
    ['💡 共鸣补充','针对下面这条帖子，写一条共鸣加补充的回复：先接住对方的点，再补一个具体细节或自己的做法，一句话。'],
    ['🔥 神回复','针对下面这条帖子，写一条神回复：咬住帖子里一个具体细节，抖机灵或反转，结尾留个钩子问题，一句话。'],
    ['❓ 提问钩子','针对下面这条帖子，写一条提问回复：问一个对方愿意回答、别人也想看答案的问题，一句话。'],
    ['🪞 不同看法','针对下面这条帖子，写一条不同看法的回复：不抬杠，给一个反例或另一种情况，一句话。']
  ];
  function askAI(anchorBtn){
    closePanel();
    var p=document.createElement('div'); p.className='xv-panel'; p.id='xv-panel';
    var r=anchorBtn.getBoundingClientRect();
    p.style.left=Math.min(r.left,innerWidth-340)+'px'; p.style.top=(r.bottom+8)+'px';
    p.innerHTML='<div style="font-weight:800;margin-bottom:6px;">✨ Ask AI 写回复</div><div class="xv-angles"></div><div class="xv-result" style="margin-top:8px;line-height:1.5;color:#e7e9ea;"></div>';
    document.body.appendChild(p);
    var box=p.querySelector('.xv-angles'), res=p.querySelector('.xv-result');
    ANGLES.forEach(function(an){
      var b=document.createElement('button'); b.className='xv-tbtn'; b.textContent=an[0];
      b.onclick=function(){
        var ctx=postText(lastArticle)||postText(document.querySelector('article'));
        res.textContent='生成中…';
        chrome.runtime.sendMessage({type:'xv-ai',prompt:an[1]+'\n\n帖子：'+(ctx||'(无上下文，写一条通用互动回复)')},function(resp){
          if(resp&&resp.ok){
            res.innerHTML='';
            var d=document.createElement('div'); d.textContent=resp.text; res.appendChild(d);
            var ins=document.createElement('button'); ins.className='xv-abtn'; ins.textContent='填入输入框';
            ins.onclick=function(){ if(insertText(resp.text)) closePanel(); };
            var cp=document.createElement('button'); cp.className='xv-abtn ghost'; cp.textContent='复制';
            cp.onclick=function(){ navigator.clipboard&&navigator.clipboard.writeText(resp.text); toast('已复制'); };
            res.appendChild(ins); res.appendChild(cp);
          }else if(resp&&resp.error==='no-key'){
            res.textContent='还没填 API Key：点浏览器工具栏的 X流量助手图标，在弹窗里填 Key 和模型，再回来点。';
          }else{
            res.textContent='生成失败：'+((resp&&resp.error)||'未知错误')+'（检查弹窗里的接口地址、Key、模型名）';
          }
        });
      };
      box.appendChild(b);
    });
    setTimeout(function(){document.addEventListener('click',outside);},0);
    function outside(e){ if(!p.contains(e.target)){ closePanel(); document.removeEventListener('click',outside);} }
  }
  function closePanel(){ var p=document.getElementById('xv-panel'); if(p) p.remove(); }
  // ---- 常用 emoji：记住使用次数，常用的排前面 ----
  var EMOJIS=['🔥','🚀','👀','💡','✅','❌','⚠️','🎉','😂','🤔','👍','🙏','💯','📌','🧵','👇','😭','🥹','🤯','💰','🆓','⏰','📈','🛠️','✨','❤️','🔖','💬','🔁','👁️'];
  function emojiPanel(anchorBtn){
    closePanel();
    chrome.storage.local.get(['emojiUse'],function(cfg){
      var use=cfg.emojiUse||{};
      var sorted=EMOJIS.slice().sort(function(x,y){return (use[y]||0)-(use[x]||0);});
      var p=document.createElement('div'); p.className='xv-panel'; p.id='xv-panel';
      var r=anchorBtn.getBoundingClientRect();
      p.style.left=Math.min(r.left,innerWidth-340)+'px'; p.style.top=(r.bottom+8)+'px';
      p.innerHTML='<div style="font-weight:800;margin-bottom:4px;">常用 emoji（用得多的排前面）</div>';
      sorted.forEach(function(e){
        var b=document.createElement('button'); b.className='xv-emoji'; b.textContent=e;
        b.onclick=function(){
          use[e]=(use[e]||0)+1; chrome.storage.local.set({emojiUse:use});
          insertText(e);
        };
        p.appendChild(b);
      });
      document.body.appendChild(p);
      setTimeout(function(){document.addEventListener('click',function out(ev){
        if(!p.contains(ev.target)){ closePanel(); document.removeEventListener('click',out); }
      });},0);
    });
  }
  // ---- 注入：帖子工具条 + 输入框旁按钮 ----
  function scanVelo(){
    document.querySelectorAll('article').forEach(function(a){
      if(a.dataset.xvTools) return;
      var bar=a.querySelector('[role="group"]');
      if(!bar||!a.querySelector('[data-testid="tweetText"]')) return;
      a.dataset.xvTools='1';
      var tools=document.createElement('div'); tools.className='xv-tools';
      var tb=document.createElement('button'); tb.className='xv-tbtn'; tb.textContent='🌐 翻译';
      tb.onclick=function(e){ e.stopPropagation(); translatePost(a,tb); };
      var mb=document.createElement('button'); mb.className='xv-tbtn'; mb.textContent='📋 复制MD';
      mb.onclick=function(e){ e.stopPropagation(); copyMarkdown(a); };
      tools.appendChild(tb); tools.appendChild(mb);
      bar.parentNode.insertBefore(tools,bar.nextSibling);
    });
    document.querySelectorAll('[data-testid="toolBar"]').forEach(function(tb){
      if(tb.dataset.xvBar) return;
      tb.dataset.xvBar='1';
      var bar=document.createElement('div'); bar.className='xv-bar';
      var ai=document.createElement('button'); ai.className='xv-abtn'; ai.textContent='✨ Ask AI';
      ai.onclick=function(e){ e.preventDefault(); e.stopPropagation(); askAI(ai); };
      var em=document.createElement('button'); em.className='xv-abtn ghost'; em.textContent='😀 emoji';
      em.onclick=function(e){ e.preventDefault(); e.stopPropagation(); emojiPanel(em); };
      bar.appendChild(ai); bar.appendChild(em);
      tb.parentNode.insertBefore(bar,tb);
    });
  }
  new MutationObserver(scanVelo).observe(document.body,{childList:true,subtree:true});
  scanVelo();
})();
