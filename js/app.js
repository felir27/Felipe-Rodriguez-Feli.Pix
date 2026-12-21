/* Site logic. Content data lives in js/photos.js. */
(function () {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) n.setAttribute(k, v === true ? "" : v);
    }
    kids.flat().forEach((c) => c != null && n.append(c));
    return n;
  };
  const svgIcon = (d, tag = "path") => {
    const ns = "http://www.w3.org/2000/svg";
    const s = document.createElementNS(ns, "svg");
    s.setAttribute("class", "ico-inline");
    s.setAttribute("viewBox", "0 0 20 20");
    s.setAttribute("aria-hidden", "true");
    const p = document.createElementNS(ns, tag);
    p.setAttribute(tag === "polygon" ? "points" : "d", d);
    s.append(p);
    return s;
  };
  const svgStar = () => svgIcon("10 2.5 12.4 7.4 17.8 8.2 13.9 12 14.8 17.4 10 14.8 5.2 17.4 6.1 12 2.2 8.2 7.6 7.4", "polygon");
  const svgCheck = () => svgIcon("M4.5 10.5 8.5 14.5 15.5 6.5");
  const svgArrowR = () => svgIcon("M4 10h12M11.5 5.5 16 10l-4.5 4.5");
  const svgCheckDraw = () => { const s = svgCheck(); s.classList.add("ico-check-draw"); return s; };
  const svgAlert = () => {
    const ns = "http://www.w3.org/2000/svg";
    const s = document.createElementNS(ns, "svg");
    s.setAttribute("class", "ico-inline");
    s.setAttribute("viewBox", "0 0 20 20");
    s.setAttribute("aria-hidden", "true");
    const c = document.createElementNS(ns, "circle");
    c.setAttribute("cx", "10"); c.setAttribute("cy", "10"); c.setAttribute("r", "7.5");
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", "M10 6.5v4.5M10 13.5h.01");
    s.append(c, p);
    return s;
  };

  const fmtDate = (iso) => {
    const d = new Date(iso + "T12:00:00");
    return isNaN(d) ? iso : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };
  const exif = (p) => [p.camera, p.lens, p.settings].filter(Boolean).join(" · ");
  const SHOOT_LIST = (typeof SHOOTS !== "undefined" ? SHOOTS : []).slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const catBySlug = (slug) => CATEGORIES.find((c) => c.slug === slug);
  const shootBySlug = (slug) => SHOOT_LIST.find((c) => c.slug === slug);
  const photosIn = (slug) => PHOTOS.filter((p) => p.category === slug);
  const photosInShoot = (slug) => {
    const cover = (SHOOT_LIST.find((s) => s.slug === slug) || {}).cover;
    return PHOTOS.filter((p) => p.shoot === slug)
      .sort((a, b) => (b.src === cover) - (a.src === cover) || b.date.localeCompare(a.date));
  };
  const fmtMonth = (iso) => {
    const d = new Date((iso || "") + "T12:00:00");
    return isNaN(d) ? (iso || "") : d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  };

  const SIZE_MAP = typeof SIZES !== "undefined" ? SIZES : {};
  const STEPS = typeof SIZE_STEPS !== "undefined" ? SIZE_STEPS : [];
  function imgAttrs(src, sizes) {
    const dim = SIZE_MAP[src];
    if (!dim) return { src };
    const [w, h] = dim;
    const name = src.replace(/^images\//, "");
    const set = STEPS.filter((s) => s < w).map((s) => `images/${s}/${name} ${s}w`).concat(`${src} ${w}w`).join(", ");
    return { src, srcset: set, sizes: sizes || "100vw", width: w, height: h };
  }
  /* ---------- Motion helpers (soft-craft layer) ---------- */
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
  const canVT = () => typeof document.startViewTransition === "function" && !reduceMotion.matches;
  const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";

  // Skeleton handoff: frame shimmers (CSS) until the photo has decoded, then the photo fades up to full opacity.
  function trackLoad(node) {
    if (node.complete && node.naturalWidth) { node.dataset.loaded = "true"; return node; }
    node.dataset.loaded = "false";
    const done = () => { node.dataset.loaded = "true"; };
    node.addEventListener("load", done, { once: true });
    node.addEventListener("error", done, { once: true });
    return node;
  }
  const waitForImg = (node, ms = 350) => (node.complete && node.naturalWidth)
    ? Promise.resolve()
    : Promise.race([node.decode ? node.decode().catch(() => {}) : Promise.resolve(), new Promise((r) => setTimeout(r, ms))]);
  const inView = (node) => { const r = node.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.width > 0; };

  // Tap pill glide: one pill per group travels (spring) to the active item. Groups must be position: relative.
  function makeGlide(group, getTarget) {
    if (!group) return () => {};
    const pill = el("span", { class: "glide no-anim", "aria-hidden": "true" });
    group.prepend(pill);
    let placed = false;
    const update = (instant) => {
      const t = getTarget();
      if (!t || !t.offsetWidth) { pill.style.opacity = "0"; if (!t) placed = false; return; }
      const snap = instant === true || !placed || reduceMotion.matches;
      pill.classList.toggle("no-anim", snap);
      pill.style.width = `${t.offsetWidth}px`;
      pill.style.height = `${t.offsetHeight}px`;
      pill.style.translate = `${t.offsetLeft}px ${t.offsetTop}px`;
      pill.style.opacity = "1";
      if (snap) { void pill.offsetWidth; requestAnimationFrame(() => pill.classList.remove("no-anim")); }
      placed = true;
      group.classList.add("has-glide");
    };
    if ("ResizeObserver" in window) {
      let roRaf = 0;
      new ResizeObserver(() => {
        if (roRaf) return;
        roRaf = requestAnimationFrame(() => { roRaf = 0; update(true); });
      }).observe(group);
    }
    return update;
  }

  // Button to progress: swap a button's contents smoothly without animating layout width.
  function morphButton(btn, kids, state) {
    btn.replaceChildren(...kids);
    if (state) btn.dataset.state = state; else delete btn.dataset.state;
    if (reduceMotion.matches) return;
    [...btn.children].forEach((k) => k.animate(
      { opacity: [0, 1], transform: ["scale(0.92)", "none"] },
      { duration: 240, easing: EASE_OUT }));
  }

  const img = (src, alt, sizes, lazy = true) => trackLoad(el("img", { ...imgAttrs(src, sizes), alt: alt || "", loading: lazy ? "lazy" : null, decoding: lazy ? "async" : "sync" }));
  const setImg = (node, src, sizes) => { const a = imgAttrs(src, sizes); ["srcset", "sizes", "width", "height"].forEach((k) => a[k] ? node.setAttribute(k, a[k]) : node.removeAttribute(k)); node.src = src; };
  const imgEl = (p, lazy = true, sizes) => img(p.src, p.title, sizes, lazy);
  const ratioOf = (src) => { const d = SIZE_MAP[src]; return d ? d[0] / d[1] : 1.5; };

  function photoRows(items, srcOf, makeTile, cls) {
    const rows = [];
    for (let i = 0, n = 2; i < items.length; i += n, n = n === 2 ? 3 : 2) rows.push(items.slice(i, i + n));
    return rows.map((row) => el("div", { class: `photo-row ${cls}` }, row.map((it) => {
      const t = makeTile(it, row.length);
      t.style.flex = `${ratioOf(srcOf(it)).toFixed(4)} 1 0`;
      return t;
    })));
  }

  /* ---------- Static site text, Hero & Recessed Darkroom Highlights ---------- */
  function fillSite() {
    const first = SITE.name.split(" ")[0];
    const initials = SITE.name.split(/\s+/).map((w) => w[0]).join(".") + ".";
    const set = (key, val) => document.querySelectorAll(`[data-site="${key}"]`).forEach((n) => (n.textContent = val));
    set("name", SITE.name);
    set("first", first);
    set("initials", initials);

    const heroPhoto = PHOTOS.find((p) => p.src === SITE.heroImage);
    setImg($("#hero-img"), SITE.heroImage, "(max-width: 820px) 100vw, 1040px");
    trackLoad($("#hero-img"));
    $("#hero-img").alt = heroPhoto ? heroPhoto.title : SITE.name;
    const heroOpen = $("#hero-open");
    if (heroOpen && heroPhoto) {
      heroOpen.setAttribute("aria-label", `Open ${heroPhoto.title} full screen`);
      heroOpen.onclick = (e) => openLightbox([heroPhoto], 0, e.currentTarget, { hideCat: false });
    }

    // Recessed Darkroom Highlights band (pure photos, captions live in lightbox)
    const hlList = (SITE.highlights || [])
      .map((src) => PHOTOS.find((p) => p.src === src))
      .filter(Boolean);
    $("#highlights").hidden = hlList.length === 0;
    const hlTotalRatio = hlList.reduce((acc, p) => acc + ratioOf(p.src), 0) || 1;
    $("#highlights-row").replaceChildren(...hlList.map((p, idx) => {
      const r = ratioOf(p.src);
      return el("figure", { class: "highlight-card", style: `flex: ${r.toFixed(4)} 1 0` },
        el("button", {
          type: "button",
          class: "highlight-open",
          "aria-label": `Open ${p.title} full screen`,
          onclick: (e) => openLightbox(hlList, idx, e.currentTarget, { hideCat: false }),
        }, imgEl(p, false, `(max-width: 760px) 100vw, ${Math.round(1320 * r / hlTotalRatio)}px`))
      );
    }));

    // About + Refined Archival Ledger
    $("#about-text").replaceChildren(...SITE.about.map((t) => el("p", { text: t })));
    const aboutPhoto = PHOTOS.find((p) => p.src === SITE.aboutImage) || PHOTOS[0];
    if (aboutPhoto) {
      setImg($("#about-img"), aboutPhoto.src, "(max-width: 820px) 100vw, 360px");
      trackLoad($("#about-img"));
      $("#about-img").alt = aboutPhoto.title || "";
      const aboutOpen = $("#about-open");
      if (aboutOpen) {
        aboutOpen.setAttribute("aria-label", `Open ${aboutPhoto.title} full screen`);
        aboutOpen.onclick = (e) => openLightbox([aboutPhoto], 0, e.currentTarget, { hideCat: false });
      }
    }

    const facts = [
      ["Awards", PHOTOS.filter((p) => p.award).map((p) => `“${p.title}”: ${p.award}`).join("; "), true],
    ].filter(([, v]) => v);
    $("#about-facts").replaceChildren(...facts.map(([k, v, isAward]) => {
      const cls = [isAward ? "is-award" : "", /^[“"‘']/.test(v) ? "has-lead-quote" : ""].filter(Boolean).join(" ") || null;
      return el("div", { class: "ledger-row" },
        el("dt", { text: k }),
        el("dd", { class: cls, text: v }));
    }));

    if (SITE.formAccessKey && !SITE.formEndpoint) SITE.formEndpoint = "https://api.web3forms.com/submit";
    $("#f-submit").textContent = SITE.formEndpoint ? "Send request" : "Open as email draft";
    $("#f-hint").hidden = !!SITE.formEndpoint;
    $("#contact-email").textContent = SITE.email;
    $("#contact-email").href = `mailto:${SITE.email}`;
    if (SITE.instagram) { const ig = $("#contact-ig"); ig.href = SITE.instagram; ig.hidden = false; }
    $("#to-top").addEventListener("click", () => scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
    $("#footer-copy").textContent = `© ${new Date().getFullYear()} ${SITE.name}`;
    document.title = `${SITE.name} | ${SITE.tagline}`;
  }

  /* ---------- Concept A: Guided 3-Step Booking Studio ---------- */
  function setupBookingWizard() {
    const form = $("#contact-form");
    const status = $("#f-status");
    const btn = $("#f-submit");

    const disciplines = SITE.disciplines && SITE.disciplines.length
      ? SITE.disciplines
      : (SITE.requestTypes || []).map((label) => ({ label, desc: "" }));
    const cities = SITE.cities && SITE.cities.length
      ? SITE.cities
      : [{ name: "Atlanta, GA", sub: "" }, { name: "Miami, FL", sub: "" }];

    const wiz = {
      step: 1,
      type: disciplines[0].label,
      city: cities[0].name,
      date: "",
      flex: "Flexible",
    };
    // ?book=graduation (from the /graduation/ page) preselects that shoot type.
    const preset = (new URLSearchParams(location.search).get("book") || "").toLowerCase();
    const presetType = preset && disciplines.find((d) => d.label.toLowerCase().includes(preset));
    if (presetType) wiz.type = presetType.label;

    const discWrap = $("#wiz-disciplines");
    discWrap.replaceChildren(...disciplines.map((d) =>
      el("button", {
        type: "button",
        class: "disc-card",
        "data-val": d.label,
        "aria-pressed": String(d.label === wiz.type),
        onclick: () => { wiz.type = d.label; syncWizard(); },
      }, el("strong", { text: d.label }), d.desc ? el("span", { text: d.desc }) : null)
    ));

    const cityWrap = $("#wiz-cities");
    cityWrap.replaceChildren(...cities.map((c) =>
      el("button", {
        type: "button",
        class: "city-card",
        "data-val": c.name,
        "aria-pressed": String(c.name === wiz.city),
        onclick: () => { wiz.city = c.name; syncWizard(); },
      }, el("strong", { text: c.name }), c.sub ? el("span", { text: c.sub }) : null)
    ));

    $("#wiz-flex").querySelectorAll("button").forEach((b) => {
      b.addEventListener("click", () => {
        wiz.flex = b.dataset.flex || "Flexible";
        syncWizard();
      });
    });

    $("#f-date").addEventListener("change", (e) => {
      wiz.date = e.target.value || "";
      syncWizard();
    });

    function goToStep(nextStep) {
      wiz.step = Math.max(1, Math.min(3, nextStep));
      syncWizard();
    }

    $("#wiz-next-1").addEventListener("click", () => { goToStep(2); $("#wiz-cities button")?.focus(); });
    $("#wiz-prev-2").addEventListener("click", () => goToStep(1));
    $("#wiz-next-2").addEventListener("click", () => { goToStep(3); $("#f-name").focus(); });
    $("#wiz-prev-3").addEventListener("click", () => goToStep(2));
    $("#wiz-change-type").addEventListener("click", () => goToStep(1));

    [1, 2, 3].forEach((n) => {
      $(`#wiz-step-btn-${n}`).addEventListener("click", () => goToStep(n));
    });

    const flexGlide = makeGlide($("#wiz-flex"), () => $("#wiz-flex").querySelector('button[aria-pressed="true"]'));
    function syncWizard() {
      discWrap.querySelectorAll(".disc-card").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.val === wiz.type)));
      cityWrap.querySelectorAll(".city-card").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.val === wiz.city)));
      $("#wiz-flex").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.flex === wiz.flex)));
      flexGlide();

      const timingStr = wiz.date ? `${fmtDate(wiz.date)} · ${wiz.flex}` : wiz.flex;
      $("#pill-type-val").textContent = wiz.type;
      $("#pill-summary-3").textContent = `${wiz.type} · ${wiz.city}`;
      $("#wiz-sub-1").textContent = wiz.type;
      $("#wiz-sub-2").textContent = `${wiz.city} · ${timingStr}`;

      [1, 2, 3].forEach((n) => {
        const btnEl = $(`#wiz-step-btn-${n}`);
        const numEl = $(`#wiz-num-${n}`);
        const panelEl = $(`#wiz-panel-${n}`);
        const isCurrent = wiz.step === n;
        const isDone = n < wiz.step;
        btnEl.classList.toggle("active", isCurrent);
        btnEl.classList.toggle("done", isDone);
        if (isCurrent) btnEl.setAttribute("aria-current", "step"); else btnEl.removeAttribute("aria-current");
        if (isDone) numEl.replaceChildren(svgCheck(), el("span", { class: "sr-only", text: " (completed)" })); else numEl.textContent = String(n).padStart(2, "0");
        panelEl.hidden = !isCurrent;
      });
    }
    syncWizard();

    let copyTimer = null;
    const copyBtn = $("#copy-email");
    const copyStatus = $("#copy-status");
    copyBtn.addEventListener("click", () => {
      const done = () => {
        copyStatus.textContent = "Email address copied.";
        if (copyBtn.dataset.state !== "done") morphButton(copyBtn, [svgCheckDraw(), el("span", { text: "Copied" })], "done");
        clearTimeout(copyTimer);
        copyTimer = setTimeout(() => morphButton(copyBtn, [el("span", { text: "Copy" })]), 2200);
      };
      try {
        navigator.clipboard.writeText(SITE.email).then(done, selectAddr);
      } catch (e) { selectAddr(); }
    });
    function selectAddr() {
      const r = document.createRange(); r.selectNodeContents($("#contact-email"));
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      copyStatus.textContent = `Email selected: ${SITE.email}`;
    }

    const clearInvalid = () => form.querySelectorAll("[aria-invalid]").forEach((f) => {
      f.removeAttribute("aria-invalid");
      f.removeAttribute("aria-describedby");
    });
    const showStatus = (kind, msg) => {
      if (kind === "err") {
        status.setAttribute("role", "alert");
        status.className = "form-status err";
        status.replaceChildren(svgAlert(), el("span", {}, el("strong", { text: "Error: " }), msg));
      } else if (kind === "ok") {
        status.setAttribute("role", "status");
        status.className = "form-status ok";
        status.replaceChildren(svgCheck(), el("span", { text: msg }));
      } else {
        status.setAttribute("role", "status");
        status.className = "form-status";
        status.textContent = msg;
      }
    };
    form.querySelectorAll("[required]").forEach((f) => {
      f.addEventListener("input", () => {
        if (f.hasAttribute("aria-invalid")) {
          f.removeAttribute("aria-invalid");
          f.removeAttribute("aria-describedby");
        }
      });
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (wiz.step < 3) {
        goToStep(wiz.step + 1);
        if (wiz.step === 2) $("#wiz-cities button")?.focus();
        else $("#f-name").focus();
        return;
      }
      clearInvalid();
      showStatus("", "");
      const bad = [...form.querySelectorAll("[required]")].find((f) => !f.value.trim() || !f.checkValidity());
      if (bad) {
        bad.setAttribute("aria-invalid", "true");
        bad.setAttribute("aria-describedby", "f-status");
        const lbl = form.querySelector(`label[for="${bad.id}"]`)?.textContent.replace(/\s*\*\s*$/, "").trim() || "this field";
        showStatus("err", bad.type === "email" && bad.value.trim()
          ? "Please enter a valid email address."
          : `Please fill in “${lbl}”.`);
        bad.focus();
        return;
      }

      const v = (n) => (form.elements[n]?.value || "").trim();
      if (!SITE.formEndpoint) {
        const body = [
          `Name: ${v("name")}`,
          `Email: ${v("email")}`,
          `Type of request: ${wiz.type}`,
          `City: ${wiz.city}`,
          `Timing: ${wiz.date ? `${wiz.date} (${wiz.flex})` : wiz.flex}`,
          "",
          v("message"),
        ].join("\n");
        const mailto = `mailto:${SITE.email}?subject=${encodeURIComponent(`Photo request: ${wiz.type} (${wiz.city})`)}&body=${encodeURIComponent(body)}`;
        form.dataset.lastMailto = mailto;
        if (!window.__DISABLE_MAILTO_NAV__) location.href = mailto;
        showStatus("ok", `Your email app should open with this request filled in; press Send there. If nothing opened, email ${SITE.email}.`);
        showSubmitDone("Email draft opened");
        return;
      }

      if (!btn.dataset.label) btn.dataset.label = btn.textContent.trim();
      btn.disabled = true; btn.setAttribute("aria-busy", "true"); showStatus("", "Sending…");
      morphButton(btn, [el("span", { class: "btn-spinner", "aria-hidden": "true" }), el("span", { text: "Sending" })], "busy");
      try {
        const fd = new FormData(form);
        fd.set("request_type", wiz.type);
        fd.set("city", wiz.city);
        fd.set("flexibility", wiz.flex);
        if (SITE.formAccessKey) {
          fd.set("access_key", SITE.formAccessKey);
          fd.set("subject", `Photo request: ${wiz.type} (${wiz.city})`);
          fd.set("from_name", "felipix.pages.dev");
          fd.set("timing", wiz.date ? `${wiz.date} (${wiz.flex})` : wiz.flex);
        }
        const res = await fetch(SITE.formEndpoint, { method: "POST", body: fd, headers: { Accept: "application/json" } });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data || data.success !== true) {
          throw new Error((data && data.message) || `HTTP ${res.status} (invalid server response)`);
        }
        form.reset();
        clearInvalid();
        wiz.date = "";
        syncWizard();
        showStatus("ok", "Thanks, your request was sent. I'll reply within 48 hours.");
        showSubmitDone("Request sent");
      } catch (err) {
        showStatus("err", `Could not send (${err.message}). Please try again or email ${SITE.email}.`);
        resetSubmit();
      } finally { btn.disabled = false; btn.removeAttribute("aria-busy"); }
    });

    let submitTimer = null;
    function resetSubmit() {
      clearTimeout(submitTimer);
      if (btn.dataset.state) morphButton(btn, [el("span", { text: btn.dataset.label || "Send request" })]);
    }
    function showSubmitDone(label) {
      if (!btn.dataset.label) btn.dataset.label = btn.textContent.trim();
      clearTimeout(submitTimer);
      morphButton(btn, [svgCheckDraw(), el("span", { text: label })], "done");
      submitTimer = setTimeout(resetSubmit, 4500);
    }
  }

  /* ---------- Portfolio (Unified Scrim-Free Plates) ---------- */
  function renderPortfolio() {
    const order = typeof COLOR_ORDER !== "undefined" ? COLOR_ORDER : Object.keys(COLORS);
    $("#archive-pigment-strip").replaceChildren(
      ...order.filter((k) => COLORS[k]).map((k) => el("span", { style: `background:${COLORS[k]}` }))
    );

    const coverOf = (c) => c.cover || (photosIn(c.slug)[0] || {}).src;
    $("#cats").replaceChildren(...photoRows(CATEGORIES, coverOf, (c, perRow) => {
      return el("a", { class: "series-plate", href: `#cat-${c.slug}` },
        el("span", { class: "series-plate-frame" },
          img(coverOf(c), c.name, perRow === 2 ? "(max-width: 760px) 100vw, 640px" : "(max-width: 760px) 100vw, 430px")),
        el("span", { class: "plate-foot" },
          el("h3", { text: c.name }),
          el("span", { class: "plate-arrow", "aria-hidden": "true" }, svgArrowR())));
    }, "cats-row"));

    $("#shoots").hidden = SHOOT_LIST.length === 0;
    const shootCover = (sh) => sh.cover || (photosInShoot(sh.slug)[0] || {}).src;
    const shootRows = [];
    for (let i = 0; i < SHOOT_LIST.length; i += 3) shootRows.push(SHOOT_LIST.slice(i, i + 3));
    $("#shoot-grid").replaceChildren(...shootRows.map((row) => el("div", { class: "photo-row shoots-row" }, row.map((sh) => {
      return el("a", { class: "shoot", href: `#shoot-${sh.slug}`, style: `flex: ${ratioOf(shootCover(sh)).toFixed(4)} 1 0` },
        el("span", { class: "frame" }, img(shootCover(sh), sh.name, "(max-width: 700px) 100vw, 440px")),
        el("span", { class: "plate-foot" },
          el("h3", { text: sh.name }),
          el("span", { class: "plate-arrow", "aria-hidden": "true" }, svgArrowR())));
    }))));
  }

  /* ---------- Category / shoot: justified scrolling sequence ---------- */
  function buildRows(list, target) {
    const rows = [];
    let cur = [], s = 0;
    for (const p of list) {
      const r = ratioOf(p.src);
      if (cur.length && s + r - target > target - s) { rows.push(cur); cur = []; s = 0; }
      cur.push(p); s += r;
      if (s >= target) { rows.push(cur); cur = []; s = 0; }
    }
    if (cur.length) {
      const prev = rows[rows.length - 1], ps = prev ? prev.reduce((a, p) => a + ratioOf(p.src), 0) : 0;
      if (prev && s < target * 0.6 && ps + s <= target * 1.6) prev.push(...cur); else rows.push(cur);
    }
    return rows;
  }

  const touchScreen = matchMedia("(hover: none)").matches;
  let screenH = innerHeight, screenW = innerWidth;
  const applyScreenH = () => document.documentElement.style.setProperty("--screen-h", `${screenH}px`);
  applyScreenH();
  function rowTarget() {
    const w = $("#sequence").clientWidth || Math.min(1320, innerWidth);
    const h = screenH - 56 - 80;
    return Math.max(1.2, w / Math.max(240, h));
  }
  let seqState = null;
  let resizeRaf = 0;
  window.addEventListener("resize", () => {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0;
      if (touchScreen && innerWidth === screenW) return;
      screenW = innerWidth; screenH = innerHeight; applyScreenH();
      if (!seqState || $("#view-category").hidden) return;
      const t = rowTarget();
      if (Math.abs(t - seqState.target) / seqState.target > 0.12) renderCategory(seqState.slug, seqState.kind);
    });
  });

  function figure(p, list, lazy, sizes) {
    return el("figure", {},
      el("button", { type: "button", class: "open", "aria-label": `Open ${p.title} full screen`, onclick: (e) => openLightbox(list, list.indexOf(p), e.currentTarget, { hideCat: true }) }, imgEl(p, lazy, sizes)));
  }
  const awardEl = (p) => p.award ? el("span", { class: "award mono" }, svgStar(), p.award) : null;

  function renderCategory(slug, kind) {
    const isShoot = kind === "shoot";
    const c = isShoot ? shootBySlug(slug) : catBySlug(slug);
    if (!c) { location.hash = isShoot ? "shoots" : "portfolio"; return; }
    const list = isShoot ? photosInShoot(slug) : photosIn(slug);
    $("#cat-title").textContent = c.name;
    const blurbEl = $("#cat-blurb");
    blurbEl.textContent = c.blurb || "";
    blurbEl.hidden = !c.blurb;
    const back = $("#cat-back");
    back.href = isShoot ? "#shoots" : "#portfolio";
    $("#cat-back-text").textContent = isShoot ? "Past shoots" : "Portfolio";
    const meta = $("#cat-meta");
    const metaStr = isShoot
      ? [c.client !== c.name && !/^private/i.test(c.client || "") ? c.client : "", fmtMonth(c.date), c.location].filter(Boolean).join(" · ")
      : "";
    meta.hidden = !metaStr;
    meta.textContent = metaStr;
    const target = rowTarget();
    seqState = { slug, kind, target };
    $("#sequence").replaceChildren(...(list.length ? buildRows(list, target).map((row, i) => {
      const total = row.reduce((s, p) => s + ratioOf(p.src), 0);
      return el("div", { class: "photo-row seq-row", style: `--sum: ${total.toFixed(4)}; --n: ${row.length}` },
        row.map((p) => {
          const r = ratioOf(p.src);
          const f = figure(p, list, i > 0, `(max-width: 760px) 100vw, ${Math.round(1320 * r / total)}px`);
          f.style.flex = `${r.toFixed(4)} 1 0`;
          f.style.setProperty("--r", r.toFixed(4));
          return f;
        }));
    }) : [el("p", { class: "empty", text: "No photos here yet." })]));
    scanReveal($("#sequence"));
    const group = isShoot ? SHOOT_LIST : CATEGORIES;
    const ci = group.indexOf(c), nxt = group[(ci + 1) % group.length];
    const nl = $("#cat-next-link");
    nl.hidden = group.length < 2;
    nl.href = `#${isShoot ? "shoot" : "cat"}-${nxt.slug}`;
    nl.replaceChildren(`Next: ${nxt.name}`, svgArrowR());
  }

  /* ---------- All photos: Chromatic Archive & Smooth Expanding Pill Filters ---------- */
  const flt = { subject: null, color: null, year: "", sort: "new" };
  let filtered = [];
  let filterGlides = [];
  let expandPanels = [];
  const capWord = (s) => s ? s.charAt(0).toUpperCase() + s.slice(1) : "";

  const compactFiltersMQ = matchMedia("(max-width: 1260px)");

  function setExpandUnit(panel, open) {
    panel.unit.classList.toggle("is-open", open);
    panel.drawer.classList.toggle("is-open", open);
    panel.btn.setAttribute("aria-expanded", String(open));
    panel.drawer.setAttribute("aria-hidden", String(!open));
    panel.drawer.inert = !open;
  }

  function syncTrayState() {
    const trays = $("#filter-trays");
    if (trays) trays.classList.toggle("has-open", expandPanels.some((p) => p.drawer.classList.contains("is-open")));
  }

  function syncDrawerMount() {
    const trays = $("#filter-trays");
    if (!trays) return;
    const active = document.activeElement;
    let restore = null;
    expandPanels.forEach((p) => {
      const target = compactFiltersMQ.matches ? trays : p.unit;
      if (p.drawer.parentElement !== target) {
        if (active && p.drawer.contains(active)) restore = active;
        target.append(p.drawer);
      }
    });
    if (restore && typeof restore.focus === "function") restore.focus({ preventScroll: true });
    syncTrayState();
    requestAnimationFrame(() => filterGlides.forEach((g) => g(true)));
  }

  function closeAllFilterUnits(returnFocus = false) {
    let focusedBtn = null;
    expandPanels.forEach((p) => {
      if (p.unit.classList.contains("is-open")) {
        if (returnFocus) focusedBtn = p.btn;
        setExpandUnit(p, false);
      }
    });
    syncTrayState();
    if (focusedBtn) focusedBtn.focus();
  }

  function toggleFilterUnit(target) {
    const willOpen = !target.unit.classList.contains("is-open");
    expandPanels.forEach((p) => {
      setExpandUnit(p, p === target ? willOpen : false);
    });
    syncTrayState();
    if (willOpen) {
      requestAnimationFrame(() => filterGlides.forEach((g) => g(true)));
    }
  }

  function setupFilters() {
    const colorRow = $("#flt-color");
    const colorOrder = typeof COLOR_ORDER !== "undefined" ? COLOR_ORDER : Object.keys(COLORS);
    const used = new Set(PHOTOS.map((p) => p.color));
    colorRow.replaceChildren(
      el("button", {
        type: "button", class: "pigment-chip", "aria-pressed": "true", "data-val": "",
        onclick: () => { flt.color = null; syncFilters(); },
      }, el("span", { class: "swatch-box swatch-all", "aria-hidden": "true" }), "All"),
      ...colorOrder.filter((name) => COLORS[name] && used.has(name)).map((name) =>
        el("button", {
          type: "button", class: "pigment-chip", "aria-pressed": "false", "data-val": name,
          onclick: () => { flt.color = flt.color === name ? null : name; syncFilters(); },
        }, el("span", { class: "swatch-box", style: `background:${COLORS[name]}`, "aria-hidden": "true" }), name)
      )
    );

    const years = [...new Set(PHOTOS.map((p) => p.date.slice(0, 4)))].sort().reverse();
    const yearGroup = $("#flt-year-group");
    yearGroup.replaceChildren(
      el("span", { class: "drawer-lbl mono", text: "Year" }),
      el("button", {
        type: "button", class: "seg-btn", "data-year": "", "aria-pressed": "true", text: "All",
        onclick: () => { flt.year = ""; syncFilters(); },
      }),
      ...years.map((y) =>
        el("button", {
          type: "button", class: "seg-btn", "data-year": y, "aria-pressed": "false", text: y,
          onclick: () => { flt.year = flt.year === y ? "" : y; syncFilters(); },
        })
      )
    );

    $("#flt-sort-group").querySelectorAll("button[data-sort]").forEach((b) => {
      b.addEventListener("click", () => { flt.sort = b.dataset.sort || "new"; syncFilters(); });
    });

    const subjRow = $("#flt-subject");
    const mkSubj = (label, val) => el("button", {
      type: "button", class: "subj-chip", "aria-pressed": "false", "data-val": val ?? "", text: label,
      onclick: () => { flt.subject = flt.subject === val ? null : val; syncFilters(); },
    });
    subjRow.replaceChildren(mkSubj("All", null), ...SUBJECTS.map((s) => mkSubj(s, s)));

    expandPanels = [
      { unit: $("#color-unit"), btn: $("#color-toggle"), drawer: $("#color-drawer") },
      { unit: $("#subject-unit"), btn: $("#subject-toggle"), drawer: $("#subject-drawer") },
      { unit: $("#funnel-unit"), btn: $("#funnel-toggle"), drawer: $("#funnel-drawer") },
    ];
    expandPanels.forEach((panel, idx) => {
      panel.drawer.inert = true;
      panel.btn.addEventListener("click", () => toggleFilterUnit(panel));
      panel.btn.addEventListener("keydown", (e) => {
        if (e.key !== "Tab" || e.shiftKey || !compactFiltersMQ.matches || !panel.drawer.classList.contains("is-open")) return;
        const first = panel.drawer.querySelector("button:not([disabled]):not([hidden])");
        if (first) { e.preventDefault(); first.focus(); }
      });
      panel.drawer.addEventListener("keydown", (e) => {
        if (e.key !== "Tab" || !compactFiltersMQ.matches) return;
        const items = [...panel.drawer.querySelectorAll("button:not([disabled]):not([hidden])")];
        if (!items.length) return;
        if (e.shiftKey && document.activeElement === items[0]) {
          e.preventDefault(); panel.btn.focus();
        } else if (!e.shiftKey && document.activeElement === items[items.length - 1]) {
          const next = expandPanels[idx + 1]?.btn;
          if (next) {
            e.preventDefault();
            const clearBtn = $("#clear-filters");
            if (idx === 1 && clearBtn && !clearBtn.hidden) clearBtn.focus();
            else next.focus();
          }
        }
      });
      panel.drawer.addEventListener("transitionend", (e) => {
        if (e.target === panel.drawer && (e.propertyName === "grid-template-rows" || e.propertyName === "grid-template-columns") && panel.drawer.classList.contains("is-open")) {
          filterGlides.forEach((g) => g(true));
        }
      });
    });
    syncDrawerMount();
    if (compactFiltersMQ.addEventListener) compactFiltersMQ.addEventListener("change", syncDrawerMount);
    else compactFiltersMQ.addListener(syncDrawerMount);

    document.addEventListener("click", (e) => {
      if ($("#view-all").hidden || !$("#lightbox").hidden) return;
      if (e.target.closest("#lightbox") || e.target.closest(".filter-deck") || e.target.closest(".tile")) return;
      closeAllFilterUnits(false);
    });

    const resetAllFilters = () => {
      Object.assign(flt, { subject: null, color: null, year: "", sort: "new" });
      syncFilters();
    };
    $("#clear-filters").addEventListener("click", resetAllFilters);
    $("#empty-clear").addEventListener("click", () => { resetAllFilters(); $("#color-toggle")?.focus(); });
    const pressedIn = (sel) => () => $(sel).querySelector('button[aria-pressed="true"]');
    filterGlides = ["#flt-color", "#flt-subject", "#flt-sort-group", "#flt-year-group"].map((sel) => makeGlide($(sel), pressedIn(sel)));
    syncFilters();
  }

  function syncFilters() {
    $("#flt-color").querySelectorAll(".pigment-chip").forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.val || null) === flt.color)));
    $("#flt-subject").querySelectorAll(".subj-chip").forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.val || null) === flt.subject)));
    $("#flt-sort-group").querySelectorAll("button[data-sort]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.sort === flt.sort)));
    $("#flt-year-group").querySelectorAll("button[data-year]").forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.year || "") === flt.year)));

    $("#color-toggle-label").textContent = flt.color ? capWord(flt.color) : "All colors";
    const cSwatch = $("#color-toggle-swatch");
    cSwatch.classList.toggle("swatch-all", !flt.color);
    cSwatch.style.background = flt.color ? (COLORS[flt.color] || COLORS.neutral) : "";
    $("#color-unit").classList.toggle("has-value", Boolean(flt.color));

    $("#subject-toggle-label").textContent = flt.subject ? capWord(flt.subject) : "All subjects";
    $("#subject-unit").classList.toggle("has-value", Boolean(flt.subject));

    const funnelCount = (flt.sort !== "new" ? 1 : 0) + (flt.year ? 1 : 0);
    const badge = $("#funnel-active-badge");
    badge.hidden = funnelCount === 0;
    badge.textContent = funnelCount ? String(funnelCount) : "";
    $("#funnel-toggle").setAttribute("aria-label", funnelCount ? `Sort and filter options (${funnelCount} active)` : "Sort and filter options");
    filterGlides.forEach((g) => g());

    const colorOrder = typeof COLOR_ORDER !== "undefined" ? COLOR_ORDER : Object.keys(COLORS);
    filtered = PHOTOS.filter((p) =>
      (!flt.subject || p.subject === flt.subject) &&
      (!flt.color || p.color === flt.color) &&
      (!flt.year || p.date.startsWith(flt.year)))
      .sort((a, b) => {
        if (flt.sort === "spectrum") {
          const ia = colorOrder.indexOf(a.color);
          const ib = colorOrder.indexOf(b.color);
          const diff = (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
          return diff !== 0 ? diff : b.date.localeCompare(a.date);
        }
        return flt.sort === "old" ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date);
      });

    const any = flt.subject || flt.color || flt.year;
    const activeAny = any || flt.sort !== "new";
    $("#clear-filters").hidden = !activeAny;
    $("#result-count").textContent = filtered.length < PHOTOS.length ? `${filtered.length} of ${PHOTOS.length}` : "";
    $("#grid-empty").hidden = filtered.length > 0;
    $("#grid").replaceChildren(...filtered.map((p, idx) =>
      el("button", {
        type: "button", class: "tile", "data-color": p.color || "neutral",
        "aria-label": `Open ${p.title}`, onclick: (e) => openLightbox(filtered, idx, e.currentTarget, { hideCat: false }),
      },
      el("span", { class: "tile-frame" }, imgEl(p, true, "(max-width: 600px) 100vw, (max-width: 1000px) 50vw, 440px")))));
    scanReveal($("#grid"));
  }

  /* ---------- Curator's Lightbox + Natural-Ratio Filmstrip ---------- */
  let lb = 0, lbList = [], lastFocus = null, lbHideCat = false;
  const setBgInert = (state) => {
    [".skip-link", "#site-header", "#app", ".site-footer"].forEach((sel) => {
      const n = $(sel);
      if (n) n.inert = state;
    });
  };
  // The opened photo grows out of its thumbnail (shared-element View Transition; same ratio, so no distortion).
  const EASE_APPLE = "cubic-bezier(0.28, 0.11, 0.32, 1)";
  let lbOrigin = null, lbClosing = false;
  function staggerChrome() {
    const box = $("#lightbox");
    box.classList.remove("lb-enter"); void box.offsetWidth; box.classList.add("lb-enter");
    clearTimeout(staggerChrome.t);
    staggerChrome.t = setTimeout(() => box.classList.remove("lb-enter"), 1200);
  }
  function openLightbox(list, idx, originBtn, opts = {}) {
    lastFocus = document.activeElement;
    lbClosing = false;
    lbHideCat = Boolean(opts.hideCat);
    const thumb = originBtn && originBtn.querySelector("img");
    lbOrigin = thumb ? { img: thumb, list, idx } : null;
    const lbImg = $("#lb-img");
    const show = () => {
      lbList = list;
      lb = idx;
      const single = lbList.length <= 1;
      $("#lightbox").classList.toggle("lb-single", single);
      $("#lb-prev").hidden = single;
      $("#lb-next").hidden = single;
      $("#lb-count").hidden = single;
      $("#lb-filmstrip").hidden = single;
      $("#lightbox").hidden = false;
      setBgInert(true);
      document.body.style.overflow = "hidden";
      if (!single) renderFilmstrip();
      else $("#lb-filmstrip").replaceChildren();
      drawLightbox();
      if (!reduceMotion.matches) staggerChrome();
      $("#lb-close").focus({ preventScroll: true });
    };
    if (!canVT() || !thumb || thumb.dataset.loaded === "false" || !inView(thumb)) {
      $("#lightbox").classList.add("lb-fade");
      show();
      return;
    }
    thumb.style.viewTransitionName = "lb-photo";
    const vt = document.startViewTransition(async () => {
      thumb.style.viewTransitionName = "";
      show();
      lbImg.style.viewTransitionName = "lb-photo";
      await waitForImg(lbImg);
    });
    vt.finished.finally(() => { lbImg.style.viewTransitionName = ""; });
  }
  function closeLightbox() {
    if (lbClosing || $("#lightbox").hidden) return;
    const box = $("#lightbox"), lbImg = $("#lb-img");
    const o = lbOrigin;
    const hide = () => {
      box.hidden = true;
      box.classList.remove("lb-fade", "lb-enter");
      box.getAnimations().forEach((a) => a.cancel());
      $("#lb-wrap").querySelectorAll(".lb-ghost").forEach((g) => g.remove());
      lbImg.getAnimations().forEach((a) => a.cancel());
      lbImg.classList.remove("is-settling", "is-leaving");
      lbImg.style.transform = ""; lbImg.style.opacity = "";
      setBgInert(false);
      document.body.style.overflow = "";
      lastFocus && lastFocus.focus({ preventScroll: true });
      lbClosing = false;
    };
    lbClosing = true;
    if (reduceMotion.matches) { hide(); return; }
    // Shrink back into the thumbnail if we are still on the photo that was opened; otherwise fade out gently.
    const back = canVT() && o && o.list === lbList && o.idx === lb && o.img.isConnected && !$("#lb-wrap").querySelector(".lb-ghost");
    if (!back) {
      box.animate({ opacity: [1, 0] }, { duration: 340, easing: EASE_APPLE, fill: "forwards" }).finished.then(hide, hide);
      return;
    }
    lbImg.style.viewTransitionName = "lb-photo";
    const vt = document.startViewTransition(() => {
      lbImg.style.viewTransitionName = "";
      hide();
      if (inView(o.img)) o.img.style.viewTransitionName = "lb-photo";
    });
    vt.finished.finally(() => { o.img.style.viewTransitionName = ""; });
  }
  function renderFilmstrip() {
    $("#lb-filmstrip").replaceChildren(...lbList.map((p, i) =>
      el("button", {
        type: "button",
        class: "lb-thumb",
        "aria-label": `View ${p.title}`,
        onclick: () => goToFrame(i, i > lb ? 1 : -1),
      }, img(p.src, "", "800px", true))
    ));
  }
  function drawLightbox() {
    const p = lbList[lb]; if (!p) return closeLightbox();
    setImg($("#lb-img"), p.src, "100vw");
    $("#lb-img").alt = p.title;
    const cat = p.shoot ? shootBySlug(p.shoot) : catBySlug(p.category);
    const single = lbList.length <= 1;
    $("#lb-count").textContent = single ? "" : `${String(lb + 1).padStart(2, "0")} / ${String(lbList.length).padStart(2, "0")}`;
    $("#lb-cap").replaceChildren(
      el("span", { class: "t", text: p.title }),
      el("span", { class: "mono lb-meta-text", text: [fmtDate(p.date), !lbHideCat && cat && cat.name, exif(p)].filter(Boolean).join(" · ") }),
      awardEl(p) || ""
    );
    if (!single) {
      const thumbs = $("#lb-filmstrip").querySelectorAll(".lb-thumb");
      thumbs.forEach((t, i) => {
        const active = i === lb;
        t.classList.toggle("active", active);
        if (active) t.scrollIntoView({ inline: "center", block: "nearest", behavior: reduceMotion.matches ? "auto" : "smooth" });
      });
    }
  }
  // Frame-to-frame: the current photo is held as a "ghost" until the next one has decoded, then the two
  // crossfade with a short drift in the direction of travel. Each photo keeps its own size (never stretched).
  let frameToken = null;
  function goToFrame(i, dir, fling) {
    if (i === lb || !lbList[i]) return;
    const lbImg = $("#lb-img"), wrap = $("#lb-wrap");
    const shown = lbImg.complete && lbImg.naturalWidth && lbImg.style.opacity !== "0";
    if (reduceMotion.matches || (!shown && !wrap.querySelector(".lb-ghost"))) {
      wrap.querySelectorAll(".lb-ghost").forEach((g) => g.remove());
      lbImg.getAnimations().forEach((a) => a.cancel());
      lbImg.style.opacity = ""; lbImg.style.transform = "";
      lb = i; drawLightbox(); return;
    }
    let ghost;
    if (shown) {
      wrap.querySelectorAll(".lb-ghost").forEach((g) => g.remove());
      ghost = lbImg.cloneNode();
      ghost.removeAttribute("id");
      ghost.className = "lb-ghost";
      ghost.alt = "";
      ghost.setAttribute("aria-hidden", "true");
      ghost.style.opacity = "";
      wrap.append(ghost);
    } else {
      ghost = wrap.querySelector(".lb-ghost"); // still showing an earlier frame: keep holding it
      if (!ghost) { lb = i; drawLightbox(); return; }
      ghost.getAnimations().forEach((a) => a.cancel());
    }
    const from = ghost.style.transform || "none";
    lbImg.getAnimations().forEach((a) => a.cancel());
    lbImg.classList.remove("is-settling", "is-leaving");
    lbImg.style.transform = "";
    lbImg.style.opacity = "0";
    lb = i; drawLightbox();
    $("#lb-cap").animate({ opacity: [0, 1], transform: ["translateY(6px)", "none"] }, { duration: 520, easing: EASE_APPLE });
    const token = frameToken = {};
    waitForImg(lbImg, 2500).then(() => {
      if (frameToken !== token || $("#lightbox").hidden) return;
      const drift = fling ? 90 : 40;
      const outDur = fling ? 240 : 220;
      ghost.animate(
        { opacity: [1, 0], transform: [from, fling ? `translateX(${-dir * innerWidth * 0.55}px) rotate(${-dir * 5}deg)` : `translateX(${-dir * drift}px)`] },
        { duration: outDur, easing: EASE_OUT, fill: "forwards" }
      ).finished.then(() => ghost.remove(), () => {});
      lbImg.style.opacity = "";
      // Dip through the darkroom: outgoing frame clears completely before next frame settles in.
      lbImg.animate({ opacity: [0, 1], transform: [`translateX(${dir * drift}px)`, "none"] }, { duration: 480, delay: outDur, easing: EASE_APPLE, fill: "backwards" });
    });
    const n = lbList[(lb + dir + lbList.length) % lbList.length];
    if (n) { const pre = new Image(), a = imgAttrs(n.src, "100vw"); if (a.srcset) { pre.sizes = a.sizes; pre.srcset = a.srcset; } pre.src = n.src; }
  }
  function stepLightbox(d, fling) {
    if (lbList.length < 2) return;
    goToFrame((lb + d + lbList.length) % lbList.length, d, fling);
  }
  function setupLightbox() {
    $("#lb-close").addEventListener("click", closeLightbox);
    $("#lb-prev").addEventListener("click", () => stepLightbox(-1));
    $("#lb-next").addEventListener("click", () => stepLightbox(1));
    $("#lb-wrap").addEventListener("click", (e) => { if (e.target === $("#lb-wrap")) closeLightbox(); });

    // Velocity tilt swipe: the photo follows the finger, leans with swipe speed, and is flung into the next frame.
    const wrap = $("#lb-wrap"), lbImg = $("#lb-img");
    let sx = null, sy = 0, lastX = 0, lastT = 0, vx = 0, dragging = false, swipeRaf = 0, pendingTf = "";
    const cancelSwipeRaf = () => { if (swipeRaf) { cancelAnimationFrame(swipeRaf); swipeRaf = 0; } pendingTf = ""; };
    const settle = () => { cancelSwipeRaf(); lbImg.classList.remove("is-leaving"); lbImg.classList.add("is-settling"); lbImg.style.transform = ""; };
    wrap.addEventListener("touchstart", (e) => {
      if (e.touches.length > 1) { sx = null; cancelSwipeRaf(); return; }
      const t = e.touches[0];
      sx = lastX = t.clientX; sy = t.clientY; lastT = e.timeStamp; vx = 0; dragging = false;
      cancelSwipeRaf();
      lbImg.classList.remove("is-settling", "is-leaving");
    }, { passive: true });
    wrap.addEventListener("touchmove", (e) => {
      if (sx == null) return;
      if (e.touches.length > 1) { sx = null; settle(); return; }
      const t = e.touches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      if (!dragging) { if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return; dragging = true; }
      const dt = Math.max(1, e.timeStamp - lastT);
      vx = 0.8 * ((t.clientX - lastX) / dt) + 0.2 * vx;
      lastX = t.clientX; lastT = e.timeStamp;
      if (reduceMotion.matches) return;
      const tilt = Math.max(-5, Math.min(5, vx * 4));
      pendingTf = `translateX(${dx.toFixed(1)}px) rotate(${tilt.toFixed(2)}deg)`;
      if (!swipeRaf) {
        swipeRaf = requestAnimationFrame(() => {
          swipeRaf = 0;
          if (pendingTf && dragging) lbImg.style.transform = pendingTf;
        });
      }
    }, { passive: true });
    const endSwipe = (e) => {
      if (sx == null) return;
      const dx = e.changedTouches[0].clientX - sx;
      sx = null;
      if (!dragging) { cancelSwipeRaf(); return; }
      dragging = false;
      const flick = Math.abs(vx) > 0.45 && Math.abs(dx) > 20;
      const dir = (Math.abs(dx) >= 60 || flick) ? (dx < 0 ? 1 : -1) : 0;
      if (swipeRaf) { cancelAnimationFrame(swipeRaf); swipeRaf = 0; }
      if (!dir || lbList.length < 2) { pendingTf = ""; settle(); return; }
      if (pendingTf) { lbImg.style.transform = pendingTf; pendingTf = ""; }
      stepLightbox(dir, true); // the dragged photo becomes the ghost and keeps travelling from where the finger left it
    };
    wrap.addEventListener("touchend", endSwipe, { passive: true });
    wrap.addEventListener("touchcancel", () => { if (sx != null) { sx = null; dragging = false; settle(); } }, { passive: true });
  }

  /* ---------- Keyboard ---------- */
  document.addEventListener("keydown", (e) => {
    if (!$("#lightbox").hidden) {
      if (e.key === "Escape") { closeLightbox(); return; }
      if (e.key === "ArrowLeft" && !e.target.matches("input, textarea, select")) { stepLightbox(-1); return; }
      if (e.key === "ArrowRight" && !e.target.matches("input, textarea, select")) { stepLightbox(1); return; }
      if (e.key === "Tab") {
        const focusables = [...$("#lightbox").querySelectorAll('button:not([disabled]):not([hidden]), [href], [tabindex]:not([tabindex="-1"])')]
          .filter((n) => n.offsetParent !== null);
        if (!focusables.length) return;
        const first = focusables[0], last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
      return;
    }
    if (e.key === "Escape" && $("#nav").classList.contains("open")) {
      closeMenu();
      $("#menu-btn").focus();
      return;
    }
    if (e.key === "Escape" && !$("#view-all").hidden && expandPanels.some((p) => p.unit.classList.contains("is-open"))) {
      closeAllFilterUnits(true);
      return;
    }
    if (e.target.matches("input, textarea, select")) return;
  });

  /* ---------- Apple-style staging: content settles in as it reaches the screen ---------- */
  const REVEAL_SEL = [
    ".hero-plate > h1", ".hero-plate-right > *",
    ".darkroom-title", ".highlight-card", ".darkroom-foot",
    ".about-copy > h2", "#about-text > p", ".ledger", ".about-photo-frame",
    ".booking-head > *", ".wizard-rail", ".wizard-card",
    ".page-title", ".page-intro", ".back", ".shoot-meta",
    ".sub-title", ".archive-entry-card", ".shoot", ".series-plate", ".sequence figure",
    ".filter-deck", ".tile",
  ].join(", ");
  const revealIO = (!reduceMotion.matches && "IntersectionObserver" in window) ? new IntersectionObserver((entries) => {
    const ins = entries.filter((e) => e.isIntersecting).map((e) => e.target);
    const pos = new Map(ins.map((n) => [n, n.getBoundingClientRect()]));
    ins.sort((a, b) => (pos.get(a).top - pos.get(b).top) || (pos.get(a).left - pos.get(b).left));
    ins.forEach((n, i) => {
      revealIO.unobserve(n);
      // The hero's name and actions wait for the photo to start rising first.
      const delay = (n.closest(".hero") ? 420 : 0) + Math.min(i, 8) * 90;
      n.style.setProperty("--rd", `${delay}ms`);
      n.classList.add("is-in");
      let finished = false;
      const done = () => { if (finished) return; finished = true; n.classList.remove("reveal", "is-in"); n.style.removeProperty("--rd"); };
      n.addEventListener("transitionend", function te(e) { if (e.target === n && e.propertyName === "translate") { n.removeEventListener("transitionend", te); done(); } });
      setTimeout(done, delay + 1400);
    });
  }, { rootMargin: "0px 0px -6% 0px", threshold: 0.01 }) : null;
  if (revealIO) document.documentElement.classList.add("reveal-on");
  // Arm every stageable element inside root; they rise in, staggered, as they intersect.
  function scanReveal(root) {
    if (!revealIO || !root) return;
    root.querySelectorAll(REVEAL_SEL).forEach((n) => {
      if (n.classList.contains("reveal") || n.parentElement?.closest(REVEAL_SEL)) return;
      n.classList.add("reveal");
      revealIO.observe(n);
    });
  }

  /* ---------- Routing ---------- */
  const views = ["home", "portfolio", "category", "all"];
  const scrollTopInstant = () => window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  let booted = false;
  function show(name) {
    const entering = $(`#view-${name}`).hidden || !booted;
    views.forEach((v) => { $(`#view-${v}`).hidden = v !== name; });
    if (entering) scanReveal($(`#view-${name}`)); // stage only when a page is entered, never on in-page jumps
    booted = true;
  }
  // Moving between pages crossfades (View Transitions) while the new page stages itself in.
  let routeKey = null;
  const keyOf = (h) => (h.startsWith("cat-") || h.startsWith("shoot-")) ? h
    : (h === "portfolio" || h === "shoots") ? "portfolio" : h === "all" ? "all" : "home";
  function navigate() {
    const k = keyOf(decodeURIComponent(location.hash.slice(1)));
    const changed = routeKey !== null && k !== routeKey;
    routeKey = k;
    if (!changed || !canVT() || !$("#lightbox").hidden) { route(); return; }
    document.startViewTransition(route);
  }
  function route() {
    const h = decodeURIComponent(location.hash.slice(1));
    let active = "";
    let pageTitle = `${SITE.name} | ${SITE.tagline}`;
    if (h === "portfolio") { show("portfolio"); active = "portfolio"; pageTitle = `Portfolio | ${SITE.name}`; scrollTopInstant(); }
    else if (h === "all") { show("all"); active = "all"; pageTitle = `All Photos | ${SITE.name}`; scrollTopInstant(); }
    else if (h.startsWith("cat-")) { show("category"); active = "portfolio"; const c = catBySlug(h.slice(4)); if (c) pageTitle = `${c.name} | ${SITE.name}`; renderCategory(h.slice(4), "cat"); scrollTopInstant(); }
    else if (h.startsWith("shoot-")) { show("category"); active = "shoots"; const s = shootBySlug(h.slice(6)); if (s) pageTitle = `${s.name} | ${SITE.name}`; renderCategory(h.slice(6), "shoot"); scrollTopInstant(); }
    else if (h === "shoots") {
      const wasHidden = $("#view-portfolio").hidden;
      show("portfolio"); active = "shoots"; pageTitle = `Past Shoots | ${SITE.name}`;
      requestAnimationFrame(() => $("#shoots").scrollIntoView({ behavior: (wasHidden || reduceMotion.matches) ? "auto" : "smooth" }));
    }
    else {
      const wasHidden = $("#view-home").hidden;
      show("home");
      if (h === "about" || h === "contact") {
        active = h;
        pageTitle = `${h === "about" ? "About" : "Book a Shoot"} | ${SITE.name}`;
        requestAnimationFrame(() => $("#" + h).scrollIntoView({ behavior: (wasHidden || reduceMotion.matches) ? "auto" : "smooth" }));
      } else scrollTopInstant();
    }
    document.title = pageTitle;
    document.querySelectorAll("[data-nav]").forEach((a) => {
      if (a.dataset.nav === active) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    navGlide();
    closeMenu();
  }
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (a && a.getAttribute("href") === location.hash) { e.preventDefault(); route(); }
  });

  /* ---------- Phone menu ---------- */
  function closeMenu() {
    $("#nav").classList.remove("open");
    $("#menu-btn").setAttribute("aria-expanded", "false");
    $("#menu-btn").textContent = "Menu";
  }
  // Desktop nav: the pill follows the hovered link and rests on the current page.
  let navHover = null;
  const navGlide = makeGlide($("#nav"), () => navHover || $("#nav").querySelector('a[aria-current="page"]'));
  $("#nav").addEventListener("pointerover", (e) => {
    const a = e.target.closest("a");
    if (a && finePointer.matches && a !== navHover) { navHover = a; navGlide(); }
  });
  $("#nav").addEventListener("pointerleave", () => { navHover = null; navGlide(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => navGlide(true));

  function setupMenu() {
    $("#menu-btn").addEventListener("click", () => {
      const open = !$("#nav").classList.contains("open");
      if (open) {
        // Origin-aware: the sheet grows out of the Menu button's centre.
        const nav = $("#nav"), mb = $("#menu-btn");
        nav.style.setProperty("--menu-origin",
          `${Math.round(mb.offsetLeft + mb.offsetWidth / 2 - nav.offsetLeft)}px ${Math.round(mb.offsetTop + mb.offsetHeight / 2 - nav.offsetTop)}px`);
        $("#nav").classList.add("open");
        $("#menu-btn").setAttribute("aria-expanded", "true");
        $("#menu-btn").textContent = "Close";
      } else closeMenu();
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".site-header") && $("#nav").classList.contains("open")) closeMenu();
    });
  }

  /* ---------- Light / darkroom switch (Dual-Tone Alabaster light default) ---------- */
  function currentTheme() {
    const t = document.documentElement.getAttribute("data-theme");
    return t === "dark" ? "dark" : "light";
  }
  function syncSwitch() {
    const dark = currentTheme() === "dark";
    const b = $("#theme-toggle");
    b.setAttribute("aria-checked", String(dark));
    b.title = dark ? "Switch to alabaster light mode" : "Switch to darkroom mode";
    const mc = $("#meta-theme-color");
    if (mc) mc.content = dark ? "#0C0B09" : "#F3EFE8";
  }
  function setupTheme() {
    $("#theme-toggle").addEventListener("click", (e) => {
      const next = currentTheme() === "dark" ? "light" : "dark";
      const apply = () => {
        document.documentElement.setAttribute("data-theme", next);
        try { localStorage.setItem("theme", next); } catch (err) {}
        syncSwitch();
      };
      if (!canVT()) { apply(); return; }
      // The new theme spreads out in a circle from the switch itself.
      const root = document.documentElement;
      const r = e.currentTarget.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      root.style.setProperty("--vt-x", `${x}px`);
      root.style.setProperty("--vt-y", `${y}px`);
      root.style.setProperty("--vt-r", `${Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)))}px`);
      root.classList.add("vt-theme");
      document.startViewTransition(apply).finished.finally(() => root.classList.remove("vt-theme"));
    });
    syncSwitch();
  }

  /* ---------- Magnetic buttons (fine pointers only) ---------- */
  function setupMagnetic() {
    document.querySelectorAll("[data-magnetic]").forEach((b) => {
      let base = null, raf = 0, nextX = 0, nextY = 0;
      const readBase = () => { base = b.getBoundingClientRect(); };
      b.addEventListener("pointerenter", readBase);
      b.addEventListener("pointermove", (e) => {
        if (!finePointer.matches || reduceMotion.matches) return;
        if (!base) readBase();
        const dx = e.clientX - (base.left + base.width / 2), dy = e.clientY - (base.top + base.height / 2);
        const clamp = (v, m) => Math.max(-m, Math.min(m, v));
        nextX = clamp(dx * 0.22, 8);
        nextY = clamp(dy * 0.3, 5);
        b.classList.add("is-magnet");
        if (raf) return;
        raf = requestAnimationFrame(() => {
          raf = 0;
          b.style.translate = `${nextX.toFixed(1)}px ${nextY.toFixed(1)}px`;
        });
      });
      b.addEventListener("pointerleave", () => {
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        base = null; b.classList.remove("is-magnet"); b.style.translate = "";
      });
    });
  }

  /* ---------- Boot ---------- */
  fillSite();
  setupBookingWizard();
  renderPortfolio();
  setupFilters();
  setupLightbox();
  setupMenu();
  setupTheme();
  setupMagnetic();
  window.addEventListener("hashchange", navigate);
  navigate();
})();
