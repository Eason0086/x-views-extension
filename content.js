(function(){
  var cache={}, enabled=true, queue=[], busy=false, followCache={};
  chrome.storage.local.get(['enabled'],function(r){ enabled=r.enabled!==false; if(enabled) scan(); });
  chrome.storage.onChanged.addListener(function(c){
    if(c.enabled){ enabled=c.enabled.newValue!==false;
      document.querySelectorAll('.xv-num,.xv-views,.xv-speed').forEach(function(e){e.remove();});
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
      var badge=num(m[1],m[2],m[3]);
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
    if(!oldSpeed){
      var sp=document.createElement('span');
      sp.className='xv-speed';
      sp.textContent=speedText;
      sp.title=speedTitle;
      sp.style.cssText='display:inline-flex;align-items:center;justify-content:center;height:16px;margin-left:6px;padding:0px 5px;border-radius:999px;font-size:11px;line-height:16px;font-weight:700;white-space:nowrap;vertical-align:middle;transform:translateY(2px);background:#eef3ee;color:'+(speed>=1000?'#991b1b':'#00897b')+';';
      var timeEl=a.querySelector('time');
      var anchor=timeEl && timeEl.closest('a');
      if(anchor && anchor.parentNode) anchor.parentNode.insertBefore(sp, anchor.nextSibling);
      else a.appendChild(sp);
      var author=t.author && t.author.screen_name;
      if(author && author!==myHandle() && !a.querySelector('.xv-follow')){
        function showFollow(txt){
          if(!txt) return;
          var fb=document.createElement('span');
          fb.className='xv-follow';
          fb.textContent=txt;
          fb.style.cssText='display:inline-flex;align-items:center;justify-content:center;height:16px;margin-left:6px;padding:0px 5px;border-radius:999px;font-size:11px;line-height:16px;font-weight:700;white-space:nowrap;vertical-align:middle;transform:translateY(2px);background:#eef3ee;color:'+(txt==='未关注我'?'#00897b':'#991b1b')+';';
          sp.parentNode.insertBefore(fb, sp.nextSibling);
        }
        if(followCache[author]!==undefined) showFollow(followCache[author]);
        else fetch('https://x.com/i/api/1.1/friendships/show.json?source_screen_name='+myHandle()+'&target_screen_name='+author,{
          credentials:'include',
          headers:{'x-csrf-token':(document.cookie.match(/ct0=([^;]+)/)||[])[1]||'','authorization':'Bearer AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA','x-twitter-active-user':'yes','x-twitter-auth-type':'OAuth2Session'}
        }).then(function(r){return r.json();}).then(function(j){
          var rel=j && j.relationship;
          var txt='';
          if(rel && rel.source && rel.target){
            if(rel.source.following && rel.target.following) txt='相互关注';
            else if(rel.target.following) txt='对方关注我';
            else txt='未关注我';
          }
          followCache[author]=txt;
          showFollow(txt);
        }).catch(function(){ followCache[author]='接口失败'; showFollow('接口失败'); });
      }
    }
  }
  function pump(){
    if(busy||!queue.length) return;
    busy=true;
    var job=queue.shift();
    fetch('https://api.fxtwitter.com/status/'+job.id).then(function(r){return r.json();}).then(function(j){
      if(j&&j.tweet&&j.tweet.views!=null){ cache[job.id]=j.tweet; job.a.dataset.tweetId=job.id; show(job.a,j.tweet); }
    }).catch(function(){}).then(function(){ busy=false; setTimeout(pump,150); });
  }
  function scan(){
    if(!enabled) return;
    document.querySelectorAll('article').forEach(function(a){
      if(a.dataset.viewsDone) return;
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
      fetch(url).then(function(r){return r.blob();}).then(function(blob){
        var aEl=document.createElement('a');
        aEl.href=URL.createObjectURL(blob);
        aEl.download='x-video-'+id+'.mp4';
        aEl.click();
      }).catch(function(){ window.open(url,'_blank'); });
    });
    menu.appendChild(item);
  }
  new MutationObserver(function(){ scan(); injectDownload(); }).observe(document.body,{childList:true,subtree:true});
})();
