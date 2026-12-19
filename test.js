// Logic check for app.js without a browser: loads data.js and app.js into a stubbed page, then runs checks() in app.js's own scope.
// Run: node test.js   (prints "ok", exit 0)
const fs = require("fs"), vm = require("vm"), path = require("path");
const read = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
// html`` becomes plain text, so a component's output can be searched for a title or an exercise name.
const txt = (v) => Array.isArray(v) ? v.map(txt).join("") : v == null || v === false || typeof v === "function" ? "" : String(v);
const store = {};
const ctx = {
  console, setTimeout(){}, assert: require("assert"),
  htmPreact: { html: (s, ...v) => s.reduce((a, x, i) => a + x + (i < v.length ? txt(v[i]) : ""), ""), render(){}, useState: (x) => [x, () => {}], useEffect(){}, useReducer: () => [0, () => {}], useRef: () => ({}) },
  localStorage: { getItem: (k) => k in store ? store[k] : null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
  addEventListener(){}, scrollTo(){}, navigator: {}, location: { protocol: "file:" },
  document: { hidden: false, addEventListener(){}, getElementById: () => null, querySelectorAll: () => [], documentElement: { dataset: {}, removeAttribute(){} } },
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(read("data.js"), ctx);

function checks(){
  const planned = dayName(today()), other = Object.keys(PROGRAM).find((d) => d !== planned), nav = {go(){}, settings(){}};
  const saved = () => JSON.parse(localStorage.getItem(LS));

  // No pick: the weekday decides.
  assert.strictEqual(activeDay(), planned);

  // A pick switches Gym and Today to that session and is saved.
  pickDay(other);
  assert.strictEqual(activeDay(), other);
  assert.deepStrictEqual(saved().pick, {date: today(), day: other});
  const rec = session(activeDay());
  assert.strictEqual(rec.day, other);
  assert.deepStrictEqual(rec.exercises.map((e) => e.name), PROGRAM[other].ex.map((e) => e[0]));
  assert.ok(Gym({nav}).includes(PROGRAM[other].ex[0][0]), "Gym shows the picked session's first exercise");
  assert.ok(Gym({nav}).includes("selected=true>" + PROGRAM[other].title), "the select shows the pick");
  assert.ok(Today({nav}).includes(PROGRAM[other].title), "Today shows the picked session");

  // A ticked set is saved under today's date and the picked session.
  tick(rec, 0, 0);
  assert.ok(saved().lifts.some((s) => s.date === today() && s.day === other && s.exercises[0].sets[0].done));

  // Switching away and back keeps the ticked set.
  const third = Object.keys(PROGRAM).find((d) => d !== planned && d !== other);
  pickDay(third); assert.strictEqual(session(activeDay()).day, third);
  pickDay(other); assert.strictEqual(session(activeDay()), rec);

  // The pick survives a reload of the saved data.
  assert.deepStrictEqual(norm(saved()).pick, {date: today(), day: other});

  // Yesterday's pick, an unknown session and a cleared pick all fall back to the weekday.
  DB.pick = {date: "2000-01-01", day: other}; assert.strictEqual(activeDay(), planned);
  DB.pick = {date: today(), day: "Nope"}; assert.strictEqual(activeDay(), planned);
  pickDay(other); pickDay(""); assert.strictEqual(activeDay(), planned); assert.ok(!("pick" in saved()));

  // A snack must still be editable after a restart, with no duplicate calories.
  setMeal("snack", 15, 200);
  DB = norm(saved());
  setMeal("snack", 10, 100);
  assert.deepStrictEqual(totals(today()), {k:100, p:10});
  setMeal("snack", 0, 0);
  assert.strictEqual(foodList(today()).length, 0);

  // Older versions dropped the snack slot. Keep ambiguous extras visible
  // until the user identifies which one to remove, including on past days.
  const prior = "2025-08-09";
  DB.food[prior] = [{n:"Snack",p:10,k:100,q:1},{n:"Snack",p:20,k:200,q:1,slot:"snack"}];
  DB = norm(DB);
  assert.ok(Settings({nav}).includes("2025-08-09"));
  const extra = DB.food[prior][0];
  assert.deepStrictEqual(totals(prior), {k:300,p:30});
  removeExtra(prior, extra);
  removeExtra(prior, extra); // stale handler must not remove the remaining entry
  assert.deepStrictEqual(saved().food[prior], [{n:"Snack",p:20,k:200,q:1,slot:"snack"}]);

  // Zero reps cannot count as a completed set or a new personal best.
  const attempt = {done:true, w:150, r:0};
  assert.ok(!isDone(attempt));
  assert.strictEqual(sessionBest({sets:[attempt]}), 0);
  assert.ok(isDone({done:true, w:0, r:5}));
  const lift = DB.lifts[0], first = lift.exercises[0].sets[0];
  bump(lift, 0, 0, "r", -first.r);
  assert.strictEqual(first.done, false);
  tick(lift, 0, 0);
  assert.strictEqual(first.done, false);

  // A Sunday session counts even though it isn't a scheduled training day.
  const RealDate = Date;
  globalThis.Date = class extends RealDate {
    constructor(...args){ super(...(args.length ? args : [2026, 9, 18, 12])); }
  };
  replaceDB(blank());
  assert.strictEqual(activeDay(), "Sun");
  pickDay("Mon");
  tick(session(activeDay()), 0, 0);
  assert.ok(Progress().includes("<b>1<em> / 6</em></b><span>Gym days"));
  globalThis.Date = RealDate;

  // A backup with a damaged nested record cannot replace the live data.
  const bad = [
    {food:{[today()]:[{p:10,k:100}]}},
    {food:{[today()]:[{p:10,k:"oops",q:1}]}},
    {bw:[{date:"2026-02-30",kg:72}]},
    {set:{goalDate:"not a date"}},
    {lifts:[{date:today(), day:"Mon", exercises:[{name:"Bench",sets:[{done:true,r:"bad",w:40}]}]}]},
  ];
  for (const fields of bad) assert.throws(() => norm({...blank(), ...fields}), JSON.stringify(fields));
  const oldSets = [{w:"",r:"",done:false},{w:"22.5",r:"8",done:true}];
  assert.doesNotThrow(() => norm({...blank(), lifts:[{date:prior,day:"Mon",exercises:[{name:"Bench",sets:oldSets}]}]}));
  localStorage.setItem(LS+"-snap", JSON.stringify(blank()));
  localStorage.setItem(LS+"-snapdate", prior);
  assert.strictEqual(hasSnap(), false, "yesterday's snapshot isn't today's undo");

  // Broken backups cannot replace a working log or its recovery snapshot.
  const raw = localStorage.getItem(LS);
  for (const d of [null, [], {v:4, lifts:[]}, {...blank(), lifts:[{date:today(), exercises:[{name:"Bench"}]}]}, {...blank(), bw:[{date:today(), kg:"70"}]}]) {
    assert.throws(() => norm(d));
  }
  assert.throws(() => mergeLegacy(DB, {history:[{date:today(), exercises:[null]}]}));
  assert.strictEqual(JSON.stringify(DB), raw);
  const merged = mergeLegacy(DB, {history:[{date:"2024-01-01", day:"Mon", exercises:[]}]});
  assert.strictEqual(merged.data.lifts.length, DB.lifts.length + 1);
  for (const v of [1, 2, 3]) assert.strictEqual(norm({...blank(), v}).v, 4);

  // Running out of space during a restore must keep the active workout.
  const write = localStorage.setItem;
  localStorage.setItem = () => { throw new Error("Quota exceeded"); };
  replaceDB(blank());
  localStorage.setItem = write;
  assert.strictEqual(JSON.stringify(DB), raw);
  assert.strictEqual(localStorage.getItem(LS), raw);

  localStorage.setItem(LS + "-snap", raw);
  localStorage.removeItem(LS + "-snapdate");
  localStorage.setItem(LS, "null");
  load();
  save();
  assert.strictEqual(localStorage.getItem(LS), "null");
  assert.strictEqual(localStorage.getItem(LS + "-snap"), raw);

  console.log("ok");
}
vm.runInContext(read("app.js") + "\n;(" + checks + ")();", ctx);
