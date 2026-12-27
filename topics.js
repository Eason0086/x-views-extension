// X流量助手：🎯 选题池（粉丝倍率分级）+ 🔍 博主主页扫爆款（超中位数10倍黑马）
// 粉丝倍率 = 曝光 / 作者粉丝数；分级口径：S ≥20倍，A 10–20倍，B <10倍。
(function(){
  'use strict';
  // ---- 纯逻辑（node 单测可直接 require 本文件测这部分）----
  function ratioOf(views,followers){
    views=Number(views); followers=Number(followers);
    if(!isFinite(views)||!isFinite(followers)||followers<=0||views<0) return null;
    return views/followers;
  }
  function gradeOf(ratio){
    if(ratio==null||!isFinite(ratio)) return '?';
    if(ratio>=20) return 'S';
    if(ratio>=10) return 'A';
    return 'B';
  }
  function medianOf(nums){
    var a=(nums||[]).filter(function(n){return isFinite(Number(n));}).map(Number).sort(function(x,y){return x-y;});
    if(!a.length) return null;
    var m=Math.floor(a.length/2);
    return a.length%2?a[m]:(a[m-1]+a[m])/2;
  }
  function blackHorses(posts,factor){
    // posts: [{views,...}]；返回 {median, horses:[{...post, multiple}]}，严格大于 factor 倍
    factor=factor||10;
    var med=medianOf((posts||[]).map(function(p){return p.views;}));
    if(med==null) return {median:null,horses:[]};
    var horses=(posts||[]).filter(function(p){return med>0&&Number(p.views)>med*factor;})
      .map(function(p){var q={};for(var k in p)q[k]=p[k];q.multiple=Number(p.views)/med;return q;})
      .sort(function(a,b){return b.views-a.views;});
    return {median:med,horses:horses};
  }
  // meta: {author, socialContext, headerText, replyingTo}
  // 返回 'ok' 或剔除原因：other/repost/reply/pinned
  function classifyPost(meta,profile){
    meta=meta||{}; profile=String(profile||'').toLowerCase();
    var author=String(meta.author||'').toLowerCase();
    if(!author||(profile&&author!==profile)) return 'other';
    var sc=String(meta.socialContext||'');
    if(/reposted|repost|转推|转帖|已转/i.test(sc)) return 'repost';
    if(/pinned|置顶/i.test(sc)) return 'pinned';
    if(meta.replyingTo) return 'reply';
    var head=String(meta.headerText||'');
    if(/replying to|回复\s*@|回覆\s*@|返信先/i.test(head)) return 'reply';
    return 'ok';
  }
  function upsertPool(pool,item){
    // 同帖去重：已在池则更新数据保留 addedAt，返回 {pool, existed}
    pool=(pool||[]).slice();
    var idx=-1;
    for(var i=0;i<pool.length;i++) if(String(pool[i].id)===String(item.id)){idx=i;break;}
    if(idx>=0){ item.addedAt=pool[idx].addedAt||item.addedAt; pool[idx]=item; return {pool:pool,existed:true}; }
    pool.push(item); return {pool:pool,existed:false};
  }
  var Logic={ratioOf:ratioOf,gradeOf:gradeOf,medianOf:medianOf,blackHorses:blackHorses,classifyPost:classifyPost,upsertPool:upsertPool};
  if(typeof module!=='undefined'&&module.exports){ module.exports=Logic; return; }
  if(typeof document==='undefined'||typeof chrome==='undefined'||!chrome.storage) return;

  // ---- 页面逻辑 ----
  var POOL_KEY='xvTopicPool';
  var poolIds={}, poolCount=0;
  function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
  function fmt(n){n=Number(n)||0;return n>=10000?(n/10000).toFixed(1).replace(/\.0$/,'')+'万':(n>=1000?(n/1000).toFixed(1).replace(/\.0$/,'')+'K':String(n));}
  function fmtRatio(r){return r==null?'—':(r>=100?Math.round(r):r.toFixed(1).replace(/\.0$/,''))+'倍';}
  function toast(txt){
    var t=document.createElement('div');t.textContent=txt;
    t.style.cssText='position:fixed;left:50%;bottom:40px;transform:translateX(-50%);background:#00897b;color:#fff;padding:8px 18px;border-radius:999px;z-index:10002;font-size:14px;font-weight:700;max-width:90vw;text-align:center;';
    document.body.appendChild(t);setTimeout(function(){t.remove();},2600);
  }
  var style=document.createElement('style');
  style.textContent='.xv-topic-btn{border:1px solid #2f3336;background:transparent;color:#71767b;border-radius:999px;padding:2px 10px;font-size:12px;cursor:pointer}.xv-topic-btn:hover{color:#00897b;border-color:#00897b}.xv-topic-btn.inpool{color:#fff;background:#00897b;border-color:#00897b;font-weight:700}.xv-fab{position:fixed;right:24px;z-index:10000;background:#00897b;color:#fff;border:0;border-radius:999px;padding:10px 16px;font-size:14px;font-weight:700;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,.4)}.xv-sheet{position:fixed;right:12px;top:70px;width:min(380px,94vw);max-height:84vh;overflow:auto;z-index:10001;background:#000;border:1px solid #2f3336;border-radius:16px;color:#e7e9ea;padding:14px;box-shadow:0 4px 24px rgba(0,0,0,.6);font-size:14px}.xv-sheet a{color:#e7e9ea;text-decoration:none}.xv-row{border-top:1px solid #2f3336;padding:8px 2px}.xv-grade{display:inline-block;min-width:18px;text-align:center;border-radius:6px;padding:0 5px;font-weight:800;color:#fff}.xv-gS{background:#991b1b}.xv-gA{background:#b45309}.xv-gB{background:#374151}.xv-sbtn{border:1px solid #2f3336;background:#16181c;color:#e7e9ea;border-radius:999px;padding:4px 12px;font-size:12px;cursor:pointer;margin-right:6px}.xv-sbtn:hover{border-color:#00897b;color:#00897b}';
  document.head.appendChild(style);

  function loadPool(cb){ chrome.storage.local.get([POOL_KEY],function(r){ cb(r[POOL_KEY]||[]); }); }
  function refreshPoolState(){
    loadPool(function(pool){
      poolIds={}; pool.forEach(function(p){poolIds[String(p.id)]=p;}); poolCount=pool.length;
      document.querySelectorAll('.xv-topic-btn').forEach(function(b){ paintBtn(b,b.dataset.postId); });
      var fab=document.getElementById('xv-pool-fab');
      if(fab) fab.textContent='🎯 选题池（'+poolCount+'）';
    });
  }
  function paintBtn(b,id){
    var p=id&&poolIds[String(id)];
    if(p){ b.classList.add('inpool'); b.textContent='🎯 已入池 '+p.grade+'·'+fmtRatio(p.ratio); }
    else { b.classList.remove('inpool'); b.textContent='🎯 选题'; }
  }
  function fetchTweet(id){
    return fetch('https://api.fxtwitter.com/status/'+id).then(function(r){return r.json();}).then(function(j){
      if(!j||!j.tweet) throw new Error('no tweet');
      return j.tweet;
    });
  }
  function itemFromTweet(t){
    var followers=t.author&&t.author.followers;
    var ratio=ratioOf(t.views,followers);
    var now=new Date().toISOString();
    return {
      id:String(t.id),
      url:t.url||('https://x.com/'+(t.author&&t.author.screen_name)+'/status/'+t.id),
      author:t.author&&t.author.screen_name||'',
      text:(t.text||'').slice(0,500),
      views:Number(t.views)||0,
      followers:Number(followers)||0,
      ratio:ratio==null?null:Math.round(ratio*100)/100,
      grade:gradeOf(ratio),
      bookmarks:Number(t.bookmarks)||0,
      createdAt:t.created_at||'',
      addedAt:now, updatedAt:now
    };
  }
  function addToPool(id,btn){
    if(btn){ btn.disabled=true; btn.textContent='🎯 收集中…'; }
    return fetchTweet(id).then(function(t){
      var item=itemFromTweet(t);
      return new Promise(function(resolve){
        loadPool(function(pool){
          var res=upsertPool(pool,item);
          var obj={}; obj[POOL_KEY]=res.pool;
          chrome.storage.local.set(obj,function(){
            refreshPoolState();
            toast(res.existed
              ? '已在选题池，数据已更新：'+item.grade+'级 · 粉丝倍率 '+fmtRatio(item.ratio)+'（曝光 '+fmt(item.views)+'）'
              : '已入选题池：'+item.grade+'级 · 粉丝倍率 '+fmtRatio(item.ratio)+'（曝光 '+fmt(item.views)+'）');
            resolve(item);
          });
        });
      });
    }).catch(function(){
      toast('没取到这条帖子的数据，稍后再点一次');
      if(btn) paintBtn(btn,id);
      return null;
    }).then(function(item){ if(btn){btn.disabled=false; paintBtn(btn,id);} return item; });
  }

  // ---- 功能1：每条推文旁 🎯 选题按钮 ----
  function postIdOf(a){
    if(a.dataset.tweetId) return a.dataset.tweetId;
    var time=a.querySelector('time'); var link=time&&time.closest('a');
    var m=link&&link.href.match(/status\/(\d+)/);
    return m?m[1]:'';
  }
  function scanTopicBtns(){
    document.querySelectorAll('article').forEach(function(a){
      var id=postIdOf(a);
      if(!id) return;
      var exist=a.querySelector('.xv-topic-btn');
      if(exist){ if(exist.dataset.postId!==id){exist.dataset.postId=id;paintBtn(exist,id);} return; }
      var tools=a.querySelector('.xv-tools');
      var bar=a.querySelector('[role="group"]');
      if(!tools&&!bar) return;
      var b=document.createElement('button');
      b.className='xv-topic-btn'; b.dataset.postId=id;
      b.title='收进选题池，自动算粉丝倍率（曝光/作者粉丝）：S≥20倍 A 10–20倍 B<10倍';
      paintBtn(b,id);
      b.onclick=function(e){ e.stopPropagation(); e.preventDefault(); addToPool(b.dataset.postId,b); };
      if(tools) tools.appendChild(b);
      else {
        var row=document.createElement('div');
        row.style.cssText='display:flex;gap:6px;margin:4px 0 2px 52px;';
        row.appendChild(b); bar.parentNode.insertBefore(row,bar.nextSibling);
      }
    });
  }

  // ---- 选题池面板：查看/删除/导出 ----
  function download(name,content,type){
    var blob=new Blob([content],{type:type});
    var url=URL.createObjectURL(blob);
    var a=document.createElement('a'); a.href=url; a.download=name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function(){URL.revokeObjectURL(url);},3000);
  }
  function csvCell(v){ v=String(v==null?'':v); return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v; }
  function openPoolPanel(){
    closeSheet('xv-pool-sheet');
    loadPool(function(pool){
      pool=pool.slice().sort(function(a,b){return (b.ratio||0)-(a.ratio||0);});
      var sheet=document.createElement('div'); sheet.className='xv-sheet'; sheet.id='xv-pool-sheet';
      var rows=pool.map(function(p){
        return '<div class="xv-row"><div><span class="xv-grade xv-g'+esc(p.grade)+'">'+esc(p.grade)+'</span> '
          +'<b>'+fmtRatio(p.ratio)+'</b> · 曝光 '+fmt(p.views)+' · @'+esc(p.author)
          +' <button class="xv-sbtn xv-del" data-id="'+esc(p.id)+'" style="float:right;">删除</button></div>'
          +'<a href="'+esc(p.url)+'" target="_blank" rel="noopener"><div style="font-size:13px;line-height:1.45;margin-top:4px;">'+esc((p.text||'').slice(0,120))+'</div></a></div>';
      }).join('');
      sheet.innerHTML='<div style="font-weight:800;font-size:15px;display:flex;justify-content:space-between;align-items:center;"><span>🎯 选题池（'+pool.length+'）</span><button class="xv-sbtn xv-close">关闭</button></div>'
        +'<div style="font-size:12px;color:#71767b;margin:6px 0;">粉丝倍率＝曝光÷作者粉丝数，分级：S ≥20倍 · A 10–20倍 · B &lt;10倍。按倍率从高到低排。</div>'
        +'<div style="margin:8px 0;"><button class="xv-sbtn xv-exp-json">导出 JSON</button><button class="xv-sbtn xv-exp-csv">导出 CSV</button></div>'
        +(rows||'<div style="color:#71767b;padding:10px 2px;">池子还空着，刷到好帖点它旁边的「🎯 选题」收进来。</div>');
      document.body.appendChild(sheet);
      sheet.querySelector('.xv-close').onclick=function(){sheet.remove();};
      sheet.querySelector('.xv-exp-json').onclick=function(){
        download('选题池-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify(pool,null,2),'application/json');
      };
      sheet.querySelector('.xv-exp-csv').onclick=function(){
        var head=['grade','ratio','views','author','url','text','addedAt','updatedAt'];
        var lines=[head.join(',')].concat(pool.map(function(p){return head.map(function(k){return csvCell(p[k]);}).join(',');}));
        download('选题池-'+new Date().toISOString().slice(0,10)+'.csv','\ufeff'+lines.join('\n'),'text/csv;charset=utf-8');
      };
      sheet.querySelectorAll('.xv-del').forEach(function(b){
        b.onclick=function(){
          loadPool(function(cur){
            var next=cur.filter(function(p){return String(p.id)!==b.dataset.id;});
            var obj={}; obj[POOL_KEY]=next;
            chrome.storage.local.set(obj,function(){ refreshPoolState(); openPoolPanel(); });
          });
        };
      });
    });
  }
  function closeSheet(id){ var el=document.getElementById(id); if(el) el.remove(); }

  // ---- 功能2：博主主页扫爆款 ----
  function profileHandle(){
    var p=location.pathname.split('/').filter(Boolean);
    if(p.length!==1) return '';
    var reserved=['home','explore','notifications','messages','bookmarks','lists','communities','settings','search','compose','i','jobs','tos','privacy'];
    return reserved.indexOf(p[0].toLowerCase())>=0?'':p[0];
  }
  function metaOfArticle(a){
    var time=a.querySelector('time'); var link=time&&time.closest('a');
    var m=link&&link.href.match(/x\.com\/([^/]+)\/status\/(\d+)/);
    if(!m) return null;
    var sc=a.querySelector('[data-testid="socialContext"]');
    // 回复标识在正文上方：取 tweetText 之前的文本片段判断
    var head='';
    var txtEl=a.querySelector('[data-testid="tweetText"]');
    var full=a.innerText||'';
    if(txtEl&&txtEl.innerText){ var pos=full.indexOf(txtEl.innerText.slice(0,30)); head=pos>0?full.slice(0,pos):full.slice(0,200); }
    else head=full.slice(0,200);
    return {id:m[2],author:m[1],socialContext:sc?sc.innerText:'',headerText:head};
  }
  var scanning=false, scanCancel=false;
  function collectVisible(handle,found,excluded){
    document.querySelectorAll('article').forEach(function(a){
      var meta=metaOfArticle(a);
      if(!meta) return;
      var cls=classifyPost(meta,handle);
      if(cls==='ok'){ if(!found[meta.id]) found[meta.id]=meta; }
      else if(!excluded[meta.id]) excluded[meta.id]=cls;
    });
  }
  function sleep(ms){return new Promise(function(r){setTimeout(r,ms);});}
  function scanProfile(handle){
    if(scanning) return;
    scanning=true; scanCancel=false;
    var found={}, excluded={};
    var origY=window.scrollY;
    var sheet=document.createElement('div'); sheet.className='xv-sheet'; sheet.id='xv-scan-sheet';
    document.body.appendChild(sheet);
    function progress(msg){
      sheet.innerHTML='<div style="font-weight:800;font-size:15px;">🔍 扫 @'+esc(handle)+' 主页爆款</div>'
        +'<div style="font-size:13px;color:#a7b0b5;margin:8px 0;line-height:1.6;">'+esc(msg)+'</div>'
        +'<button class="xv-sbtn" id="xv-scan-stop">停止扫描</button>';
      var stop=sheet.querySelector('#xv-scan-stop');
      if(stop) stop.onclick=function(){scanCancel=true;};
    }
    var target=50, deadline=Date.now()+90000, stillRounds=0, lastY=-1, lastCount=0;
    (async function(){
      try{
        while(!scanCancel&&Object.keys(found).length<target&&Date.now()<deadline){
          collectVisible(handle,found,excluded);
          var n=Object.keys(found).length;
          progress('已收集原创主帖 '+n+' / '+target+' 条，自动滚动加载中…（转推、回复、他人帖、置顶帖已剔除）');
          if(n>=target) break;
          window.scrollBy(0,Math.round(window.innerHeight*0.9));
          await sleep(900);
          if(window.scrollY===lastY&&Object.keys(found).length===lastCount){
            if(++stillRounds>=3) break; // 滚到底了
          } else stillRounds=0;
          lastY=window.scrollY; lastCount=Object.keys(found).length;
        }
        collectVisible(handle,found,excluded);
        var ids=Object.keys(found);
        progress('收集到原创主帖 '+ids.length+' 条，正在查每条曝光…');
        // 并发6查曝光，再用接口数据复核作者与回复身份
        var posts=[], idx=0;
        async function worker(){
          while(idx<ids.length){
            var id=ids[idx++];
            try{
              var t=await fetchTweet(id);
              var cls=classifyPost({author:t.author&&t.author.screen_name,replyingTo:t.replying_to||t.replying_to_status},handle);
              if(cls!=='ok'){ excluded[id]=cls; continue; }
              posts.push({id:String(t.id),url:t.url,author:t.author.screen_name,text:t.text||'',views:Number(t.views)||0});
            }catch(e){/* 单条查不到跳过 */}
            if(posts.length%5===0) progress('查曝光中…已确认 '+posts.length+' 条原创主帖');
          }
        }
        await Promise.all([worker(),worker(),worker(),worker(),worker(),worker()]);
        window.scrollTo(0,origY);
        var res=blackHorses(posts,10);
        var exCount={}; Object.keys(excluded).forEach(function(k){exCount[excluded[k]]=(exCount[excluded[k]]||0)+1;});
        var exText=Object.keys(exCount).map(function(k){
          return {other:'他人帖',repost:'转推',reply:'回复',pinned:'置顶'}[k]+' '+exCount[k];
        }).join('、');
        var rows=res.horses.map(function(p){
          return '<div class="xv-row"><div><b style="color:#991b1b;">'+p.multiple.toFixed(1)+'倍</b> · 曝光 '+fmt(p.views)
            +' <button class="xv-sbtn xv-horse-add" data-id="'+esc(p.id)+'" style="float:right;">🎯 入选题池</button></div>'
            +'<a href="'+esc(p.url)+'" target="_blank" rel="noopener"><div style="font-size:13px;line-height:1.45;margin-top:4px;">'+esc((p.text||'').slice(0,120))+'</div></a></div>';
        }).join('');
        sheet.innerHTML='<div style="font-weight:800;font-size:15px;display:flex;justify-content:space-between;align-items:center;"><span>🔍 @'+esc(handle)+' 黑马帖</span><button class="xv-sbtn xv-close">关闭</button></div>'
          +'<div style="font-size:12px;color:#71767b;margin:6px 0;line-height:1.6;">样本：原创主帖 '+posts.length+' 条（已剔除 '+(exText||'无')+'）<br>曝光中位数 '+fmt(res.median||0)+'，下面是超中位数 10 倍以上的帖子。</div>'
          +(rows||'<div style="color:#71767b;padding:10px 2px;">'+(posts.length<5?'收集到的原创主帖太少（'+posts.length+' 条），中位数不稳，往下多滚一会儿再扫。':'没有超中位数 10 倍的黑马帖，这个博主的帖子曝光比较均匀。')+'</div>');
        sheet.querySelector('.xv-close').onclick=function(){sheet.remove();};
        sheet.querySelectorAll('.xv-horse-add').forEach(function(b){
          if(poolIds[b.dataset.id]){ b.textContent='🎯 已入池'; }
          b.onclick=function(){ addToPool(b.dataset.id,null).then(function(item){ if(item) b.textContent='🎯 已入池 '+item.grade+'·'+fmtRatio(item.ratio); }); };
        });
      }catch(err){
        window.scrollTo(0,origY);
        sheet.innerHTML='<div style="font-weight:800;">🔍 扫描中断</div><div style="font-size:13px;color:#a7b0b5;margin:8px 0;">'+esc(err&&err.message||err)+'</div><button class="xv-sbtn xv-close">关闭</button>';
        sheet.querySelector('.xv-close').onclick=function(){sheet.remove();};
      }finally{ scanning=false; }
    })();
  }

  // ---- 悬浮按钮：选题池常驻，主页多一个扫爆款 ----
  function ensureFabs(){
    if(!document.getElementById('xv-pool-fab')){
      var fab=document.createElement('button');
      fab.id='xv-pool-fab'; fab.className='xv-fab'; fab.style.bottom='24px'; fab.style.left='24px'; fab.style.right='auto';
      fab.textContent='🎯 选题池（'+poolCount+'）';
      fab.onclick=openPoolPanel;
      document.body.appendChild(fab);
    }
    var h=profileHandle();
    var scanFab=document.getElementById('xv-scan-fab');
    if(h&&!scanFab){
      scanFab=document.createElement('button');
      scanFab.id='xv-scan-fab'; scanFab.className='xv-fab'; scanFab.style.bottom='84px'; scanFab.style.left='24px'; scanFab.style.right='auto';
      scanFab.textContent='🔍 扫主页爆款';
      scanFab.onclick=function(){ var cur=profileHandle(); if(cur) scanProfile(cur); };
      document.body.appendChild(scanFab);
    }else if(!h&&scanFab){ scanFab.remove(); }
    else if(h&&scanFab){ scanFab.textContent='🔍 扫主页爆款'; }
  }
  chrome.storage.onChanged.addListener(function(c){ if(c[POOL_KEY]) refreshPoolState(); });
  new MutationObserver(function(){ scanTopicBtns(); }).observe(document.body,{childList:true,subtree:true});
  setInterval(function(){ scanTopicBtns(); ensureFabs(); },1500);
  refreshPoolState(); scanTopicBtns(); ensureFabs();
})();
