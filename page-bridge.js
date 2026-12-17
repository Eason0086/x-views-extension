// X流量助手页面桥：运行在 X 页面主世界。
// 关注状态接口需要 X 网页端公开 Bearer。以前硬编码过，后来移除后只带 csrf 请求会失败、胶囊不显示。
// 这里不写死任何 token：截获 X 自己请求里带的 Authorization，只存在内存变量里，
// 由本脚本代查 friendships/show，只把「相互关注/对方关注我/未关注我」文字回给扩展，token 不外传、不落盘。
(function(){
  if(window.__xvBridge) return;
  window.__xvBridge=true;
  var bearer='';
  function grab(v){
    if(bearer || !v || typeof v!=='string') return;
    var m=v.match(/Bearer\s+(\S+)/i);
    if(m) bearer=m[1];
  }
  function grabHeaders(h){
    try{
      if(!h) return;
      if(typeof h.get==='function'){ grab(h.get('authorization')); grab(h.get('Authorization')); }
      else if(Array.isArray(h)){ h.forEach(function(p){ if(p && /^authorization$/i.test(p[0]||'')) grab(p[1]); }); }
      else Object.keys(h).forEach(function(k){ if(/^authorization$/i.test(k)) grab(h[k]); });
    }catch(e){}
  }
  var origFetch=window.fetch;
  if(origFetch){
    window.fetch=function(input,init){
      try{
        grabHeaders(init && init.headers);
        if(input && typeof input==='object') grabHeaders(input.headers);
      }catch(e){}
      return origFetch.apply(this,arguments);
    };
  }
  if(window.XMLHttpRequest){
    var origSet=XMLHttpRequest.prototype.setRequestHeader;
    XMLHttpRequest.prototype.setRequestHeader=function(k,v){
      if(/^authorization$/i.test(k||'')) grab(v);
      return origSet.apply(this,arguments);
    };
  }
  // 兜底：还没截获到时，从页面已加载的官方脚本包里动态找公开 Bearer（不写死值）。
  var bundlePromise=null;
  function scanBundles(){
    if(bearer) return Promise.resolve(bearer);
    if(bundlePromise) return bundlePromise;
    var srcs=[];
    try{
      Array.prototype.forEach.call(document.scripts||[],function(s){
        if(s.src && /\.js(\?|$)/.test(s.src)) srcs.push(s.src);
      });
    }catch(e){}
    srcs.sort(function(a,b){ return (/main\./.test(b)?1:0)-(/main\./.test(a)?1:0); });
    srcs=srcs.slice(0,6);
    bundlePromise=srcs.reduce(function(p,src){
      return p.then(function(){
        if(bearer) return bearer;
        return origFetch(src).then(function(r){ return r.text(); }).then(function(t){
          var m=t.match(/Bearer\s+([A-Za-z0-9%_-]{30,})/) || t.match(/["'](A{10,}[A-Za-z0-9%_-]{20,})["']/);
          if(m) bearer=m[1];
          return bearer;
        }).catch(function(){ return bearer; });
      });
    },Promise.resolve('')).then(function(){ return bearer; });
    return bundlePromise;
  }
  function ensureBearer(){
    if(bearer) return Promise.resolve(bearer);
    return new Promise(function(resolve){
      var waited=0;
      var iv=setInterval(function(){
        waited+=400;
        if(bearer || waited>=8000){
          clearInterval(iv);
          if(bearer) resolve(bearer);
          else scanBundles().then(resolve);
        }
      },400);
    });
  }
  function reply(id,txt){
    window.postMessage({xvFollowRes:id,txt:txt},window.location.origin);
  }
  window.addEventListener('message',function(e){
    if(e.source!==window) return;
    var d=e.data;
    if(!d || !d.xvFollowReq) return;
    var id=d.xvFollowReq, me=d.me||'', author=d.author||'';
    if(!/^[A-Za-z0-9_]{1,15}$/.test(me) || !/^[A-Za-z0-9_]{1,15}$/.test(author)){ reply(id,null); return; }
    ensureBearer().then(function(tok){
      if(!tok){ reply(id,null); return; }
      var csrf=(document.cookie.match(/ct0=([^;]+)/)||[])[1]||'';
      return origFetch('https://x.com/i/api/1.1/friendships/show.json?source_screen_name='+encodeURIComponent(me)+'&target_screen_name='+encodeURIComponent(author),{
        credentials:'include',
        headers:{
          'authorization':'Bearer '+tok,
          'x-csrf-token':csrf,
          'x-twitter-active-user':'yes',
          'x-twitter-auth-type':'OAuth2Session'
        }
      }).then(function(r){ return r.json(); }).then(function(j){
        var rel=j && j.relationship, txt=null;
        if(rel && rel.source && rel.target){
          if(rel.source.following && rel.target.following) txt='相互关注';
          else if(rel.target.following) txt='对方关注我';
          else txt='未关注我';
        }
        reply(id,txt);
      });
    }).catch(function(){ reply(id,null); });
  });
})();
