// ============================================================
//  🗳️ CLASS VOTE — live phone voting for any class
//  Needs its own Google Apps Script project.
//
//  Teacher screen = web app link + ?host=1   (asks for the PIN)
//  Students       = scan the QR code on the teacher screen
//
//  A new vote needs NO code: click "🆕 New vote" on the teacher screen
//  and type or paste one line per question:
//     Best laugh                                  -> students vote for a PERSON
//     Would you rather...? | Fly | Be invisible   -> students vote for a CHOICE (2 to 8)
//
//  Changed this code? Deploy > Manage deployments > ✏️ > New version > Deploy.
//  That keeps the same link, bookmark and QR code.
//    Execute as: Me      Who has access: Anyone
// ============================================================

var HOST_PIN = 'CHANGE_ME';   // the teacher screen stays locked until you change this

// The link in the QR code. If you make a brand-new deployment, paste its /exec link here.
var JOIN_URL = '';   // paste your own web app /exec link here after your first deployment

var SETS = [
  { title: '⭐ Class Awards', ideas: true, lines: [
    '🤣 Best laugh', '💛 Kindest friend', '🎨 Best artist', '🙋 Bravest English speaker', '🎤 Best singer',
    '🏃 Fastest runner', '🍜 Always hungry', '🦸 Most likely to save the world'].join('\n') },
  { title: '🏆 Senior Awards', ideas: true, lines: [
    '⏰ Most likely to be late to their own wedding', '😂 Most likely to become a meme', '💰 Most likely to become a millionaire',
    '😴 Best at sleeping in class', '🎤 Most likely to be famous', '🍜 Most likely to open a restaurant', '🤣 Best laugh',
    '💛 Kindest heart', '🌍 Most likely to travel the whole world', '🧑‍🏫 Most likely to come back as a teacher'].join('\n') },
  { title: '🤔 Would You Rather?', ideas: true, lines: [
    'Would you rather...? | 🦅 Fly | 👻 Be invisible', 'Would you rather...? | 🍕 Only eat pizza | 🍜 Only eat noodles',
    'Would you rather...? | 🏝️ Live on a beach | 🏔️ Live on a mountain', 'Would you rather...? | 📵 No phone for a week | 🍬 No sugar for a month',
    'Would you rather...? | 🦖 Meet a dinosaur | 👽 Meet an alien'].join('\n') },
  { title: '👋 Quick Check', ideas: false, lines: 'How do you feel about today\'s lesson? | 😎 Easy | 🙂 OK | 🤯 Help!' }
];

function doGet(e) {
  var host = e && e.parameter && e.parameter.host;
  var html = PAGE.replace('/*BOOT*/', function () { return 'var HOST=' + (host ? 'true' : 'false') + ',URL_=' + JSON.stringify(JOIN_URL) + ';'; });
  return HtmlService.createHtmlOutput(html).setTitle('Class Vote').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// ---------- storage: every person writes only their own key, so nobody overwrites anybody ----------
//  a_ = question   n_ = name   v_ = one person's votes   set_ = a saved vote   base = the vote now running
function P_() { return PropertiesService.getScriptProperties(); }
function clean_(s, n) { return String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n); }
function id_(s) { s = String(s || ''); if (!/^[a-z0-9]{6,24}$/.test(s)) throw new Error('Bad id'); return s; }
function pin_(p) { if (HOST_PIN === 'CHANGE_ME') throw new Error('Set your own HOST_PIN in the code first'); if (p !== HOST_PIN) throw new Error('Wrong PIN'); }
function uid_() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

// "Question | A | B" -> {t:'Question', c:['A','B']}     "Best laugh" -> {t:'Best laugh'}
function parse_(line) {
  var p = String(line || '').split('|').map(function (x) { return clean_(x, 80); }).filter(String);
  if (!p.length) return null;
  if (p.length === 2) throw new Error('"' + p[0] + '" needs 2 or more choices');
  return p.length > 2 ? { t: p[0], c: p.slice(1, 9) } : { t: p[0] };
}
function set_(o) {
  var s = { title: clean_(o && o.title, 40) || '🗳️ Class Vote', ideas: !!(o && o.ideas), lines: String(o && o.lines || '').trim() };
  if (s.lines.length > 2500) throw new Error('That list is too long. Use fewer lines.');
  if (!s.lines && !s.ideas) throw new Error('Add at least one line');
  s.lines.split('\n').forEach(parse_);
  return s;
}
function start_(o) {      // swaps in the new vote and drops old names and votes in one step; saved votes stay
  var s = set_(o), all = P_().getProperties(), n = { phase: 'add', idx: '0', open: s.ideas ? '1' : '0', base: JSON.stringify(s) }, stamp = Date.now().toString(36);
  Object.keys(all).forEach(function (k) { if (k.indexOf('set_') === 0) n[k] = all[k]; });
  s.lines.split('\n').map(parse_).filter(Boolean).forEach(function (q, i) { q.ok = true; n['a_' + stamp + (100 + i)] = JSON.stringify(q); });
  P_().setProperties(n, true);
}

function load_() {
  var all = P_().getProperties();
  if (!all.phase) { start_(SETS[0]); all = P_().getProperties(); }
  var d = { phase: all.phase, idx: Number(all.idx || 0), open: all.open !== '0', base: all.base ? JSON.parse(all.base) : SETS[0], awards: [], people: [], votes: {}, sets: [] };
  Object.keys(all).sort().forEach(function (k) {
    var b = k.slice(2);
    if (k.indexOf('a_') === 0) { var a = JSON.parse(all[k]); a.id = b; d.awards.push(a); }
    if (k.indexOf('n_') === 0) d.people.push({ id: b, n: all[k] });
    if (k.indexOf('v_') === 0) d.votes[b] = JSON.parse(all[k]);
    if (k.indexOf('set_') === 0) { var s = JSON.parse(all[k]); s.id = k.slice(4); d.sets.push(s); }
  });
  d.people.sort(function (x, y) { return x.n.localeCompare(y.n); });
  return d;
}

// Do student ideas need choices? They match the teacher's list: mostly "Question | A | B" lines -> yes.
function kind_(d) {
  var q = String(d.base.lines || '').split('\n').filter(function (x) { return x.trim(); }), c = q.filter(function (x) { return x.indexOf('|') >= 0; });
  return c.length * 2 > q.length ? 'choice' : 'person';
}
function same_(d) {        // every question worded the same ("Would you rather...?")? then fill it in for the students
  var q = String(d.base.lines || '').split('\n').filter(function (x) { return x.trim(); }).map(function (x) { return clean_(x.split('|')[0], 80); });
  return q.length > 1 && q.every(function (x) { return x === q[0]; }) ? q[0] : '';
}
function options_(d, a) {  // what can be picked for this question
  return a.c ? a.c.map(function (c, i) { return 'c' + i; }) : d.people.map(function (p) { return p.id; });
}
function tally_(d) {
  var out = {};
  d.awards.forEach(function (a) {
    var c = {}, can = options_(d, a);
    Object.keys(d.votes).forEach(function (v) { var p = d.votes[v][a.id]; if (can.indexOf(p) >= 0) c[p] = (c[p] || 0) + 1; });
    out[a.id] = Object.keys(c).map(function (p) { return [p, c[p]]; }).sort(function (x, y) { return y[1] - x[1]; });
  });
  return out;
}

// ---------- phones ----------
function phoneState(me) {
  me = id_(me);
  var d = load_(), mine = null;
  d.people.forEach(function (p) { if (p.id === me) mine = p.n; });
  return {
    title: d.base.title, phase: d.phase, open: d.open, kind: kind_(d), same: same_(d), me: mine, people: d.phase === 'vote' ? d.people : [],
    awards: d.awards.filter(function (a) { return a.ok; }).map(function (a) { return { id: a.id, t: a.t, c: a.c }; }),
    ideas: d.awards.filter(function (a) { return a.by === me; }).map(function (a) { return { id: a.id, t: a.t, c: a.c, ok: a.ok }; }),
    votes: d.votes[me] || {}
  };
}
function join(me, name) {
  me = id_(me); name = clean_(name, 24);
  if (!name) throw new Error('Type your name');
  if (load_().people.some(function (p) { return p.id !== me && p.n.toLowerCase() === name.toLowerCase(); })) throw new Error('That name is taken. Add a letter or a number.');
  P_().setProperty('n_' + me, name);
  return phoneState(me);
}
function suggest(me, text, editId, choices) {
  me = id_(me); text = clean_(String(text || '').replace(/\|/g, '/'), 80);
  var d = load_();
  if (d.phase !== 'add' || !d.open) throw new Error('Ideas are closed 🔒');
  if (!d.people.some(function (p) { return p.id === me; })) throw new Error('Join with your name first');
  if (!text) throw new Error('Type an idea first');
  var idea = { t: text, ok: false, by: me, q: Date.now() };
  if (kind_(d) === 'choice') {
    idea.c = [].concat(choices || []).slice(0, 4).map(function (x) { return clean_(String(x || '').replace(/\|/g, '/'), 40); }).filter(String);
    if (idea.c.length < 2) throw new Error('Write 2 choices');
    if (idea.c.some(function (x, i) { return idea.c.map(function (y) { return y.toLowerCase(); }).indexOf(x.toLowerCase()) !== i; })) throw new Error('Your choices are the same!');
  }
  var mine = d.awards.filter(function (a) { return a.by === me; });
  if (editId) {
    if (!mine.some(function (a) { return a.id === editId; })) throw new Error('You can only edit your own idea');
  } else if (mine.length >= 3) throw new Error('3 ideas each! Edit one of yours.');
  P_().setProperty('a_' + (editId || uid_()), JSON.stringify(idea));   // an edit goes to the back of the line
  return phoneState(me);
}
function vote(me, awardId, pick) {
  me = id_(me);
  var d = load_(), a = d.awards.filter(function (x) { return x.id === awardId && x.ok; })[0];
  if (d.phase !== 'vote') throw new Error('Voting is closed');
  if (pick === me) throw new Error('Nice try! You cannot vote for yourself 😜');
  if (!d.people.some(function (p) { return p.id === me; })) throw new Error('Join with your name first');
  if (!a || options_(d, a).indexOf(pick) < 0) throw new Error('Try again');
  var v = d.votes[me] || {};
  v[awardId] = pick;
  P_().setProperty('v_' + me, JSON.stringify(v));
  return phoneState(me);
}

// ---------- teacher ----------
function hostState(pin) {
  pin_(pin);
  var d = load_(), ok = d.awards.filter(function (a) { return a.ok; }), done = 0;
  Object.keys(d.votes).forEach(function (v) { done += ok.filter(function (a) { return d.votes[v][a.id]; }).length; });
  return {
    phase: d.phase, idx: d.idx, open: d.open, kind: kind_(d), base: d.base, awards: d.awards, people: d.people, votes: done, need: ok.length * d.people.length,
    tally: d.phase === 'show' ? tally_(d) : {}, sets: SETS.concat(d.sets)
  };
}
function hostDo(pin, act, a, b) {
  pin_(pin);
  var p = P_(), cur;
  if (act === 'phase' && ['add', 'vote', 'show'].indexOf(a) >= 0) p.setProperties({ phase: a, idx: '0' });
  if (act === 'idx') p.setProperty('idx', String(Math.max(0, Number(a) || 0)));
  if (act === 'open') p.setProperty('open', a ? '1' : '0');
  if (act === 'award') {                       // add, edit or approve
    var q = parse_(b);
    cur = a ? JSON.parse(p.getProperty('a_' + a) || '{}') : {};
    if (q) { q.ok = true; q.by = cur.by; p.setProperty('a_' + (a || uid_()), JSON.stringify(q)); }
  }
  if (act === 'delAward') p.deleteProperty('a_' + a);
  if (act === 'person') { var n = clean_(a, 24); if (n) p.setProperty('n_x' + uid_(), n); }
  if (act === 'delPerson') { p.deleteProperty('n_' + a); p.deleteProperty('v_' + a); }
  if (act === 'start') start_(a);
  if (act === 'reset') start_(load_().base);   // same questions, no names, no votes, no student ideas
  if (act === 'save') { var s = set_(a); load_().sets.forEach(function (x) { if (x.title === s.title) p.deleteProperty('set_' + x.id); }); p.setProperty('set_' + uid_(), JSON.stringify(s)); }
  if (act === 'delSet') p.deleteProperty('set_' + a);
  return hostState(pin);
}

// ---------- the page ----------
var PAGE = String.raw`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<style>
:root{color-scheme:light;--bg:#7a1230;--deep:#4d0a1e;--gold:#ffce4a;--ink:#2c0713;--paper:#fff8ea}
*{box-sizing:border-box;min-width:0}
body{margin:0;min-height:100vh;background:var(--bg);color:#fff;font:500 18px/1.4 "Arial Rounded MT Bold","Trebuchet MS",system-ui,sans-serif}
h1,h2,h3,p{margin:0}
button,input,textarea{font:inherit;border-radius:14px;border:0;min-height:48px;padding:.5em .9em}
input,textarea{width:100%;background:#fff;color:var(--ink);font-size:18px}
button{background:var(--gold);color:var(--ink);font-weight:700;cursor:pointer}
button.q{background:#ffffff26;color:#fff}button.s{min-height:44px;padding:.2em .7em}
button:focus-visible,input:focus-visible,textarea:focus-visible{outline:4px solid #fff;outline-offset:2px}
button:disabled{opacity:.5}
[hidden]{display:none!important}
.card{background:var(--paper);color:var(--ink);border-radius:20px;padding:16px}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.row>input{flex:1 1 180px}
#msg{position:fixed;left:16px;right:16px;bottom:16px;z-index:9;background:#fff;color:#a3122f;padding:14px;border-radius:14px;text-align:center;font-weight:700;box-shadow:0 6px 24px #0006}
/* phone */
#phone{max-width:560px;margin:auto;padding:18px 16px 90px;display:grid;gap:16px}
#phone h1{font-size:34px;line-height:1.05}
.item{display:flex;gap:10px;align-items:center;justify-content:space-between;padding:10px 0;border-top:2px solid #0001}
.names{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:12px}
.names button{background:#f1dfc0;overflow-wrap:anywhere}
.names button[aria-pressed=true]{background:var(--bg);color:#fff}
.center{text-align:center}.huge{font-size:72px;line-height:1.1}
/* host */
#host{padding:20px clamp(16px,3vw,48px);display:grid;gap:18px}
#host h1{font-size:clamp(30px,4vw,56px);line-height:1}
.two{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:18px;align-items:start}
#qr{background:#fff;padding:12px;border-radius:14px;width:max-content;margin:12px auto}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.chip{background:#f1dfc0;border-radius:99px;padding:2px 4px 2px 14px;display:flex;align-items:center;gap:4px}
.chip button{background:none;min-height:36px;padding:0 8px}
.line{background:#ffe9a8;border-radius:16px;padding:14px;margin:12px 0;display:grid;gap:12px}
.line .now{font-size:clamp(24px,2.6vw,40px);line-height:1.15;font-weight:700;min-height:2.3em;display:grid;align-items:center;overflow-wrap:anywhere}
.line .row button{flex:1 1 140px;font-size:22px;min-height:60px}
button.yes{background:#1f7a3d;color:#fff}button.no{background:#b3202f;color:#fff}
textarea{min-height:300px;line-height:1.5;resize:vertical}input[type=checkbox]{width:28px;min-height:28px;flex:0 0 28px!important}
label{display:grid;gap:6px;font-weight:700}
.res{width:min(1000px,88vw);display:grid;gap:14px;text-align:left;font-size:clamp(20px,2.4vw,36px)}.res .bar{height:34px}
.stage{min-height:62vh;display:grid;place-content:center;justify-items:center;text-align:center;gap:20px}
.stage h2{font-size:clamp(34px,5.5vw,88px);line-height:1.05;max-width:18ch}
.win{font-size:clamp(56px,11vw,180px);line-height:1;font-weight:800;color:var(--gold);overflow-wrap:anywhere}
.bar{height:22px;border-radius:99px;background:#ffffff26;overflow:hidden}.bar i{display:block;height:100%;background:var(--gold)}
@media(max-width:800px){.two{grid-template-columns:minmax(0,1fr)}}
</style></head><body>
<div id="phone" hidden></div><div id="host" hidden></div><div id="msg" hidden role="status"></div>
<script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script>
<script>
/*BOOT*/
(function(){
var down=false;addEventListener('pointerdown',function(){down=true},true);['pointerup','pointercancel','blur'].forEach(function(n){addEventListener(n,function(){setTimeout(function(){down=false},0)},true)});
var $=function(i){return document.getElementById(i)},last='',open=0,edit='',pin='',opened='',shown=-1,busy=false,seq=0,mt;
function el(t,a,k){var e=document.createElement(t);for(var p in a||{}){if(p==='text')e.textContent=a[p];else if(p.slice(0,2)==='on')e[p]=a[p];else if(a[p]!=null&&a[p]!==false)e.setAttribute(p,a[p]===true?'':a[p])}[].concat(k||[]).forEach(function(c){if(c)e.append(c)});return e}
// same data = same text, whatever order Google sends the fields in, so the page only redraws on a real change
function canon(o){return o&&typeof o==='object'?(Array.isArray(o)?'['+o.map(canon)+']':'{'+Object.keys(o).sort().filter(function(k){return o[k]!=null}).map(function(k){return k+':'+canon(o[k])})+'}'):JSON.stringify(o)}
// never redraw under somebody's fingers (unless the screen really has to change)
var where='';function typing(s){var a=document.activeElement;return a&&a.tagName==='INPUT'&&a.value&&where===s.phase+s.open+(s.me||'')}
function say(t){$('msg').textContent=t;$('msg').hidden=false;clearTimeout(mt);mt=setTimeout(function(){$('msg').hidden=true},3500)}
// one call at a time wins: an old poll never paints over a newer tap
function call(fn,args,ok,quiet,bad){var n=++seq;var r=google.script.run.withSuccessHandler(function(s){if(n===seq)ok(s);if(!quiet)busy=false}).withFailureHandler(function(e){if(bad)bad();if(!quiet){busy=false;say(String(e&&e.message||e).replace(/^\w*Error: /,''))}});if(!quiet)busy=true;r[fn].apply(r,args)}
function store(k,v){try{if(v!==undefined)localStorage.setItem(k,v);return localStorage.getItem(k)}catch(e){return null}}
function keep(root,build){ // redraw, but keep what somebody is typing
  var v={},f=document.activeElement&&document.activeElement.id;root.querySelectorAll('input[id],textarea[id]').forEach(function(i){v[i.id]=i.value});
  root.replaceChildren.apply(root,build());
  root.querySelectorAll('input[id]').forEach(function(i){if(v[i.id])i.value=v[i.id]});if(f&&$(f))$(f).focus({preventScroll:true})}

/* ================= PHONE ================= */
var ME=store('sa_me');if(!/^[a-z0-9]{6,24}$/.test(ME||'')){ME=(Math.random().toString(36).slice(2,12)+Date.now().toString(36)).slice(0,18);store('sa_me',ME)}
function phone(s,force){var j=canon(s);if(!force&&(j===last||down||typing(s)))return;last=j;where=s.phase+s.open+(s.me||'');keep($('phone'),function(){
  var top=el('h1',{text:s.title});
  if(!s.me)return[top,el('form',{class:'card',onsubmit:function(e){e.preventDefault();store('sa_name',$('nm').value);call('join',[ME,$('nm').value],phone)}},[el('h2',{text:'👋 What is your name?'}),el('p',{text:'Use your real name, the one your friends know.'}),el('div',{class:'row',style:'margin-top:12px'},[el('input',{id:'nm',value:store('sa_name')||'',maxlength:24,'aria-label':'Your name',autocomplete:'off'}),el('button',{text:'Join'})])])];
  var hi=el('p',{text:'Hi, '+s.me+'!'});
  if(s.phase==='add'){
    var ch=s.kind==='choice',F=['sg','c1','c2','c3'];function val(i){return $(i)?$(i).value:''}function wipe(){F.forEach(function(i){if($(i))$(i).value=''})}
    var form=s.open?el('form',{class:'card',onsubmit:function(e){e.preventDefault();var t=$('sg').value,id=edit;call('suggest',[ME,t,id,F.slice(1).map(val)],function(r){edit='';wipe();phone(r,1);say('Sent to the teacher ✅')})}},[
      el('h2',{text:edit?'✏️ Edit your idea':ch?'💡 Add your question':'💡 Add your idea'}),el('p',{text:ch?'Write a question and 2 or 3 choices. Keep it kind 💛':'"Most likely to..." or "Best..." Keep it kind 💛'}),
      el('div',{class:'row',style:'margin-top:12px'},[el('input',{id:'sg',maxlength:80,value:ch?s.same:'',placeholder:ch?'Your question?':'Most likely to...','aria-label':ch?'Your question':'Your idea',autocomplete:'off'})].concat(ch?[1,2,3].map(function(n){return el('input',{id:'c'+n,maxlength:40,style:'flex-basis:100%',placeholder:n<3?'Choice '+n:'Choice 3 (optional)','aria-label':'Choice '+n,autocomplete:'off'})}):[],[el('button',{text:edit?'Save':'Send'}),edit?el('button',{type:'button',class:'s',text:'Cancel',onclick:function(){edit='';wipe();phone(s,1)}}):null]))].concat(
      s.ideas.map(function(a){return el('div',{class:'item'},[el('span',{text:(a.ok?'✅ ':'⏳ ')+a.t+(a.c?' '+a.c.join(' / '):'')}),el('button',{type:'button',class:'s',text:'✏️ Edit',onclick:function(){edit=a.id;phone(s,1);$('sg').value=a.t;(a.c||[]).forEach(function(x,i){if($('c'+(i+1)))$('c'+(i+1)).value=x});$('sg').focus()}})])})))
     :el('div',{class:'card center'},[el('div',{class:'huge',text:'⏳'}),el('h2',{text:'You are in!'}),el('p',{text:'Voting starts soon. Keep this page open.'})]);
    return[top,hi,form,el('div',{class:'card'},[el('h2',{text:'🗳️ Coming up: '+s.awards.length})].concat(s.awards.map(function(a){return el('p',{class:'item',text:a.t+(a.c?' '+a.c.join(' / '):'')})})))]}
  if(s.phase==='vote'){
    var n=s.awards.filter(function(a){return s.votes[a.id]}).length,nm={};s.people.forEach(function(p){nm[p.id]=p.n});
    if(opened===''||!s.awards.some(function(a){return a.id===opened})){var f=s.awards.filter(function(a){return !s.votes[a.id]})[0];opened=f?f.id:'none'}
    var pickName=function(a){var v=s.votes[a.id];return v&&(a.c?a.c[+v.slice(1)]:nm[v])};
    return[top,el('p',{text:n===s.awards.length?'🎉 All done! Look at the big screen.':'You voted on '+n+' of '+s.awards.length+'.'})].concat(s.awards.map(function(a){var is=a.id===opened,
      opts=a.c?a.c.map(function(c,i){return{id:'c'+i,n:c}}):s.people.filter(function(p){return p.id!==ME});return el('div',{class:'card'},[
      el('button',{style:'width:100%;text-align:left',text:a.t+(pickName(a)?'  →  '+pickName(a):''),'aria-expanded':String(is),onclick:function(){opened=is?'none':a.id;phone(s,1)}}),
      is?(opts.length?el('div',{class:'names'},opts.map(function(p){return el('button',{text:p.n,'aria-pressed':String(s.votes[a.id]===p.id),onclick:function(){if(busy)return;call('vote',[ME,a.id,p.id],function(r){opened='';phone(r,1)})}})})):el('p',{style:'margin-top:12px',text:'Nobody to vote for yet. You cannot vote for yourself 😜'})):null])}))}
  return[top,el('div',{class:'center'},[el('div',{class:'huge',text:'🥁👀'}),el('h2',{text:'Look at the big screen!'}),el('p',{text:'The results are coming!'})])]
})}

/* ================= TEACHER ================= */
function act(){var a=[pin].concat([].slice.call(arguments));call('hostDo',a,host)}
var gone={},cur='',lockTill=0,setup=false,draft=null;
function lineOf(a){return[a.t].concat(a.c||[]).join(' | ')}
// approve or delete straight away on screen, tell Google in the background
function judge(s,a,yes){gone[a.id]=a.q||1;cur='';if(yes)s.awards.forEach(function(x){if(x.id===a.id)x.ok=true});else s.awards=s.awards.filter(function(x){return x.id!==a.id});host(s,1);
  call('hostDo',yes?[pin,'award',a.id,lineOf(a)]:[pin,'delAward',a.id],host,false,function(){delete gone[a.id];last=''})}
function nextIdea(s){var w=s.awards.filter(function(a){return !a.ok&&gone[a.id]!==(a.q||1)}).sort(function(x,y){return(x.q||0)-(y.q||0)});
  var a=w.filter(function(x){return x.id===cur})[0]||w[0];if(a&&a.id!==cur)lockTill=Date.now()+500;cur=a?a.id:'';return{a:a,n:w.length,lock:a?lockTill-Date.now():0}}
function twice(b,label,fn){if(b.dataset.sure){fn()}else{b.dataset.sure=1;var t=b.textContent;b.textContent=label;setTimeout(function(){b.textContent=t;delete b.dataset.sure},3000)}}
function host(s,force){if(setup&&!force)return;var j=canon(s);if(!force&&(j===last||down||typing(s)))return;last=j;where=s.phase+s.open+(s.me||'');keep($('host'),function(){
  var ok=s.awards.filter(function(a){return a.ok}),nm={};s.people.forEach(function(p){nm[p.id]=p.n});
  var tabs=el('div',{class:'row'},[['add','1. 💡 Ideas'],['vote','2. 🗳️ Vote'],['show','3. 🏆 Winners']].map(function(p){return el('button',{class:s.phase===p[0]?'':'q',text:p[1],'aria-pressed':String(s.phase===p[0]),onclick:function(){shown=-1;act('phase',p[0])}})}));
  var head=el('div',{class:'row',style:'justify-content:space-between'},[el('h1',{text:s.base.title}),tabs]);
  if(setup)return setupView(s);
  if(s.phase==='show'){
    if(s.idx>=ok.length)return[head,el('div',{class:'stage'},[el('div',{class:'huge',text:'🎉🏆🎆'}),el('h2',{text:'Great voting, everyone!'}),el('button',{class:'q',text:'← Back',onclick:function(){act('idx',ok.length-1)}})])];
    var a=ok[s.idx],r=s.tally[a.id]||[],best=r.length?r[0][1]:0,w=r.filter(function(x){return x[1]===best}).map(function(x){return nm[x[0]]});
    var open_=shown===s.idx,sum=r.reduce(function(t,x){return t+x[1]},0),got={};r.forEach(function(x){got[x[0]]=x[1]});
    var bars=a.c&&open_?el('div',{class:'res'},a.c.map(function(c,i){var k=got['c'+i]||0,pc=sum?Math.round(100*k/sum):0;return el('div',{},[el('div',{text:(k&&k===best?'👑 ':'')+c+'  ·  '+k+(k===1?' vote':' votes')}),el('div',{class:'bar'},el('i',{style:'width:'+pc+'%'}))])})):null;
    return[head,el('div',{class:'stage'},[el('p',{text:'Number '+(s.idx+1)+' of '+ok.length}),el('h2',{text:a.t}),
      bars||(open_?el('div',{class:'win',style:w.length>2?'font-size:clamp(36px,5vw,80px)':'',text:w.length?w.join(' & '):'Nobody!'}):el('div',{class:'huge',text:'🥁🥁🥁'})),
      open_&&w.length&&!a.c?el('p',{style:'font-size:28px',text:(w.length>1?'It is a tie! ':'')+best+(best===1?' vote':' votes')+(w.length>1?' each':'')}):null,
      el('div',{class:'row'},[s.idx?el('button',{class:'q',text:'← Back',onclick:function(){shown=-1;act('idx',s.idx-1)}}):null,
        open_?el('button',{text:'Next →',onclick:function(){shown=-1;act('idx',s.idx+1)}}):el('button',{style:'font-size:30px',text:a.c?'📊 Show the votes':'🥁 And the winner is...',onclick:function(){shown=s.idx;host(s,1);party()}})])])]}
  var q=nextIdea(s),line=null;
  if(s.phase==='add'){
    var yes=q.a&&el('button',{type:'button',class:'yes',text:'✅ Add it',disabled:q.lock>0,onclick:function(){judge(s,q.a,1)}}),no=q.a&&el('button',{type:'button',class:'no',text:'🗑️ No',disabled:q.lock>0,onclick:function(){judge(s,q.a,0)}});
    if(q.lock>0)setTimeout(function(){[yes,no].forEach(function(b){b.disabled=false})},q.lock); // a double click never judges the next idea
    line=el('div',{class:'line'},[el('div',{class:'row',style:'justify-content:space-between'},[el('h3',{text:q.n?'💡 Student ideas: '+q.n+' in line':'💡 Student ideas'}),el('button',{type:'button',class:'s',text:s.open?'🔒 Close ideas':'🔓 Open ideas',onclick:function(){act('open',!s.open)}})]),
      el('div',{class:'now',text:q.a?q.a.t+(q.a.c?' '+q.a.c.join(' / '):''):s.open?'Waiting for ideas...':'🔒 Ideas are closed'}),q.a?el('div',{class:'row'},[yes,no]):null]);
  }
  var list=el('div',{class:'card'},[line,el('h2',{text:'Voting on ('+ok.length+')'}),
    s.phase==='add'?el('form',{class:'row',style:'margin:12px 0',onsubmit:function(e){e.preventDefault();var t=$('ha').value,id=edit;$('ha').value='';edit='';act('award',id,t)}},[el('input',{id:'ha',maxlength:300,placeholder:s.kind==='choice'?'Question | Choice | Choice':'Add your own','aria-label':'Add your own'}),el('button',{text:edit?'Save':'Add'})]):null].concat(
    ok.map(function(a){return el('div',{class:'item'},[el('span',{text:lineOf(a)}),s.phase==='add'?el('span',{class:'row',style:'flex-wrap:nowrap'},[el('button',{class:'s','aria-label':'Edit',text:'✏️',onclick:function(){edit=a.id;host(s,1);$('ha').value=lineOf(a);$('ha').focus()}}),el('button',{class:'s','aria-label':'Delete',text:'🗑️',onclick:function(){act('delAward',a.id)}})]):null])})));
  var qr=el('div',{id:'qr'}),link=(URL_||'').replace(/\/dev$/,'/exec');
  if(window.QRCode&&link)try{new QRCode(qr,{text:link,width:240,height:240,correctLevel:QRCode.CorrectLevel.L})}catch(e){}
  var side=el('div',{class:'card center'},[el('h2',{text:'📱 Scan to join'}),link?qr:el('p',{style:'margin-top:10px',text:'Your QR code shows here after you paste your link into JOIN_URL and deploy again.'}),el('p',{style:'overflow-wrap:anywhere;font-size:13px',text:link})]);
  var ppl=el('div',{class:'card',style:'margin-top:18px'},[el('h2',{text:'Students ('+s.people.length+')'}),el('form',{class:'row',style:'margin-top:10px',onsubmit:function(e){e.preventDefault();var t=$('hp').value;$('hp').value='';act('person',t)}},[el('input',{id:'hp',maxlength:24,placeholder:'Add someone with no phone','aria-label':'Student name'}),el('button',{text:'Add'})]),
    el('div',{class:'chips'},s.people.map(function(p){return el('span',{class:'chip'},[el('span',{text:p.n}),el('button',{'aria-label':'Remove '+p.n,text:'✕',onclick:function(e){twice(e.target,'Remove?',function(){act('delPerson',p.id)})}})])}))]);
  var prog=s.phase==='vote'?el('div',{},[el('p',{text:s.votes+' votes in. Keep voting! 🗳️'}),el('div',{class:'bar'},el('i',{style:'width:'+Math.min(100,s.need?100*s.votes/s.need:0)+'%'}))]):null;
  return[head,prog,el('div',{class:'two'},[list,el('div',{},[side,ppl])]),el('div',{class:'row'},[el('button',{class:'q',text:'🆕 New vote',onclick:function(){setup=true;draft=null;host(s,1);scrollTo(0,0)}}),el('button',{class:'q',text:'♻️ Start over (delete names, votes and student ideas)',onclick:function(e){twice(e.target,'Sure? Tap again to delete everything',function(){act('reset')})}})])].filter(Boolean)
})}
function setupView(s){
  var d=draft||(draft={title:s.base.title,lines:s.base.lines,ideas:s.base.ideas});
  function read(){draft={title:$('st').value,lines:$('sl').value,ideas:$('si').checked};return draft}
  function load(x){$('st').value=x.title;$('sl').value=x.lines;$('si').checked=x.ideas;read()}
  return[el('div',{class:'row',style:'justify-content:space-between'},[el('h1',{text:'🆕 New vote'}),el('button',{class:'q',text:'✕ Cancel',onclick:function(){setup=false;host(s,1)}})]),
   el('div',{class:'two'},[el('div',{class:'card',style:'display:grid;gap:16px'},[
     el('label',{},[el('span',{text:'Title'}),el('input',{id:'st',maxlength:40,value:d.title})]),
     el('label',{},[el('span',{text:'One per line'}),el('textarea',{id:'sl',text:d.lines,spellcheck:'false'})]),
     el('label',{class:'row'},[el('input',{id:'si',type:'checkbox',checked:!!d.ideas}),el('span',{text:'Students can send ideas'})]),
     el('div',{class:'row'},[el('button',{class:'yes',text:'▶ Start this vote',onclick:function(e){var go=function(){call('hostDo',[pin,'start',read()],function(r){setup=false;gone={};cur='';shown=-1;host(r,1);scrollTo(0,0)})};if(s.people.length)twice(e.target,'Delete the old names and votes? Tap again',go);else go()}}),
       el('button',{text:'💾 Save for later',onclick:function(){call('hostDo',[pin,'save',read()],function(r){host(r,1);say('Saved ✅')})}})])]),
    el('div',{class:'card'},[el('h2',{text:'📂 Ready to use'}),el('div',{},s.sets.map(function(x){return el('div',{class:'item'},[el('button',{style:'flex:1;text-align:left',text:x.title,onclick:function(){load(x)}}),x.id?el('button',{class:'s','aria-label':'Delete '+x.title,text:'🗑️',onclick:function(e){twice(e.target,'Sure?',function(){read();call('hostDo',[pin,'delSet',x.id],function(r){host(r,1)})})}}):null])})),
     el('h3',{style:'margin-top:18px',text:'How to write a line'}),el('p',{style:'margin-top:8px',text:'Vote for a person:'}),el('p',{text:'Best laugh',style:'font-weight:700'}),el('p',{style:'margin-top:8px',text:'Vote for a choice:'}),el('p',{text:'Best pizza topping? | Cheese | Pineapple',style:'font-weight:700'})])])]}
function party(){if(matchMedia('(prefers-reduced-motion:reduce)').matches)return;for(var i=0;i<50;i++){(function(){var e=el('div',{text:['🎉','🎊','⭐','⛄','🏆'][i%5],style:'position:fixed;top:-60px;font-size:'+(24+Math.random()*36)+'px;pointer-events:none;left:'+Math.random()*100+'%'});document.body.append(e);e.animate([{transform:'none'},{transform:'translateY(115vh) rotate('+(Math.random()*720-360)+'deg)'}],{duration:1800+Math.random()*2200,delay:Math.random()*500,easing:'ease-in'}).onfinish=function(){e.remove()}})()}}
function gate(){$('host').replaceChildren(el('form',{class:'card',style:'max-width:420px;margin:12vh auto',onsubmit:function(e){e.preventDefault();var p=$('pn').value.trim();call('hostState',[p],function(s){pin=p;host(s,1)})}},[el('h2',{text:'🔑 Teacher PIN'}),el('div',{class:'row',style:'margin-top:12px'},[el('input',{id:'pn',type:'password','aria-label':'Teacher PIN'}),el('button',{text:'Open'})])]))}
if(HOST){$('host').hidden=false;gate();setInterval(function(){if(pin&&!busy&&!document.hidden)call('hostState',[pin],host,1)},3000)}
else{$('phone').hidden=false;$('phone').append(el('h1',{text:'🗳️ Class Vote'}),el('p',{text:'Loading...'}));call('phoneState',[ME],phone);setInterval(function(){if(!busy&&!document.hidden)call('phoneState',[ME],phone,1)},5000+Math.random()*1500)}
})();
</script></body></html>
`;
