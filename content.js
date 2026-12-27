(function(){
  var cache={}, enabled=true, queue=[], busy=0, followCache={}, followSeq=0, followPending={};
  // 关注状态经页面桥（page-bridge.js，主世界）查询：token 只在桥内存里，这里只收状态文字。
  window.addEventListener('message',function(e){
    if(e.source!==window) return;
    var d=e.data;
    if(!d || !d.xvFollowRes) return;
    var cb=followPending[d.xvFollowRes];
    if(cb){ delete followPending[d.xvFollowRes]; cb(d.txt||null); }
  });
  function fetchFollow(author,me){
    return new Promise(function(resolve){
      var id='f'+(++followSeq);
      var done=false;
      followPending[id]=function(txt){ if(!done){ done=true; resolve(txt); } };
      setTimeout(function(){
        if(followPending[id]){ delete followPending[id]; if(!done){ done=true; resolve(null); } }
      },25000);
      window.postMessage({xvFollowReq:id,author:author,me:me},window.location.origin);
    });
  }
  chrome.storage.local.get(['enabled'],function(r){ enabled=r.enabled!==false; if(enabled) scan(); });
  chrome.storage.onChanged.addListener(function(c){
    if(c.enabled){ enabled=c.enabled.newValue!==false;
      document.querySelectorAll('.xv-num,.xv-views,.xv-speed,.xv-follow').forEach(function(e){e.remove();});
      document.querySelectorAll('article').forEach(function(a){delete a.dataset.viewsDone;});
      if(enabled) scan();
    }
  });
  function myHandle(){
    var el=document.querySelector('a[data-testid="AppTabBar_Profile_Link"]');
    var m=el && el.href.match(/x\.com\/([^/?#]+)/);
    return m?m[1]:'';
  }
  function num(icon,val,goal){
    var s=document.createElement('span');
    s.className='xv-num';
    var pct=Math.round(val/goal*100);
    s.textContent=pct>99?'达标':pct+'%';
    s.style.cssText='display:inline-flex;align-items:center;height:20px;font-size:13px;line-height:20px;font-weight:400;margin-left:3px;vertical-align:middle;color:'+(val>=goal?'#991b1b':'#00897b')+';white-space:nowrap;';
    return s;
  }
  function findBtn(a,keys){
    var btns=a.querySelectorAll('[role="group"] button, [role="group"] a');
    for(var i=0;i<btns.length;i++){
      var t=(btns[i].getAttribute('aria-label')||'')+' '+(btns[i].getAttribute('data-testid')||'');
      for(var j=0;j<keys.length;j++) if(t.toLowerCase().indexOf(keys[j])>=0) return btns[i];
    }
    return null;
  }
  function scoreOf(t){
    // 满分100：浏览30、评论20、转发15、点赞15、收藏20。
    // 每项按对数算，涨得快先得分，越往后越难满分，避免大帖子全挤在100分。
    function part(val,weight,cap){
      val=Math.max(Number(val)||0,0);
      return weight*Math.min(1,Math.log10(1+val)/Math.log10(1+cap));
    }
    var parts=[
      ['浏览',part(t.views,30,100000)],
      ['评论',part(t.replies,20,100)],
      ['转发',part(t.retweets,15,100)],
      ['点赞',part(t.likes,15,500)],
      ['收藏',part(t.bookmarks,20,100)]
    ];
    var total=0;
    parts.forEach(function(p){ total+=p[1]; });
    return {
      score:Math.round(total),
      detail:parts.map(function(p){ return p[0]+Math.round(p[1]); }).join(' + ')
    };
  }
  function show(a,t){
    var map=[[['repl','回复'],'💬',t.replies,30],[['retweet','repost','转帖','转发'],'🔁',t.retweets,30],
             [['like','喜欢','点赞'],'❤️',t.likes,100],[['bookmark','书签','收藏'],'🔖',t.bookmarks,30]];
    var bar=a.querySelector('[role="group"]');
    if(bar){ bar.style.display='flex'; bar.style.alignItems='center'; bar.style.flexWrap='nowrap'; bar.style.justifyContent='flex-start'; Array.prototype.forEach.call(bar.children,function(c){ if(c.className!=='xv-num'&&c.className!=='xv-views') c.style.marginRight='18px'; }); }
    function wrapOf(b){ var el=b; while(el && el.parentNode && el.parentNode!==bar) el=el.parentNode; return el; }
    map.forEach(function(m){
      var b=findBtn(a,m[0]);
      if(!b || !bar) return;
      var w=wrapOf(b);
      if(w.querySelector('.xv-num')) return;
      var badge=num(m[1],m[2],m[3]); if(m[1]==='🔖'){ badge.textContent='🔖 '+(m[2]||0); badge.title='收藏 '+(m[2]||0); }
      badge.style.marginLeft='2px';
      badge.style.marginRight='2px';
      w.appendChild(badge);
    });
    var ageH=Math.max((Date.now()/1000-t.created_timestamp)/3600,0.01);
    var speed=Math.round(t.views/ageH);
    if(bar && !bar.querySelector('.xv-views')){
      var bm=findBtn(a,['bookmark','书签','收藏']);
      var v=document.createElement('span');
      v.className='xv-views';
      var fv=t.views>=10000?(t.views/10000).toFixed(1).replace(/\.0$/,'')+'万':(t.views>=1000?(t.views/1000).toFixed(1).replace(/\.0$/,'')+'K':t.views);
      v.innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="#71767b" style="vertical-align:-3px;margin-right:3px"><path d="M3 20v-6h2.5v6H3zm5.5 0V9H11v11H8.5zM14 20V4h2.5v16H14zm5.5 0v-9H22v9h-2.5z"/></svg>'+fv;
      v.style.cssText='display:inline-flex;align-items:center;font-size:13px;line-height:1;font-weight:400;color:#71767b;white-space:nowrap;margin:0 6px;';
      if(bm) bar.insertBefore(v, wrapOf(bm));
      else bar.appendChild(v);
    }
    var sc=scoreOf(t);
    var speedText=(speed>=1000?'🚀 ':'')+speed+'/小时 · '+sc.score+'分';
    var speedTitle='帖子评分 '+sc.score+'/100（'+sc.detail+'）';
    var oldSpeed=a.querySelector('.xv-speed');
    if(oldSpeed){ oldSpeed.textContent=speedText; oldSpeed.title=speedTitle; }
    var sp=oldSpeed;
    if(!oldSpeed){
      sp=document.createElement('span');
      sp.className='xv-speed';
      sp.textContent=speedText;
      sp.title=speedTitle;
      sp.style.cssText='display:inline-flex;align-items:center;justify-content:center;height:16px;margin-left:6px;padding:0px 5px;border-radius:999px;font-size:11px;line-height:16px;font-weight:700;white-space:nowrap;vertical-align:middle;transform:translateY(2px);background:#eef3ee;color:'+(speed>=1000?'#991b1b':'#00897b')+';';
      var timeEl=a.querySelector('time');
      var anchor=timeEl && timeEl.closest('a');
      if(anchor && anchor.parentNode) anchor.parentNode.insertBefore(sp, anchor.nextSibling);
      else a.appendChild(sp);
    }
    {
      var author=t.author && t.author.screen_name;
      var me=myHandle();
      if(author && me && author.toLowerCase()!==me.toLowerCase() && !a.querySelector('.xv-follow')){
        function showFollow(txt){
          if(!txt || a.querySelector('.xv-follow')) return;
          var fb=document.createElement('span');
          fb.className='xv-follow';
          fb.textContent=txt;
          fb.style.cssText='display:inline-flex;align-items:center;justify-content:center;height:16px;margin-left:6px;padding:0px 5px;border-radius:999px;font-size:11px;line-height:16px;font-weight:700;white-space:nowrap;vertical-align:middle;transform:translateY(2px);background:#eef3ee;color:'+(txt==='未关注我'?'#00897b':'#991b1b')+';';
          sp.parentNode.insertBefore(fb, sp.nextSibling);
        }
        if(followCache[author]!==undefined) showFollow(followCache[author]);
        else if(!a.dataset.followBusy){
          a.dataset.followBusy='1';
          var tries=0;
          (function attempt(){
            fetchFollow(author,me).then(function(txt){
              if(txt){ followCache[author]=txt; showFollow(txt); delete a.dataset.followBusy; }
              else if(++tries<3) setTimeout(attempt,4000*tries);
              else delete a.dataset.followBusy;
            });
          })();
        }
      }
    }
  }
  function pump(){
    while(busy<6 && queue.length){
      busy++;
      var job=queue.shift();
      (function(job){
        fetch('https://api.fxtwitter.com/status/'+job.id).then(function(r){return r.json();}).then(function(j){
          if(j&&j.tweet&&j.tweet.views!=null){ cache[job.id]=j.tweet; job.a.dataset.tweetId=job.id; show(job.a,j.tweet); }
        }).catch(function(){}).then(function(){ busy--; pump(); });
      })(job);
    }
  }
  function scan(){
    if(!enabled) return;
    document.querySelectorAll('article').forEach(function(a){
      if(a.dataset.viewsDone){
        // X 重渲染把胶囊冲掉时补回（互关胶囊消失的常见原因）
        if(a.dataset.tweetId && cache[a.dataset.tweetId] && !a.querySelector('.xv-speed')) show(a,cache[a.dataset.tweetId]);
        return;
      }
      var time=a.querySelector('time');
      var link=time && time.closest('a');
      var m=link && link.href.match(/status\/(\d+)/);
      var bar=a.querySelector('[role="group"]');
      if(!m||!bar) return;
      a.dataset.viewsDone='1';
      a.dataset.tweetId=m[1]; if(cache[m[1]]) show(a,cache[m[1]]);
      else { queue.push({a:a,id:m[1]}); pump(); }
    });
  }
  var lastArticle=null;
  document.addEventListener('click',function(e){
    var art=e.target.closest && e.target.closest('article');
    if(art) lastArticle=art;
  },true);
  function injectDownload(){
    var menu=document.querySelector('[role="menu"]');
    if(!menu || menu.querySelector('.xv-dl') || !lastArticle) return;
    var id=lastArticle.dataset.tweetId;
    var t=id && cache[id];
    var vids=t && t.media && t.media.videos;
    if(!vids || !vids.length) return;
    var item=document.createElement('div');
    item.className='xv-dl';
    item.textContent='⬇ 下载视频';
    item.style.cssText='padding:12px 16px;cursor:pointer;font-size:15px;color:#e7e9ea;';
    item.addEventListener('mouseenter',function(){item.style.background='rgba(231,233,234,0.1)';});
    item.addEventListener('mouseleave',function(){item.style.background='';});
    item.addEventListener('click',function(){
      var url=vids[0].url;
      item.textContent='⬇ 下载中…';
      chrome.runtime.sendMessage({type:'xv-download',url:url,filename:'x-video-'+id+'.mp4'},function(r){
        item.textContent=(r&&r.ok)?'✅ 已开始下载':'⬇ 下载失败，点开原链接';
        if(!(r&&r.ok)) window.open(url,'_blank');
      });
    });
    menu.appendChild(item);
  }
  new MutationObserver(function(){ scan(); injectDownload(); }).observe(document.body,{childList:true,subtree:true});
  // 侧边栏热帖榜：2026-12-27 用户要求关闭，改回 true 即恢复
  var HOT_PANEL=false;
  var panelSort='views', panelHandle='', panelMini=false; try{panelMini=localStorage.getItem('xvPanelMini')==='1';}catch(e){}
  function profileHandle(){
    var p=location.pathname.split('/').filter(Boolean);
    if(p.length!==1) return '';
    var reserved=['home','explore','notifications','messages','bookmarks','lists','communities','settings','search','compose','i'];
    return reserved.indexOf(p[0].toLowerCase())>=0?'':p[0];
  }
  function fmt(n){ return n>=10000?(n/10000).toFixed(1).replace(/\.0$/,'')+'万':(n>=1000?(n/1000).toFixed(1).replace(/\.0$/,'')+'K':String(n||0)); }
  function renderPanel(){
    var h=profileHandle();
    var old=document.querySelector('.xv-panel');
    if(!HOT_PANEL||!h||!enabled){ if(old) old.remove(); panelHandle=''; return; }
    var posts=Object.keys(cache).map(function(k){return cache[k];}).filter(function(t){return t.author&&t.author.screen_name&&t.author.screen_name.toLowerCase()===h.toLowerCase();});
    if(!old){
      old=document.createElement('div'); old.className='xv-panel';
      old.style.cssText='position:fixed;right:12px;top:70px;width:300px;max-height:80vh;overflow:auto;z-index:9999;background:#000;border:1px solid #2f3336;border-radius:16px;color:#e7e9ea;font-family:inherit;padding:12px;box-shadow:0 4px 24px rgba(0,0,0,.5);';
      document.body.appendChild(old);
    }
    panelHandle=h;
    posts.sort(function(a,b){
      if(panelSort==='bookmarks') return b.bookmarks-a.bookmarks;
      if(panelSort==='score') return scoreOf(b).score-scoreOf(a).score;
      if(panelSort==='latest') return b.created_timestamp-a.created_timestamp;
      return b.views-a.views;
    });
    var tabs=[['views','热帖'],['bookmarks','收藏'],['score','评分'],['latest','最新']].map(function(t){
      return '<button data-sort="'+t[0]+'" style="flex:1;padding:6px 0;border:0;border-radius:999px;cursor:pointer;font-weight:700;background:'+(panelSort===t[0]?'#00897b':'#16181c')+';color:#fff;">'+t[1]+'</button>';
    }).join('');
    var rows=posts.slice(0,20).map(function(t,i){
      var txt=(t.text||'').replace(/</g,'&lt;').slice(0,80);
      return '<a href="https://x.com/'+h+'/status/'+t.id+'" style="display:block;padding:8px 4px;border-top:1px solid #2f3336;color:#e7e9ea;text-decoration:none;">'
        +'<div style="font-size:13px;line-height:1.4;"><b style="color:#00897b;">'+(i+1)+'</b> '+txt+'</div>'
        +'<div style="font-size:12px;color:#71767b;margin-top:4px;">👁 '+fmt(t.views)+' · 🔖 '+fmt(t.bookmarks)+' · ❤️ '+fmt(t.likes)+' · 💬 '+fmt(t.replies)+' · '+scoreOf(t).score+'分</div></a>';
    }).join('');
    if(panelMini){old.style.width='auto';old.style.padding='6px 10px';old.innerHTML='<button id="xv-mini" style="background:none;border:0;color:#e7e9ea;font-weight:800;cursor:pointer;font-size:14px;">🔥 热帖榜 ▸</button>';old.querySelector('#xv-mini').onclick=function(){panelMini=false;try{localStorage.setItem('xvPanelMini','0');}catch(e){}renderPanel();};return;} old.style.width='300px';old.style.padding='12px';old.innerHTML='<div style="font-weight:800;font-size:15px;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;"><span>🔥 @'+h+' 热帖榜</span><button id="xv-mini" title="缩小" style="background:#16181c;border:0;color:#e7e9ea;border-radius:999px;width:26px;height:26px;cursor:pointer;font-size:14px;">－</button></div>'
      +'<div style="display:flex;gap:6px;margin-bottom:6px;">'+tabs+'</div>'
      +(rows||'<div style="font-size:13px;color:#71767b;padding:8px 4px;">往下滚动加载帖子，榜单自动更新</div>')
      +'<div style="font-size:11px;color:#71767b;margin-top:6px;">已收集 '+posts.length+' 条，滚动加载更多</div>';
    var mb=old.querySelector('#xv-mini'); if(mb) mb.onclick=function(){panelMini=true;try{localStorage.setItem('xvPanelMini','1');}catch(e){}renderPanel();}; old.querySelectorAll('[data-sort]').forEach(function(b){ b.addEventListener('click',function(){ panelSort=b.dataset.sort; renderPanel(); }); });
  }
  setInterval(renderPanel,2000);
})();
