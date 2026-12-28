// ============================================================
//  🗳️ CLASS VOTE: live phone voting for any class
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
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow:wght@500;600;700&display=swap">
<style>
@font-face{font-family:'Bebas Big';src:url(https://droplesson.app/assets/bebas-neue.woff2) format('woff2');font-display:swap;size-adjust:134%}
:root{color-scheme:dark;--text:#f4f1e8;--gold:#e8c96e;--gold2:#c9a24a;--ink:#1a1612;--head:'Bebas Big','Arial Narrow',Arial,sans-serif}
*{box-sizing:border-box;min-width:0;font-variant-numeric:lining-nums!important}
body{margin:0;min-height:100vh;background:#0a0a0a;color:var(--text);font:500 18px/1.35 Barlow,"Trebuchet MS",system-ui,sans-serif}
h1,h2,h3,p{margin:0}h1,h2,h3{font-family:var(--head);font-weight:400;line-height:1.1}
h2,h3{color:#ffe7a3}
button,input,textarea{font:inherit;border-radius:0;min-height:48px;padding:.45em .8em}
input,textarea{width:100%;background:#f4f1e8;color:var(--ink);border:2px solid var(--gold2);font-size:18px;font-weight:700}
label input,label textarea{font-family:Barlow,"Trebuchet MS",sans-serif}
input::placeholder{color:#6d675c;font-weight:500}
button{font:400 17px/1.2 var(--head);background:var(--gold);color:#2a2208;border:2px solid #f6e7b0;box-shadow:3px 3px 0 #7a6528;cursor:pointer}
button.yes{background:#00e6a0;color:#06281c;border:3px solid #7dffd0;box-shadow:inset 0 0 0 2px #00b87e,3px 3px 0 #0a5c42}
button.no{background:#e07a5f;color:#2a100c;border:3px solid #f0a894;box-shadow:inset 0 0 0 2px #b85a44,3px 3px 0 #7a3a2c}
button.q{background:#1c1814;color:var(--text);border-color:var(--gold);box-shadow:none}
button.s{min-height:44px;padding:.2em .7em;font-size:15px}
button:active{transform:translate(2px,2px)}
button:focus-visible,input:focus-visible,textarea:focus-visible{outline:4px solid #bfe9ff;outline-offset:2px}
button:disabled{opacity:.5}
[hidden]{display:none!important}
.card{background:#14110e;border:2px solid var(--gold2);border-radius:14px;box-shadow:5px 6px 0 #3d8f74b8;padding:14px}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.row>input{flex:1 1 180px}
#msg{position:fixed;left:16px;right:16px;bottom:16px;z-index:9;background:#f4f1e8;color:#8f2a17;border:3px solid #e07a5f;padding:14px;text-align:center;font-weight:700;box-shadow:0 6px 24px #000a}
.center{text-align:center}.huge{font-size:66px;line-height:1.15}
.item{display:flex;gap:10px;align-items:center;justify-content:space-between;overflow-wrap:anywhere}
/* phone: colors, borders and type only, so it loads fast */
#phone{max-width:560px;margin:auto;padding:26px 14px 90px;display:grid;gap:12px;background:repeating-linear-gradient(90deg,#e8c96e 0 18px,#e07a5f 18px 36px,#00e6a0 36px 54px,#c9a24a 54px 72px) top/100% 8px no-repeat}
#phone h1{font-size:28px;line-height:1.05;color:#fff;overflow-wrap:anywhere}
#phone h2{font-size:clamp(16px,4.5vw,23px)}
#phone h2+p{margin-top:7px;font-size:16px}
#phone .sub{color:var(--gold);font-weight:700;font-size:17px}
#phone .row>input{flex-basis:150px;min-height:52px}#phone .row>button{min-height:52px}
#phone p.item{border-top:1px solid #3a3224;padding:10px 2px;font-weight:500}
#phone h2+p.item{margin-top:8px;border-top:0}
#phone .mine{margin-top:11px;background:#1c1814;border:2px solid var(--gold2);padding:8px 10px;font-weight:700;font-size:16px}#phone .mine button{flex:none}
.ask{width:100%;text-align:left;box-shadow:none;overflow-wrap:anywhere}.ask.done{text-align:center}
.names{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:11px}
.names button{font:700 18px/1.15 Barlow,"Trebuchet MS",sans-serif;min-height:52px;background:#f4f1e8;color:var(--ink);border-color:var(--gold2);overflow-wrap:anywhere}
.names .wide{grid-column:1/-1}.names.pick button{min-height:70px}
.names button[aria-pressed=true]{background:#00e6a0;color:#06281c;border-color:#7dffd0;box-shadow:3px 3px 0 #0a5c42}
#phone .look{margin-top:16px;padding:28px 10px 26px}#phone .look h2{margin-top:12px}
/* teacher */
.h{display:flex;flex-direction:column}#made{margin-top:auto}
.h::before{content:"";position:fixed;inset:0;z-index:-1;background:linear-gradient(#0a08089e,#0a080861 28%,#0a08088c),url(https://droplesson.app/assets/vote-header-bg.webp) center/cover #1c0a10}
#host{padding:16px clamp(14px,1.8vw,40px) 8px;display:grid;gap:14px}
#host .card,.top,.stage{border:3px solid var(--gold);box-shadow:inset 0 0 0 3px #0c0b0a,inset 0 0 0 5px var(--gold2),5px 5px 0 #0008;background:#0a0808eb}
#host .card{padding:16px 18px}
.top{display:flex;flex-wrap:wrap;gap:10px 20px;align-items:center;justify-content:space-between;padding:11px 18px}
#host h1{font-size:clamp(25px,2.8vw,56px);line-height:1.05;color:#fff;overflow-wrap:anywhere}
.tabs{display:flex;border:3px solid var(--gold);background:#120e0c}
.tabs button{font-size:clamp(14px,1.25vw,24px);min-height:44px;background:none;color:#d9d2c0;border:0;box-shadow:none;padding:.4em 1em}
.tabs button+button{border-left:3px solid var(--gold)}
.tabs button[aria-pressed=true]{background:#00e6a0;color:#06281c}
#host h2{font-size:clamp(21px,1.9vw,36px)}#host h3{font-size:clamp(18px,1.55vw,30px)}
.two{display:grid;grid-template-columns:minmax(0,1fr) minmax(378px,31%);gap:16px;align-items:start}.two.even{grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr)}
#qr{background:#f4f1e8;padding:10px;border:3px solid #2a2114;width:max-content;margin:10px auto}
#hp{font-size:16px;padding-right:4px}
.link{overflow-wrap:anywhere;font:500 13px/1.4 Barlow,sans-serif;color:#e8e2d2}
.chips{display:flex;flex-wrap:wrap;gap:7px;margin-top:11px}
.chip{background:#1c1814;border:2px solid var(--gold2);padding:0 0 0 10px;display:flex;align-items:center;font-weight:700;overflow-wrap:anywhere}
.chip button{background:none;border:0;box-shadow:none;color:#ff9a80;min-height:36px;padding:0 10px;font:700 16px/1 Barlow,sans-serif}
#host .item{margin-top:7px;background:#161310;border:2px solid #3a3224;border-left:5px solid var(--gold2);padding:6px 8px 6px 13px;min-height:44px;font-weight:700;font-size:clamp(18px,1.45vw,28px);line-height:1.2}
#host .item .row{gap:8px;flex:none}#host .item .s{min-height:36px;padding:0 9px;box-shadow:none}
.line{background:#1a1610;border:2px solid var(--gold2);padding:12px 14px 15px;margin:0 0 16px;display:grid;gap:10px}
.line1{justify-content:space-between}#host .line1 h3{color:var(--gold);font:700 18px/1.2 Barlow,sans-serif}
.line .now{font:400 clamp(21px,2.1vw,40px)/1.15 var(--head);color:#fff;min-height:2.3em;display:grid;align-items:center;overflow-wrap:anywhere}
.line .row:last-child button{flex:1 1 140px;font-size:21px;min-height:54px}
.prog p{font-weight:700;font-size:clamp(19px,1.6vw,30px);margin-bottom:7px;text-shadow:0 2px 6px #000}
.bar{height:18px;background:#1a1612;border:2px solid var(--gold2);overflow:hidden}
.bar i{display:block;height:100%;background:repeating-linear-gradient(90deg,#fff3 0 10px,#0000 10px 18px) var(--c,#00e6a0)}
textarea{min-height:270px;line-height:1.45;resize:vertical}
input[type=checkbox]{width:26px;min-height:26px;flex:0 0 26px!important;accent-color:#00e6a0}
label{display:grid;gap:6px;font:400 17px/1.2 var(--head);color:#ffe7a3}
label.tick{display:flex;font:700 19px/1.2 Barlow,sans-serif;color:var(--text)}
.even .item{padding:0!important;border:0!important;background:none!important;margin-top:11px!important}
#host .how{margin-top:18px;border-top:2px solid var(--gold2);padding-top:13px}.ex{font:500 16px/1.4 Barlow,sans-serif;color:var(--gold)}
.gate{width:min(560px,92vw);margin:31vh auto 0}#host .gate{padding:28px}#host .gate h2{font-size:31px}.gate .yes{font-size:22px;padding:.45em 1.1em}
.stage{min-height:calc(100vh - 150px);display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:clamp(10px,2vh,26px);padding:18px 36px 24px;background:radial-gradient(ellipse at 50% 44%,#e8c96e30,#e8c96e0a 36%,#0000 64%) #080708e0!important}
.num{font:500 clamp(16px,1.35vw,26px)/1 Barlow,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:var(--gold)}
.stage{--z:clamp(30px,4.2vw,84px)}
.qt{display:flex;align-items:center;justify-content:center;gap:16px;--z:clamp(30px,4.6vw,96px)}.qt.mid{--z:clamp(27px,3.5vw,72px)}.qt.long{--z:clamp(23px,2.7vw,56px)}
.qt::before{content:"";flex:none;width:clamp(52px,6vw,116px);aspect-ratio:380/401;background:url(https://droplesson.app/assets/vote-ballot-badge.webp) center/contain no-repeat;filter:drop-shadow(0 6px 8px #0008)}
.qt.plain::before,.qt.long::before{display:none}.qt.plain{--z:clamp(26px,3.5vw,72px)}.qt.plain.long{--z:clamp(22px,2.4vw,50px)}
#host .stage h2{font-size:var(--z);line-height:1.06;color:#fff;overflow-wrap:anywhere;text-wrap:balance}
.drums svg{display:block;width:min(36vw,58vh);height:auto}
.stage .row{justify-content:center}.stage .yes{font-size:clamp(20px,1.85vw,36px);padding:.5em 1.2em}.stage .reveal{font-size:clamp(22px,2.4vw,48px)}
.win{font:400 100px/1 var(--head);color:var(--gold);letter-spacing:-.02em;text-shadow:0 .03em 0 #7a6528,.04em .06em 0 #0008;overflow-wrap:anywhere}
.tie{width:100%;display:grid;grid-template-columns:1fr auto 1fr;gap:18px;align-items:center}
.tie span{border:3px solid var(--gold);box-shadow:inset 0 0 0 3px #0c0b0a,inset 0 0 0 5px var(--gold2);background:#120e0ab8;padding:18px 22px;min-height:min(210px,28vh);height:100%;display:grid;place-items:center}
.tie b{font-size:42px;color:#e07a5f;text-shadow:none}
.count{font-weight:700;font-size:clamp(24px,2.5vw,48px)}
.res{width:100%;max-width:1500px;display:grid;gap:clamp(8px,1.4vh,18px);text-align:left;font:400 clamp(19px,1.9vw,36px)/1.15 var(--head);overflow-wrap:anywhere}
.res .bar{height:clamp(20px,3.6vh,38px);margin-top:5px}.res .lead{color:#ffe7a3}
.res.many{gap:7px;font-size:clamp(16px,1.4vw,27px)}.res.many .bar{height:clamp(13px,2.3vh,26px);margin-top:3px}
.res>:nth-child(5n+2){--c:#e8c96e}.res>:nth-child(5n+3){--c:#e07a5f}.res>:nth-child(5n+4){--c:#7eb6d9}.res>:nth-child(5n+5){--c:#d9c7a0}
#made{text-align:right;padding:2px clamp(14px,1.8vw,40px) 10px;font:500 12px/1.4 Barlow,sans-serif;color:#cfc9ba;text-shadow:0 1px 3px #000}
@media(max-width:860px){.two,.two.even{grid-template-columns:minmax(0,1fr)}.tabs{width:100%}.tabs button{flex:1;padding:.4em .3em;font-size:13px}.stage{padding:18px 14px 22px}.tie{gap:8px}.tie span{padding:14px 8px}.drums svg{width:62vw}}
/* shop look, to match droplesson.app */
h1,h2,h3{letter-spacing:.015em;line-height:1.13;color:#f6e2c2;text-shadow:2px 2px 0 #3d8f74}#phone h1{color:#f6e2c2;font-size:36px;text-shadow:3px 3px 0 #3d8f74}#phone h2{font-size:clamp(21px,5.6vw,29px)}
button{font-size:20px;letter-spacing:.04em;border-radius:8px;box-shadow:3px 3px 0 #3d8f74b8}button.yes{border:2px solid #7dffd0;color:#0a0a0a;box-shadow:3px 3px 0 #067a57}button.no{border-width:2px;box-shadow:3px 3px 0 #7a3a2c}button.s{font-size:17px}button.q{border-color:var(--gold2)}
input,textarea,.mine,.tie span,#msg{border-radius:10px}.names button{border-radius:10px;letter-spacing:0}.names button[aria-pressed=true]{box-shadow:3px 3px 0 #067a57}.bar{border-radius:7px}
#host .stage h2{color:#f6e2c2;font-size:calc(var(--z)*1.22);line-height:1.1;text-shadow:.045em .055em 0 #3d8f74}.gate .yes{font-size:26px}#host .gate h2{font-size:40px}.stage .yes{font-size:clamp(23px,2.3vw,46px)}.stage .reveal{font-size:clamp(26px,2.9vw,58px)}
#host .card,.top,.stage{border:2px solid var(--gold2);border-radius:14px;box-shadow:5px 6px 0 #3d8f74b8}
.tabs{border:2px solid var(--gold2);border-radius:9px;overflow:hidden}.tabs button{border-radius:0;font-size:clamp(17px,1.5vw,29px)}.tabs button+button{border-left:2px solid var(--gold2)}
.chip,#host .item,.line,#qr{border-radius:9px}#host h1{color:#f6e2c2;font-size:clamp(28px,2.75vw,58px)}#host h2{font-size:clamp(26px,2.3vw,44px)}#host h3{font-size:clamp(22px,1.9vw,37px)}#host .line1 h3{text-shadow:none;letter-spacing:0;font-size:18px}.line .now{font-size:clamp(25px,2.5vw,48px)}
.win{letter-spacing:.01em}.tie span{border:2px solid var(--gold2);box-shadow:5px 6px 0 #3d8f74b8}.res{font-size:clamp(22px,2.3vw,44px)}.res.many{gap:4px;font-size:clamp(17px,1.45vw,29px)}.res.many .bar{height:clamp(11px,1.9vh,24px)}label{font-size:21px;letter-spacing:.02em}
@media(max-width:860px){.tabs button{font-size:16px}}
</style></head><body>
<div id="phone" hidden></div><div id="host" hidden></div><p id="made" hidden>Made by @jridefast Labs</p><div id="msg" hidden role="status"></div>
<template id="drums"><svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 520 220"><g fill="none" stroke="#e8c96e" stroke-width="7" stroke-linecap="square"><path d="M78 18 L128 78"/><path d="M168 8 L132 74"/><path d="M250 18 L300 78"/><path d="M340 8 L304 74"/><path d="M422 18 L472 78"/><path d="M508 10 L476 74"/></g><g><ellipse cx="130" cy="108" rx="78" ry="28" fill="#f4f1e8" stroke="#2a2114" stroke-width="5"/><path d="M52 108 v62 c0 16 35 28 78 28 s78-12 78-28 v-62" fill="#e07a5f" stroke="#2a2114" stroke-width="5"/><path d="M70 128 l28 52 M104 122 l22 62 M156 122 l-22 62 M190 128 l-28 52" stroke="#e8c96e" stroke-width="6"/><ellipse cx="130" cy="108" rx="62" ry="18" fill="#f7f0dc"/></g><g><ellipse cx="300" cy="108" rx="78" ry="28" fill="#f4f1e8" stroke="#2a2114" stroke-width="5"/><path d="M222 108 v62 c0 16 35 28 78 28 s78-12 78-28 v-62" fill="#c9a24a" stroke="#2a2114" stroke-width="5"/><path d="M240 128 l28 52 M274 122 l22 62 M326 122 l-22 62 M360 128 l-28 52" stroke="#f4f1e8" stroke-width="6"/><ellipse cx="300" cy="108" rx="62" ry="18" fill="#f7f0dc"/></g><g><ellipse cx="430" cy="108" rx="70" ry="26" fill="#f4f1e8" stroke="#2a2114" stroke-width="5"/><path d="M360 108 v58 c0 15 31 26 70 26 s70-11 70-26 v-58" fill="#e07a5f" stroke="#2a2114" stroke-width="5"/><path d="M376 126 l24 48 M406 120 l18 56 M454 120 l-18 56 M484 126 l-24 48" stroke="#e8c96e" stroke-width="6"/><ellipse cx="430" cy="108" rx="54" ry="16" fill="#f7f0dc"/></g></svg></template>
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
  if(!s.me)return[top,el('form',{class:'card',onsubmit:function(e){e.preventDefault();store('sa_name',$('nm').value);call('join',[ME,$('nm').value],phone)}},[el('h2',{text:'👋 What is your name?'}),el('p',{text:'Use your real name, the one your friends know.'}),el('div',{class:'row',style:'margin-top:12px'},[el('input',{id:'nm',value:store('sa_name')||'',maxlength:24,'aria-label':'Your name',autocomplete:'off'}),el('button',{class:'yes',text:'Join'})])])];
  var hi=el('p',{class:'sub',text:'Hi, '+s.me+'!'});
  if(s.phase==='add'){
    var ch=s.kind==='choice',F=['sg','c1','c2','c3'];function val(i){return $(i)?$(i).value:''}function wipe(){F.forEach(function(i){if($(i))$(i).value=''})}
    var form=s.open?el('form',{class:'card',onsubmit:function(e){e.preventDefault();var t=$('sg').value,id=edit;call('suggest',[ME,t,id,F.slice(1).map(val)],function(r){edit='';wipe();phone(r,1);say('Sent to the teacher ✅')})}},[
      el('h2',{text:edit?'✏️ Edit your idea':ch?'💡 Add your question':'💡 Add your idea'}),el('p',{text:ch?'Write a question and 2 or 3 choices. Keep it kind 💛':'"Most likely to..." or "Best..." Keep it kind 💛'}),
      el('div',{class:'row',style:'margin-top:12px'},[el('input',{id:'sg',maxlength:80,value:ch?s.same:'',placeholder:ch?'Your question?':'Most likely to...','aria-label':ch?'Your question':'Your idea',autocomplete:'off'})].concat(ch?[1,2,3].map(function(n){return el('input',{id:'c'+n,maxlength:40,style:'flex-basis:100%',placeholder:n<3?'Choice '+n:'Choice 3 (optional)','aria-label':'Choice '+n,autocomplete:'off'})}):[],[el('button',{class:'yes',text:edit?'Save':'Send'}),edit?el('button',{type:'button',class:'s',text:'Cancel',onclick:function(){edit='';wipe();phone(s,1)}}):null]))].concat(
      s.ideas.map(function(a){return el('div',{class:'item mine'},[el('span',{text:(a.ok?'✅ ':'⏳ ')+a.t+(a.c?' '+a.c.join(' / '):'')}),el('button',{type:'button',class:'s',text:'✏️ Edit',onclick:function(){edit=a.id;phone(s,1);$('sg').value=a.t;(a.c||[]).forEach(function(x,i){if($('c'+(i+1)))$('c'+(i+1)).value=x});$('sg').focus()}})])})))
     :el('div',{class:'card center'},[el('div',{class:'huge',text:'⏳'}),el('h2',{text:'You are in!'}),el('p',{text:'Voting starts soon. Keep this page open.'})]);
    return[top,hi,form,el('div',{class:'card'},[el('h2',{text:'🗳️ Coming up: '+s.awards.length})].concat(s.awards.map(function(a){return el('p',{class:'item',text:a.t+(a.c?' '+a.c.join(' / '):'')})})))]}
  if(s.phase==='vote'){
    var n=s.awards.filter(function(a){return s.votes[a.id]}).length,nm={};s.people.forEach(function(p){nm[p.id]=p.n});
    if(opened===''||!s.awards.some(function(a){return a.id===opened})){var f=s.awards.filter(function(a){return !s.votes[a.id]})[0];opened=f?f.id:'none'}
    var pickName=function(a){var v=s.votes[a.id];return v&&(a.c?a.c[+v.slice(1)]:nm[v])};
    return[top,el('p',{class:'sub',text:n===s.awards.length?'🎉 All done! Look at the big screen.':'You voted on '+n+' of '+s.awards.length+'.'})].concat(s.awards.map(function(a){var is=a.id===opened,
      opts=a.c?a.c.map(function(c,i){return{id:'c'+i,n:c}}):s.people.filter(function(p){return p.id!==ME});return el('div',{class:'card'},[
      el('button',{class:'ask'+(!is&&pickName(a)?' done':''),text:a.t+(pickName(a)?'  →  '+pickName(a):''),'aria-expanded':String(is),onclick:function(){opened=is?'none':a.id;phone(s,1)}}),
      is?(opts.length?el('div',{class:'names'+(a.c?' pick':'')},opts.map(function(p){return el('button',{class:p.n.length>(a.c?24:14)?'wide':'',text:p.n,'aria-pressed':String(s.votes[a.id]===p.id),onclick:function(){if(busy)return;call('vote',[ME,a.id,p.id],function(r){opened='';phone(r,1)})}})})):el('p',{style:'margin-top:12px',text:'Nobody to vote for yet. You cannot vote for yourself 😜'})):null])}))}
  return[top,el('div',{class:'card center look'},[el('div',{class:'huge',text:'🥁👀'}),el('h2',{text:'Look at the big screen!'}),el('p',{text:'The results are coming!'})])]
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
  var tabs=el('div',{class:'tabs'},[['add','1. 💡 Ideas'],['vote','2. 🗳️ Vote'],['show','3. 🏆 Winners']].map(function(p){return el('button',{text:p[1],'aria-pressed':String(s.phase===p[0]),onclick:function(){shown=-1;act('phase',p[0])}})}));
  var head=el('div',{class:'top'},[el('h1',{text:s.base.title}),tabs]);
  if(setup)return setupView(s);
  if(s.phase==='show'){
    if(s.idx>=ok.length)return[head,el('div',{class:'stage'},[el('div',{class:'huge',text:'🎉🏆🎆'}),el('h2',{text:'Great voting, everyone!'}),el('button',{class:'q',text:'← Back',onclick:function(){act('idx',ok.length-1)}})])];
    var a=ok[s.idx],r=s.tally[a.id]||[],best=r.length?r[0][1]:0,w=r.filter(function(x){return x[1]===best}).map(function(x){return nm[x[0]]});
    var open_=shown===s.idx,sum=r.reduce(function(t,x){return t+x[1]},0),got={};r.forEach(function(x){got[x[0]]=x[1]});
    var bars=a.c&&open_?el('div',{class:'res'+(a.c.length>5?' many':'')},a.c.map(function(c,i){var k=got['c'+i]||0,pc=sum?Math.round(100*k/sum):0;return el('div',{class:k&&k===best?'lead':''},[el('div',{text:(k&&k===best?'👑 ':'')+c+'  ·  '+k+(k===1?' vote':' votes')}),el('div',{class:'bar'},el('i',{style:'width:'+pc+'%'}))])})):null;
    return[head,el('div',{class:'stage'},[el('p',{class:'num',text:'Number '+(s.idx+1)+' of '+ok.length}),el('div',{class:'qt'+(bars?' plain':'')+(a.t.length>44?' long':a.t.length>22?' mid':'')},el('h2',{text:a.t})),
      bars||(open_?winView(w):el('div',{class:'drums'},$('drums').content.cloneNode(true))),
      open_&&w.length&&!a.c?el('p',{class:'count',text:(w.length>1?'It is a tie! ':'')+best+(best===1?' vote':' votes')+(w.length>1?' each':'')}):null,
      el('div',{class:'row'},[s.idx?el('button',{class:'q',text:'← Back',onclick:function(){shown=-1;act('idx',s.idx-1)}}):null,
        open_?el('button',{class:'yes',text:'Next →',onclick:function(){shown=-1;act('idx',s.idx+1)}}):el('button',{class:'yes reveal',text:a.c?'📊 Show the votes':'🥁 And the winner is...',onclick:function(){shown=s.idx;host(s,1);party()}})])])]}
  var q=nextIdea(s),line=null;
  if(s.phase==='add'){
    var yes=q.a&&el('button',{type:'button',class:'yes',text:'✅ Add it',disabled:q.lock>0,onclick:function(){judge(s,q.a,1)}}),no=q.a&&el('button',{type:'button',class:'no',text:'🗑️ No',disabled:q.lock>0,onclick:function(){judge(s,q.a,0)}});
    if(q.lock>0)setTimeout(function(){[yes,no].forEach(function(b){b.disabled=false})},q.lock); // a double click never judges the next idea
    line=el('div',{class:'line'},[el('div',{class:'row line1'},[el('h3',{text:q.n?'💡 Student ideas: '+q.n+' in line':'💡 Student ideas'}),el('button',{type:'button',class:'s',text:s.open?'🔒 Close ideas':'🔓 Open ideas',onclick:function(){act('open',!s.open)}})]),
      el('div',{class:'now',text:q.a?q.a.t+(q.a.c?' '+q.a.c.join(' / '):''):s.open?'Waiting for ideas...':'🔒 Ideas are closed'}),q.a?el('div',{class:'row'},[yes,no]):null]);
  }
  var list=el('div',{class:'card'},[line,el('h2',{text:'Voting on ('+ok.length+')'}),
    s.phase==='add'?el('form',{class:'row',style:'margin:12px 0',onsubmit:function(e){e.preventDefault();var t=$('ha').value,id=edit;$('ha').value='';edit='';act('award',id,t)}},[el('input',{id:'ha',maxlength:300,placeholder:s.kind==='choice'?'Question | Choice | Choice':'Add your own','aria-label':'Add your own'}),el('button',{class:'yes',text:edit?'Save':'Add'})]):null].concat(
    ok.map(function(a){return el('div',{class:'item'},[el('span',{text:lineOf(a)}),s.phase==='add'?el('span',{class:'row',style:'flex-wrap:nowrap'},[el('button',{class:'s','aria-label':'Edit',text:'✏️',onclick:function(){edit=a.id;host(s,1);$('ha').value=lineOf(a);$('ha').focus()}}),el('button',{class:'s','aria-label':'Delete',text:'🗑️',onclick:function(){act('delAward',a.id)}})]):null])})));
  var qr=el('div',{id:'qr'}),link=(URL_||'').replace(/\/dev$/,'/exec');
  if(window.QRCode&&link)try{new QRCode(qr,{text:link,width:240,height:240,correctLevel:QRCode.CorrectLevel.L})}catch(e){}
  var side=el('div',{class:'card center'},[el('h2',{text:'📱 Scan to join'}),link?qr:el('p',{style:'margin-top:10px',text:'Your QR code shows here after you paste your link into JOIN_URL and deploy again.'}),el('p',{class:'link',text:link})]);
  var ppl=el('div',{class:'card',style:'margin-top:18px'},[el('h2',{text:'Students ('+s.people.length+')'}),el('form',{class:'row',style:'margin-top:10px',onsubmit:function(e){e.preventDefault();var t=$('hp').value;$('hp').value='';act('person',t)}},[el('input',{id:'hp',maxlength:24,placeholder:'Add someone with no phone','aria-label':'Student name'}),el('button',{class:'yes',text:'Add'})]),
    el('div',{class:'chips'},s.people.map(function(p){return el('span',{class:'chip'},[el('span',{text:p.n}),el('button',{'aria-label':'Remove '+p.n,text:'✕',onclick:function(e){twice(e.target,'Remove?',function(){act('delPerson',p.id)})}})])}))]);
  var prog=s.phase==='vote'?el('div',{class:'prog'},[el('p',{text:s.votes+(s.votes===1?' vote':' votes')+' in. Keep voting! 🗳️'}),el('div',{class:'bar'},el('i',{style:'width:'+Math.min(100,s.need?100*s.votes/s.need:0)+'%'}))]):null;
  return[head,prog,el('div',{class:'two'},[list,el('div',{},[side,ppl])]),el('div',{class:'row'},[el('button',{class:'q',text:'🆕 New vote',onclick:function(){setup=true;draft=null;host(s,1);scrollTo(0,0)}}),el('button',{class:'q',text:'♻️ Start over (delete names, votes and student ideas)',onclick:function(e){twice(e.target,'Sure? Tap again to delete everything',function(){act('reset')})}})])].filter(Boolean)
})}
// one winner gets the whole screen, two get a card each, three or more share a line. Long names shrink to fit.
function winView(w){var n=Math.max.apply(null,w.map(function(x){return x.length}).concat(3));
  function one(x){return el('span',{style:'font-size:min(6.6vw,15vh,'+(44/Math.max(x.length>14?x.length*.6:x.length,3)).toFixed(1)+'vw)',text:x})}
  if(w.length===2)return el('div',{class:'win tie'},[one(w[0]),el('b',{text:'&'}),one(w[1])]);
  return el('div',{class:'win',style:w.length>2?'font-size:clamp(34px,4.4vw,80px)':'font-size:min(11.6vw,24vh,'+(100/n).toFixed(1)+'vw)',text:w.length?w.join(' & '):'Nobody!'})}
function setupView(s){
  var d=draft||(draft={title:s.base.title,lines:s.base.lines,ideas:s.base.ideas});
  function read(){draft={title:$('st').value,lines:$('sl').value,ideas:$('si').checked};return draft}
  function load(x){$('st').value=x.title;$('sl').value=x.lines;$('si').checked=x.ideas;read()}
  return[el('div',{class:'top'},[el('h1',{text:'🆕 New vote'}),el('button',{class:'q',text:'✕ Cancel',onclick:function(){setup=false;host(s,1)}})]),
   el('div',{class:'two even'},[el('div',{class:'card',style:'display:grid;gap:12px'},[
     el('label',{},[el('span',{text:'Title'}),el('input',{id:'st',maxlength:40,value:d.title})]),
     el('label',{},[el('span',{text:'One per line'}),el('textarea',{id:'sl',text:d.lines,spellcheck:'false'})]),
     el('label',{class:'row tick'},[el('input',{id:'si',type:'checkbox',checked:!!d.ideas}),el('span',{text:'Students can send ideas'})]),
     el('div',{class:'row'},[el('button',{class:'yes',text:'▶ Start this vote',onclick:function(e){var go=function(){call('hostDo',[pin,'start',read()],function(r){setup=false;gone={};cur='';shown=-1;host(r,1);scrollTo(0,0)})};if(s.people.length)twice(e.target,'Delete the old names and votes? Tap again',go);else go()}}),
       el('button',{text:'💾 Save for later',onclick:function(){call('hostDo',[pin,'save',read()],function(r){host(r,1);say('Saved ✅')})}})])]),
    el('div',{class:'card'},[el('h2',{text:'📂 Ready to use'}),el('div',{},s.sets.map(function(x){return el('div',{class:'item'},[el('button',{style:'flex:1;text-align:left',text:x.title,onclick:function(){load(x)}}),x.id?el('button',{class:'s','aria-label':'Delete '+x.title,text:'🗑️',onclick:function(e){twice(e.target,'Sure?',function(){read();call('hostDo',[pin,'delSet',x.id],function(r){host(r,1)})})}}):null])})),
     el('h3',{class:'how',text:'How to write a line'}),el('p',{style:'margin-top:8px',text:'Vote for a person:'}),el('p',{class:'ex',text:'Best laugh'}),el('p',{style:'margin-top:8px',text:'Vote for a choice:'}),el('p',{class:'ex',text:'Best pizza topping? | Cheese | Pineapple'})])])]}
function party(){if(matchMedia('(prefers-reduced-motion:reduce)').matches)return;for(var i=0;i<50;i++){(function(){var e=el('div',{text:['🎉','🎊','⭐','👑','🏆'][i%5],style:'position:fixed;top:-60px;font-size:'+(24+Math.random()*36)+'px;pointer-events:none;left:'+Math.random()*100+'%'});document.body.append(e);e.animate([{transform:'none'},{transform:'translateY(115vh) rotate('+(Math.random()*720-360)+'deg)'}],{duration:1800+Math.random()*2200,delay:Math.random()*500,easing:'ease-in'}).onfinish=function(){e.remove()}})()}}
function gate(){$('host').replaceChildren(el('form',{class:'card gate',onsubmit:function(e){e.preventDefault();var p=$('pn').value.trim();call('hostState',[p],function(s){pin=p;host(s,1)})}},[el('h2',{text:'🔑 Teacher PIN'}),el('div',{class:'row',style:'margin-top:12px'},[el('input',{id:'pn',type:'password','aria-label':'Teacher PIN'}),el('button',{class:'yes',text:'Open'})])]))}
if(HOST){document.body.className='h';$('made').hidden=false;$('host').hidden=false;gate();setInterval(function(){if(pin&&!busy&&!document.hidden)call('hostState',[pin],host,1)},3000)}
else{$('phone').hidden=false;$('phone').append(el('h1',{text:'🗳️ Class Vote'}),el('p',{text:'Loading...'}));call('phoneState',[ME],phone);setInterval(function(){if(!busy&&!document.hidden)call('phoneState',[ME],phone,1)},5000+Math.random()*1500)}
})();
</script></body></html>
`;
