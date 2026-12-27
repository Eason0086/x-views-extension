(function(){
  // X Velo 功能：Ask AI 回复 / 页内翻译可撤销 / 复制 Markdown / 常用 emoji
  var lastArticle=null, lastCompose=null;
  var style=document.createElement('style');
  style.textContent='.xv-tools{display:flex;gap:6px;margin:4px 0 2px 52px}.xv-tbtn{border:1px solid #2f3336;background:transparent;color:#71767b;border-radius:999px;padding:2px 10px;font-size:12px;cursor:pointer}.xv-tbtn:hover{color:#00897b;border-color:#00897b}.xv-bar{display:flex;gap:6px;margin:6px 0}.xv-abtn{border:0;background:#00897b;color:#fff;border-radius:999px;padding:5px 14px;font-size:13px;font-weight:700;cursor:pointer}.xv-abtn.ghost{background:transparent;color:#00897b;border:1px solid #00897b}.xv-pop{position:fixed;z-index:10000;background:#000;border:1px solid #2f3336;border-radius:16px;color:#e7e9ea;padding:12px;width:320px;box-shadow:0 4px 24px rgba(0,0,0,.6);font-size:14px}.xv-pop button{margin:3px}.xv-emoji{font-size:20px;background:none;border:0;cursor:pointer;padding:4px}.xv-trans{color:#00897b;font-size:12px;margin-top:2px}';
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
  // 整段重复两遍时只留一份（含两份之间带换行/空格；防接口流式末尾把全文再发一遍）
  function dedupeDouble(t){
    t=(t||'').trim();
    if(t.length<=20) return t;
    if(t.length%2===0&&t.slice(0,t.length/2)===t.slice(t.length/2)) return t.slice(0,t.length/2).trim();
    var m=t.match(/^([\s\S]+?)\s*\1$/);
    if(m&&m[1].trim().length>20) return m[1].trim();
    return t;
  }
  // 长回复提行排版（强制）：超过约80字就按句切分，每1-2句换一行不留空行。
  // 旧版见任何换行就放弃，模型只带一个换行时整段不分段；现在已有3行以上才保留原样。
  function formatReply(t){
    t=dedupeDouble((t||'').replace(/\s+/g,' ')).trim();
    var m=t.match(/^[^。？！.!?]+[。？！.!?]?/);
    t=(m?m[0]:t).trim();
    // 用户定的一句话：逗号都不带、一口气说完。提示词管不住模型，这里硬去掉所有句内标点，
    // 免得「看着挺唬人，自己配环境…」这种逗号分两截的又漏出去。
    t=t.replace(/[，。、；：？！,.!?;:…—·「」『』“”"'‘’()（）【】\[\]]/g,'');
    return t.replace(/\s+/g,' ').trim().slice(0,25);
  }
  function editableOf(box){
    if(!box) return null;
    if(box.isContentEditable) return box;
    return box.querySelector('[contenteditable="true"]')||box;
  }
  function normText(s){ return (s||'').replace(/\s+/g,''); }
  // 填入只用一种方式，绝不双通道叠加：
  // v1.10.5 的 paste 事件 + execCommand 兜底在真实 X 上可能都生效（paste 被编辑器
  // 插入但 defaultPrevented 没反映出来），于是又插一遍。现在只走 execCommand，
  // 填入前清空（Ask AI 替换模式），填完读回 DOM 校验，重复就清掉重填一次。
  var lastInsertAt=0;
  function insertText(txt,replace){
    var now=Date.now();
    if(replace && now-lastInsertAt<800) return true;
    lastInsertAt=now;
    var box=lastCompose||document.querySelector('[data-testid="tweetTextarea_0"]');
    if(!box){ toast('先点一下回复输入框'); return false; }
    var ed=editableOf(box);
    ed.focus();
    if(replace){
      var sel=window.getSelection(), range=document.createRange();
      range.selectNodeContents(ed);
      sel.removeAllRanges(); sel.addRange(range);
    }
    // 只用 paste 事件一种方式：X 编辑器自己处理，模型和显示一致，能正常删改，
    // 换行也保留。旧版逐行 insertParagraph 会把编辑器模型弄乱，填完删不掉。
    try{
      var dt=new DataTransfer();
      dt.setData('text/plain',txt);
      var ev=new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true});
      var notHandled=ed.dispatchEvent(ev);
      if(!notHandled||ev.defaultPrevented) return true;
    }catch(e){}
    // paste 没被处理才兜底逐行插入（单通道，不叠加）
    if(replace) document.execCommand('delete',false,null);
    String(txt).split('\n').forEach(function(line,i){
      if(i>0) document.execCommand('insertParagraph',false,null);
      if(line) document.execCommand('insertText',false,line);
    });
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

  // ---- 长文 Article 整篇翻译：逐段覆盖，保留排版，可还原 ----
  var xvArtBtn=null, xvArtOrig=null, xvArtMode='full'; // full全中文 / dual分段对照
  function articleBlocks(){
    var root=document.querySelector('[data-testid="twitterArticleRichTextView"]')||document.querySelector('article');
    if(!root) return [];
    var els=Array.prototype.slice.call(root.querySelectorAll('h1,h2,h3,p,li,blockquote,div'));
    document.querySelectorAll('h1').forEach(function(t){ if(els.indexOf(t)<0) els.unshift(t); });
    return els.filter(function(el){
      if(!el.innerText||el.innerText.trim().length<2) return false;
      // 只取叶子文本块：子元素里没有同样带文本的块
      var kids=el.querySelectorAll('h1,h2,h3,p,li,blockquote,div');
      for(var i=0;i<kids.length;i++){ if(kids[i].innerText&&kids[i].innerText.trim().length>1) return false; }
      return true;
    });
  }
  function translateArticle(btn){
    if(xvArtOrig){
      xvArtOrig.forEach(function(x){ x.el.innerHTML=x.html; });
      xvArtOrig=null; btn.textContent=xvArtMode==='dual'?'🌐 分段对照':'🌐 全中文'; toast('已还原原文'); return;
    }
    var blocks=articleBlocks();
    if(!blocks.length){ toast('没找到长文正文'); return; }
    var all=blocks.map(function(b){return b.innerText;}).join(' ');
    var cjk=(all.match(/[\u4e00-\u9fff]/g)||[]).length;
    var to=cjk>all.length*0.2?'en':'zh-CN';
    xvArtOrig=blocks.map(function(el){return {el:el,html:el.innerHTML};});
    var mode=xvArtMode;
    var done=0;
    btn.textContent='翻译中 0/'+blocks.length;
    // 8 路并发，97 段从串行一分多钟压到十几秒；译文缓存，切换模式不重翻
    window.__xvArtCache=window.__xvArtCache||{};
    var cache=window.__xvArtCache;
    function apply(el,text){
      if(mode==='dual'){
        var d=document.createElement('div');
        d.className='xv-dual'; d.style.cssText='color:#00897b;margin-top:4px;';
        d.textContent=text; el.appendChild(d);
      }else el.textContent=text;
    }
    var queue=blocks.slice();
    function worker(){
      var el=queue.shift();
      if(!el) return;
      var text=el.innerText.trim();
      if(cache[text]){ apply(el,cache[text]); done++; btn.textContent='翻译中 '+done+'/'+blocks.length; if(done>=blocks.length){btn.textContent='↩ 还原全文';toast('长文翻译完成');} worker(); return; }
      chrome.runtime.sendMessage({type:'xv-translate',text:text.slice(0,1500),from:'auto',to:to},function(r){
        if(r&&r.ok){ cache[text]=r.text; apply(el,r.text); }
        done++; btn.textContent='翻译中 '+done+'/'+blocks.length;
        if(done>=blocks.length){ btn.textContent='↩ 还原全文'; toast('长文翻译完成'); }
        worker();
      });
    }
    for(var w=0;w<8;w++) worker();
  }
  function ensureArticleBtn(){
    var onArticle=/\/i\/article\//.test(location.pathname)||!!document.querySelector('[data-testid="twitterArticleRichTextView"]');
    if(onArticle&&!xvArtBtn){
      xvArtBtn=document.createElement('div');
      xvArtBtn.style.cssText='position:fixed;right:24px;bottom:96px;z-index:10000;display:flex;gap:6px;';
      [['full','🌐 全中文'],['dual','🌐 分段对照']].forEach(function(m){
        var b=document.createElement('button');
        b.textContent=m[1];
        b.style.cssText='background:#00897b;color:#fff;border:0;border-radius:999px;padding:10px 16px;font-size:14px;font-weight:700;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,.4)';
        b.onclick=function(){ xvArtMode=m[0]; translateArticle(b); };
        xvArtBtn.appendChild(b);
      });
      document.body.appendChild(xvArtBtn);
    }else if(!onArticle&&xvArtBtn){ xvArtBtn.remove(); xvArtBtn=null; xvArtOrig=null; }
  }
  setInterval(ensureArticleBtn,1000);

  // ---- Ask AI 回复：4 个角度 ----
  function pick(a){ return a[Math.floor(Math.random()*a.length)]; }
  var ANGLES=[
    ['💡 共鸣补充',function(){ return '回复类型：共鸣补充，强制两段用空格分开。第一段先咬住原帖一个具体细节或感受说半句真共鸣（如'+pick(['这点我太懂了','我也碰到过一模一样的','看到这句直接想起我自己那次','这感受我熟'])+'，但必须带原帖具体词不许空说）；第二段补自己一个具体观察或经历细节。不许泛泛夸不许鸡汤不许只点评没共鸣。'; }],
    ['🔥 神评论',function(){ return '回复类型：神评论。犀利反差精准比喻一针见血，短促干脆留白。宁可平淡克制也不要硬抖包袱强行押韵尬笑，不伤人。'; }],
    ['❓ 提问勾子',function(){ return '回复类型：提问勾子。简短切入对齐原帖，再问一个具体小切口问题（做法取舍当时情况后续结果）。别问你怎么看，别连抛问题。'; }],
    ['🪞 不同看法',function(){ return '回复类型：表达不同看法，这次切入方式是【'+pick(['直接给一个反例','指出一个被忽略的前提','说自己经验刚好相反','帮他算一笔账算出不一样的结果','提醒一个适用边界过了就不成立'])+'】，只用这一种切入。语气平和直接有理有据，不否定人格不贴标签不抬杠。禁止套固定开头，禁止用不过开头，禁止我遇到的情况不太一样这类模板句。'; }]
  ];
  function askAI(anchorBtn){
    closePanel();
    var p=document.createElement('div'); p.className='xv-pop'; p.id='xv-panel';
    var r=anchorBtn.getBoundingClientRect();
    p.style.left=Math.max(8,Math.min(r.left,innerWidth-340))+'px';
    // 底部空间不够就翻到按钮上方，长帖弹窗里也能点全
    if(innerHeight-r.bottom<340) p.style.top=Math.max(8,r.top-348)+'px';
    else p.style.top=(r.bottom+8)+'px';
    p.style.maxHeight='340px'; p.style.display='flex'; p.style.flexDirection='column';
    p.innerHTML='<div style="font-weight:800;margin-bottom:6px;">✨ Ask AI 写回复</div><div class="xv-angles"></div><div class="xv-result" style="margin-top:8px;line-height:1.5;color:#e7e9ea;overflow-y:auto;min-height:0;"></div><div class="xv-foot" style="display:none;flex:none;padding-top:8px;margin-top:8px;border-top:1px solid #2f3336;"></div>';
    p.addEventListener('click',function(e){e.stopPropagation();});
    document.body.appendChild(p);
    var box=p.querySelector('.xv-angles'), res=p.querySelector('.xv-result'), foot=p.querySelector('.xv-foot');
    ANGLES.forEach(function(an){
      var b=document.createElement('button'); b.className='xv-tbtn'; b.textContent=an[0];
      b.onclick=function(){
        if(box.dataset.busy) return; box.dataset.busy='1';
        // 上下文必须是要回复的那条：弹窗里第一条 > 按钮所在帖 > 最后点过的帖
        var dlg=anchorBtn.closest('[role="dialog"]');
        var ctx=(postText(dlg&&dlg.querySelector('article'))||postText(anchorBtn.closest('article'))||postText(lastArticle)||'').slice(0,800);
        var t0=Date.now(), timer=setInterval(function(){
          if(!res.dataset.done) res.textContent='生成中… '+((Date.now()-t0)/1000).toFixed(1)+'s';
        },100);
        delete res.dataset.done; foot.style.display='none'; foot.innerHTML='';
        var port=chrome.runtime.connect({name:'xv-ai-stream'});
        var busyTimer=setTimeout(function(){ delete box.dataset.busy; },30000);
        port.onDisconnect.addListener(function(){ clearTimeout(busyTimer); delete box.dataset.busy; });
        port.onMessage.addListener(function(m){
          if(m.type==='chunk'){ res.dataset.done='1'; clearInterval(timer); res.style.whiteSpace='pre-line'; res.textContent=formatReply(m.text); }
          else if(m.type==='done'){
            res.dataset.done='1'; clearInterval(timer); port.disconnect(); delete box.dataset.busy; clearTimeout(busyTimer);
            var finalText=formatReply(m.text);
            res.innerHTML='';
            var d=document.createElement('div'); d.style.whiteSpace='pre-line'; d.textContent=finalText; res.appendChild(d);
            var ins=document.createElement('button'); ins.className='xv-abtn'; ins.textContent='填入输入框';
            ins.onclick=function(){ if(ins.disabled) return; ins.disabled=true; if(insertText(finalText,true)) closePanel(); else ins.disabled=false; };
            var cp=document.createElement('button'); cp.className='xv-abtn ghost'; cp.textContent='复制';
            cp.onclick=function(){ navigator.clipboard&&navigator.clipboard.writeText(finalText); toast('已复制'); };
            foot.innerHTML=''; foot.style.display='block'; foot.appendChild(ins); foot.appendChild(cp);
          }else if(m.type==='error'){
            res.dataset.done='1'; clearInterval(timer); port.disconnect(); delete box.dataset.busy; clearTimeout(busyTimer);
            res.textContent=m.error==='no-key'?'还没填 API Key：点工具栏 X流量助手图标，在弹窗里填 Key，再回来点。':'生成失败：'+m.error+'（检查弹窗接口、Key、模型名）';
          }
        });
        port.postMessage({prompt:an[1]()+'\n帖子：'+(ctx||'(无上下文，写通用互动回复)')});
      };
      box.appendChild(b);
    });
    setTimeout(function(){document.addEventListener('click',outside);},0);
    function outside(e){ if(!p.contains(e.target)){ closePanel(); document.removeEventListener('click',outside);} }
  }

  function toEnglish(anchorBtn){
    var box=lastCompose||document.querySelector('[data-testid="tweetTextarea_0"]');
    var ed=box&&editableOf(box);
    var txt=ed?(ed.innerText||'').trim():'';
    if(!txt){ toast('先在输入框打中文'); return; }
    if(!/[\u4e00-\u9fff]/.test(txt)){ toast('输入框里没中文'); return; }
    anchorBtn.disabled=true; var old=anchorBtn.textContent; anchorBtn.textContent='🌐 转英文中…';
    var port=chrome.runtime.connect({name:'xv-ai-stream'});
    port.onMessage.addListener(function(m){
      if(m.type==='done'){ port.disconnect(); anchorBtn.disabled=false; anchorBtn.textContent=old; var ed2=editableOf(lastCompose||document.querySelector('[data-testid="tweetTextarea_0"]')); if(ed2){ed2.focus(); document.execCommand('selectAll',false,null); document.execCommand('delete',false,null);} setTimeout(function(){insertText(m.text.trim(),false); toast('已转英文，中文已删');},150); }
      else if(m.type==='error'){ port.disconnect(); anchorBtn.disabled=false; anchorBtn.textContent=old; toast(m.error==='no-key'?'还没填 API Key':'转英文失败：'+m.error); }
    });
    port.postMessage({prompt:txt,mode:'en'});
  }
  function closePanel(){ var p=document.getElementById('xv-panel'); if(p) p.remove(); }
  // ---- 常用 emoji：记住使用次数，常用的排前面 ----
  var EMOJIS=['🚨','𝕏','🔥','🚀','👀','💡','✅','❌','⚠️','🎉','😂','🤔','👍','🙏','💯','📌','🧵','👇','😭','🥹','🤯','💰','🆓','⏰','📈','🛠️','✨','❤️','🔖','💬','🔁','👁️'];
  function emojiPanel(anchorBtn){
    closePanel();
    chrome.storage.local.get(['emojiUse'],function(cfg){
      var use=cfg.emojiUse||{};
      var pinned=['🚨','𝕏']; var sorted=pinned.concat(EMOJIS.filter(function(e){return pinned.indexOf(e)<0;}).sort(function(x,y){return (use[y]||0)-(use[x]||0);}));
      var p=document.createElement('div'); p.className='xv-pop'; p.id='xv-panel';
      var r=anchorBtn.getBoundingClientRect();
      p.style.left=Math.max(8,Math.min(r.left,innerWidth-340))+'px';
      if(innerHeight-r.bottom<300) p.style.top=Math.max(8,r.top-308)+'px';
      else p.style.top=(r.bottom+8)+'px';
      p.style.maxHeight='300px'; p.style.overflowY='auto';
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
      if(a.dataset.xvTools){
        var ex=a.querySelector('.xv-tools');
        if(ex&&!ex.querySelector('.xv-dlbtn')&&a.querySelector('video')){ delete a.dataset.xvTools; if(ex)ex.remove(); }
        else return;
      }
      var bar=a.querySelector('[role="group"]');
      if(!bar||!a.querySelector('[data-testid="tweetText"]')) return;
      a.dataset.xvTools='1';
      var tools=document.createElement('div'); tools.className='xv-tools';
      var tb=document.createElement('button'); tb.className='xv-tbtn'; tb.textContent='🌐 翻译';
      tb.onclick=function(e){ e.stopPropagation(); translatePost(a,tb); };
      var mb=document.createElement('button'); mb.className='xv-tbtn'; mb.textContent='📋 复制MD';
      mb.onclick=function(e){ e.stopPropagation(); copyMarkdown(a); };
      tools.appendChild(tb); tools.appendChild(mb);
      if(true){
        var db=document.createElement('button'); db.className='xv-tbtn xv-dlbtn'; db.textContent='⬇ 下载视频';
        db.onclick=function(e){
          e.stopPropagation(); e.preventDefault();
          var pm=location.pathname.match(/status\/(\d+)/); var m=pm; if(!m){var tm=a.querySelector('time'); var tl=tm&&tm.closest('a'); m=tl&&tl.href.match(/status\/(\d+)/);}
          var id=m?m[1]:'';
          if(!id){ toast('没找到帖子ID'); return; }
          db.textContent='⬇ 获取中…';
          fetch('https://api.fxtwitter.com/status/'+id).then(function(r){return r.json();}).then(function(j){
            var v=j&&j.tweet&&j.tweet.media&&j.tweet.media.videos;
            if(!v||!v.length){ db.textContent='⬇ 无视频源'; return; }
            chrome.runtime.sendMessage({type:'xv-download',url:v[0].url,filename:'x-video-'+id+'.mp4'},function(r){
              db.textContent=(r&&r.ok)?'✅ 已下载':'⬇ 下载失败';
              if(r&&r.ok) toast('视频已开始下载');
            });
          }).catch(function(){ db.textContent='⬇ 下载失败'; });
        };
        tools.appendChild(db);
      }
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
      var en=document.createElement('button'); en.className='xv-abtn ghost'; en.textContent='🌐 转英文'; en.onclick=function(e){ e.preventDefault(); e.stopPropagation(); toEnglish(en); }; bar.appendChild(ai); bar.appendChild(en); bar.appendChild(em);
      tb.parentNode.insertBefore(bar,tb);
    });
  }
  new MutationObserver(scanVelo).observe(document.body,{childList:true,subtree:true});
  scanVelo();
})();
