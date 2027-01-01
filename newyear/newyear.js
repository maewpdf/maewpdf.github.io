// The New Year look: fireworks shaped like cat paws, a countdown, and the grumpy cat in a party hat.
// Runs only while the head script has put data-newyear on <html>.
(function(){
  var root=document.documentElement;
  if(!root.hasAttribute('data-newyear'))return;
  var MIDNIGHT=Date.parse('2027-01-01T00:00:00+07:00'),shift=window.nyShift||0;
  function now(){return Date.now()+shift;}
  var calm=matchMedia('(prefers-reduced-motion: reduce)').matches;
  var HAT='<svg class="hat" viewBox="0 0 48 58" aria-hidden="true"><path d="M24 9 43 51Q24 60 5 51Z" fill="#FF9F1C"/><path d="M18.600 21 30 22.300 34 31 14 31.200ZM10.300 39.500 38 40 42 49 6.400 48.200Z" fill="#FFF0C2"/><path d="M24 9 43 51Q24 60 5 51Z" fill="none" stroke="#fff" stroke-width="2.500" stroke-linejoin="round"/><circle cx="24" cy="8" r="7" fill="#FF6B57" stroke="#fff" stroke-width="2"/></svg>';
  function el(tag,cls,html){var e=document.createElement(tag);if(cls)e.className=cls;if(html)e.innerHTML=html;return e;}

  var foot=document.querySelector('.foot-cat');
  if(foot)foot.insertAdjacentHTML('beforeend',HAT);
  var lights=el('div','ny-lights','<i class="a"></i><i class="b"></i>');lights.setAttribute('aria-hidden','true');

  var hero=document.querySelector('.hero');
  if(!hero){var band=el('div','ny-band');band.appendChild(lights);document.querySelector('header.bar').after(band);return;}

  var sky=el('canvas','ny-sky');sky.setAttribute('aria-hidden','true');
  hero.prepend(sky,lights);
  var host=el('div','ny-host',
    '<button class="ny-cat" type="button" aria-label="ให้แมวจุดพลุ" title="ให้แมวจุดพลุ"><span class="body"><img src="support/stickers/hood-1.webp" width="240" height="240" alt="">'+HAT+'</span></button>'+
    '<div class="ny-say"><b></b><span></span></div>');
  hero.querySelector('.shot').before(host);
  var big=host.querySelector('b'),line=host.querySelector('.ny-say span'),cat=host.querySelector('.ny-cat');

  // What the cat says
  var arrived;
  function two(n){return(n<10?'0':'')+n;}
  function tick(){
    var left=MIDNIGHT-now();
    if(left>0){
      var s=Math.ceil(left/1000),h=Math.floor(s/3600);
      big.textContent='อีก '+(h?h+' ชม. ':'')+two(Math.floor(s/60)%60)+' นาที '+two(s%60)+' วิ จะปี 2570';
      if(arrived===undefined)line.textContent='หมวกนี่ใครใส่ให้ก็ไม่รู้ กดที่แมวเพื่อจุดพลุ';
      arrived=false;setTimeout(tick,left%1000||1000);
    }else{
      big.textContent='สวัสดีปีใหม่ 2570';
      line.textContent='ขอให้ปีนี้งานเอกสารน้อยๆ กดที่แมวเพื่อจุดพลุ';
      if(arrived===false)show(16);
      arrived=true;
    }
  }
  var LINES=['ก็ได้ จุดให้ดอกนึง','ดังไปมั้ย ข้างบ้านนอนอยู่','ยิ้มอยู่นะ ดูไม่ออกเหรอ','ขอแมวเลียเป็นของขวัญซองนึง','พอแล้วมั้ง ไปทำงานต่อ'],said=0;

  // Fireworks. Each one opens into a paw: one big pad and four toes.
  var g=sky.getContext('2d'),W=0,H=0,sparks=[],rockets=[],queue=[],running=false,last=0,seen=true,side=false,asked=false;
  var COLORS=['#FFB02E','#FFD98A','#FF7A5C','#FFF3D6','#7FD0E0'];
  var stars=[];for(var i=0;i<70;i++)stars.push([Math.random(),Math.random()*.7,Math.random()*1.1+.4,Math.random()*.5+.2]);
  var PADS=[[0,.34,.50,.40],[-.74,-.16,.19,.27],[-.28,-.62,.20,.29],[.28,-.62,.20,.29],[.74,-.16,.19,.27]];
  function size(){
    var d=Math.min(devicePixelRatio||1,2);W=sky.clientWidth;H=sky.clientHeight;
    sky.width=W*d;sky.height=H*d;g.setTransform(d,0,0,d,0,0);if(!running)draw();
  }
  function burst(x,y,r,c,still){
    var tilt=(Math.random()-.5)*.6,ct=Math.cos(tilt),st=Math.sin(tilt);
    PADS.forEach(function(p,k){
      var n=k?15:34;
      for(var i=0;i<n;i++){
        // mostly the outline, with a few sparks inside
        var a=i/n*6.283,f=i%4?1:.45,px=p[0]+Math.cos(a)*p[2]*f,py=p[1]+Math.sin(a)*p[3]*f;
        var tx=(px*ct-py*st)*r,ty=(px*st+py*ct)*r;
        sparks.push({x:x,y:y,tx:tx,ty:ty,t:still?.9:0,life:2.3+Math.random()*.7,c:i%4?c:'#FFF3D6',s:Math.random()*.8+1.3});
      }
    });
  }
  function rocket(x,y){
    var small=W<1000;
    if(x===undefined){
      // beside the words on a wide screen, above them on a phone
      x=small?W*(.12+.76*Math.random()):W*((side=!side)?.05+.13*Math.random():.82+.13*Math.random());
      y=small?88+16*Math.random():H*(.16+.42*Math.random());
    }
    rockets.push({x:x,y:H,y0:H,ty:y,t:0,c:COLORS[Math.random()*COLORS.length|0],r:small?30+10*Math.random():74+44*Math.random()});
    start();
  }
  function show(n){if(calm)return;for(var i=0;i<n;i++)queue.push(.3+i*.85+Math.random()*.4);start();}
  function start(){if((!calm||asked)&&!running&&seen&&!document.hidden){running=true;last=performance.now();requestAnimationFrame(frame);}}
  function draw(){
    g.clearRect(0,0,W,H);
    g.fillStyle='#FFF3D6';
    stars.forEach(function(s){g.globalAlpha=s[3];g.beginPath();g.arc(s[0]*W,s[1]*H,s[2],0,7);g.fill();});
    rockets.forEach(function(r){
      g.globalAlpha=.9;g.strokeStyle=r.c;g.lineWidth=2;g.lineCap='round';
      g.beginPath();g.moveTo(r.x,r.y);g.lineTo(r.x,Math.min(r.y0,r.y+26*(1-r.t)+4));g.stroke();
    });
    sparks.forEach(function(p){
      var open=1-Math.pow(1-Math.min(p.t/.9,1),4),fall=p.t>.9?(p.t-.9)*(p.t-.9)*16:0,left=1-p.t/p.life;
      g.globalAlpha=Math.max(0,Math.min(1,left*1.8));g.fillStyle=p.c;
      g.beginPath();g.arc(p.x+p.tx*open,p.y+p.ty*open+fall,p.s*(.5+.5*left),0,7);g.fill();
    });
    g.globalAlpha=1;
  }
  function frame(t){
    var dt=Math.min((t-last)/1000,.05);last=t;
    queue=queue.map(function(q){return q-dt;}).sort(function(a,b){return a-b;});
    while(queue.length&&queue[0]<=0){queue.shift();rocket();}
    rockets=rockets.filter(function(r){
      r.t+=dt/.95;var e=1-Math.pow(1-Math.min(r.t,1),3);r.y=r.y0+(r.ty-r.y0)*e;
      if(r.t>=1){burst(r.x,r.ty,r.r,r.c);return false;}return true;
    });
    sparks=sparks.filter(function(p){p.t+=dt;return p.t<p.life;});
    draw();
    if(seen&&!document.hidden&&(queue.length||rockets.length||sparks.length))requestAnimationFrame(frame);else running=false;
  }
  addEventListener('resize',size);
  document.addEventListener('visibilitychange',start);
  if('IntersectionObserver'in window)new IntersectionObserver(function(e){seen=e[0].isIntersecting;start();}).observe(sky);

  cat.addEventListener('click',function(){
    line.textContent=LINES[said++%LINES.length];
    // Asking for a firework is asking for motion, so it moves even where the computer has motion turned off.
    if(calm&&!asked){asked=true;sparks=[];}
    rocket();setTimeout(rocket,260);
  });
  // No motion wanted: the same sky, held still until the cat is pressed.
  function still(){
    if(asked)return;
    sparks=[];var s=W<1000?[[.2,94/H,36],[.8,98/H,40]]:[[.1,.27,96],[.89,.22,104],[.15,.62,70],[.86,.6,76]];
    s.forEach(function(p,i){burst(p[0]*W,p[1]*H,p[2],COLORS[i%COLORS.length],true);});draw();
  }
  tick();size();
  if(calm){still();addEventListener('resize',still);}else show(20);
})();
