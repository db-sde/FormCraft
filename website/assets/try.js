/* Haikuform template preview ("try it"). Runs the template's own questions in the browser.
   Nothing is saved or sent: no network calls, no storage. Reads the template JSON from
   <script type="application/json" id="tp-data">. */
(function () {
  var root = document.querySelector("[data-try]");
  var src = document.getElementById("tp-data");
  if (!root || !src) return;
  var T = JSON.parse(src.textContent);
  var body = root.querySelector(".tp-body"), prog = root.querySelector(".tp-prog i");
  var useUrl = root.getAttribute("data-use") || "#";
  var S = T.settings || {}, Q = T.questions || [], idx = {}, i;
  for (i = 0; i < Q.length; i++) idx[Q[i].id] = i;
  var HID = { utm_source: "newsletter", utm_medium: "email", utm_campaign: "spring", ref: "friend" };
  var st;

  function reset() { st = { pos: -1, ans: {}, hist: [], done: false }; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function label(q, v) {
    if (v == null || v === "") return "";
    if (q && q.options) {
      var find = function (id) { for (var k = 0; k < q.options.length; k++) if (q.options[k].id === id) return q.options[k].label; return id; };
      if (Array.isArray(v)) return v.map(find).join(", ");
      return find(v);
    }
    if (q && q.type === "yes_no") return v === true ? "Yes" : v === false ? "No" : v;
    if (Array.isArray(v)) return v.join(" to ");
    if (typeof v === "object") return v.name || Object.keys(v).map(function (k) { return v[k]; }).filter(Boolean).join(", ");
    return String(v);
  }
  function score() {
    var sc = 0;
    Q.forEach(function (q) {
      var a = st.ans[q.id]; if (a == null || !q.options) return;
      var picks = Array.isArray(a) ? a : [a];
      q.options.forEach(function (o) { if (o.correct && picks.indexOf(o.id) > -1) sc += o.points || (T.scoring && T.scoring.points_per_correct) || 1; });
    });
    return sc;
  }
  // Text with recall filled in and [placeholders] marked. Escapes first.
  function txt(s) {
    var out = esc(s).replace(/\{\{(?:answer:)?(\w+)\}\}/g, function (m, id) {
      if (id === "score") return String(score());
      if (idx[id] != null) { var l = label(Q[idx[id]], st.ans[id]); return l ? esc(l) : "…"; }
      return esc(HID[id] || "sample");
    });
    return out.replace(/\[([^\]\n]{1,60})\]/g, '<mark class="ph-mark">[$1]</mark>');
  }
  function plain(s) { var d = document.createElement("div"); d.innerHTML = txt(s); return d.textContent; }
  function setProg() {
    if (!prog) return;
    var p = st.pos < 0 ? 0 : st.done ? 100 : Math.round(100 * st.pos / Math.max(Q.length, 1));
    prog.style.width = p + "%"; prog.parentNode.hidden = S.progress_bar === false;
  }
  var L = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

  function field(q, n) {
    var a = st.ans[q.id], t = q.type, h = "", ph = esc(plain(q.placeholder || ""));
    var num = S.question_numbers ? '<span class="tp-n">' + (n + 1) + " →</span>" : "";
    var head = '<p class="tp-qt" id="tq-' + q.id + '">' + num + txt(q.title) + (q.required ? ' <span class="tp-req" aria-hidden="true">*</span>' : "") + "</p>" +
      (q.description ? '<p class="tp-qh">' + txt(q.description) + "</p>" : "");
    var aria = ' aria-labelledby="tq-' + q.id + '"';
    if (t === "statement") return head + "";
    if (t === "multiple_choice" || t === "checkboxes" || t === "yes_no") {
      var opts = t === "yes_no" ? [{ id: true, label: "Yes" }, { id: false, label: "No" }] : (q.options || []).slice();
      if (q.allow_other) opts.push({ id: "__other", label: "Other" });
      var multi = t === "checkboxes", cols = opts.length >= 6 && opts.every(function (o) { return String(o.label).length < 28; });
      h = '<div class="tp-opts' + (cols ? " two" : "") + '" role="' + (multi ? "group" : "radiogroup") + '"' + aria + ">";
      opts.forEach(function (o, k) {
        var on = multi ? (a || []).indexOf(o.id) > -1 : a === o.id;
        h += '<button type="button" class="tp-opt' + (on ? " on" : "") + '" role="' + (multi ? "checkbox" : "radio") + '" aria-checked="' + on + '" data-o="' + esc(JSON.stringify(o.id)) + '"><kbd>' + L[k % 26] + "</kbd><span>" + txt(o.label) + "</span></button>";
      });
      h += "</div>";
      if (q.allow_other) h += '<input class="tp-in tp-other" placeholder="Type your answer" aria-label="Other"' + ((multi ? (a || []).indexOf("__other") > -1 : a === "__other") ? "" : " hidden") + ' value="' + esc(st.ans[q.id + "_other"] || "") + '">';
      if (multi && (q.max_selected || q.min_selected)) h += '<p class="tp-qh">' + (q.min_selected ? "Choose at least " + q.min_selected + ". " : "") + (q.max_selected ? "Choose up to " + q.max_selected + "." : "") + "</p>";
      return head + h;
    }
    if (t === "dropdown") {
      h = '<select class="tp-in"' + aria + '><option value="">Choose one</option>';
      (q.options || []).forEach(function (o) { h += '<option value="' + esc(o.id) + '"' + (a === o.id ? " selected" : "") + ">" + esc(plain(o.label)) + "</option>"; });
      return head + h + "</select>";
    }
    if (t === "rating") {
      var sym = { heart: "♥", thumb: "👍" }[q.shape] || "★", sc = q.scale || 5;
      h = '<div class="tp-rate" role="radiogroup"' + aria + ">";
      for (var r = 1; r <= sc; r++) h += '<button type="button" class="' + (a >= r ? "on" : "") + '" data-v="' + r + '" aria-label="' + r + " of " + sc + '">' + sym + "</button>";
      return head + h + "</div>";
    }
    if (t === "opinion_scale") {
      var lo = q.min == null ? 1 : q.min, hi = q.max || 5;
      h = '<div class="tp-scale" role="radiogroup"' + aria + ">";
      for (var v = lo; v <= hi; v++) h += '<button type="button" class="' + (a === v ? "on" : "") + '" data-v="' + v + '">' + v + "</button>";
      h += "</div>";
      if (q.labels) h += '<div class="tp-scale-l"><span>' + txt(q.labels.min || "") + "</span><span>" + txt(q.labels.max || "") + "</span></div>";
      return head + h;
    }
    if (t === "long_text") return head + '<textarea class="tp-in" rows="3" placeholder="' + (ph || "Type your answer") + '"' + aria + ">" + esc(a || "") + "</textarea>";
    if (t === "date") return head + '<input class="tp-in" type="' + (q.include_time ? "datetime-local" : "date") + '" value="' + esc(a || "") + '"' + aria + ">";
    if (t === "date_range") { a = a || []; return head + '<div class="tp-row"><input class="tp-in" type="date" data-k="0" value="' + esc(a[0] || "") + '" aria-label="From"><input class="tp-in" type="date" data-k="1" value="' + esc(a[1] || "") + '" aria-label="To"></div>'; }
    if (t === "file_upload") return head + '<label class="tp-file"><input type="file"' + (q.max_files > 1 ? " multiple" : "") + (q.accept ? ' accept="' + esc(q.accept.join(",")) + '"' : "") + '><span>Choose a file' + (q.max_mb ? " · up to " + q.max_mb + " MB" : "") + "</span></label>" + (a ? '<p class="tp-qh">' + esc(a.name) + "</p>" : "") + '<p class="tp-note">Preview: the file stays on your device and nothing is uploaded. You can skip this step here.</p>';
    if (t === "address") {
      var names = { line1: "Address line 1", line2: "Address line 2", city: "City", state: "State", postcode: "Postcode", country: "Country" };
      a = a || {}; h = '<div class="tp-grid">';
      (q.fields || ["line1", "city", "postcode", "country"]).forEach(function (f) { h += '<input class="tp-in" data-k="' + f + '" placeholder="' + (names[f] || f) + '" aria-label="' + (names[f] || f) + '" value="' + esc(a[f] || "") + '">'; });
      return head + h + "</div>";
    }
    if (t === "consent") return head + '<label class="tp-consent"><input type="checkbox"' + (a ? " checked" : "") + "><span>" + txt(q.text || "I agree") + (q.link_label ? ' <u>' + esc(q.link_label) + "</u>" : "") + "</span></label>";
    if (t === "payment") {
      var amts = q.suggested_amounts || [];
      if (amts.length) { h = '<div class="tp-opts tp-amts" role="radiogroup"' + aria + ">"; amts.forEach(function (m) { h += '<button type="button" class="tp-opt' + (a === m ? " on" : "") + '" data-o="' + m + '"><span>' + m.toLocaleString() + "</span></button>"; }); h += "</div>"; }
      var amt = a || q.amount;
      return head + (q.description ? "" : "") + h + '<div class="tp-pay"><span>' + txt(q.description || "Payment") + "</span><b>" + (amt ? Number(amt).toLocaleString() : "Amount you set") + '</b></div><button type="button" class="tp-btn tp-paybtn">Pay' + (amt ? " " + Number(amt).toLocaleString() : "") + " · preview, no charge</button>";
    }
    if (t === "booking") {
      var d = new Date(), days = [], k2 = 0;
      while (days.length < 5 && k2 < 10) { d.setDate(d.getDate() + 1); k2++; if (d.getDay() % 6) days.push(new Date(d)); }
      h = '<div class="tp-slots">';
      days.slice(0, 3).forEach(function (dd) {
        var lab = dd.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
        h += "<div><b>" + esc(lab) + "</b>";
        ["10:00", "12:30", "16:00"].forEach(function (tm) { var val = lab + ", " + tm; h += '<button type="button" class="' + (a === val ? "on" : "") + '" data-o="' + esc(JSON.stringify(val)) + '">' + tm + "</button>"; });
        h += "</div>";
      });
      return head + h + '</div><p class="tp-note">Sample times. Once published, the slots come from your calendar' + (q.duration_minutes ? ", " + q.duration_minutes + " minutes each" : "") + ".</p>";
    }
    if (t === "audio") return head + '<button type="button" class="tp-btn line" disabled>● Record</button><p class="tp-note">Recording works once you publish.</p>';
    var type = { email: "email", phone: "tel", number: "number", url: "url" }[t] || "text";
    return head + '<input class="tp-in" type="' + type + '" placeholder="' + (ph || (t === "email" ? "name@example.com" : t === "phone" ? "Phone number" : "Type your answer")) + '" value="' + esc(a || "") + '"' + aria +
      (q.min != null && t === "number" ? ' min="' + q.min + '"' : "") + (q.max != null && t === "number" ? ' max="' + q.max + '"' : "") + ">" + (q.unit ? '<p class="tp-qh">' + esc(q.unit) + "</p>" : "");
  }

  function empty(q) {
    var a = st.ans[q.id];
    // Uploads and recordings never block the preview: nothing leaves the visitor's device.
    if (q.type === "statement" || q.type === "audio" || q.type === "file_upload") return false;
    if (q.type === "consent") return !a;
    if (Array.isArray(a)) return !a.length || (q.type === "date_range" && !(a[0] && a[1]));
    if (a && typeof a === "object" && !(a instanceof Date)) return !Object.keys(a).some(function (k) { return a[k]; });
    return a == null || a === "";
  }
  function test(rule) {
    var w = rule.when, a = st.ans[rule.from], v = w.value;
    switch (w.op) {
      case "is": return a === v;
      case "is_not": return a != null && a !== v;
      case "contains": return Array.isArray(a) && a.indexOf(v) > -1;
      case "answered": return a != null && a !== "" && !(Array.isArray(a) && !a.length);
      case "gt": return +a > v; case "lt": return +a < v; case "gte": return +a >= v; case "lte": return +a <= v;
    }
    return false;
  }
  function endingFor(id) {
    var E = T.endings || [], k;
    if (id) for (k = 0; k < E.length; k++) if (E[k].id === id) return E[k];
    var sc = T.scoring || {};
    if (sc.mode === "graded") { var s = score(); for (k = 0; k < E.length; k++) { var r = E[k].score_range; if (r && s >= r[0] && s <= r[1]) return E[k]; } }
    if (sc.mode === "outcome") {
      var tally = {};
      Q.forEach(function (q) { var a = st.ans[q.id]; (q.options || []).forEach(function (o) { if (o.outcome && (Array.isArray(a) ? a.indexOf(o.id) > -1 : a === o.id)) tally[o.outcome] = (tally[o.outcome] || 0) + 1; }); });
      var best = null; E.forEach(function (en) { if (en.outcome && (best == null || (tally[en.outcome] || 0) > (tally[best.outcome] || 0))) best = en; });
      if (best) return best;
    }
    return E[0] || { title: "Thanks", description: "" };
  }
  function next() {
    var q = Q[st.pos], target = null;
    (T.logic || []).some(function (r) { if (r.from === q.id && test(r)) { target = r.go_to; return true; } });
    st.hist.push(st.pos);
    if (target && idx[target] != null) st.pos = idx[target];
    else if (target) return finish(target);
    else st.pos++;
    if (st.pos >= Q.length) return finish();
    draw();
  }
  function finish(endId) { st.done = true; st.end = endingFor(endId); draw(); }

  function pollResults() {
    var h = '<div class="tp-poll"><p class="tp-note">Sample results, not real votes.</p>';
    Q.forEach(function (q) {
      if (!q.options) return;
      var seed = 7, ws = q.options.map(function (o, k) { seed = (seed * 31 + o.label.length + k * 13) % 97; return 10 + seed; });
      var tot = ws.reduce(function (x, y) { return x + y; }, 0);
      h += "<p><b>" + txt(q.title) + "</b></p>";
      q.options.forEach(function (o, k) { var p = Math.round(100 * ws[k] / tot); h += '<div class="tp-bar"><span>' + txt(o.label) + '</span><i style="width:' + p + '%"></i><em>' + p + "%</em></div>"; });
    });
    return h + "</div>";
  }

  function draw() {
    setProg();
    var h = "";
    if (st.pos < 0 && !st.done) {
      var w = T.welcome || {};
      h = '<div class="tp-screen tp-welcome"><p class="tp-qt big">' + txt(w.title || T.title) + "</p>" + (w.description ? '<p class="tp-qh">' + txt(w.description) + "</p>" : "") +
        '<button type="button" class="tp-btn" data-act="start">' + esc(w.button || "Start") + '</button><p class="tp-note">press Enter ↵</p></div>';
    } else if (st.done && !st.card) {
      var en = st.end, sc = T.scoring && T.scoring.mode === "graded";
      h = '<div class="tp-screen tp-end"><p class="tp-qt big">' + txt(en.title) + "</p>" + (en.description ? '<p class="tp-qh">' + txt(en.description) + "</p>" : "") +
        (sc ? '<p class="tp-score">Score: <b>' + score() + "</b></p>" : "") + (T.kind === "poll" ? pollResults() : "") +
        (en.button && en.button.label ? '<button type="button" class="tp-btn" disabled title="Works once you publish">' + esc(en.button.label) + "</button>" : "") +
        '<button type="button" class="tp-link" data-act="card">What happens next?</button></div>';
      setTimeout(function () { if (st.done && !st.card) { st.card = true; draw(); } }, 4500);
    } else if (st.done) {
      var rows = Q.filter(function (q) { return !empty(q); }).slice(0, 4).map(function (q) { return esc(plain(label(q, st.ans[q.id]))).slice(0, 40); });
      h = '<div class="tp-screen tp-card"><p class="tp-qt">That\'s what your respondents see at the end.</p><p class="tp-qh">This was a preview, so no email went out and nothing was saved.</p>' +
        '<div class="tp-actions"><button type="button" class="tp-btn line" data-act="restart">Try again</button><a class="tp-btn" href="' + esc(useUrl.replace("src=hero", "src=endcard")) + '">Use this template</a></div>' +
        (rows.length ? '<div class="tp-resp"><small>How it looks in Responses</small><div>' + rows.map(function (r) { return "<span>" + r + "</span>"; }).join("") + "</div></div>" : "") + "</div>";
    } else if (S.layout === "all_on_one") {
      h = '<div class="tp-screen tp-all">' + Q.map(function (q, n) { return '<div class="tp-q" data-q="' + q.id + '">' + field(q, n) + "</div>"; }).join("") +
        '<p class="tp-err" hidden>Please answer the required questions.</p><button type="button" class="tp-btn" data-act="submit">' + (T.kind === "poll" ? "Vote" : "Submit") + "</button></div>";
    } else {
      var q = Q[st.pos];
      h = '<div class="tp-screen"><div class="tp-q" data-q="' + q.id + '">' + field(q, st.pos) + '</div><p class="tp-err" hidden>Please answer this question.</p>' +
        '<div class="tp-nav"><button type="button" class="tp-back" data-act="back" aria-label="Back"' + (st.hist.length ? "" : " disabled") + '>←</button>' +
        '<button type="button" class="tp-btn" data-act="ok">' + esc(q.type === "statement" ? (q.button || "Continue") : "OK ✓") + '</button><span class="tp-note">press Enter ↵</span></div></div>';
    }
    body.innerHTML = h;
    var f = body.querySelector(".tp-in:not([type=date]):not([type=datetime-local])");
    if (f && root.classList.contains("tp-active")) try { f.focus({ preventScroll: true }); } catch (x) {}
  }

  function qOf(el) { var w = el.closest("[data-q]"); return w ? Q[idx[w.getAttribute("data-q")]] : null; }
  function ok() {
    if (S.layout === "all_on_one") {
      var miss = Q.some(function (q) { return q.required && empty(q); });
      if (miss) { body.querySelector(".tp-err").hidden = false; return; }
      var tgt = null; (T.logic || []).forEach(function (r) { if (!tgt && test(r) && idx[r.go_to] == null) tgt = r.go_to; });
      return finish(tgt);
    }
    var q = Q[st.pos];
    if (q.required && empty(q)) { body.querySelector(".tp-err").hidden = false; return; }
    if (q.type === "checkboxes" && q.min_selected && (st.ans[q.id] || []).length < q.min_selected && (st.ans[q.id] || []).length) { var er = body.querySelector(".tp-err"); er.textContent = "Choose at least " + q.min_selected + "."; er.hidden = false; return; }
    next();
  }

  root.addEventListener("click", function (ev) {
    var b = ev.target.closest("button,[data-act]"); if (!b || !root.contains(b)) return;
    root.classList.add("tp-active");
    var act = b.getAttribute("data-act");
    if (act === "start") { st.pos = 0; if (!Q.length) return finish(); return draw(); }
    if (act === "ok" || act === "submit") return ok();
    if (act === "back") { if (st.hist.length) { st.pos = st.hist.pop(); draw(); } return; }
    if (act === "restart") { reset(); return draw(); }
    if (act === "card") { st.card = true; return draw(); }
    if (act === "full") { var on = root.classList.toggle("tp-full"); document.body.classList.toggle("tp-lock", on); b.setAttribute("aria-pressed", on); return; }
    if (act === "dev") { root.classList.toggle("tp-phone", b.getAttribute("data-v") === "phone"); [].forEach.call(root.querySelectorAll('[data-act="dev"]'), function (x) { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); }); return; }
    var q = qOf(b); if (!q) return;
    if (b.classList.contains("tp-paybtn")) { if (empty(q)) st.ans[q.id] = q.amount || 0; return ok(); }
    var multi = q.type === "checkboxes";
    if (b.hasAttribute("data-o")) {
      var v = JSON.parse(b.getAttribute("data-o"));
      if (multi) {
        var arr = (st.ans[q.id] || []).slice(), at = arr.indexOf(v);
        if (at > -1) arr.splice(at, 1); else if (!q.max_selected || arr.length < q.max_selected) arr.push(v);
        st.ans[q.id] = arr;
      } else st.ans[q.id] = v;
    } else if (b.hasAttribute("data-v")) st.ans[q.id] = +b.getAttribute("data-v");
    else return;
    var keep = S.layout === "all_on_one";
    if (keep) { var w = b.closest("[data-q]"), n = idx[q.id]; w.innerHTML = field(q, n); return; }
    draw();
    var single = !multi && v !== "__other" && q.type !== "payment";
    if (single && (S.auto_advance !== false)) setTimeout(function () { if (!st.done && Q[st.pos] === q) ok(); }, 260);
  });
  root.addEventListener("input", function (ev) {
    var el = ev.target, q = qOf(el); if (!q) return;
    if (el.classList.contains("tp-other")) { st.ans[q.id + "_other"] = el.value; return; }
    if (q.type === "date_range") { var a = (st.ans[q.id] || ["", ""]).slice(); a[+el.getAttribute("data-k")] = el.value; st.ans[q.id] = a; return; }
    if (q.type === "address") { var o = st.ans[q.id] || {}; o[el.getAttribute("data-k")] = el.value; st.ans[q.id] = o; return; }
    if (q.type === "consent") { st.ans[q.id] = el.checked; return; }
    if (q.type === "file_upload") { var fl = el.files && el.files[0]; st.ans[q.id] = fl ? { name: fl.name + " · " + Math.max(1, Math.round(fl.size / 1024)) + " KB" } : null; draw(); return; }
    st.ans[q.id] = q.type === "number" ? (el.value === "" ? "" : +el.value) : el.value;
  });
  root.addEventListener("change", function (ev) { var el = ev.target; if (el.type === "checkbox" || el.type === "file" || el.tagName === "SELECT") el.dispatchEvent(new Event("input", { bubbles: true })); });
  root.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape" && root.classList.contains("tp-full")) { root.querySelector('[data-act="full"]').click(); return; }
    if (ev.key !== "Enter" || ev.target.tagName === "TEXTAREA" || ev.target.tagName === "BUTTON" || ev.target.tagName === "A") return;
    ev.preventDefault();
    if (st.pos < 0 && !st.done) { st.pos = 0; draw(); } else if (!st.done) ok();
  });
  reset(); draw();
})();
