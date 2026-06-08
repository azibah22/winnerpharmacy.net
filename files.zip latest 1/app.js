

// ══ SUPABASE ══════════════════════════════════════════════════════════
var SB_URL='https://wxsokixloywpiplzynfd.supabase.co';
var SB_KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Ind4c29raXhsb3l3cGlwbHp5bmZkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI2NTYyMTIsImV4cCI6MjA4ODIzMjIxMn0.DD2lGaXe3SybOU81wWb4dGxin9pPnnqqs0aoDu_MJjA';

async function sbFetch(path,opts){
  opts=opts||{};
  var headers=Object.assign({
    'apikey':SB_KEY,
    'Authorization':'Bearer '+SB_KEY,
    'Content-Type':'application/json',
    'Prefer':'return=representation',
    'Accept':'application/json'
  },opts.headers||{});
  try{
    var res=await fetch(SB_URL+'/rest/v1/'+path,Object.assign({},opts,{headers:headers}));
    if(!res.ok){
      var errText=await res.text();
      var msg='';
      try{var j=JSON.parse(errText);msg=j.message||j.hint||errText;}catch(e){msg=errText;}
      throw new Error('HTTP '+res.status+': '+msg);
    }
    var text=await res.text();
    if(!text||text==='null')return[];
    return JSON.parse(text);
  }catch(e){
    if(e.message&&e.message.startsWith('HTTP'))throw e;
    // Network error (offline, CORS, etc)
    throw new Error('Network error — check internet connection. ('+e.message+')');
  }
}
async function sbGet(t,p){return sbFetch(t+(p?'?'+p:''));}
async function sbInsert(t,d){return sbFetch(t,{method:'POST',body:JSON.stringify(d)});}
async function sbUpdate(t,id,d){return sbFetch(t+'?id=eq.'+id,{method:'PATCH',body:JSON.stringify(d)});}
async function sbDelete(t,id){return sbFetch(t+'?id=eq.'+id,{method:'DELETE'});}

// ══ STATE ════════════════════════════════════════════════════════════
var adminPass='pharma@1234';
var sess={role:null,bid:null,name:null,bname:null};
var editId=null,delId=null,delType=null,_restockId=null;
var sCurr='LRD',eCurr='LRD',_posCurr='LRD';
var charts={},curPage='',vBid=null;
var lRole='manager';
var _branches=[],_sales=[],_expenses=[],_products=[],_invoices=[],_cart=[],_credits=[];
var _crPayId=null;

// ══ HELPERS ══════════════════════════════════════════════════════════
function td(){return new Date().toISOString().split('T')[0];}
function da(n){var d=new Date();d.setDate(d.getDate()-n);return d.toISOString().split('T')[0];}
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2);}
function fL(n){return 'L$'+Number(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});}
function fU(n){return '$'+Number(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});}
function fA(n,c){return c==='USD'?fU(n):fL(n);}
function sy(c){return c==='USD'?'$':'L$';}
function esc(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function g(id){return document.getElementById(id);}
function gv(id){var e=g(id);return e?e.value:'';}
function sv2(id,val){var e=g(id);if(e)e.value=val;}

function showLoader(msg){
  var ol=document.createElement('div');ol.className='loading-overlay';ol.id='loader';
  ol.innerHTML='<div class="sp2"></div><p>'+(msg||'Loading...')+'</p>';
  document.body.appendChild(ol);
}
function hideLoader(){var ol=g('loader');if(ol)ol.remove();}

function setSyncBadge(ok){
  var b=g('syncBadge');if(!b)return;
  if(ok){b.className='sync-badge';b.innerHTML='<span class="sync-dot"></span> Live';}
  else{b.className='sync-badge off';b.innerHTML='&#x25CF; Offline';}
}

// ══ DATA ═════════════════════════════════════════════════════════════
async function loadAdminPass(){
  try{var r=await sbGet('settings','key=eq.admin_password');if(r&&r.length)adminPass=r[0].value;}catch(e){}
}
async function saveAdminPass(np){
  try{
    var r=await sbGet('settings','key=eq.admin_password');
    if(r&&r.length)await sbFetch('settings?key=eq.admin_password',{method:'PATCH',body:JSON.stringify({value:np})});
    else await sbInsert('settings',{key:'admin_password',value:np});
    adminPass=np;return true;
  }catch(e){return false;}
}
async function loadAll(){
  try{
    await loadAdminPass();
    var r=await Promise.all([
      sbGet('branches','order=name.asc'),
      sbGet('sales','order=date.desc,at.desc'),
      sbGet('expenses','order=date.desc,at.desc'),
      sbGet('products','order=name.asc').catch(function(){return[];}),
      sbGet('invoices','order=at.desc').catch(function(){return[];}),
      sbGet('credits','order=at.desc').catch(function(){return[];})
    ]);
    _branches=r[0];_sales=r[1];_expenses=r[2];_products=r[3]||[];_invoices=r[4]||[];_credits=r[5]||[];
    setSyncBadge(true);return true;
  }catch(e){console.error(e);setSyncBadge(false);toast('Connection error: '+e.message,'er');return false;}
}
async function loadBranches(){
  // Try 1: normal fetch with ordering
  try{
    var data=await sbGet('branches','order=name.asc');
    if(Array.isArray(data)&&data.length>=0){_branches=data;return _branches;}
  }catch(e){
    console.warn('loadBranches attempt 1 failed:',e.message);
  }
  // Try 2: fetch without params
  try{
    var data2=await sbGet('branches');
    if(Array.isArray(data2)){_branches=data2;return _branches;}
  }catch(e2){
    console.error('loadBranches attempt 2 failed:',e2.message);
  }
  return[];
}

// ══ LOGIN ═════════════════════════════════════════════════════════════
async function fillBranchSel(){
  var sel=g('bSel');
  if(!sel)return;
  sel.innerHTML='<option value="">⏳ Loading branches…</option>';
  var retryDiv=document.getElementById('brRetry');
  if(retryDiv)retryDiv.remove();
  try{
    var br=await loadBranches();
    if(!br||!br.length){
      sel.innerHTML='<option value="">⚠ No branches found</option>';
      var rd=document.createElement('div');
      rd.id='brRetry';rd.style.cssText='margin-top:8px;font-size:12px;color:#dc2626;';
      rd.innerHTML='No branches loaded. Check Supabase RLS policies. <span onclick="fillBranchSel()" style="cursor:pointer;text-decoration:underline;font-weight:600">Retry</span>';
      sel.parentNode.appendChild(rd);
      return;
    }
    sel.innerHTML='<option value="">Select your branch...</option>'+
      br.map(function(b){return'<option value="'+b.id+'">'+esc(b.name)+(b.loc?' — '+esc(b.loc):'')+'</option>';}).join('');
  }catch(e){
    console.error('fillBranchSel:',e);
    sel.innerHTML='<option value="">⚠ Failed to load</option>';
    var rd=document.createElement('div');
    rd.id='brRetry';rd.style.cssText='margin-top:8px;font-size:12px;color:#dc2626;';
    rd.innerHTML='Error: '+e.message+' <span onclick="fillBranchSel()" style="cursor:pointer;text-decoration:underline;font-weight:600">Retry</span>';
    sel.parentNode.appendChild(rd);
  }
}
async function doLogin(){
  g('lerr').style.display='none';
  var btn=g('lBtn');btn.disabled=true;btn.innerHTML='<span class="spinner"></span> Signing in...';
  if(lRole==='admin'){
    if(gv('aU')==='admin'&&gv('aP')===adminPass){sess={role:'admin',bid:null,name:'Administrator',bname:'All Branches'};await startApp();}
    else showErr('Incorrect username or password.');
  }else{
    var bid=gv('bSel'),name=gv('mN').trim(),pin=gv('mP');
    if(!bid){showErr('Please select your branch.');btn.disabled=false;btn.innerHTML='Sign In';return;}
    if(!name){showErr('Please enter your name.');btn.disabled=false;btn.innerHTML='Sign In';return;}
    var branch=_branches.find(function(b){return b.id===bid;});
    if(!branch){showErr('Branch not found.');btn.disabled=false;btn.innerHTML='Sign In';return;}
    if(pin!==branch.pin){showErr('Incorrect PIN.');btn.disabled=false;btn.innerHTML='Sign In';return;}
    sess={role:'manager',bid:bid,name:name,bname:branch.name};await startApp();
  }
  btn.disabled=false;btn.innerHTML='<svg style="width:16px;height:16px;fill:white" viewBox="0 0 24 24"><path d="M11 7L9.6 8.4l2.6 2.6H2v2h10.2l-2.6 2.6L11 17l5-5-5-5zm9 12h-8v2h8c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2h-8v2h8v14z"/></svg> Sign In';
}
function showErr(m){var e=g('lerr');e.textContent=m;e.style.display='block';}
function logout(){
  sess={role:null,bid:null,name:null,bname:null};killC();
  g('loginScreen').style.display='flex';g('app').style.display='none';
}
async function startApp(){
  showLoader('Loading your dashboard...');
  var ok=await loadAll();hideLoader();if(!ok)return;
  g('loginScreen').style.display='none';g('app').style.display='flex';
  g('sRole').textContent=sess.role==='admin'?'Administrator':'Branch Manager';
  g('sName').textContent=sess.name;g('sBranch').textContent=sess.bname||'';
  g('sDate').textContent=new Date().toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
  buildNav();
  if(sess.role==='admin')go('ov');else go('myD');
}

// ══ NAV ══════════════════════════════════════════════════════════════
function buildNav(){
  var nav=g('sNav'),tr=g('tR'),h='';
  if(sess.role==='admin'){
    h=ni('ov','⬡','Dashboard','Overview')+ni('br','🏪','Branches')+
      '<div class="ns">Records</div>'+ni('aS','💊','All Sales')+ni('aE','📋','All Expenses')+
      '<div class="ns">Inventory</div>'+ni('inv','📦','Products')+ni('aInv','🧾','Invoices')+ni('aCr','📒','All Credits')+
      '<div class="ns">Analytics</div>'+ni('rp','📊','Reports')+
      '<div class="ns">Settings</div>'+ni('mb','⚙','Manage Branches')+ni('pw','🔒','Change Password');
    tr.innerHTML='<button class="btn bgh bsm" onclick="refreshData()">↻ Refresh</button>';
  }else{
    h='<div class="ns">My Branch</div>'+ni('myD','⬡','Dashboard')+
      '<div class="ns">Daily Reports</div>'+ni('myS','💊','Sales Report')+ni('myE','📋','Expenses Report')+
      '<div class="ns">POS & Invoices</div>'+ni('pos','🛒','Sell Products')+ni('myInv','🧾','My Invoices')+
      '<div class="ns">Credit Sales</div>'+ni('myCr','📒','Credits');
    tr.innerHTML='<button class="btn bg bsm" onclick="openSM()">+ Daily Sale</button><button class="btn bt bsm" onclick="openPOS()">🛒 Sell</button><button class="btn bgh bsm" onclick="openEM()">+ Expense</button>';
  }
  nav.innerHTML=h;
}
function ni(page,icon,label,section){
  return (section?'<div class="ns">'+section+'</div>':'')+
    '<div class="ni" onclick="go(\''+page+'\')" data-p="'+page+'"><span class="ni-dot"></span><span>'+icon+' '+label+'</span></div>';
}
async function refreshData(){showLoader('Refreshing...');await loadAll();hideLoader();killC();rPage(curPage);toast('Data refreshed.','ok');}
function go(page){
  curPage=page;
  document.querySelectorAll('.ni').forEach(function(el){el.className='ni'+(el.getAttribute('data-p')===page?' on':'');});
  killC();rPage(page);
}
function setT(t){g('pTitle').textContent=t;}
function MC(){return g('MC');}
function rPage(p){
  if(p==='ov')rOv();else if(p==='br')rBr();else if(p==='bD')rBD(vBid);
  else if(p==='aS')rAS();else if(p==='aE')rAE();else if(p==='rp')rRp();
  else if(p==='mb')rMB();else if(p==='pw')rPW();
  else if(p==='inv')rInv();else if(p==='aInv')rAInv();else if(p==='aCr')rACr();
  else if(p==='myD')rMyD();else if(p==='myS')rMyS();else if(p==='myE')rMyE();
  else if(p==='pos')rPOS();else if(p==='myInv')rMyInv();else if(p==='myCr')rMyCr();
}

// ══ STAT CARD HELPER ═════════════════════════════════════════════════
function sc(cls,label,value,sub){
  return'<div class="sc '+cls+'"><div class="sl2">'+label+'</div><div class="sv '+cls.replace(/s([a-z]+)::.*/,'')+' '+(cls.includes('stl')?'tl':cls.includes('sbl')?'bl':cls.includes('sgn')?'gn':cls.includes('srd')?'rd':cls.includes('sam')?'am':cls.includes('sgo')?'go':'pu')+'">'+value+'</div>'+(sub?'<div class="ss2">'+sub+'</div>':'')+'</div>';
}
function sc2(accentClass, colorClass, label, value, sub) {
  return '<div class="sc '+accentClass+'"><div class="sl2">'+label+'</div><div class="sv '+colorClass+'">'+value+'</div>'+(sub?'<div class="ss2">'+sub+'</div>':'')+'</div>';
}

// ══ ADMIN OVERVIEW ════════════════════════════════════════════════════
function rOv(){
  setT('Overview Dashboard');
  var br=_branches,sl=_sales,ex=_expenses,t=td();
  var tsL=0,tsU=0,teL=0,teU=0,rep=[];
  // Daily sales = manual sales reports + POS invoices (non-voided)
  sl.forEach(function(s){if(s.date===t){if(s.currency==='LRD')tsL+=+s.amount;else tsU+=+s.amount;if(rep.indexOf(s.bid)<0)rep.push(s.bid);}});
  _invoices.forEach(function(iv){if(iv.date===t&&!iv.voided){if(iv.currency==='LRD')tsL+=+iv.total;else tsU+=+iv.total;if(rep.indexOf(iv.bid)<0)rep.push(iv.bid);}});
  ex.forEach(function(e){if(e.date===t){if(e.currency==='LRD')teL+=+e.amount;else teU+=+e.amount;}});
  var pL=tsL-teL,pU=tsU-teU;
  var dateStr=new Date(t+'T00:00:00').toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric'});
  var h='<div style="background:var(--g50);border:1px solid var(--border);border-radius:14px;padding:14px 20px;margin-bottom:24px;display:flex;align-items:center;justify-content:space-between;">' +
    '<div><div style="font-size:13px;color:#4a6355;font-family:\'JetBrains Mono\',monospace">'+dateStr+'</div><div style="font-size:12px;color:var(--g500);margin-top:3px;font-weight:500">'+rep.length+' of '+br.length+' branches reported today</div></div>' +
    '<div style="display:flex;gap:8px"><span class="bdg bgn">'+rep.length+' Active</span><span class="bdg" style="background:var(--redd);color:var(--red)">'+(br.length-rep.length)+' Pending</span></div></div>';
  h+='<div class="crh"><span>🇱🇷</span><span class="crl">LRD Performance Today</span><div class="cdiv"></div></div>';
  h+='<div class="sg4 mb4">'+
    sc2('stl','tl','Total Sales LRD',fL(tsL),sl.filter(function(s){return s.date===t&&s.currency==='LRD';}).length+' transactions')+
    sc2('srd','rd','Total Expenses LRD',fL(teL),'today')+
    sc2(pL>=0?'sgn':'srd',pL>=0?'gn':'rd','Net Balance LRD',fL(Math.abs(pL)),pL>=0?'Profit':'Loss')+
    sc2('stl','tl','Branches Reporting',rep.length+' / '+br.length,'today')+'</div>';
  h+='<div class="crh"><span>🇺🇸</span><span class="crl">USD Performance Today</span><div class="cdiv"></div></div>';
  h+='<div class="sg4 mb6">'+
    sc2('sbl','bl','Total Sales USD',fU(tsU),sl.filter(function(s){return s.date===t&&s.currency==='USD';}).length+' transactions')+
    sc2('sam','am','Total Expenses USD',fU(teU),'today')+
    sc2(pU>=0?'sgn':'srd',pU>=0?'gn':'rd','Net Balance USD',fU(Math.abs(pU)),pU>=0?'Profit':'Loss')+
    sc2('spu','pu','All Branches',br.length,'registered')+'</div>';
  h+='<div class="crh mb4"><span class="crl">Branch Performance Today</span><div class="cdiv"></div></div>';
  h+='<div class="bgrd">'+mkBCards(br,sl,ex,t)+'</div>';
  h+='<div class="cgrid">'+
    '<div class="panel"><div class="ph"><div class="ph-title">7-Day LRD Sales Trend</div></div><div class="pb"><div class="cbox"><canvas id="c1"></canvas></div></div></div>'+
    '<div class="panel"><div class="ph"><div class="ph-title">Branch Sales Today</div></div><div class="pb"><div class="cbox"><canvas id="c2"></canvas></div></div></div></div>';
  MC().innerHTML=h;
  setTimeout(function(){bldC1(br,sl);bldC2(br,sl,t);},150);
}

function mkBCards(br,sl,ex,t){
  return br.map(function(b){
    var bsL=0,bsU=0,beL=0,beU=0;
    sl.forEach(function(s){if(s.bid===b.id&&s.date===t){if(s.currency==='LRD')bsL+=+s.amount;else bsU+=+s.amount;}});
    _invoices.forEach(function(iv){if(iv.bid===b.id&&iv.date===t&&!iv.voided){if(iv.currency==='LRD')bsL+=+iv.total;else bsU+=+iv.total;}});
    ex.forEach(function(e){if(e.bid===b.id&&e.date===t){if(e.currency==='LRD')beL+=+e.amount;else beU+=+e.amount;}});
    var hd=sl.some(function(s){return s.bid===b.id&&s.date===t;})||_invoices.some(function(iv){return iv.bid===b.id&&iv.date===t&&!iv.voided;});
    return'<div class="bcard" onclick="vBranch(\''+b.id+'\')">'+
      '<div class="bch"><div><div class="bn">'+esc(b.name)+'</div><div class="bm">📍 '+esc(b.loc)+' · '+esc(b.mgr)+'</div></div>'+
      '<div class="bdot" style="background:'+(hd?'#10b981':'var(--border2)')+';'+(hd?'box-shadow:0 0 8px rgba(16,185,129,0.4)':'')+'"></div></div>'+
      '<div class="bst">'+
      '<div><div class="bsl">Sales LRD</div><div class="bsv" style="color:var(--g500)">'+fL(bsL)+'</div></div>'+
      '<div><div class="bsl">Sales USD</div><div class="bsv" style="color:var(--blue)">'+fU(bsU)+'</div></div>'+
      '<div><div class="bsl">Exp LRD</div><div class="bsv" style="color:var(--red)">'+fL(beL)+'</div></div>'+
      '<div><div class="bsl">Exp USD</div><div class="bsv" style="color:var(--amber)">'+fU(beU)+'</div></div></div>'+
      '<div class="bft"><span>'+(hd?'✓ Reported today':'○ No report yet')+'</span><span class="bdg bgold">View →</span></div></div>';
  }).join('');
}


// ══ MINI CHART LIBRARY (no external deps) ════════════════════════════
var Chart=(function(){
  function MiniChart(el,cfg){
    this.el=el;this.cfg=cfg;this._draw();
  }
  MiniChart.prototype.destroy=function(){
    var ctx=this.el.getContext('2d');
    ctx.clearRect(0,0,this.el.width,this.el.height);
  };
  MiniChart.prototype._draw=function(){
    var el=this.el,cfg=this.cfg;
    var W=el.offsetWidth||el.width||400,H=el.offsetHeight||el.height||200;
    el.width=W;el.height=H;
    var ctx=el.getContext('2d');
    ctx.clearRect(0,0,W,H);
    var pad={t:20,r:20,b:36,l:52};
    var cW=W-pad.l-pad.r,cH=H-pad.t-pad.b;
    var labels=cfg.data.labels||[];
    var datasets=cfg.data.datasets||[];
    // gather all values
    var allVals=[];
    datasets.forEach(function(ds){(ds.data||[]).forEach(function(v){allVals.push(v);});});
    var minV=0,maxV=Math.max.apply(null,allVals.concat([1]));
    maxV=maxV*1.1;
    var n=labels.length;
    // grid lines
    ctx.strokeStyle='#e6f2eb';ctx.lineWidth=1;
    for(var gi=0;gi<=4;gi++){
      var gy=pad.t+cH-(gi/4)*cH;
      ctx.beginPath();ctx.moveTo(pad.l,gy);ctx.lineTo(pad.l+cW,gy);ctx.stroke();
      ctx.fillStyle='#8ab89a';ctx.font='9px Courier New,monospace';ctx.textAlign='right';
      ctx.fillText(Math.round(minV+(gi/4)*(maxV-minV)),pad.l-4,gy+3);
    }
    // x labels
    ctx.fillStyle='#8ab89a';ctx.font='9px Courier New,monospace';ctx.textAlign='center';
    labels.forEach(function(lb,i){
      var x=pad.l+(n<=1?cW/2:i/(n-1)*cW);
      ctx.fillText(lb,x,H-pad.b+14);
    });
    // datasets
    datasets.forEach(function(ds){
      var data=ds.data||[];
      var color=ds.borderColor||ds.backgroundColor||'#3aad68';
      var bgColor=ds.backgroundColor||(color+'33');
      var isBars=cfg.type==='bar';
      if(isBars){
        var barW=Math.max(4,cW/data.length*0.6);
        data.forEach(function(v,i){
          var x=pad.l+(i+0.5)/data.length*cW-barW/2;
          var bH=(v-minV)/(maxV-minV)*cH;
          ctx.fillStyle=bgColor;
          ctx.strokeStyle=color;ctx.lineWidth=1.5;
          var by=pad.t+cH-bH;
          ctx.beginPath();ctx.rect(x,by,barW,bH);ctx.fill();ctx.stroke();
        });
      } else {
        // line with fill
        if(n<2)return;
        ctx.beginPath();
        data.forEach(function(v,i){
          var x=pad.l+i/(n-1)*cW;
          var y=pad.t+cH-(v-minV)/(maxV-minV)*cH;
          i===0?ctx.moveTo(x,y):ctx.lineTo(x,y);
        });
        // fill area
        var lastX=pad.l+(n-1)/(n-1)*cW;
        ctx.lineTo(lastX,pad.t+cH);ctx.lineTo(pad.l,pad.t+cH);ctx.closePath();
        ctx.fillStyle=bgColor;ctx.fill();
        // line stroke
        ctx.beginPath();
        data.forEach(function(v,i){
          var x=pad.l+i/(n-1)*cW;
          var y=pad.t+cH-(v-minV)/(maxV-minV)*cH;
          i===0?ctx.moveTo(x,y):ctx.lineTo(x,y);
        });
        ctx.strokeStyle=color;ctx.lineWidth=2;ctx.lineJoin='round';ctx.stroke();
        // dots
        var pr=ds.pointRadius!=null?ds.pointRadius:3;
        if(pr>0){
          data.forEach(function(v,i){
            var x=pad.l+i/(n-1)*cW;
            var y=pad.t+cH-(v-minV)/(maxV-minV)*cH;
            ctx.beginPath();ctx.arc(x,y,pr,0,Math.PI*2);
            ctx.fillStyle=color;ctx.fill();
          });
        }
      }
    });
    // legend
    var lx=pad.l;var ly=8;
    datasets.forEach(function(ds){
      var color=ds.borderColor||ds.backgroundColor||'#3aad68';
      ctx.fillStyle=color;ctx.fillRect(lx,ly-6,12,8);
      ctx.fillStyle='#5a8a6a';ctx.font='9px system-ui,sans-serif';ctx.textAlign='left';
      ctx.fillText(ds.label||'',lx+15,ly+1);
      lx+=ctx.measureText(ds.label||'').width+32;
    });
  };
  // static constructor matching Chart.js API: new Chart(el, cfg)
  function ChartCtor(el,cfg){return new MiniChart(el,cfg);}
  ChartCtor.prototype=MiniChart.prototype;
  // also support: new Chart(ctx, cfg) where ctx = canvas.getContext('2d')
  function SmartChart(elOrCtx,cfg){
    var el=elOrCtx&&elOrCtx.canvas?elOrCtx.canvas:elOrCtx;
    return new MiniChart(el,cfg);
  }
  SmartChart.prototype=MiniChart.prototype;
  return SmartChart;
})();

var chartOpts={responsive:true,maintainAspectRatio:false,plugins:{legend:{labels:{font:{family:'-apple-system',size:11},color:'#5a8a6a',boxWidth:12}}},scales:{x:{grid:{color:'#e6f2eb'},ticks:{font:{family:'Courier New',size:10},color:'#8ab89a'}},y:{grid:{color:'#e6f2eb'},ticks:{font:{family:'Courier New',size:10},color:'#8ab89a'},beginAtZero:true}}};

function bldC1(br,sl){
  var el=g('c1');if(!el)return;
  if(charts.c1){charts.c1.destroy();delete charts.c1;}
  var days=[],cols=['#3aad68','#2563eb','#10b981','#d97706'],ds=[];
  for(var i=6;i>=0;i--){var d=new Date();d.setDate(d.getDate()-i);days.push(d.toLocaleDateString('en-US',{weekday:'short'}));}
  br.slice(0,4).forEach(function(b,bi){
    var data=[];
    for(var i=6;i>=0;i--){var dt=da(i),t2=0;sl.forEach(function(s){if(s.bid===b.id&&s.date===dt&&s.currency==='LRD')t2+=+s.amount;});data.push(parseFloat(t2.toFixed(2)));}
    ds.push({label:b.name.split(' ')[0],data:data,borderColor:cols[bi],backgroundColor:cols[bi]+'22',tension:0.4,fill:true,pointRadius:3,pointHoverRadius:5});
  });
  try{charts.c1=new Chart(el,{type:'line',data:{labels:days,datasets:ds},options:chartOpts});}catch(e){console.error(e);}
}
function bldC2(br,sl,t){
  var el=g('c2');if(!el)return;
  if(charts.c2){charts.c2.destroy();delete charts.c2;}
  var data=br.map(function(b){var s=0;sl.forEach(function(x){if(x.bid===b.id&&x.date===t&&x.currency==='LRD')s+=+x.amount;});return s;});
  try{charts.c2=new Chart(el,{type:'bar',data:{labels:br.map(function(b){return b.name.split(' ')[0];}),datasets:[{label:'LRD Sales',data:data,backgroundColor:'rgba(58,173,104,0.7)',borderColor:'#3aad68',borderWidth:2,borderRadius:6}]},options:chartOpts});}catch(e){}
}

// ══ BRANCHES ═════════════════════════════════════════════════════════
function rBr(){
  setT('All Branches');
  MC().innerHTML='<div class="bgrd">'+mkBCards(_branches,_sales,_expenses,td())+'</div>';
}
function vBranch(bid){vBid=bid;go('bD');}
function rBD(bid){
  var b=_branches.find(function(x){return x.id===bid;});if(!b)return;
  setT(b.name);
  var sl=_sales.filter(function(s){return s.bid===bid;});
  var ex=_expenses.filter(function(e){return e.bid===bid;});
  var iv=_invoices.filter(function(i){return i.bid===bid&&!i.voided;});
  var ssL=0,ssU=0,seL=0,seU=0;
  sl.forEach(function(s){if(s.currency==='LRD')ssL+=+s.amount;else ssU+=+s.amount;});
  iv.forEach(function(i){if(i.currency==='LRD')ssL+=+i.total;else ssU+=+i.total;});
  ex.forEach(function(e){if(e.currency==='LRD')seL+=+e.amount;else seU+=+e.amount;});
  var h='<div onclick="go(\'br\')" class="back">← All Branches</div>'+
    '<div style="background:var(--g50);border:1px solid var(--border);border-radius:14px;padding:16px 20px;margin-bottom:22px;display:flex;align-items:center;gap:14px">'+
    '<div style="width:48px;height:48px;background:var(--g500);border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:22px">🏪</div>'+
    '<div><div style="font-size:18px;font-weight:600;color:var(--ink)">'+esc(b.name)+'</div><div style="font-size:12px;color:#4a6355;margin-top:3px">📍 '+esc(b.loc)+' · Manager: '+esc(b.mgr)+'</div></div></div>'+
    '<div class="sg4 mb4">'+
    sc2('stl','tl','Total Sales LRD',fL(ssL),sl.filter(function(s){return s.currency==='LRD';}).length+' tx')+
    sc2('sbl','bl','Total Sales USD',fU(ssU),sl.filter(function(s){return s.currency==='USD';}).length+' tx')+
    sc2('srd','rd','Total Expenses LRD',fL(seL),'')+
    sc2((ssL-seL)>=0?'sgn':'srd',(ssL-seL)>=0?'gn':'rd','Net LRD',fL(Math.abs(ssL-seL)),(ssL-seL)>=0?'Profit':'Loss')+'</div>'+
    '<div class="panel"><div class="ph"><div class="ph-title">Recent Transactions</div></div><div class="tw"><table><thead><tr><th>Date</th><th>Type</th><th>Currency</th><th>Amount</th></tr></thead><tbody>'+
    (function(){
      var rows=[];
      sl.forEach(function(s){rows.push({date:s.date,type:'Daily Sale',c:s.currency,a:s.amount,at:s.at,pos:true});});
      iv.forEach(function(i){rows.push({date:i.date,type:'POS: '+(i.inv_no||i.id.slice(-6)),c:i.currency,a:i.total,at:i.at,pos:true});});
      ex.forEach(function(e){rows.push({date:e.date,type:e.cat,c:e.currency,a:e.amount,at:e.at,pos:false});});
      rows.sort(function(a,b){return new Date(b.at)-new Date(a.at);});
      return rows.slice(0,20).map(function(r){
        return'<tr><td class="mono sm">'+r.date+'</td><td><span class="bdg '+(r.pos?'blrd':'bamb')+'">'+r.type+'</span></td>'+
          '<td><span class="bdg '+(r.c==='USD'?'busd':'blrd')+'">'+r.c+'</span></td>'+
          '<td class="am '+(r.pos?'ap':'an')+'">'+(r.pos?'+':'-')+fA(r.a,r.c)+'</td></tr>';
      }).join('')||'<tr><td colspan="4"><div class="nr">No transactions</div></td></tr>';
    }())+'</tbody></table></div></div>';
  h+='<div class="crh mb4"><span class="crl">Total Inventory Value by Branch</span><div class="cdiv"></div></div>';
  var pvRows=_branches.map(function(b){
    var vL=0,vU=0,cnt=0;
    _products.forEach(function(p){if(p.bid===b.id){var q=+p.qty||0;vL+=q*(+p.price_lrd||0);vU+=q*(+p.price_usd||0);cnt++;}});
    return '<tr style="border-bottom:0.5px solid var(--border)">'+
      '<td style="padding:8px 10px;font-size:13px;font-weight:500">'+esc(b.name)+'</td>'+
      '<td style="padding:8px 10px;font-size:13px;text-align:right;font-family:\'JetBrains Mono\',monospace;color:var(--g500)">'+fL(vL)+'</td>'+
      '<td style="padding:8px 10px;font-size:13px;text-align:right;font-family:\'JetBrains Mono\',monospace;color:var(--blue)">'+fU(vU)+'</td>'+
      '<td style="padding:8px 10px;font-size:12px;color:var(--g400);text-align:right">'+cnt+' SKUs</td></tr>';
  }).join('');
  var totVL=0,totVU=0;
  _products.forEach(function(p){var q=+p.qty||0;totVL+=q*(+p.price_lrd||0);totVU+=q*(+p.price_usd||0);});
  h+='<div class="panel" style="margin-bottom:24px"><table style="width:100%;border-collapse:collapse">'+
    '<thead><tr style="background:var(--g50);border-bottom:1px solid var(--border)">'+
    '<th style="padding:10px;font-size:12px;text-align:left;color:var(--g500)">Branch</th>'+
    '<th style="padding:10px;font-size:12px;text-align:right;color:var(--g500)">Value LRD</th>'+
    '<th style="padding:10px;font-size:12px;text-align:right;color:var(--g500)">Value USD</th>'+
    '<th style="padding:10px;font-size:12px;text-align:right;color:var(--g500)">Products</th>'+
    '</tr></thead><tbody>'+pvRows+'</tbody>'+
    '<tfoot><tr style="background:var(--g50);border-top:2px solid var(--border)">'+
    '<td style="padding:10px;font-size:13px;font-weight:700">All Branches</td>'+
    '<td style="padding:10px;font-size:13px;font-weight:700;text-align:right;font-family:\'JetBrains Mono\',monospace;color:var(--g500)">'+fL(totVL)+'</td>'+
    '<td style="padding:10px;font-size:13px;font-weight:700;text-align:right;font-family:\'JetBrains Mono\',monospace;color:var(--blue)">'+fU(totVU)+'</td>'+
    '<td style="padding:10px;font-size:13px;font-weight:700;text-align:right">'+_products.length+' total</td>'+
    '</tr></tfoot></table></div>';
  MC().innerHTML=h;
}

// ══ ALL SALES / EXPENSES ═════════════════════════════════════════════
function rAS(){
  setT('All Sales');var t=td();
  var opts=_branches.map(function(b){return'<option value="'+b.id+'">'+esc(b.name)+'</option>';}).join('');
  MC().innerHTML='<div class="fbar"><label>From:</label><input type="date" class="fbi" id="asF" value="'+t+'"><label>To:</label><input type="date" class="fbi" id="asT" value="'+t+'"><label>Branch:</label><select class="fbi" id="asB"><option value="">All</option>'+opts+'</select><label>Currency:</label><select class="fbi" id="asC"><option value="">All</option><option value="LRD">LRD</option><option value="USD">USD</option></select><button class="btn bgh bsm" onclick="doAS()">Filter</button><button class="btn bgh bsm" onclick="sv2(\'asF\',td());sv2(\'asT\',td());sv2(\'asB\',\'\');sv2(\'asC\',\'\');doAS()">Clear</button><button class="btn bgh bsm mla" onclick="expAd(\'sl\')">↓ Export</button></div>'+
    '<div class="panel"><div class="ph"><div class="ph-title">Sales Records</div><div id="asSm"></div></div><div class="tw"><table><thead><tr><th>Date</th><th>Branch</th><th>Currency</th><th>Amount</th><th>Time</th></tr></thead><tbody id="aSB"></tbody></table></div></div>';
  doAS();
}
function doAS(){
  var from=gv('asF'),to=gv('asT'),bid=gv('asB'),curr=gv('asC');
  var bm={};_branches.forEach(function(b){bm[b.id]=b.name;});
  var f=_sales.filter(function(s){return(!from||s.date>=from)&&(!to||s.date<=to)&&(!bid||s.bid===bid)&&(!curr||s.currency===curr);});
  var sL=0,sU=0;f.forEach(function(s){if(s.currency==='LRD')sL+=+s.amount;else sU+=+s.amount;});
  var sm=g('asSm');if(sm)sm.innerHTML='<span class="bdg blrd" style="margin-right:6px">'+fL(sL)+'</span><span class="bdg busd">'+fU(sU)+'</span>';
  var tb=g('aSB');if(tb)tb.innerHTML=f.map(function(s){return'<tr><td class="mono sm">'+s.date+'</td><td style="font-weight:500;color:var(--ink)">'+esc(bm[s.bid]||'—')+'</td><td><span class="bdg '+(s.currency==='USD'?'busd':'blrd')+'">'+s.currency+'</span></td><td class="am ap">'+fA(s.amount,s.currency)+'</td><td class="muted sm">'+new Date(s.at).toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'})+'</td></tr>';}).join('')||'<tr><td colspan="5"><div class="nr">No records</div></td></tr>';
}

function rAE(){
  setT('All Expenses');var t=td();
  var opts=_branches.map(function(b){return'<option value="'+b.id+'">'+esc(b.name)+'</option>';}).join('');
  MC().innerHTML='<div class="fbar"><label>From:</label><input type="date" class="fbi" id="aeF" value="'+t+'"><label>To:</label><input type="date" class="fbi" id="aeT" value="'+t+'"><label>Branch:</label><select class="fbi" id="aeB"><option value="">All</option>'+opts+'</select><label>Cat:</label><select class="fbi" id="aeC"><option value="">All</option><option>Food</option><option>Water</option><option>Plastic Bags</option><option>Electricity</option><option>Gas</option><option>Transport Fares</option><option>Rent</option><option>Salaries</option><option>Supplies</option><option>Other</option></select><label>Currency:</label><select class="fbi" id="aeCu"><option value="">All</option><option value="LRD">LRD</option><option value="USD">USD</option></select><button class="btn bgh bsm" onclick="doAE()">Filter</button><button class="btn bgh bsm" onclick="sv2(\'aeF\',td());sv2(\'aeT\',td());sv2(\'aeB\',\'\');sv2(\'aeC\',\'\');sv2(\'aeCu\',\'\');doAE()">Clear</button><button class="btn bgh bsm mla" onclick="expAd(\'ex\')">↓ Export</button></div>'+
    '<div class="panel"><div class="ph"><div class="ph-title">Expense Records</div><div id="aeSm"></div></div><div class="tw"><table><thead><tr><th>Date</th><th>Branch</th><th>Category</th><th>Currency</th><th>Amount</th></tr></thead><tbody id="aEB"></tbody></table></div></div>';
  doAE();
}
function doAE(){
  var from=gv('aeF'),to=gv('aeT'),bid=gv('aeB'),cat=gv('aeC'),curr=gv('aeCu');
  var bm={};_branches.forEach(function(b){bm[b.id]=b.name;});
  var f=_expenses.filter(function(e){return(!from||e.date>=from)&&(!to||e.date<=to)&&(!bid||e.bid===bid)&&(!cat||e.cat===cat)&&(!curr||e.currency===curr);});
  var sL=0,sU=0;f.forEach(function(e){if(e.currency==='LRD')sL+=+e.amount;else sU+=+e.amount;});
  var sm=g('aeSm');if(sm)sm.innerHTML='<span class="bdg brd" style="margin-right:6px">-'+fL(sL)+'</span><span class="bdg busd">-'+fU(sU)+'</span>';
  var tb=g('aEB');if(tb)tb.innerHTML=f.map(function(e){return'<tr><td class="mono sm">'+e.date+'</td><td style="font-weight:500;color:var(--ink)">'+esc(bm[e.bid]||'—')+'</td><td><span class="bdg bamb">'+esc(e.cat)+'</span></td><td><span class="bdg '+(e.currency==='USD'?'busd':'blrd')+'">'+e.currency+'</span></td><td class="am an">-'+fA(e.amount,e.currency)+'</td></tr>';}).join('')||'<tr><td colspan="5"><div class="nr">No records</div></td></tr>';
}

// ══ REPORTS ══════════════════════════════════════════════════════════
function rRp(){
  setT('Reports');var t=td(),wa=da(6);
  var opts=_branches.map(function(b){return'<option value="'+b.id+'">'+esc(b.name)+'</option>';}).join('');
  MC().innerHTML='<div class="fbar"><label>From:</label><input type="date" class="fbi" id="rpF" value="'+wa+'"><label>To:</label><input type="date" class="fbi" id="rpT" value="'+t+'"><label>Branch:</label><select class="fbi" id="rpB"><option value="">All</option>'+opts+'</select><button class="btn bg bsm" onclick="doRp()">Generate</button><button class="btn bgh bsm" onclick="sv2(\'rpF\',td());sv2(\'rpT\',td());doRp()">Today</button><button class="btn bgh bsm" onclick="sv2(\'rpF\',da(6));sv2(\'rpT\',td());doRp()">This Week</button><button class="btn bgh bsm mla" onclick="expAd(\'rp\')">↓ Export</button></div>'+
    '<div id="rpSm"></div>'+
    '<div class="cgrid"><div class="panel"><div class="ph"><div class="ph-title">Sales vs Expenses (LRD)</div></div><div class="pb"><div class="cbox"><canvas id="rpL"></canvas></div></div></div>'+
    '<div class="panel"><div class="ph"><div class="ph-title">Sales vs Expenses (USD)</div></div><div class="pb"><div class="cbox"><canvas id="rpU"></canvas></div></div></div></div>'+
    '<div class="panel"><div class="ph"><div class="ph-title">Branch Leaderboard — LRD Profit</div></div><div class="tw"><table><thead><tr><th>#</th><th>Branch</th><th>Sales LRD</th><th>Expenses LRD</th><th>Net Balance</th></tr></thead><tbody id="rpLB"></tbody></table></div></div>';
  doRp();
}
function doRp(){
  var from=gv('rpF'),to=gv('rpT'),bid=gv('rpB'),br=_branches;
  var fS=_sales.filter(function(s){return s.date>=from&&s.date<=to&&(!bid||s.bid===bid);});
  var fE=_expenses.filter(function(e){return e.date>=from&&e.date<=to&&(!bid||e.bid===bid);});
  var ssL=0,ssU=0,seL=0,seU=0;
  fS.forEach(function(s){if(s.currency==='LRD')ssL+=+s.amount;else ssU+=+s.amount;});
  fE.forEach(function(e){if(e.currency==='LRD')seL+=+e.amount;else seU+=+e.amount;});
  var pL=ssL-seL,pU=ssU-seU;
  var sa=g('rpSm');
  if(sa)sa.innerHTML='<div class="sg4 mb4">'+
    sc2('stl','tl','Sales LRD',fL(ssL),fS.filter(function(s){return s.currency==='LRD';}).length+' tx')+
    sc2('srd','rd','Expenses LRD',fL(seL),'')+
    sc2(pL>=0?'sgn':'srd',pL>=0?'gn':'rd','Net LRD',fL(Math.abs(pL)),pL>=0?'Profit':'Loss')+
    sc2('sbl','bl','Sales USD',fU(ssU),fS.filter(function(s){return s.currency==='USD';}).length+' tx')+'</div>';
  var days=[],lS=[],uS=[],lE=[],uE=[],d=new Date(from+'T00:00:00'),end=new Date(to+'T00:00:00');
  while(d<=end){
    var ds=d.toISOString().split('T')[0];days.push(d.toLocaleDateString('en-US',{month:'short',day:'numeric'}));
    var tls=0,tus=0,tle=0,tue=0;
    fS.forEach(function(s){if(s.date===ds){if(s.currency==='LRD')tls+=+s.amount;else tus+=+s.amount;}});
    fE.forEach(function(e){if(e.date===ds){if(e.currency==='LRD')tle+=+e.amount;else tue+=+e.amount;}});
    lS.push(tls);uS.push(tus);lE.push(tle);uE.push(tue);d.setDate(d.getDate()+1);
  }
  var co=Object.assign({},chartOpts);
  setTimeout(function(){
    if(charts.rL)charts.rL.destroy();var c1=g('rpL');if(c1)charts.rL=new Chart(c1.getContext('2d'),{type:'line',data:{labels:days,datasets:[{label:'Sales',data:lS,borderColor:'#3aad68',backgroundColor:'rgba(58,173,104,0.08)',tension:0.3,fill:true,pointRadius:2},{label:'Expenses',data:lE,borderColor:var_amber='#d97706',backgroundColor:'rgba(217,119,6,0.08)',tension:0.3,fill:true,pointRadius:2}]},options:co});
    if(charts.rU)charts.rU.destroy();var c2=g('rpU');if(c2)charts.rU=new Chart(c2.getContext('2d'),{type:'line',data:{labels:days,datasets:[{label:'Sales',data:uS,borderColor:'#2563eb',backgroundColor:'rgba(37,99,235,0.08)',tension:0.3,fill:true,pointRadius:2},{label:'Expenses',data:uE,borderColor:'#8b5cf6',backgroundColor:'rgba(139,92,246,0.08)',tension:0.3,fill:true,pointRadius:2}]},options:co});
  },150);
  var lb=g('rpLB');
  if(lb){
    var bd=br.map(function(b){var s2=0,e2=0;fS.forEach(function(s){if(s.bid===b.id&&s.currency==='LRD')s2+=+s.amount;});fE.forEach(function(e){if(e.bid===b.id&&e.currency==='LRD')e2+=+e.amount;});return{name:b.name,sl:s2,el:e2,pl:s2-e2};}).sort(function(a,b){return b.pl-a.pl;});
    lb.innerHTML=bd.map(function(b,i){return'<tr class="'+(i===0?'hilite':'')+'"><td class="mono muted">#'+(i+1)+'</td><td style="font-weight:'+(i===0?'600':'500')+';color:'+(i===0?'var(--g600)':'var(--ink)')+'">'+esc(b.name)+'</td><td class="am ap">'+fL(b.sl)+'</td><td class="am an">'+fL(b.el)+'</td><td class="am '+(b.pl>=0?'ap':'an')+'">'+fL(Math.abs(b.pl))+'</td></tr>';}).join('');
  }
}

// ══ MANAGE BRANCHES ══════════════════════════════════════════════════
function rMB(){
  setT('Manage Branches');
  MC().innerHTML='<div style="display:flex;justify-content:flex-end;margin-bottom:16px"><button class="btn bg" onclick="openBM()">+ Add Branch</button></div>'+
    '<div class="panel"><div class="ph"><div class="ph-title">Branches ('+_branches.length+')</div></div><div class="tw"><table><thead><tr><th>#</th><th>Branch</th><th>Location</th><th>Manager</th><th>PIN</th><th>Actions</th></tr></thead><tbody>'+
    _branches.map(function(b,i){return'<tr><td class="mono muted">'+(i+1)+'</td><td style="font-weight:600;color:var(--ink)">'+esc(b.name)+'</td><td class="muted sm">'+esc(b.loc)+'</td><td>'+esc(b.mgr)+'</td><td class="mono">****</td><td><div class="arow"><button class="btn bgh bic bsm" onclick="editBM(\''+b.id+'\')">✎</button><button class="btn br2 bic bsm" onclick="askD(\''+b.id+'\',\'br\')">✕</button></div></td></tr>';}).join('')+
    '</tbody></table></div></div>';
}

function rPW(){
  setT('Change Admin Password');
  MC().innerHTML='<div style="max-width:480px"><div class="panel"><div class="ph"><div class="ph-title">Change Admin Password</div></div><div class="pb">'+
    '<div style="background:var(--blued);border:1px solid rgba(37,99,235,0.2);border-radius:10px;padding:14px 18px;margin-bottom:22px;font-size:13px;color:var(--blue)">ℹ This updates the admin login password. Branch PINs are managed under Manage Branches.</div>'+
    '<div class="fgrid"><div class="fg2 full"><label class="fl2">Current Password *</label><input type="password" class="finp" id="pwC" placeholder="Enter current password"></div><div class="fg2 full"><label class="fl2">New Password *</label><input type="password" class="finp" id="pwN" placeholder="Enter new password"></div><div class="fg2 full"><label class="fl2">Confirm New Password *</label><input type="password" class="finp" id="pwX" placeholder="Repeat new password"></div></div>'+
    '<div style="margin-top:18px;display:flex;justify-content:flex-end"><button class="btn bg" onclick="doChangePW()">🔒 Update Password</button></div></div></div></div>';
}
async function doChangePW(){
  var cur=gv('pwC'),nw=gv('pwN'),cx=gv('pwX');
  if(!cur||!nw||!cx){toast('Please fill in all fields.','er');return;}
  if(cur!==adminPass){toast('Current password is incorrect.','er');return;}
  if(nw.length<6){toast('New password must be at least 6 characters.','er');return;}
  if(nw!==cx){toast('New passwords do not match.','er');return;}
  var ok=await saveAdminPass(nw);
  if(ok){toast('Password updated!','ok');sv2('pwC','');sv2('pwN','');sv2('pwX','');}
  else toast('Failed to save. Check Supabase settings table exists.','er');
}

// ══ INVENTORY — ADMIN ════════════════════════════════════════════════
function rInv(){
  setT('Product Inventory');
  var opts='<option value="">All Branches</option>'+_branches.map(function(b){return'<option value="'+b.id+'">'+esc(b.name)+'</option>';}).join('');
  MC().innerHTML='<div class="fbar"><label>Branch:</label><select class="fbi" id="invBF">'+opts+'</select><label>Category:</label><select class="fbi" id="invCF"><option value="">All</option><option>Analgesics</option><option>Antibiotics</option><option>Antacids</option><option>Antihistamines</option><option>Vitamins & Supplements</option><option>Antiseptics</option><option>Cough & Cold</option><option>Diabetes</option><option>Heart & Blood Pressure</option><option>Malaria</option><option>Skin Care</option><option>Eye & Ear</option><option>Medical Supplies</option><option>Other</option></select><button class="btn bgh bsm" onclick="doInv()">Filter</button><button class="btn bg bsm mla" onclick="openAddProd()">+ Add Product</button><button class="btn bsm" style="background:var(--blue);color:white;border:none;margin-left:6px" onclick="openImport()">📥 Import Excel</button></div>'+
    '<div class="panel"><div class="ph"><div class="ph-title">Products</div><div id="invSm"></div></div><div class="tw"><table><thead><tr><th>Product</th><th>Category</th><th>Branch</th><th>Price LRD</th><th>Price USD</th><th>Stock</th><th>Actions</th></tr></thead><tbody id="invTB"></tbody></table></div></div>';
  doInv();
}
function doInv(){
  var bid=gv('invBF'),cat=gv('invCF');
  var bm={};_branches.forEach(function(b){bm[b.id]=b.name;});
  var f=_products.filter(function(p){return(!bid||p.bid===bid)&&(!cat||p.cat===cat);});
  var sm=g('invSm');if(sm)sm.innerHTML='<span class="bdg blrd">'+f.length+' products</span>';
  var tb=g('invTB');if(!tb)return;
  if(!f.length){tb.innerHTML='<tr><td colspan="7"><div class="nr">No products. Add some!</div></td></tr>';return;}
  tb.innerHTML=f.map(function(p){
    var stock=+p.qty||0,low=+p.min_qty||5;
    var sc=stock<=0?'<span class="bdg brd">Out</span>':stock<=low?'<span class="bdg bamb">Low: '+stock+'</span>':'<span class="bdg bgn">'+stock+'</span>';
    return'<tr><td style="font-weight:600;color:var(--ink)">'+esc(p.name)+'<div style="font-size:11px;color:#4a6355">'+esc(p.unit||'')+'</div></td>'+
      '<td><span class="bdg bpur">'+esc(p.cat||'—')+'</span></td>'+
      '<td class="muted sm">'+esc(bm[p.bid]||'—')+'</td>'+
      '<td class="am ap">'+fL(p.price_lrd||0)+'</td>'+
      '<td class="am ab">'+(p.price_usd?fU(p.price_usd):'—')+'</td>'+
      '<td>'+sc+'</td>'+
      '<td><div class="arow"><button class="btn bt bsm" onclick="openRestock(\''+p.id+'\')">+Stock</button><button class="btn bgh bic bsm" onclick="editProd(\''+p.id+'\')">✎</button><button class="btn br2 bic bsm" onclick="askD(\''+p.id+'\',\'pr\')">✕</button></div></td></tr>';
  }).join('');
}

function rAInv(){
  setT('All Invoices');var t=td();
  var opts=_branches.map(function(b){return'<option value="'+b.id+'">'+esc(b.name)+'</option>';}).join('');
  var voidedCount=_invoices.filter(function(iv){return iv.voided===true||iv.voided==='true';}).length;
  MC().innerHTML=
    '<div style="display:flex;gap:8px;margin-bottom:16px">'+
    '<button id="tabAll" class="btn bg bsm" onclick="setInvTab(\'all\')">All Invoices</button>'+
    '<button id="tabActive" class="btn bgh bsm" onclick="setInvTab(\'active\')">✓ Active</button>'+
    '<button id="tabVoided" class="btn bsm" style="background:#fff3cd;color:#856404;border:1px solid #ffc107" onclick="setInvTab(\'voided\')">⊘ Voided'+(voidedCount?'<span style=\"background:#dc2626;color:#fff;border-radius:10px;padding:1px 6px;font-size:10px;margin-left:6px\">'+voidedCount+'</span>':'')+' </button>'+
    '</div>'+
    '<div class="fbar"><label>From:</label><input type="date" class="fbi" id="aiF" value=""><label>To:</label><input type="date" class="fbi" id="aiT" value=""><label>Branch:</label><select class="fbi" id="aiB"><option value="">All</option>'+opts+'</select><button class="btn bgh bsm" onclick="doAInv()">Filter</button><button class="btn bgh bsm" onclick="sv2(\'aiF\',\'\');sv2(\'aiT\',\'\');sv2(\'aiB\',\'\');doAInv()">Clear</button></div>'+
    '<div class="panel"><div class="ph"><div class="ph-title" id="aiPanelTitle">All Invoices</div><div id="aiSm"></div></div><div class="tw"><table><thead><tr><th>Invoice #</th><th>Date</th><th>Branch</th><th>Customer</th><th>Items</th><th>Currency</th><th>Total</th><th>Actions</th></tr></thead><tbody id="aiTB"></tbody></table></div></div>';
  window._invTab='all';
  setInvTab('all');
}
var _invTab='all';
function setInvTab(tab){
  _invTab=tab;
  var tabs={all:'tabAll',active:'tabActive',voided:'tabVoided'};
  Object.keys(tabs).forEach(function(k){
    var el=g(tabs[k]);if(!el)return;
    el.className=k===tab?'btn bg bsm':'btn bgh bsm';
    if(k==='voided')el.style.cssText=k===tab?'background:#ffc107;color:#1a1a1a;border:1px solid #ffc107':'background:#fff3cd;color:#856404;border:1px solid #ffc107';
  });
  var titles={all:'All Invoices',active:'Active Invoices',voided:'⊘ Voided Invoices'};
  var pt=g('aiPanelTitle');if(pt)pt.textContent=titles[tab]||'Invoices';
  doAInv();
}
function doAInv(){
  var from=gv('aiF'),to=gv('aiT'),bid=gv('aiB');
  var bm={};_branches.forEach(function(b){bm[b.id]=b.name;});
  var f=_invoices.filter(function(iv){
    var voided=iv.voided===true||iv.voided==='true'||iv.voided===1;
    if(_invTab==='active'&&voided)return false;
    if(_invTab==='voided'&&!voided)return false;
    return(!from||iv.date>=from)&&(!to||iv.date<=to)&&(!bid||iv.bid===bid);
  });
  var sm=g('aiSm');if(sm)sm.innerHTML='<span class="bdg blrd">'+f.length+' invoice'+(f.length!==1?'s':'')+'</span>';
  renderInvTable('aiTB',f,bm,true);
}
function renderInvTable(tbId,f,bm,isAdmin){
  var tb=g(tbId);if(!tb)return;
  var cols=isAdmin?9:8;
  if(!f.length){tb.innerHTML='<tr><td colspan="'+cols+'"><div class="nr">No invoices found</div></td></tr>';return;}
  tb.innerHTML=f.map(function(iv){
    var items=0;try{items=(JSON.parse(iv.items)||[]).length;}catch(e){}
    var voided=iv.voided===true||iv.voided==='true'||iv.voided===1;
    var rowCls=voided?' class="voided-row"':'';
    var statusBdg=voided?' <span class="bdg-void">VOIDED</span>':'';
    var btns;
    if(isAdmin){
      btns='<button class="btn bgh bic bsm" onclick="printInvoice(\''+iv.id+'\')">🖨</button>';
      if(!voided){
        btns+='<button class="btn" style="background:#fff3cd;color:#856404;border:1px solid #ffc107;font-size:11px;padding:4px 8px;border-radius:6px;cursor:pointer" onclick="askVoid(\''+iv.id+'\')">⊘ Void</button>';
        btns+='<button class="btn br2 bic bsm" onclick="askD(\''+iv.id+'\',\'inv\')">✕</button>';
      }else{
        btns+='<button class="btn" style="background:#d1fae5;color:#065f46;border:1px solid #6ee7b7;font-size:11px;padding:4px 8px;border-radius:6px;cursor:pointer" onclick="doUnvoid(\''+iv.id+'\')">↩ Reverse</button>';
        btns+='<button class="btn br2 bic bsm" onclick="askD(\''+iv.id+'\',\'inv\')">✕</button>';
      }
    }else{
      btns='<button class="btn bgh bic bsm" onclick="printInvoice(\''+iv.id+'\')">🖨</button>';
      if(!voided)btns+='<button class="btn br2 bic bsm" onclick="askD(\''+iv.id+'\',\'inv\')">✕</button>';
    }
    return'<tr'+rowCls+'>'+
      '<td class="mono" style="color:var(--g600);font-weight:600">'+esc(iv.inv_no||iv.id.slice(-6).toUpperCase())+statusBdg+'</td>'+
      '<td class="mono sm">'+iv.date+'</td>'+
      (isAdmin?'<td class="muted sm">'+esc(bm[iv.bid]||'—')+'</td>':'')+
      '<td>'+esc(iv.customer||'Walk-in')+'</td>'+
      '<td class="mono">'+items+'</td>'+
      '<td><span class="bdg '+(iv.currency==='USD'?'busd':'blrd')+'">'+iv.currency+'</span></td>'+
      '<td class="am '+(voided?'muted':'ap')+'">'+fA(iv.total,iv.currency)+'</td>'+
      '<td><div class="arow">'+btns+'</div></td></tr>';
  }).join('');
}

// ══ MANAGER DASHBOARD ════════════════════════════════════════════════
function calcInvValue(bid){
  // Total value of all products in this branch: qty * price
  var prods=_products.filter(function(p){return p.bid===bid;});
  var valLRD=0,valUSD=0,totalItems=0,totalQty=0;
  prods.forEach(function(p){
    var q=+p.qty||0;
    valLRD+=q*(+p.price_lrd||0);
    valUSD+=q*(+p.price_usd||0);
    totalItems++;
    totalQty+=q;
  });
  // Deduct outstanding credit balances (unpaid goods already left the shelf)
  var crLRD=0,crUSD=0;
  (_credits||[]).forEach(function(c){
    if(c.bid===bid&&c.status!=='paid'){
      var bal=(+c.total||0)-(+c.paid_amount||0);
      if(c.currency==='LRD')crLRD+=bal;
      else crUSD+=bal;
    }
  });
  return{valLRD:valLRD,valUSD:valUSD,totalItems:totalItems,totalQty:totalQty,crLRD:crLRD,crUSD:crUSD};
}

function rMyD(){
  setT('My Dashboard — '+sess.bname);
  var sl=_sales,ex=_expenses,bid=sess.bid,t=td();
  var ssL=0,ssU=0,seL=0,seU=0;
  sl.forEach(function(s){if(s.bid===bid&&s.date===t){if(s.currency==='LRD')ssL+=+s.amount;else ssU+=+s.amount;}});
  _invoices.forEach(function(iv){if(iv.bid===bid&&iv.date===t&&!iv.voided){if(iv.currency==='LRD')ssL+=+iv.total;else ssU+=+iv.total;}});
  ex.forEach(function(e){if(e.bid===bid&&e.date===t){if(e.currency==='LRD')seL+=+e.amount;else seU+=+e.amount;}});
  var pL=ssL-seL,pU=ssU-seU;
  var myProds=_products.filter(function(p){return p.bid===bid;});
  var lowStock=myProds.filter(function(p){return(+p.qty||0)<=(+p.min_qty||5)&&(+p.qty||0)>0;});
  var outStock=myProds.filter(function(p){return(+p.qty||0)<=0;});

  // ── Inventory value ─────────────────────────────────────────────
  var inv=calcInvValue(bid);

  MC().innerHTML=
    // ── Branch header ──────────────────────────────────────────────
    '<div style="background:linear-gradient(135deg,var(--g500),var(--g600));border-radius:16px;padding:20px 24px;margin-bottom:20px;color:white;display:flex;align-items:center;gap:16px">'+
    '<div style="width:52px;height:52px;background:rgba(255,255,255,0.15);border-radius:14px;display:flex;align-items:center;justify-content:center;font-size:26px">🏪</div>'+
    '<div><div style="font-size:20px;font-weight:600">'+esc(sess.bname)+'</div>'+
    '<div style="font-size:12px;opacity:0.8;margin-top:3px">'+esc(sess.name)+' · '+new Date().toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})+'</div></div>'+
    (outStock.length?'<div style="margin-left:auto;background:rgba(220,38,38,0.25);border:1px solid rgba(220,38,38,0.5);border-radius:10px;padding:8px 14px;font-size:12px;font-weight:600">⚠ '+outStock.length+' out of stock</div>':'')+
    '</div>'+

    // ── Inventory Value Banner ──────────────────────────────────────
    '<div style="background:linear-gradient(135deg,#0d3d20,#1e7543);border-radius:16px;padding:20px 24px;margin-bottom:20px;color:white">'+
    '<div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;opacity:0.7;margin-bottom:10px;font-family:Courier New,monospace">📦 Total Inventory Value — '+esc(sess.bname)+'</div>'+
    '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px">'+
    '<div>'+
    '<div style="font-size:11px;opacity:0.7;margin-bottom:4px;font-family:Courier New,monospace">🇱🇷 LRD VALUE</div>'+
    '<div style="font-size:26px;font-weight:700;font-family:Courier New,monospace;letter-spacing:-0.5px">'+fL(inv.valLRD-inv.crLRD)+'</div>'+
    (inv.crLRD>0?'<div style="font-size:11px;color:#fca5a5;margin-top:2px">− '+fL(inv.crLRD)+' unpaid credits</div>':'<div style="font-size:11px;opacity:0.6;margin-top:3px">at LRD selling price</div>')+
    '</div>'+
    '<div>'+
    '<div style="font-size:11px;opacity:0.7;margin-bottom:4px;font-family:Courier New,monospace">🇺🇸 USD VALUE</div>'+
    '<div style="font-size:26px;font-weight:700;font-family:Courier New,monospace;letter-spacing:-0.5px">'+fU(inv.valUSD-inv.crUSD)+'</div>'+
    (inv.crUSD>0?'<div style="font-size:11px;color:#fca5a5;margin-top:2px">− '+fU(inv.crUSD)+' unpaid credits</div>':'<div style="font-size:11px;opacity:0.6;margin-top:3px">at USD selling price</div>')+
    '</div>'+
    '<div style="text-align:right">'+
    '<div style="font-size:11px;opacity:0.7;margin-bottom:4px;font-family:Courier New,monospace">STOCK SUMMARY</div>'+
    '<div style="font-size:22px;font-weight:700;font-family:Courier New,monospace">'+inv.totalQty+' units</div>'+
    '<div style="font-size:11px;opacity:0.6;margin-top:3px">across '+inv.totalItems+' product'+(inv.totalItems!==1?'s':'')+'</div>'+
    (outStock.length?'<div style="margin-top:8px;font-size:11px;color:#fca5a5;font-weight:600">'+outStock.length+' out of stock</div>':'')+
    (lowStock.length?'<div style="font-size:11px;color:#fde68a;font-weight:600">'+lowStock.length+' running low</div>':'')+
    '</div>'+
    '</div></div>'+

    // ── Alerts ─────────────────────────────────────────────────────
    (outStock.length||lowStock.length?'<div style="background:var(--amberd);border:1px solid rgba(217,119,6,0.25);border-radius:12px;padding:12px 16px;margin-bottom:18px;font-size:13px;color:var(--amber);font-weight:500">⚠ '+outStock.length+' products out of stock · '+lowStock.length+' running low — contact admin to restock</div>':'')+

    // ── Today sales ────────────────────────────────────────────────
    '<div class="crh"><span>🇱🇷</span><span class="crl">LRD Today</span><div class="cdiv"></div></div>'+
    '<div class="sg3 mb4">'+
    sc2('stl','tl','Sales',fL(ssL),'today')+
    sc2('srd','rd','Expenses',fL(seL),'')+
    sc2(pL>=0?'sgn':'srd',pL>=0?'gn':'rd','Net Balance',fL(Math.abs(pL)),pL>=0?'Profit':'Loss')+'</div>'+
    '<div class="crh"><span>🇺🇸</span><span class="crl">USD Today</span><div class="cdiv"></div></div>'+
    '<div class="sg3 mb6">'+
    sc2('sbl','bl','Sales',fU(ssU),'today')+
    sc2('sam','am','Expenses',fU(seU),'')+
    sc2(pU>=0?'sgn':'srd',pU>=0?'gn':'rd','Net Balance',fU(Math.abs(pU)),pU>=0?'Profit':'Loss')+'</div>'+

    // ── Quick actions ──────────────────────────────────────────────
    '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px;margin-bottom:24px">'+
    '<div onclick="openSM()" style="background:linear-gradient(135deg,var(--g400),var(--g500));border-radius:16px;padding:20px;cursor:pointer;color:white;transition:transform 0.15s" style2="cursor:pointer">'+
    '<div style="font-size:28px;margin-bottom:10px">💊</div><div style="font-size:14px;font-weight:700;margin-bottom:4px">Record Daily Sales</div><div style="font-size:12px;opacity:0.85">Manual LRD / USD entry</div></div>'+
    '<div onclick="openPOS()" style="background:var(--white);border:2px solid var(--g400);border-radius:16px;padding:20px;cursor:pointer;transition:transform 0.15s" style2="cursor:pointer">'+
    '<div style="font-size:28px;margin-bottom:10px">🛒</div><div style="font-size:14px;font-weight:700;margin-bottom:4px;color:var(--g600)">Sell Products (POS)</div><div style="font-size:12px;color:#374f40">Items deduct from stock</div></div>'+
    '<div onclick="openEM()" style="background:var(--white);border:1.5px solid var(--border);border-radius:16px;padding:20px;cursor:pointer;transition:transform 0.15s" style2="cursor:pointer">'+
    '<div style="font-size:28px;margin-bottom:10px">🧾</div><div style="font-size:14px;font-weight:700;margin-bottom:4px;color:var(--ink)">Log an Expense</div><div style="font-size:12px;color:#374f40">Utilities, transport, etc.</div></div></div>'+

    // ── Recent activity ────────────────────────────────────────────
    '<div class="panel"><div class="ph"><div class="ph-title">Recent Activity</div><button class="btn bgh bsm" onclick="go(\'myS\')">View All</button></div>'+
    '<div class="tw"><table><thead><tr><th>Date</th><th>Type</th><th>Currency</th><th>Amount</th><th>Actions</th></tr></thead><tbody id="myR"></tbody></table></div></div>';
  rMyRec();
}
function rMyRec(){
  var sl=_sales,ex=_expenses,bid=sess.bid,combined=[];
  sl.forEach(function(s){if(s.bid===bid)combined.push(Object.assign({},s,{rt:'sl'}));});
  ex.forEach(function(e){if(e.bid===bid)combined.push(Object.assign({},e,{rt:'ex'}));});
  combined.sort(function(a,b){return new Date(b.at)-new Date(a.at);});
  combined=combined.slice(0,12);
  var tb=g('myR');if(!tb)return;
  if(!combined.length){tb.innerHTML='<tr><td colspan="5"><div class="nr">No records yet. Start your first sale!</div></td></tr>';return;}
  tb.innerHTML=combined.map(function(r){
    return'<tr><td class="mono sm">'+r.date+'</td><td>'+(r.rt==='sl'?'<span class="bdg blrd">Sale</span>':'<span class="bdg bamb">'+esc(r.cat)+'</span>')+'</td>'+
      '<td><span class="bdg '+(r.currency==='USD'?'busd':'blrd')+'">'+r.currency+'</span></td>'+
      '<td class="am '+(r.rt==='sl'?(r.currency==='USD'?'ab':'ap'):'an')+'">'+(r.rt==='sl'?'+':'-')+fA(r.amount,r.currency)+'</td>'+
      '<td><div class="arow"><button class="btn bgh bic bsm" onclick="'+(r.rt==='sl'?'openES':'openEE')+'(\''+r.id+'\')">✎</button>'+
      '<button class="btn br2 bic bsm" onclick="askD(\''+r.id+'\',\''+r.rt+'\')">✕</button></div></td></tr>';
  }).join('');
}

function rMyS(){
  setT('Daily Sales Report');var t=td();
  MC().innerHTML=
    '<div style="background:linear-gradient(135deg,var(--g50),var(--g100));border:1px solid var(--border2);border-radius:14px;padding:16px 20px;margin-bottom:20px;display:flex;align-items:center;justify-content:space-between">'+
    '<div><div style="font-size:15px;font-weight:700;color:var(--g700)">Daily Sales Report</div><div style="font-size:13px;color:#374f40;margin-top:3px">Record your total sales amount for the day — LRD or USD</div></div>'+
    '<button class="btn bg" onclick="openSM()">+ Record Today\'s Sales</button></div>'+
    '<div class="fbar"><label>From:</label><input type="date" class="fbi" id="msF" value="'+t+'"><label>To:</label><input type="date" class="fbi" id="msT" value="'+t+'"><label>Currency:</label><select class="fbi" id="msC"><option value="">All</option><option value="LRD">LRD</option><option value="USD">USD</option></select><button class="btn bgh bsm" onclick="doMyS()">Filter</button><button class="btn bgh bsm" onclick="sv2(\'msF\',td());sv2(\'msT\',td());sv2(\'msC\',\'\');doMyS()">Clear</button></div>'+
    '<div class="panel"><div class="ph"><div class="ph-title">Sales Records</div><div id="msSm"></div></div><div class="tw"><table><thead><tr><th>Date</th><th>Currency</th><th>Amount</th><th>Time</th><th>Actions</th></tr></thead><tbody id="mSB"></tbody></table></div></div>';
  doMyS();
}
function doMyS(){
  var from=gv('msF'),to=gv('msT'),curr=gv('msC'),bid=sess.bid;
  var f=_sales.filter(function(s){return s.bid===bid&&(!from||s.date>=from)&&(!to||s.date<=to)&&(!curr||s.currency===curr);});
  var sL=0,sU=0;f.forEach(function(s){if(s.currency==='LRD')sL+=+s.amount;else sU+=+s.amount;});
  var sm=g('msSm');if(sm)sm.innerHTML='<span class="bdg blrd" style="margin-right:6px">'+fL(sL)+'</span><span class="bdg busd">'+fU(sU)+'</span>';
  var tb=g('mSB');if(tb)tb.innerHTML=f.map(function(s){return'<tr><td class="mono sm">'+s.date+'</td><td><span class="bdg '+(s.currency==='USD'?'busd':'blrd')+'">'+s.currency+'</span></td><td class="am ap" style="font-size:15px">'+fA(s.amount,s.currency)+'</td><td class="muted sm">'+new Date(s.at).toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'})+'</td><td><div class="arow"><button class="btn bgh bic bsm" onclick="openES(\''+s.id+'\')">✎</button><button class="btn br2 bic bsm" onclick="askD(\''+s.id+'\',\'sl\')">✕</button></div></td></tr>';}).join('')||'<tr><td colspan="5"><div class="nr">No records</div></td></tr>';
}

function rMyE(){
  setT('Expenses Report');var t=td();
  MC().innerHTML=
    '<div style="background:rgba(217,119,6,0.07);border:1px solid rgba(217,119,6,0.2);border-radius:14px;padding:16px 20px;margin-bottom:20px;display:flex;align-items:center;justify-content:space-between">'+
    '<div><div style="font-size:15px;font-weight:700;color:var(--amber)">Expense Report</div><div style="font-size:13px;color:#374f40;margin-top:3px">Log all branch costs — rent, salaries, utilities and more</div></div>'+
    '<button class="btn bam" onclick="openEM()">+ Log Expense</button></div>'+
    '<div class="fbar"><label>From:</label><input type="date" class="fbi" id="meF" value="'+t+'"><label>To:</label><input type="date" class="fbi" id="meT" value="'+t+'"><label>Cat:</label><select class="fbi" id="meC"><option value="">All</option><option>Food</option><option>Water</option><option>Plastic Bags</option><option>Electricity</option><option>Gas</option><option>Transport Fares</option><option>Rent</option><option>Salaries</option><option>Supplies</option><option>Other</option></select><label>Currency:</label><select class="fbi" id="meCu"><option value="">All</option><option value="LRD">LRD</option><option value="USD">USD</option></select><button class="btn bgh bsm" onclick="doMyE()">Filter</button><button class="btn bgh bsm" onclick="sv2(\'meF\',td());sv2(\'meT\',td());sv2(\'meC\',\'\');sv2(\'meCu\',\'\');doMyE()">Clear</button></div>'+
    '<div class="panel"><div class="ph"><div class="ph-title">Expense Records</div><div id="meSm"></div></div><div class="tw"><table><thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Currency</th><th>Amount</th><th>Actions</th></tr></thead><tbody id="mEB"></tbody></table></div></div>';
  doMyE();
}
function doMyE(){
  var from=gv('meF'),to=gv('meT'),cat=gv('meC'),curr=gv('meCu'),bid=sess.bid;
  var f=_expenses.filter(function(e){return e.bid===bid&&(!from||e.date>=from)&&(!to||e.date<=to)&&(!cat||e.cat===cat)&&(!curr||e.currency===curr);});
  var sL=0,sU=0;f.forEach(function(e){if(e.currency==='LRD')sL+=+e.amount;else sU+=+e.amount;});
  var sm=g('meSm');if(sm)sm.innerHTML='<span class="bdg brd" style="margin-right:6px">-'+fL(sL)+'</span><span class="bdg busd">-'+fU(sU)+'</span>';
  var tb=g('mEB');if(tb)tb.innerHTML=f.map(function(e){return'<tr><td class="mono sm">'+e.date+'</td><td><span class="bdg bamb">'+esc(e.cat)+'</span></td><td class="muted sm">'+esc(e.notes||'—')+'</td><td><span class="bdg '+(e.currency==='USD'?'busd':'blrd')+'">'+e.currency+'</span></td><td class="am an">-'+fA(e.amount,e.currency)+'</td><td><div class="arow"><button class="btn bgh bic bsm" onclick="openEE(\''+e.id+'\')">✎</button><button class="btn br2 bic bsm" onclick="askD(\''+e.id+'\',\'ex\')">✕</button></div></td></tr>';}).join('')||'<tr><td colspan="6"><div class="nr">No records</div></td></tr>';
}

// ══ POS PAGE ════════════════════════════════════════════════════════
function rPOS(){
  setT('Point of Sale — '+sess.bname);
  var myProds=_products.filter(function(p){return p.bid===sess.bid;});
  MC().innerHTML=
    '<div style="background:linear-gradient(135deg,var(--g50),var(--g100));border:1px solid var(--border2);border-radius:14px;padding:16px 20px;margin-bottom:20px;display:flex;align-items:center;justify-content:space-between">'+
    '<div><div style="font-size:15px;font-weight:700;color:var(--g700)">Sell Products</div><div style="font-size:13px;color:#374f40;margin-top:2px">'+myProds.length+' products available · Click a product or open the POS terminal</div></div>'+
    '<button class="btn bg" onclick="openPOS()">🛒 Open POS Terminal</button></div>'+
    '<div class="fbar"><label>Search:</label><input type="text" class="fbi" id="posPageSearch" oninput="doPOSPage()" placeholder="Product name..."><label>Category:</label><select class="fbi" id="posPageCat" onchange="doPOSPage()"><option value="">All</option><option>Analgesics</option><option>Antibiotics</option><option>Antacids</option><option>Antihistamines</option><option>Vitamins & Supplements</option><option>Antiseptics</option><option>Cough & Cold</option><option>Diabetes</option><option>Heart & Blood Pressure</option><option>Malaria</option><option>Skin Care</option><option>Eye & Ear</option><option>Medical Supplies</option><option>Other</option></select></div>'+
    '<div id="posPageGrid" class="prod-grid"></div>';
  doPOSPage();
}
function doPOSPage(){
  var q=(gv('posPageSearch')||'').toLowerCase(),cat=gv('posPageCat');
  var myProds=_products.filter(function(p){return p.bid===sess.bid&&(!cat||p.cat===cat)&&(!q||p.name.toLowerCase().includes(q));});
  var el=g('posPageGrid');if(!el)return;
  if(!myProds.length){el.innerHTML='<div class="nr" style="grid-column:1/-1">No products found. Ask admin to add products for your branch.</div>';return;}
  el.innerHTML=myProds.map(function(p){
    var stock=+p.qty||0,low=stock<=(+p.min_qty||5)&&stock>0,oos=stock<=0;
    return'<div class="prod-card'+(oos?' oos':'')+'" onclick="'+(oos?'toast(\'Out of stock\',\'er\')':'openPOSwith(\''+p.id+'\')')+'">' +
      '<div class="pcat">'+esc(p.cat||'General')+'</div>'+
      '<div class="pn">'+esc(p.name)+'</div>'+
      '<div class="pc">'+fL(p.price_lrd||0)+'</div>'+
      '<div class="pq">'+esc(p.unit||'unit')+' · Stock: '+stock+'</div>'+
      '<span class="inv-badge '+(oos?'brd':low?'low-stock':'in-stock')+'">'+(oos?'Out':low?'Low':'OK')+'</span>'+
      '</div>';
  }).join('');
}

function rMyInv(){
  setT('My Invoices');var t=td();
  MC().innerHTML='<div class="fbar"><label>From:</label><input type="date" class="fbi" id="miF" value="'+t+'"><label>To:</label><input type="date" class="fbi" id="miT" value="'+t+'"><button class="btn bgh bsm" onclick="doMyInv()">Filter</button><button class="btn bgh bsm" onclick="sv2(\'miF\',td());sv2(\'miT\',td());doMyInv()">Clear</button><button class="btn bg bsm mla" onclick="openPOS()">🛒 New Sale</button></div>'+
    '<div class="panel"><div class="ph"><div class="ph-title">My Invoices</div><div id="miSm"></div></div><div class="tw"><table><thead><tr><th>Invoice #</th><th>Date</th><th>Customer</th><th>Items</th><th>Currency</th><th>Total</th><th>Actions</th></tr></thead><tbody id="miTB"></tbody></table></div></div>';
  doMyInv();
}
function doMyInv(){
  var from=gv('miF'),to=gv('miT'),bid=sess.bid;
  var f=_invoices.filter(function(i){return i.bid===bid&&(!from||i.date>=from)&&(!to||i.date<=to);});
  var sm=g('miSm');if(sm)sm.innerHTML='<span class="bdg blrd">'+f.length+' invoices</span>';
  var bm={};_branches.forEach(function(b){bm[b.id]=b.name;});
  renderInvTable('miTB',f,bm,false);
}

function doMyInv(){
  var from=gv('miF'),to=gv('miT'),bid=sess.bid;
  var f=_invoices.filter(function(i){return i.bid===bid&&(!from||i.date>=from)&&(!to||i.date<=to);});
  var sm=g('miSm');if(sm)sm.innerHTML='<span class="bdg blrd">'+f.length+' invoices</span>';
  var bm={};_branches.forEach(function(b){bm[b.id]=b.name;});
  renderInvTable('miTB',f,bm,false);
}

// ══ CREDIT SALES ═══════════════════════════════════════════════════
function rMyCr(){
  setT('Credit Sales — '+sess.bname);
  var t=td();
  MC().innerHTML=
    '<div style="background:linear-gradient(135deg,var(--amberd),rgba(217,119,6,0.05));border:1px solid rgba(217,119,6,0.25);border-radius:14px;padding:16px 20px;margin-bottom:20px;display:flex;align-items:center;justify-content:space-between">'+
    '<div><div style="font-size:15px;font-weight:700;color:#92400e">📒 Credit Sales</div><div style="font-size:13px;color:#78350f;margin-top:2px">Track goods given on credit and record payments</div></div>'+
    '<button class="btn bam-solid" onclick="openPOS()">🛒 New Credit Sale</button></div>'+
    '<div class="fbar"><label>From:</label><input type="date" class="fbi" id="crF" value="'+t+'"><label>To:</label><input type="date" class="fbi" id="crT" value="'+t+'">'+
    '<label>Status:</label><select class="fbi" id="crSt"><option value="">All</option><option value="outstanding">Outstanding</option><option value="partial">Partial</option><option value="paid">Paid</option></select>'+
    '<button class="btn bgh bsm" onclick="doMyCr()">Filter</button>'+
    '<button class="btn bgh bsm" onclick="sv2(\'crF\',\'\');sv2(\'crT\',\'\');sv2(\'crSt\',\'\');doMyCr()">Clear</button></div>'+
    '<div id="crSummBanner" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:16px"></div>'+
    '<div class="panel"><div class="ph"><div class="ph-title">Credits</div><div id="crSm"></div></div>'+
    '<div class="tw"><table><thead><tr><th>Ref #</th><th>Date</th><th>Customer</th><th>Items</th><th>Currency</th><th>Total</th><th>Paid</th><th>Balance</th><th>Status</th><th>Actions</th></tr></thead><tbody id="crTB"></tbody></table></div></div>';
  doMyCr();
}
function doMyCr(){
  var from=gv('crF'),to=gv('crT'),st=gv('crSt'),bid=sess.bid;
  var f=_credits.filter(function(c){return c.bid===bid&&(!from||c.date>=from)&&(!to||c.date<=to)&&(!st||c.status===st);});
  var sm=g('crSm');if(sm)sm.innerHTML='<span class="bdg blrd">'+f.length+' records</span>';
  // summary banner
  var totLRD=0,totUSD=0,balLRD=0,balUSD=0,outCount=0;
  f.forEach(function(c){
    var bal=(+c.total||0)-(+c.paid_amount||0);
    if(c.currency==='USD'){totUSD+=+c.total||0;balUSD+=bal;}
    else{totLRD+=+c.total||0;balLRD+=bal;}
    if(c.status!=='paid')outCount++;
  });
  var sb=g('crSummBanner');
  if(sb)sb.innerHTML=
    '<div style="background:var(--amberd);border:1px solid rgba(217,119,6,0.25);border-radius:10px;padding:12px 16px"><div style="font-size:10px;letter-spacing:1px;text-transform:uppercase;color:var(--amber);font-family:\'Courier New\',Courier,monospace;margin-bottom:4px">Total LRD Credit</div><div style="font-size:18px;font-weight:700;color:#92400e">'+fL(totLRD)+'</div></div>'+
    '<div style="background:var(--blued);border:1px solid rgba(26,86,219,0.2);border-radius:10px;padding:12px 16px"><div style="font-size:10px;letter-spacing:1px;text-transform:uppercase;color:var(--blue);font-family:\'Courier New\',Courier,monospace;margin-bottom:4px">Total USD Credit</div><div style="font-size:18px;font-weight:700;color:#1e3a8a">'+fU(totUSD)+'</div></div>'+
    '<div style="background:var(--redd);border:1px solid rgba(220,38,38,0.2);border-radius:10px;padding:12px 16px"><div style="font-size:10px;letter-spacing:1px;text-transform:uppercase;color:var(--red);font-family:\'Courier New\',Courier,monospace;margin-bottom:4px">Outstanding Balance</div><div style="font-size:18px;font-weight:700;color:#991b1b">'+(balLRD>0?fL(balLRD):fU(balUSD))+'</div></div>'+
    '<div style="background:var(--surf);border:1px solid var(--border2);border-radius:10px;padding:12px 16px"><div style="font-size:10px;letter-spacing:1px;text-transform:uppercase;color:var(--g500);font-family:\'Courier New\',Courier,monospace;margin-bottom:4px">Open Credits</div><div style="font-size:18px;font-weight:700;color:var(--g700)">'+outCount+'</div></div>';
  renderCrTable('crTB',f,false);
}
function renderCrTable(tbid,rows,isAdmin){
  var tb=g(tbid);if(!tb)return;
  if(!rows.length){tb.innerHTML='<tr><td colspan="10" class="nr">No credit records found.</td></tr>';return;}
  var bm={};_branches.forEach(function(b){bm[b.id]=b.name;});
  tb.innerHTML=rows.map(function(c){
    var items=[];try{items=JSON.parse(c.items||'[]');}catch(e){}
    var itemSummary=items.length+' item'+(items.length!==1?'s':'');
    var bal=(+c.total||0)-(+c.paid_amount||0);
    var isPaid=c.status==='paid';
    var isPartial=c.status==='partial';
    var stBadge=isPaid?'<span class="inv-badge in-stock">Paid</span>':isPartial?'<span class="inv-badge low-stock">Partial</span>':'<span class="inv-badge brd">Owed</span>';
    var acts='<button class="btn bsm bgh" onclick="printCredit(\''+c.id+'\')">🖨</button> ';
    if(!isPaid)acts+='<button class="btn bsm bam-solid" onclick="openCrPay(\''+c.id+'\')">💰 Pay</button> ';
    if(isAdmin)acts+='<button class="btn bsm brd" onclick="delCredit(\''+c.id+'\')">✕</button>';
    else acts+='<button class="btn bsm brd" onclick="delCredit(\''+c.id+'\')">✕</button>';
    return'<tr>'+
      '<td><span style="font-family:\'Courier New\',Courier,monospace;font-size:11px;font-weight:600;color:var(--g600)">'+esc(c.cr_no||c.id.slice(-6).toUpperCase())+'</span></td>'+
      '<td>'+esc(c.date||'')+'</td>'+
      '<td><strong>'+esc(c.customer||'—')+'</strong>'+(isAdmin?'<br><span style="font-size:11px;color:#4a6355">'+esc(bm[c.bid]||c.bid)+'</span>':'')+'</td>'+
      '<td>'+esc(itemSummary)+'</td>'+
      '<td><span class="inv-badge '+(c.currency==='USD'?'bbl':'bgn')+'" style="font-size:10px">'+esc(c.currency||'LRD')+'</span></td>'+
      '<td style="font-weight:600">'+fA(c.total,c.currency)+'</td>'+
      '<td style="color:var(--g600)">'+fA(c.paid_amount||0,c.currency)+'</td>'+
      '<td style="font-weight:600;color:'+(isPaid?'var(--g500)':'var(--red)')+'">'+fA(bal,c.currency)+'</td>'+
      '<td>'+stBadge+'</td>'+
      '<td>'+acts+'</td>'+
      '</tr>';
  }).join('');
}
function rACr(){
  setT('All Credits');
  var t=td();
  MC().innerHTML=
    '<div class="fbar"><label>From:</label><input type="date" class="fbi" id="acrF" value=""><label>To:</label><input type="date" class="fbi" id="acrT" value="">'+
    '<label>Branch:</label><select class="fbi" id="acrBr"><option value="">All Branches</option>'+_branches.map(function(b){return'<option value="'+b.id+'">'+esc(b.name)+'</option>';}).join('')+'</select>'+
    '<label>Status:</label><select class="fbi" id="acrSt"><option value="">All</option><option value="outstanding">Outstanding</option><option value="partial">Partial</option><option value="paid">Paid</option></select>'+
    '<button class="btn bgh bsm" onclick="doACr()">Filter</button></div>'+
    '<div id="acrSummBanner" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:16px"></div>'+
    '<div class="panel"><div class="ph"><div class="ph-title">All Branch Credits</div><div id="acrSm"></div></div>'+
    '<div class="tw"><table><thead><tr><th>Ref #</th><th>Date</th><th>Customer / Branch</th><th>Items</th><th>Currency</th><th>Total</th><th>Paid</th><th>Balance</th><th>Status</th><th>Actions</th></tr></thead><tbody id="acrTB"></tbody></table></div></div>';
  doACr();
}
function doACr(){
  var from=gv('acrF'),to=gv('acrT'),bid=gv('acrBr'),st=gv('acrSt');
  var f=_credits.filter(function(c){return(!from||c.date>=from)&&(!to||c.date<=to)&&(!bid||c.bid===bid)&&(!st||c.status===st);});
  var sm=g('acrSm');if(sm)sm.innerHTML='<span class="bdg blrd">'+f.length+' records</span>';
  var totLRD=0,totUSD=0,balLRD=0,balUSD=0,outCount=0;
  f.forEach(function(c){
    var bal=(+c.total||0)-(+c.paid_amount||0);
    if(c.currency==='USD'){totUSD+=+c.total||0;balUSD+=bal;}
    else{totLRD+=+c.total||0;balLRD+=bal;}
    if(c.status!=='paid')outCount++;
  });
  var sb=g('acrSummBanner');
  if(sb)sb.innerHTML=
    '<div style="background:var(--amberd);border:1px solid rgba(217,119,6,0.25);border-radius:10px;padding:12px 16px"><div style="font-size:10px;letter-spacing:1px;text-transform:uppercase;color:var(--amber);font-family:\'Courier New\',Courier,monospace;margin-bottom:4px">Total LRD</div><div style="font-size:18px;font-weight:700;color:#92400e">'+fL(totLRD)+'</div></div>'+
    '<div style="background:var(--blued);border:1px solid rgba(26,86,219,0.2);border-radius:10px;padding:12px 16px"><div style="font-size:10px;letter-spacing:1px;text-transform:uppercase;color:var(--blue);font-family:\'Courier New\',Courier,monospace;margin-bottom:4px">Total USD</div><div style="font-size:18px;font-weight:700;color:#1e3a8a">'+fU(totUSD)+'</div></div>'+
    '<div style="background:var(--redd);border:1px solid rgba(220,38,38,0.2);border-radius:10px;padding:12px 16px"><div style="font-size:10px;letter-spacing:1px;text-transform:uppercase;color:var(--red);font-family:\'Courier New\',Courier,monospace;margin-bottom:4px">Outstanding Balance LRD</div><div style="font-size:18px;font-weight:700;color:#991b1b">'+fL(balLRD)+'</div></div>'+
    '<div style="background:var(--redd);border:1px solid rgba(220,38,38,0.2);border-radius:10px;padding:12px 16px"><div style="font-size:10px;letter-spacing:1px;text-transform:uppercase;color:var(--red);font-family:\'Courier New\',Courier,monospace;margin-bottom:4px">Outstanding Balance USD</div><div style="font-size:18px;font-weight:700;color:#991b1b">'+fU(balUSD)+'</div></div>'+
    '<div style="background:var(--surf);border:1px solid var(--border2);border-radius:10px;padding:12px 16px"><div style="font-size:10px;letter-spacing:1px;text-transform:uppercase;color:var(--g500);font-family:\'Courier New\',Courier,monospace;margin-bottom:4px">Open Credits</div><div style="font-size:18px;font-weight:700;color:var(--g700)">'+outCount+'</div></div>';
  renderCrTable('acrTB',f,true);
}

// Complete sale as credit
async function completeSaleCredit(){
  if(!_cart.length){toast('Cart is empty','er');return;}
  var customer=gv('posCustName').trim();
  if(!customer){toast('Customer name is required for credit sales.','er');g('posCustName').focus();return;}
  var total=_cart.reduce(function(s,c){return s+c.price*c.qty;},0);
  var btn=g('posCrBtn');btn.disabled=true;btn.innerHTML='<span class="spinner"></span> Processing...';
  try{
    var crNo='CR-'+Date.now().toString(36).toUpperCase();
    var crRec={id:uid(),cr_no:crNo,bid:sess.bid,date:td(),customer:customer,items:JSON.stringify(_cart),total:total,currency:_posCurr,cashier:sess.name,paid_amount:0,status:'outstanding',notes:'',at:new Date().toISOString()};
    await sbInsert('credits',crRec);_credits.unshift(crRec);
    // deduct stock same as cash sale
    var stockUpdates=_cart.map(function(c){
      var p=_products.find(function(x){return x.id===c.pid;});
      if(p){var newQ=Math.max(0,(+p.qty||0)-c.qty);p.qty=newQ;return sbUpdate('products',c.pid,{qty:newQ});}
      return Promise.resolve();
    });
    await Promise.all(stockUpdates);
    toast('Credit sale recorded! Ref: '+crNo,'ok');
    closeMo('moPOS');
    setTimeout(function(){printCredit(crRec.id);},400);
    killC();rPage(curPage);
  }catch(e){toast('Failed: '+e.message,'er');}
  btn.disabled=false;btn.innerHTML='📒 Credit Sale';
}

// Open payment modal
function openCrPay(id){
  var c=_credits.find(function(x){return x.id===id;});if(!c)return;
  _crPayId=id;
  var bal=(+c.total||0)-(+c.paid_amount||0);
  var info=g('crPayInfo');
  if(info)info.innerHTML='<strong>'+esc(c.customer)+'</strong> &nbsp;·&nbsp; Ref: <code>'+esc(c.cr_no||id.slice(-6))+'</code><br>'+
    'Total: <strong>'+fA(c.total,c.currency)+'</strong> &nbsp;·&nbsp; Paid: '+fA(c.paid_amount||0,c.currency)+' &nbsp;·&nbsp; <span style="color:var(--red);font-weight:600">Balance: '+fA(bal,c.currency)+'</span>';
  sv2('crPayAmt',bal.toFixed(2));sv2('crPayNote','');
  openMo('moCrPay');
}
async function saveCrPayment(){
  var c=_credits.find(function(x){return x.id===_crPayId;});if(!c)return;
  var amt=parseFloat(gv('crPayAmt'));
  if(isNaN(amt)||amt<=0){toast('Enter a valid payment amount.','er');return;}
  var bal=(+c.total||0)-(+c.paid_amount||0);
  if(amt>bal+0.001){toast('Payment exceeds outstanding balance of '+fA(bal,c.currency)+'.','er');return;}
  var newPaid=(+c.paid_amount||0)+amt;
  var newStatus=newPaid>=(+c.total-0.001)?'paid':(newPaid>0?'partial':'outstanding');
  var btn=g('crPaySaveBtn');btn.disabled=true;btn.textContent='Saving...';
  try{
    await sbUpdate('credits',_crPayId,{paid_amount:newPaid,status:newStatus});
    c.paid_amount=newPaid;c.status=newStatus;
    toast('Payment recorded! New balance: '+fA((+c.total-newPaid),c.currency),'ok');
    closeMo('moCrPay');killC();rPage(curPage);
  }catch(e){toast('Failed: '+e.message,'er');}
  btn.disabled=false;btn.textContent='✓ Record Payment';
}
async function delCredit(id){
  delId=id;delType='cr';
  var c=_credits.find(function(x){return x.id===id;});if(!c)return;
  var dlg=g('cdlg');
  if(g('cdlgTitle'))g('cdlgTitle').textContent='Delete credit record?';
  if(g('cdlgSub'))g('cdlgSub').textContent='Delete credit for "'+c.customer+'" ('+fA(c.total,c.currency)+')? This cannot be undone.';
  dlg.className='cdlg on';
}
function printCredit(id){
  var c=_credits.find(function(x){return x.id===id;});if(!c)return;
  var bm={};_branches.forEach(function(b){bm[b.id]=b.name;});
  var items=[];try{items=JSON.parse(c.items||'[]');}catch(e){}
  var bname=bm[c.bid]||'Winner Pharmaceutical';
  var branch=_branches.find(function(b){return b.id===c.bid;});
  var bloc=branch?branch.loc:'';
  var bal=(+c.total||0)-(+c.paid_amount||0);
  var rows=items.map(function(it,i){
    return'<tr><td style="padding:9px 12px;border-bottom:1px solid #e5f0e8">'+(i+1)+'</td>'+
      '<td style="padding:9px 12px;border-bottom:1px solid #e5f0e8">'+esc(it.name)+(it.unit?' ('+esc(it.unit)+')':'')+'</td>'+
      '<td style="padding:9px 12px;border-bottom:1px solid #e5f0e8;text-align:center">'+it.qty+'</td>'+
      '<td style="padding:9px 12px;border-bottom:1px solid #e5f0e8;text-align:right">'+fA(it.price,c.currency)+'</td>'+
      '<td style="padding:9px 12px;border-bottom:1px solid #e5f0e8;text-align:right;font-weight:600;color:#92400e">'+fA(it.price*it.qty,c.currency)+'</td></tr>';
  }).join('');
  var logoBase64=g('brandLogoImg')?g('brandLogoImg').src:'';
  var logoHtml=logoBase64?'<img src="'+logoBase64+'" style="width:60px;height:60px;object-fit:contain;border-radius:10px;margin-right:14px">':'';
  var html='<div class="inv-print-wrap">'+
    '<div class="inv-rx">CREDIT</div>'+
    '<div class="inv-hd"><div style="display:flex;align-items:center">'+logoHtml+
    '<div><div class="inv-logo">Winner Pharmaceutical</div>'+
    '<div class="inv-sub">'+esc(bname)+(bloc?' · '+esc(bloc):'')+'</div></div>'+
    '</div><div class="inv-meta">'+
    '<div style="font-size:17px;font-weight:700;color:#92400e">'+esc(c.cr_no||id.slice(-6).toUpperCase())+'</div>'+
    '<div>Date: <strong>'+c.date+'</strong></div>'+
    '<div>Cashier: '+esc(c.cashier||'—')+'</div>'+
    '</div></div>'+
    '<div style="font-size:13px;margin-bottom:16px;padding:10px 14px;background:#fffbeb;border:1px solid rgba(217,119,6,0.25);border-radius:8px"><strong>Customer:</strong> '+esc(c.customer||'—')+'</div>'+
    '<table style="width:100%;border-collapse:collapse;font-size:13px">'+
    '<thead><tr style="background:#fffbeb"><th style="padding:9px 12px;text-align:left;font-size:10px;letter-spacing:0.8px;text-transform:uppercase;color:#92400e;border-bottom:2px solid rgba(217,119,6,0.3)">#</th>'+
    '<th style="padding:9px 12px;text-align:left;font-size:10px;letter-spacing:0.8px;text-transform:uppercase;color:#92400e;border-bottom:2px solid rgba(217,119,6,0.3)">Product</th>'+
    '<th style="padding:9px 12px;text-align:center;font-size:10px;letter-spacing:0.8px;text-transform:uppercase;color:#92400e;border-bottom:2px solid rgba(217,119,6,0.3)">Qty</th>'+
    '<th style="padding:9px 12px;text-align:right;font-size:10px;letter-spacing:0.8px;text-transform:uppercase;color:#92400e;border-bottom:2px solid rgba(217,119,6,0.3)">Unit Price</th>'+
    '<th style="padding:9px 12px;text-align:right;font-size:10px;letter-spacing:0.8px;text-transform:uppercase;color:#92400e;border-bottom:2px solid rgba(217,119,6,0.3)">Total</th></tr></thead>'+
    '<tbody>'+rows+'</tbody></table>'+
    '<div style="text-align:right;padding-top:14px">'+
    '<div style="display:flex;justify-content:space-between;max-width:260px;margin-left:auto;font-size:13px;margin-bottom:4px;color:#78350f"><span>Total Credit:</span><span>'+fA(c.total,c.currency)+'</span></div>'+
    '<div style="display:flex;justify-content:space-between;max-width:260px;margin-left:auto;font-size:13px;margin-bottom:4px;color:var(--g600)"><span>Amount Paid:</span><span>'+fA(c.paid_amount||0,c.currency)+'</span></div>'+
    '<div style="display:flex;justify-content:space-between;max-width:260px;margin-left:auto;font-size:18px;font-weight:700;border-top:2px solid #d97706;padding-top:8px;margin-top:8px;color:#92400e"><span>BALANCE DUE</span><span>'+fA(bal,c.currency)+'</span></div></div>'+
    '<div style="margin-top:20px;padding:10px 14px;background:#fffbeb;border:1px dashed rgba(217,119,6,0.4);border-radius:8px;font-size:12px;color:#78350f;text-align:center">This is a CREDIT NOTE — Goods taken on credit. Payment is expected as agreed.</div>'+
    '<div style="margin-top:16px;text-align:center;font-size:11px;color:#8ab89a;border-top:1px solid #d0e8d9;padding-top:14px">Winner Pharmaceutical · '+esc(bname)+' · Your health is our priority</div>'+
    '</div>';
  var wrap=g('invoicePrint');wrap.style.display='block';wrap.innerHTML=html;
  window.print();
  setTimeout(function(){wrap.style.display='none';},1000);
}

// ══ PRODUCT CRUD ════════════════════════════════════════════════════
function openAddProd(){
  editId=null;g('moProdT').textContent='Add Product';
  ['prNm','prUnit','prDesc'].forEach(function(id){sv2(id,'');});
  ['prPrL','prPrU','prQty','prMin'].forEach(function(id){sv2(id,'');});
  sv2('prCat','');sv2('prSearch','');
  var drop=g('prSearchDrop');if(drop)drop.style.display='none';
  var sel=g('prBr');sel.innerHTML=_branches.map(function(b){return'<option value="'+b.id+'">'+esc(b.name)+'</option>';}).join('');
  openMo('moProd');
}
function filterPrSearch(){
  var q=(g('prSearch').value||'').trim().toLowerCase();
  var drop=g('prSearchDrop');
  if(!q){drop.style.display='none';drop.innerHTML='';return;}
  var matches=_products.filter(function(p){return p.name.toLowerCase().includes(q);});
  if(!matches.length){drop.innerHTML='<div style="padding:10px 12px;font-size:13px;color:var(--g400)">No matches</div>';drop.style.display='block';return;}
  drop.innerHTML=matches.slice(0,12).map(function(p){
    var brName=(_branches.find(function(b){return b.id===p.bid;})||{}).name||'';
    return '<div onclick="fillPrFromExisting(\''+p.id+'\')" style="padding:10px 12px;cursor:pointer;border-bottom:0.5px solid var(--border);font-size:13px" onmouseover="this.style.background=\'var(--g50)\'" onmouseout="this.style.background=\'\'">'+
      '<div style="font-weight:500">'+esc(p.name)+'</div>'+
      '<div style="font-size:11px;color:var(--g400);margin-top:2px">'+esc(brName)+' &bull; '+esc(p.cat||'-')+'</div></div>';
  }).join('');
  drop.style.display='block';
}
function fillPrFromExisting(id){
  var p=_products.find(function(x){return x.id===id;});if(!p)return;
  sv2('prNm',p.name);sv2('prCat',p.cat||'');sv2('prUnit',p.unit||'');
  sv2('prPrL',p.price_lrd||'');sv2('prPrU',p.price_usd||'');
  sv2('prMin',p.min_qty||5);sv2('prDesc',p.notes||'');
  sv2('prQty','');
  g('prSearchDrop').style.display='none';sv2('prSearch','');
  toast('Fields filled \u2014 set branch & qty then save.','ok');
}
function editProd(id){
  var p=_products.find(function(x){return x.id===id;});if(!p)return;
  editId=id;g('moProdT').textContent='Edit Product';
  sv2('prNm',p.name);sv2('prCat',p.cat||'');sv2('prUnit',p.unit||'');
  sv2('prPrL',p.price_lrd||'');sv2('prPrU',p.price_usd||'');
  sv2('prQty',p.qty||0);sv2('prMin',p.min_qty||5);sv2('prDesc',p.notes||'');
  var sel=g('prBr');sel.innerHTML=_branches.map(function(b){return'<option value="'+b.id+'"'+(b.id===p.bid?' selected':'')+'>'+esc(b.name)+'</option>';}).join('');
  openMo('moProd');
}
async function saveProduct(){
  var name=gv('prNm').trim(),cat=gv('prCat'),unit=gv('prUnit').trim();
  var prL=parseFloat(gv('prPrL')),prU=parseFloat(gv('prPrU')||0);
  var bid=gv('prBr'),qty=parseInt(gv('prQty')||0),minQ=parseInt(gv('prMin')||5);
  var desc=gv('prDesc').trim();
  if(!name||!bid||isNaN(prL)||prL<0){toast('Name, branch and LRD price required.','er');return;}
  var btn=g('saveProdBtn');btn.disabled=true;btn.textContent='Saving...';
  try{
    if(editId){
      await sbUpdate('products',editId,{name:name,cat:cat,unit:unit,price_lrd:prL,price_usd:prU||null,bid:bid,qty:qty,min_qty:minQ,notes:desc});
      var i=_products.findIndex(function(p){return p.id===editId;});
      if(i>-1)_products[i]=Object.assign(_products[i],{name:name,cat:cat,unit:unit,price_lrd:prL,price_usd:prU||null,bid:bid,qty:qty,min_qty:minQ,notes:desc});
      toast('Product updated.','ok');
    }else{
      var rec={id:uid(),name:name,cat:cat,unit:unit,price_lrd:prL,price_usd:prU||null,bid:bid,qty:qty,min_qty:minQ,notes:desc,at:new Date().toISOString()};
      await sbInsert('products',rec);_products.push(rec);
      toast('Product added!','ok');
    }
    closeMo('moProd');rPage(curPage);
  }catch(e){toast('Save failed: '+e.message,'er');}
  btn.disabled=false;btn.textContent='Save Product';
}

function openRestock(id){
  _restockId=id;
  var p=_products.find(function(x){return x.id===id;});if(!p)return;
  g('restockProdName').textContent=p.name+' — Current stock: '+(p.qty||0)+' '+esc(p.unit||'units');
  sv2('rstQty','');sv2('rstNote','');openMo('moRestock');
}
async function doRestock(){
  var qty=parseInt(gv('rstQty')),note=gv('rstNote').trim();
  if(!qty||qty<1){toast('Enter a valid quantity.','er');return;}
  var p=_products.find(function(x){return x.id===_restockId;});if(!p)return;
  var newQty=(+p.qty||0)+qty;
  try{await sbUpdate('products',_restockId,{qty:newQty});p.qty=newQty;toast('Restocked! New stock: '+newQty,'ok');closeMo('moRestock');rPage(curPage);}
  catch(e){toast('Restock failed: '+e.message,'er');}
}

// ══ POS TERMINAL ════════════════════════════════════════════════════
function openPOS(){_cart=[];_posCurr='LRD';renderPOS();openMo('moPOS');}
function openPOSwith(pid){_cart=[];_posCurr='LRD';renderPOS();addToCart(pid);openMo('moPOS');}
function setPOSCurr(c){
  _posCurr=c;
  g('posBL').className='cb'+(c==='LRD'?' lrd':'');
  g('posBU').className='cb'+(c==='USD'?' usd':'');
  renderPOSTotal();
}
function filterPosProducts(){renderPOS();}
function renderPOS(){
  var q=(gv('posSearch')||'').toLowerCase();
  var myProds=_products.filter(function(p){return p.bid===sess.bid&&(!q||p.name.toLowerCase().includes(q));});
  var el=g('posProds');if(!el)return;
  if(!myProds.length){el.innerHTML='<div style="color:#4a6355;font-size:13px;padding:20px;text-align:center;grid-column:1/-1">No products found for your branch.</div>';return;}
  el.innerHTML=myProds.map(function(p){
    var stock=+p.qty||0,oos=stock<=0,low=stock<=(+p.min_qty||5)&&!oos;
    var price=_posCurr==='USD'?(p.price_usd||null):p.price_lrd;
    if(!price&&_posCurr==='USD')return'';
    return'<div onclick="'+(oos?'toast(\'Out of stock\',\'er\')':'addToCart(\''+p.id+'\')')+'" style="background:'+(oos?'var(--off)':'var(--white)')+';border:1.5px solid '+(oos?'var(--border)':'var(--border2)')+';border-radius:10px;padding:10px;cursor:'+(oos?'not-allowed':'pointer')+';opacity:'+(oos?'0.4':'1')+';transition:all 0.15s">' +
      '<div style="font-size:11px;font-weight:600;color:var(--ink);margin-bottom:3px;line-height:1.3">'+esc(p.name)+'</div>'+
      '<div style="font-family:\'JetBrains Mono\',monospace;font-size:13px;color:var(--g500);font-weight:500">'+fA(price,_posCurr)+'</div>'+
      '<div style="font-size:10px;color:'+(oos?'var(--red)':low?'var(--amber)':'#4a6355')+';margin-top:2px">'+(oos?'Out':low?'Low: '+stock:stock+' in stock')+'</div>'+
      '</div>';
  }).join('');
}
function addToCart(pid){
  var p=_products.find(function(x){return x.id===pid;});if(!p)return;
  var stock=+p.qty||0;if(stock<=0){toast('Out of stock','er');return;}
  var ci=_cart.findIndex(function(c){return c.pid===pid;});
  if(ci>-1){if(_cart[ci].qty>=stock){toast('Max stock reached','er');return;}_cart[ci].qty++;}
  else{var price=_posCurr==='USD'?(+p.price_usd||0):(+p.price_lrd||0);_cart.push({pid:pid,name:p.name,price:price,qty:1,unit:p.unit||'',max:stock});}
  renderCartPanel();
}
function removeFromCart(pid){_cart=_cart.filter(function(c){return c.pid!==pid;});renderCartPanel();}
function changeQty(pid,delta){
  var ci=_cart.findIndex(function(c){return c.pid===pid;});if(ci<0)return;
  var p=_products.find(function(x){return x.id===pid;});
  var maxStock=p?+p.qty:999;
  _cart[ci].qty+=delta;
  if(_cart[ci].qty<=0)_cart.splice(ci,1);
  else if(_cart[ci].qty>maxStock){_cart[ci].qty=maxStock;toast('Max stock reached','er');}
  renderCartPanel();
}
function clearCart(){_cart=[];renderCartPanel();}
function setQty(pid,input){
  var val=parseInt(input.value)||1;
  var ci=_cart.findIndex(function(c){return c.pid===pid;});if(ci<0)return;
  var p=_products.find(function(x){return x.id===pid;});
  var maxStock=p?+p.qty:999;
  if(val<1)val=1;
  if(val>maxStock){val=maxStock;toast('Max stock reached','er');}
  _cart[ci].qty=val;input.value=val;
  renderPOSTotal();
}
function renderCartPanel(){
  var el=g('posCart');if(!el)return;
  if(!_cart.length){el.innerHTML='<div style="text-align:center;color:#4a6355;font-size:12px;padding:28px 0;line-height:1.7">Cart is empty<br>Click a product to add</div>';renderPOSTotal();return;}
  el.innerHTML=_cart.map(function(c){
    return'<div style="background:var(--white);border:1px solid var(--border);border-radius:8px;padding:8px 10px;margin-bottom:6px">'+
      '<div style="font-size:11px;font-weight:600;color:var(--ink);margin-bottom:5px">'+esc(c.name)+'</div>'+
      '<div style="display:flex;align-items:center;gap:6px">'+
      '<div style="display:flex;align-items:center;gap:3px">'+
      '<button onclick="changeQty(\''+c.pid+'\',-1)" style="width:22px;height:22px;border-radius:5px;border:1px solid var(--border);background:var(--off);color:var(--ink);cursor:pointer;font-size:13px">−</button>'+
      '<input type="number" min="1" max="\'+c.max+\'" value="\'+c.qty+\'" oninput="setQty(\\\'\'+c.pid+\'\\\',this)" onclick="this.select()" style="width:46px;height:22px;border-radius:5px;border:1px solid var(--border);background:var(--white);color:var(--ink);font-family:\\\'JetBrains Mono\\\',monospace;font-size:12px;font-weight:600;text-align:center;padding:0 2px">'+
      '<button onclick="changeQty(\''+c.pid+'\',1)" style="width:22px;height:22px;border-radius:5px;border:1px solid var(--border);background:var(--off);color:var(--ink);cursor:pointer;font-size:13px">+</button>'+
      '</div>'+
      '<span style="font-family:\'JetBrains Mono\',monospace;font-size:12px;color:var(--g500);margin-left:auto;font-weight:600">'+fA(c.price*c.qty,_posCurr)+'</span>'+
      '<button onclick="removeFromCart(\''+c.pid+'\')" style="background:none;border:none;color:var(--red);cursor:pointer;font-size:14px;padding:0 2px;line-height:1">✕</button>'+
      '</div></div>';
  }).join('');
  renderPOSTotal();
}
function renderPOSTotal(){
  var total=_cart.reduce(function(s,c){return s+c.price*c.qty;},0);
  var cnt=_cart.reduce(function(s,c){return s+c.qty;},0);
  var te=g('posTotalAmt'),tic=g('posItemCount');
  if(te)te.textContent=fA(total,_posCurr);
  if(tic)tic.textContent=cnt;
}
async function completeSale(){
  if(!_cart.length){toast('Cart is empty','er');return;}
  var total=_cart.reduce(function(s,c){return s+c.price*c.qty;},0);
  var customer=gv('posCustName').trim()||'Walk-in';
  var btn=g('posSaveBtn');btn.disabled=true;btn.innerHTML='<span class="spinner"></span> Processing...';
  try{
    var invNo='INV-'+Date.now().toString(36).toUpperCase();
    var ivRec={id:uid(),inv_no:invNo,bid:sess.bid,date:td(),customer:customer,items:JSON.stringify(_cart),total:total,currency:_posCurr,cashier:sess.name,at:new Date().toISOString()};
    await sbInsert('invoices',ivRec);_invoices.unshift(ivRec);
    var stockUpdates=_cart.map(function(c){
      var p=_products.find(function(x){return x.id===c.pid;});
      if(p){var newQ=Math.max(0,(+p.qty||0)-c.qty);p.qty=newQ;return sbUpdate('products',c.pid,{qty:newQ});}
      return Promise.resolve();
    });
    await Promise.all(stockUpdates);
    // POS sales are tracked via invoices — no duplicate sales record needed
    toast('Sale complete! Invoice: '+invNo,'ok');
    closeMo('moPOS');
    setTimeout(function(){printInvoice(ivRec.id);},400);
    killC();rPage(curPage);
  }catch(e){toast('Sale failed: '+e.message,'er');}
  btn.disabled=false;btn.innerHTML='✓ Complete Sale';
}

// ══ INVOICE PRINT ═══════════════════════════════════════════════════
function printInvoice(invId){
  var iv=_invoices.find(function(x){return x.id===invId;});if(!iv)return;
  var bm={};_branches.forEach(function(b){bm[b.id]=b.name;});
  var items=[];try{items=JSON.parse(iv.items)||[];}catch(e){}
  var bname=bm[iv.bid]||'Winner Pharmaceutical';
  var branch=_branches.find(function(b){return b.id===iv.bid;});
  var bloc=branch?branch.loc:'';
  var rows=items.map(function(it,i){
    return'<tr><td style="padding:9px 12px;border-bottom:1px solid #e5f0e8">'+(i+1)+'</td>'+
      '<td style="padding:9px 12px;border-bottom:1px solid #e5f0e8">'+esc(it.name)+(it.unit?' ('+esc(it.unit)+')':'')+'</td>'+
      '<td style="padding:9px 12px;border-bottom:1px solid #e5f0e8;text-align:center">'+it.qty+'</td>'+
      '<td style="padding:9px 12px;border-bottom:1px solid #e5f0e8;text-align:right">'+fA(it.price,iv.currency)+'</td>'+
      '<td style="padding:9px 12px;border-bottom:1px solid #e5f0e8;text-align:right;font-weight:600;color:#1e7543">'+fA(it.price*it.qty,iv.currency)+'</td></tr>';
  }).join('');
  var logoBase64=g('brandLogoImg')?g('brandLogoImg').src:'';
  var logoHtml=logoBase64?'<img src="'+logoBase64+'" style="width:60px;height:60px;object-fit:contain;border-radius:10px;margin-right:14px">':'';
  var html='<div class="inv-print-wrap">'+
    '<div class="inv-rx">Rx INVOICE</div>'+
    '<div class="inv-hd"><div style="display:flex;align-items:center">'+logoHtml+
    '<div><div class="inv-logo">Winner Pharmaceutical</div>'+
    '<div class="inv-sub">'+esc(bname)+(bloc?' · '+esc(bloc):'')+'</div>'+
    '</div></div><div class="inv-meta">'+
    '<div style="font-size:17px;font-weight:700;color:#1e7543">'+esc(iv.inv_no||invId.slice(-6).toUpperCase())+'</div>'+
    '<div>Date: <strong>'+iv.date+'</strong></div>'+
    '<div>Cashier: '+esc(iv.cashier||'—')+'</div>'+
    '</div></div>'+
    '<div style="font-size:13px;margin-bottom:16px;padding:10px 14px;background:#f0faf4;border-radius:8px"><strong>Customer:</strong> '+esc(iv.customer||'Walk-in')+'</div>'+
    '<table style="width:100%;border-collapse:collapse;font-size:13px">'+
    '<thead><tr style="background:#f0faf4"><th style="padding:9px 12px;text-align:left;font-size:10px;letter-spacing:0.8px;text-transform:uppercase;color:#5a8a6a;border-bottom:2px solid #d0e8d9">#</th>'+
    '<th style="padding:9px 12px;text-align:left;font-size:10px;letter-spacing:0.8px;text-transform:uppercase;color:#5a8a6a;border-bottom:2px solid #d0e8d9">Product</th>'+
    '<th style="padding:9px 12px;text-align:center;font-size:10px;letter-spacing:0.8px;text-transform:uppercase;color:#5a8a6a;border-bottom:2px solid #d0e8d9">Qty</th>'+
    '<th style="padding:9px 12px;text-align:right;font-size:10px;letter-spacing:0.8px;text-transform:uppercase;color:#5a8a6a;border-bottom:2px solid #d0e8d9">Unit Price</th>'+
    '<th style="padding:9px 12px;text-align:right;font-size:10px;letter-spacing:0.8px;text-transform:uppercase;color:#5a8a6a;border-bottom:2px solid #d0e8d9">Total</th></tr></thead>'+
    '<tbody>'+rows+'</tbody></table>'+
    '<div style="text-align:right;padding-top:14px">'+
    '<div style="display:flex;justify-content:space-between;max-width:220px;margin-left:auto;font-size:13px;margin-bottom:4px;color:#5a8a6a"><span>Currency:</span><span>'+iv.currency+'</span></div>'+
    '<div style="display:flex;justify-content:space-between;max-width:220px;margin-left:auto;font-size:18px;font-weight:700;border-top:2px solid #1e7543;padding-top:8px;margin-top:8px;color:#1e7543"><span>TOTAL</span><span>'+fA(iv.total,iv.currency)+'</span></div></div>'+
    '<div style="margin-top:28px;text-align:center;font-size:11px;color:#8ab89a;border-top:1px solid #d0e8d9;padding-top:14px">Thank you for choosing Winner Pharmaceutical · '+esc(bname)+' · Your health is our priority</div>'+
    '</div>';
  var wrap=g('invoicePrint');wrap.style.display='block';wrap.innerHTML=html;
  window.print();
  setTimeout(function(){wrap.style.display='none';},1000);
}

// ══ SALE / EXPENSE MODALS ════════════════════════════════════════════
function openMo(id){g(id).className='mo on';}
function closeMo(id){g(id).className='mo';}
function setSC(c){sCurr=c;g('sBL').className='cb'+(c==='LRD'?' lrd':'');g('sBU').className='cb'+(c==='USD'?' usd':'');g('sSy').textContent=sy(c);}
function setEC(c){eCurr=c;g('eBL').className='cb'+(c==='LRD'?' lrd':'');g('eBU').className='cb'+(c==='USD'?' usd':'');g('eSy').textContent=sy(c);}
function openSM(){editId=null;g('moST').textContent='Record Daily Sales';g('sD').value=td();g('sAm').value='';setSC('LRD');openMo('moS');}
function openES(id){
  var s=_sales.find(function(x){return x.id===id;});if(!s)return;
  editId=id;g('moST').textContent='Edit Sale';g('sD').value=s.date;g('sAm').value=s.amount;setSC(s.currency||'LRD');openMo('moS');
}
async function saveSale(){
  var date=g('sD').value,amt=parseFloat(g('sAm').value);
  if(!date||isNaN(amt)||amt<=0){toast('Please fill in all fields.','er');return;}
  var bid=sess.bid;if(!bid){toast('No branch.','er');return;}
  var btn=g('saveSBtn');btn.disabled=true;btn.textContent='Saving...';
  try{
    if(editId){
      await sbUpdate('sales',editId,{date:date,amount:amt,currency:sCurr});
      var i=_sales.findIndex(function(s){return s.id===editId;});
      if(i>-1)_sales[i]=Object.assign(_sales[i],{date:date,amount:amt,currency:sCurr});
      toast('Sale updated.','ok');
    }else{
      var rec={id:uid(),bid:bid,date:date,amount:amt,currency:sCurr,at:new Date().toISOString()};
      await sbInsert('sales',rec);_sales.unshift(rec);toast('Sale recorded!','ok');
    }
    closeMo('moS');killC();rPage(curPage);
  }catch(e){toast('Save failed: '+e.message,'er');}
  btn.disabled=false;btn.textContent='Save Sale';
}
function openEM(){editId=null;g('moET').textContent='Log Expense';g('eD').value=td();g('eC').value='';g('eDe').value='';g('eAm').value='';setEC('LRD');openMo('moE');}
function openEE(id){
  var e=_expenses.find(function(x){return x.id===id;});if(!e)return;
  editId=id;g('moET').textContent='Edit Expense';g('eD').value=e.date;g('eC').value=e.cat;g('eDe').value=e.notes||'';g('eAm').value=e.amount;setEC(e.currency||'LRD');openMo('moE');
}
async function saveExp(){
  var date=g('eD').value,cat=g('eC').value,desc=g('eDe').value.trim(),amt=parseFloat(g('eAm').value);
  if(!date||!cat||isNaN(amt)||amt<=0){toast('Fill in all required fields.','er');return;}
  var bid=sess.bid;if(!bid){toast('No branch.','er');return;}
  var btn=g('saveEBtn');btn.disabled=true;btn.textContent='Saving...';
  try{
    if(editId){
      await sbUpdate('expenses',editId,{date:date,cat:cat,notes:desc,amount:amt,currency:eCurr});
      var i=_expenses.findIndex(function(e){return e.id===editId;});
      if(i>-1)_expenses[i]=Object.assign(_expenses[i],{date:date,cat:cat,notes:desc,amount:amt,currency:eCurr});
      toast('Expense updated.','ok');
    }else{
      var rec={id:uid(),bid:sess.bid,date:date,cat:cat,notes:desc,amount:amt,currency:eCurr,at:new Date().toISOString()};
      await sbInsert('expenses',rec);_expenses.unshift(rec);toast('Expense logged!','ok');
    }
    closeMo('moE');killC();rPage(curPage);
  }catch(e){toast('Save failed: '+e.message,'er');}
  btn.disabled=false;btn.textContent='Save Expense';
}

// ══ BRANCH CRUD ═════════════════════════════════════════════════════
function openBM(){editId=null;g('moBrT').textContent='Add Branch';g('brNm').value='';g('brLo').value='';g('brMg').value='';g('brPn').value='1234';openMo('moBr');}
function editBM(id){
  var b=_branches.find(function(x){return x.id===id;});if(!b)return;
  editId=id;g('moBrT').textContent='Edit Branch';g('brNm').value=b.name;g('brLo').value=b.loc;g('brMg').value=b.mgr;g('brPn').value=b.pin;openMo('moBr');
}
async function saveBranch(){
  var name=gv('brNm').trim(),loc=gv('brLo').trim(),mgr=gv('brMg').trim(),pin=gv('brPn').trim()||'1234';
  if(!name){toast('Branch name required.','er');return;}
  try{
    if(editId){
      await sbUpdate('branches',editId,{name:name,loc:loc,mgr:mgr,pin:pin});
      var i=_branches.findIndex(function(b){return b.id===editId;});
      if(i>-1)_branches[i]=Object.assign(_branches[i],{name:name,loc:loc,mgr:mgr,pin:pin});
      toast('Branch updated.','ok');
    }else{
      var rec={id:uid(),name:name,loc:loc,mgr:mgr,pin:pin};
      await sbInsert('branches',rec);_branches.push(rec);toast('Branch added.','ok');
    }
    closeMo('moBr');fillBranchSel();rMB();
  }catch(e){toast('Save failed: '+e.message,'er');}
}

// ══ DELETE ══════════════════════════════════════════════════════════
function askD(id,type){delId=id;delType=type;
  var dlg=g('cdlg');
  var isInv=type==='inv';
  dlg.querySelector('[id="cdlgTitle"]')?g('cdlgTitle').textContent=(isInv?'Delete this invoice?':'Delete this record?'):null;
  dlg.querySelector('[id="cdlgSub"]')?g('cdlgSub').textContent=(isInv?'This permanently removes the invoice. Stock will NOT be restored. Use Void to restore stock.':'This action cannot be undone.'):null;
  dlg.className='cdlg on';
}
function closeC(){g('cdlg').className='cdlg';delId=null;delType=null;}
async function doDelete(){
  try{
    if(delType==='sl'){await sbDelete('sales',delId);_sales=_sales.filter(function(x){return x.id!==delId;});toast('Sale deleted.','ok');}
    else if(delType==='ex'){await sbDelete('expenses',delId);_expenses=_expenses.filter(function(x){return x.id!==delId;});toast('Expense deleted.','ok');}
    else if(delType==='br'){
      if(_branches.length<=1){toast('Cannot delete last branch.','er');closeC();return;}
      await sbDelete('branches',delId);
      _branches=_branches.filter(function(x){return x.id!==delId;});
      _sales=_sales.filter(function(x){return x.bid!==delId;});
      _expenses=_expenses.filter(function(x){return x.bid!==delId;});
      fillBranchSel();toast('Branch deleted.','ok');
    }else if(delType==='pr'){await sbDelete('products',delId);_products=_products.filter(function(x){return x.id!==delId;});toast('Product deleted.','ok');}
    else if(delType==='inv'){
      await sbDelete('invoices',delId);
      _invoices=_invoices.filter(function(x){return x.id!==delId;});
      toast('Invoice deleted.','ok');
    }
    else if(delType==='cr'){
      await sbDelete('credits',delId);
      _credits=_credits.filter(function(x){return x.id!==delId;});
      toast('Credit record deleted.','ok');
    }
    closeC();killC();rPage(curPage);
  }catch(e){toast('Delete failed: '+e.message,'er');closeC();}
}

// ── VOID / REVERSE ───────────────────────────────────────────────────
var _voidId=null;
function askVoid(id){
  _voidId=id;
  var iv=_invoices.find(function(x){return x.id===id;});
  if(!iv)return;
  var invNo=iv.inv_no||iv.id.slice(-6).toUpperCase();
  if(!confirm('Void invoice '+invNo+'?\nThis will mark it as VOID and restore stock for all items.'))return;
  doVoid(id);
}
async function doVoid(id){
  var iv=_invoices.find(function(x){return x.id===id;});if(!iv)return;
  try{
    // Restore stock for each item
    var items=[];try{items=JSON.parse(iv.items)||[];}catch(e){}
    var restores=items.map(function(ci){
      var p=_products.find(function(x){return x.id===ci.pid;});
      if(p){var nq=(+p.qty||0)+(+ci.qty||0);p.qty=nq;return sbUpdate('products',ci.pid,{qty:nq});}
      return Promise.resolve();
    });
    await Promise.all(restores);
    // Mark invoice as voided
    await sbUpdate('invoices',id,{voided:true});
    var i=_invoices.findIndex(function(x){return x.id===id;});
    if(i>-1)_invoices[i].voided=true;
    toast('Invoice voided. Stock restored.','ok');
    killC();rPage(curPage);
  }catch(e){toast('Void failed: '+e.message,'er');}
}
async function doUnvoid(id){
  var iv=_invoices.find(function(x){return x.id===id;});if(!iv)return;
  var invNo=iv.inv_no||iv.id.slice(-6).toUpperCase();
  if(!confirm('Reverse void on invoice '+invNo+'?\nThis will mark it as active again. Stock will NOT be re-deducted automatically.'))return;
  try{
    await sbUpdate('invoices',id,{voided:false});
    var i=_invoices.findIndex(function(x){return x.id===id;});
    if(i>-1)_invoices[i].voided=false;
    toast('Invoice '+invNo+' reversed — now active again.','ok');
    killC();rPage(curPage);
  }catch(e){toast('Reverse failed: '+e.message,'er');}
}

// ══ EXPORTS ═════════════════════════════════════════════════════════
function expAd(type){
  var bm={};_branches.forEach(function(b){bm[b.id]=b.name;});
  var rows,fn;
  if(type==='sl'){var from=gv('asF')||'',to=gv('asT')||'';var d=_sales.filter(function(s){return(!from||s.date>=from)&&(!to||s.date<=to);});rows=[['Date','Branch','Currency','Amount']].concat(d.map(function(s){return[s.date,bm[s.bid]||'',s.currency,s.amount];}));fn='all_sales.csv';}
  else if(type==='ex'){rows=[['Date','Branch','Category','Currency','Amount']].concat(_expenses.map(function(e){return[e.date,bm[e.bid]||'',e.cat,e.currency,e.amount];}));fn='all_expenses.csv';}
  else{rows=[['Type','Date','Branch','Currency','Amount']].concat(_sales.map(function(s){return['Sale',s.date,bm[s.bid]||'',s.currency,s.amount];})).concat(_expenses.map(function(e){return['Expense',e.date,bm[e.bid]||'',e.currency,e.amount];}));fn='report.csv';}
  dlCSV(rows,fn);
}
function dlCSV(rows,fn){
  var csv=rows.map(function(r){return r.map(function(c){return'"'+String(c||'').replace(/"/g,'""')+'"';}).join(',');}).join('\n');
  var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download=fn;a.click();
  toast('Exported!','ok');
}

// ══ UTILS ════════════════════════════════════════════════════════════
function killC(){Object.keys(charts).forEach(function(k){try{charts[k].destroy();}catch(e){}});charts={};}
function toast(msg,type){
  var w=g('tW'),t=document.createElement('div');
  t.className='tst '+(type||'ok');
  t.innerHTML='<span class="ti">'+(type==='er'?'✕':'✓')+'</span><span class="tst-msg">'+esc(msg)+'</span>';
  w.appendChild(t);
  setTimeout(function(){if(t.parentNode)t.parentNode.removeChild(t);},3500);
}

document.addEventListener('keydown',function(e){
  if(e.key==='Escape'){['moS','moE','moBr','moProd','moRestock','moPOS','moCrPay','moImport'].forEach(function(id){var el=g(id);if(el)el.className='mo';});g('cdlg').className='cdlg';}
});
['moS','moE','moBr','moProd','moRestock','moPOS','moCrPay','moImport'].forEach(function(id){
  var el=g(id);if(el)el.addEventListener('click',function(e){if(e.target===this)this.className='mo';});
});
g('cdlg').addEventListener('click',function(e){if(e.target===this)this.className='cdlg';});
g('lBtn').addEventListener('click',doLogin);
document.querySelectorAll('.fi').forEach(function(inp){inp.addEventListener('keydown',function(e){if(e.key==='Enter')doLogin();});});

if(window.location.hash==='#admin'){
  lRole='admin';g('aForm').style.display='block';g('mForm').style.display='none';
  var hint=document.querySelector('.lhint');if(hint)hint.textContent='Admin access.';
}
window.addEventListener('hashchange',function(){
  if(window.location.hash==='#admin'){lRole='admin';g('aForm').style.display='block';g('mForm').style.display='none';}
  else{lRole='manager';g('aForm').style.display='none';g('mForm').style.display='block';}
});

fillBranchSel();
// ── Excel Import ─────────────────────────────────────────────────────────
var _impRows=[];
var _COL_MAP={
  'name':['name','product','product name','item','item name','medicine','drug'],
  'cat':['cat','category','type','class','group'],
  'unit':['unit','uom','measure','form','dosage form'],
  'price_lrd':['price_lrd','price lrd','lrd price','lrd','price (lrd)','selling price lrd','cost lrd'],
  'price_usd':['price_usd','price usd','usd price','usd','price (usd)','selling price usd','cost usd'],
  'qty':['qty','quantity','stock','stock qty','on hand','current stock'],
  'min_qty':['min_qty','min qty','minimum qty','reorder level','min stock','minimum stock'],
  'notes':['notes','note','description','desc','remarks'],
  'branch':['branch','branch name','location','store','branch id']
};
function openImport(){
  var opts='<option value="">— Select Branch —</option>'+_branches.map(function(b){return'<option value="'+b.id+'">'+esc(b.name)+'</option>';}).join('');
  g('impBranch').innerHTML=opts;
  g('impStep1').style.display='';g('impStep2').style.display='none';
  g('impBackBtn').style.display='none';g('impDoBtn').style.display='none';
  g('impFile').value='';_impRows=[];
  openMo('moImport');
}
function impBack(){
  g('impStep1').style.display='';g('impStep2').style.display='none';
  g('impBackBtn').style.display='none';g('impDoBtn').style.display='none';
  g('impFile').value='';_impRows=[];
}
function mapCol(header){
  var h=(header||'').toString().toLowerCase().trim();
  for(var field in _COL_MAP){
    if(_COL_MAP[field].indexOf(h)>-1)return field;
  }
  return null;
}
function parseCSVRows(text){
  var lines=text.split(/\r?\n/);
  return lines.map(function(line){
    var cols=[],cur='',inQ=false;
    for(var i=0;i<line.length;i++){
      var c=line[i];
      if(c==='"'){if(inQ&&line[i+1]==='"'){cur+='"';i++;}else{inQ=!inQ;}}
      else if(c===','&&!inQ){cols.push(cur);cur='';}
      else{cur+=c;}
    }
    cols.push(cur);
    return cols;
  }).filter(function(r){return r.length>1||r[0]!=='';});
}
function parseXLSXRows(ab){
  // Minimal XLSX reader: extracts shared strings + sheet data from ZIP
  var bytes=new Uint8Array(ab);
  function readZip(b){
    var files={};var pos=0;
    while(pos<b.length-4){
      if(b[pos]===0x50&&b[pos+1]===0x4B&&b[pos+2]===0x03&&b[pos+3]===0x04){
        var comp=b[pos+8]|(b[pos+9]<<8);
        var csize=(b[pos+18])|(b[pos+19]<<8)|(b[pos+20]<<16)|(b[pos+21]<<24);
        var usize=(b[pos+22])|(b[pos+23]<<8)|(b[pos+24]<<16)|(b[pos+25]<<24);
        var fnlen=(b[pos+26])|(b[pos+27]<<8);
        var exlen=(b[pos+28])|(b[pos+29]<<8);
        var fname='';for(var i=0;i<fnlen;i++)fname+=String.fromCharCode(b[pos+30+i]);
        var dataStart=pos+30+fnlen+exlen;
        var raw=b.slice(dataStart,dataStart+csize);
        if(comp===0){files[fname]=raw;}
        else if(comp===8){try{files[fname]=pako_inflate(raw);}catch(e){files[fname]=raw;}}
        pos=dataStart+csize;
      }else{pos++;}
    }
    return files;
  }
  function u8toString(u8){
    var s='';for(var i=0;i<u8.length;i++)s+=String.fromCharCode(u8[i]);return s;
  }
  function xmlText(u8){return u8toString(u8);}
  function getTagContent(xml,tag){
    var re=new RegExp('<'+tag+'[^>]*>([\\s\\S]*?)<\/'+tag+'>','g');
    var m,out=[];while((m=re.exec(xml))!==null)out.push(m[1]);return out;
  }
  function cellVal(xml){return xml.replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'");}
  try{
    var files=readZip(bytes);
    // Get shared strings
    var ssKey=Object.keys(files).find(function(k){return k.match(/sharedStrings/i);});
    var ss=[];
    if(ssKey){
      var ssXml=xmlText(files[ssKey]);
      var siBlocks=getTagContent(ssXml,'si');
      siBlocks.forEach(function(si){
        var ts=getTagContent(si,'t');
        ss.push(ts.map(cellVal).join(''));
      });
    }
    // Get first sheet
    var shKey=Object.keys(files).find(function(k){return k.match(/xl\/worksheets\/sheet1/i);});
    if(!shKey)throw new Error('No sheet1 found');
    var shXml=xmlText(files[shKey]);
    var rowBlocks=getTagContent(shXml,'row');
    var rows=rowBlocks.map(function(rb){
      var cells=[];
      var cre=/<c\s([^>]*)>([\s\S]*?)<\/c>/g;var cm;
      while((cm=cre.exec(rb))!==null){
        var attr=cm[1],inner=cm[2];
        var colMatch=attr.match(/r="([A-Z]+)\d+"/);
        var col=colMatch?colMatch[1]:'A';
        var colIdx=col.split('').reduce(function(a,c){return a*26+(c.charCodeAt(0)-64);},0)-1;
        var t=attr.match(/t="(\w)"/);
        var vMatch=inner.match(/<v>([^<]*)<\/v>/);
        var v=vMatch?vMatch[1]:'';
        if(t&&t[1]==='s')v=ss[parseInt(v)]||'';
        else if(t&&t[1]==='inlineStr'){var tM=inner.match(/<t>([^<]*)<\/t>/);v=tM?cellVal(tM[1]):'';}
        cells[colIdx]=v;
      }
      // fill gaps
      var out=[];for(var i=0;i<=Math.max.apply(null,cells.map(function(_,i){return i;})||[0]);i++)out.push(cells[i]||'');
      return out;
    });
    return rows;
  }catch(e){throw new Error('XLSX parse error: '+e.message);}
}
function impProcessRows(rows){
  if(!rows||rows.length<2){toast('File appears empty or has no data rows.','er');return;}
  var headers=rows[0].map(function(h){return(h||'').toString().trim();});
  var colIdx={};
  headers.forEach(function(h,i){var f=mapCol(h);if(f)colIdx[f]=i;});
  var branchColIdx=-1;
  headers.forEach(function(h,i){if(['branch','branch name','location','store'].indexOf(h.toLowerCase().trim())>-1)branchColIdx=i;});
  _impRows=[];var errs=[];
  for(var r=1;r<rows.length;r++){
    var row=rows[r];
    var isEmpty=row.every(function(c){return(c||'').toString().trim()==='';});
    if(isEmpty)continue;
    var name=(colIdx.name!==undefined)?(row[colIdx.name]||'').toString().trim():'';
    if(!name){errs.push('Row '+(r+1)+': missing product name');continue;}
    var prL=colIdx.price_lrd!==undefined?parseFloat(row[colIdx.price_lrd])||0:0;
    var prU=colIdx.price_usd!==undefined?(parseFloat(row[colIdx.price_usd])||null):null;
    var qty=colIdx.qty!==undefined?parseInt(row[colIdx.qty])||0:0;
    var minQ=colIdx.min_qty!==undefined?parseInt(row[colIdx.min_qty])||5:5;
    var cat=colIdx.cat!==undefined?(row[colIdx.cat]||'').toString().trim():'Other';
    var unit=colIdx.unit!==undefined?(row[colIdx.unit]||'').toString().trim():'';
    var notes=colIdx.notes!==undefined?(row[colIdx.notes]||'').toString().trim():'';
    var branchHint=branchColIdx>-1?(row[branchColIdx]||'').toString().trim():'';
    _impRows.push({name:name,cat:cat,unit:unit,price_lrd:prL,price_usd:prU,qty:qty,min_qty:minQ,notes:notes,branchHint:branchHint});
  }
  var thead=g('impThead'),tbody=g('impTbody');
  thead.innerHTML='<tr>'+['#','Name','Category','Unit','Price LRD','Price USD','Qty','Min Qty','Notes','Branch Hint'].map(function(h){return'<th style="padding:7px 10px;text-align:left;font-size:11px;color:var(--g600);white-space:nowrap">'+h+'</th>';}).join('')+'</tr>';
  tbody.innerHTML=_impRows.slice(0,50).map(function(r,i){
    return'<tr style="border-bottom:1px solid #e5f0e8">'+
      '<td style="padding:6px 10px;color:#888">'+(i+1)+'</td>'+
      '<td style="padding:6px 10px;font-weight:600">'+esc(r.name)+'</td>'+
      '<td style="padding:6px 10px">'+esc(r.cat)+'</td>'+
      '<td style="padding:6px 10px">'+esc(r.unit)+'</td>'+
      '<td style="padding:6px 10px;color:var(--g600)">'+fL(r.price_lrd)+'</td>'+
      '<td style="padding:6px 10px;color:var(--blue)">'+(r.price_usd?fU(r.price_usd):'—')+'</td>'+
      '<td style="padding:6px 10px">'+r.qty+'</td>'+
      '<td style="padding:6px 10px">'+r.min_qty+'</td>'+
      '<td style="padding:6px 10px;color:#888;max-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc(r.notes)+'</td>'+
      '<td style="padding:6px 10px;font-size:11px;color:#888">'+esc(r.branchHint)+'</td>'+
      '</tr>';
  }).join('')+(_impRows.length>50?'<tr><td colspan="10" style="padding:8px;text-align:center;color:#888;font-size:12px">… and '+(_impRows.length-50)+' more rows</td></tr>':'');
  var errDiv=g('impErrors');
  if(errs.length){errDiv.style.display='';errDiv.innerHTML='<strong>⚠ Skipped rows:</strong><br>'+errs.join('<br>');}
  else{errDiv.style.display='none';}
  g('impInfo').innerHTML='<strong>'+_impRows.length+'</strong> products ready to import'+(errs.length?' · <span style="color:var(--red)">'+errs.length+' rows skipped</span>':'')+'<span style="color:#888;margin-left:8px;font-size:11px">(showing first 50)</span>';
  g('impStep1').style.display='none';g('impStep2').style.display='';
  g('impBackBtn').style.display='';g('impDoBtn').style.display='';
}
function handleImportFile(inp){
  var file=inp.files[0];if(!file)return;
  var isCSV=file.name.toLowerCase().endsWith('.csv');
  var reader=new FileReader();
  if(isCSV){
    reader.onload=function(e){
      try{var rows=parseCSVRows(e.target.result);impProcessRows(rows);}
      catch(ex){toast('Error reading CSV: '+ex.message,'er');}
    };
    reader.readAsText(file);
  }else{
    reader.onload=function(e){
      try{var rows=parseXLSXRows(e.target.result);impProcessRows(rows);}
      catch(ex){toast('Could not parse XLSX. Please save as CSV and try again.','er');console.error(ex);}
    };
    reader.readAsArrayBuffer(file);
  }
}
async function doImport(){
  var bid=gv('impBranch');
  if(!bid){toast('Please select a branch.','er');return;}
  if(!_impRows||!_impRows.length){toast('No rows to import.','er');return;}
  var doUpdate=g('impUpdate').checked;
  var btn=g('impDoBtn');btn.disabled=true;btn.textContent='Importing...';
  var added=0,updated=0,failed=0;
  var existingNames={};
  _products.filter(function(p){return p.bid===bid;}).forEach(function(p){existingNames[p.name.toLowerCase()]=p;});
  for(var i=0;i<_impRows.length;i++){
    var r=_impRows[i];
    try{
      var existing=doUpdate?existingNames[r.name.toLowerCase()]:null;
      if(existing){
        var patch={cat:r.cat||existing.cat,unit:r.unit||existing.unit,price_lrd:r.price_lrd||existing.price_lrd,qty:r.qty!=null?r.qty:existing.qty,min_qty:r.min_qty||existing.min_qty,notes:r.notes||existing.notes};
        if(r.price_usd)patch.price_usd=r.price_usd;
        await sbUpdate('products',existing.id,patch);
        Object.assign(existing,patch);
        updated++;
      }else{
        var rec={id:uid(),name:r.name,cat:r.cat||'Other',unit:r.unit||'',price_lrd:r.price_lrd||0,price_usd:r.price_usd||null,bid:bid,qty:r.qty||0,min_qty:r.min_qty||5,notes:r.notes||'',at:new Date().toISOString()};
        await sbInsert('products',rec);_products.push(rec);
        added++;
      }
    }catch(ex){failed++;console.error('Import row failed',r.name,ex);}
  }
  btn.disabled=false;btn.textContent='✓ Import Products';
  var msg='Import done: '+added+' added, '+updated+' updated'+(failed?' · '+failed+' failed':'');
  toast(msg,'ok');
  closeMo('moImport');rPage(curPage);
}
function downloadImportTemplate(){
  var rows=[
    ['name','category','unit','price_lrd','price_usd','qty','min_qty','notes','branch'],
    ['Paracetamol 500mg','Analgesics','Tablet','25','','100','20','','Pipeline'],
    ['Amoxicillin 250mg','Antibiotics','Capsule','80','2.5','50','10','','Ganta'],
    ['Vitamin C 1000mg','Vitamins & Supplements','Tablet','45','','200','30','','']
  ];
  var csv=rows.map(function(r){return r.map(function(c){return'"'+String(c).replace(/"/g,'""')+'"';}).join(',');}).join('\r\n');
  var blob=new Blob([csv],{type:'text/csv'});
  var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='winner_inventory_template.csv';a.click();
}