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
  const img = (src, alt, sizes, lazy = true) => el("img", { ...imgAttrs(src, sizes), alt: alt || "", loading: lazy ? "lazy" : null, decoding: lazy ? "async" : "sync" });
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
    set("pitch", SITE.pitch || "");

    const heroPhoto = PHOTOS.find((p) => p.src === SITE.heroImage);
    setImg($("#hero-img"), SITE.heroImage, "(max-width: 820px) 100vw, 1040px");
    $("#hero-img").alt = heroPhoto ? heroPhoto.title : SITE.name;
    const heroParts = [SITE.location, heroPhoto ? [heroPhoto.title, heroPhoto.settings].filter(Boolean).join(" — ") : ""].filter(Boolean);
    $("#hero-caption").textContent = heroParts.join(" · ");

    // Recessed Darkroom Highlights band
    const hlList = (SITE.highlights || [])
      .map((src) => PHOTOS.find((p) => p.src === src))
      .filter(Boolean);
    $("#highlights").hidden = hlList.length === 0;
    $("#highlights-count").textContent = `Explore all ${PHOTOS.length} frames`;
    const hlTotalRatio = hlList.reduce((acc, p) => acc + ratioOf(p.src), 0) || 1;
    $("#highlights-row").replaceChildren(...hlList.map((p, idx) => {
      const r = ratioOf(p.src);
      const fig = el("figure", { class: "highlight-card", style: `flex: ${r.toFixed(4)} 1 0` },
        el("button", {
          type: "button",
          class: "highlight-open",
          "aria-label": `Open ${p.title} full screen`,
          onclick: () => openLightbox(hlList, idx),
        }, imgEl(p, false, `(max-width: 760px) 100vw, ${Math.round(1320 * r / hlTotalRatio)}px`)),
        el("figcaption", { class: "highlight-cap" },
          el("span", { class: "highlight-title", text: p.title }),
          el("span", { class: "highlight-meta mono", text: [p.settings || (p.shoot ? (shootBySlug(p.shoot) || {}).name : ""), fmtDate(p.date)].filter(Boolean).join(" · ") }),
          p.award ? el("span", { class: "highlight-award mono" }, svgStar(), p.award) : null
        )
      );
      return fig;
    }));

    // About + Refined Archival Ledger
    $("#about-text").replaceChildren(...SITE.about.map((t) => el("p", { text: t })));
    const aboutPhoto = PHOTOS.find((p) => p.src === SITE.aboutImage) || PHOTOS[0];
    if (aboutPhoto) {
      setImg($("#about-img"), aboutPhoto.src, "(max-width: 820px) 100vw, 360px");
      $("#about-img").alt = aboutPhoto.title || "";
      const aboutPlace = [aboutPhoto.title, aboutPhoto.shoot ? (shootBySlug(aboutPhoto.shoot) || {}).name : "", aboutPhoto.settings].filter(Boolean).join(" · ");
      $("#about-cap").textContent = aboutPlace;
    }

    const years = PHOTOS.map((p) => p.date.slice(0, 4)).sort();
    const facts = [
      ["Based in", SITE.location, false],
      ["Shoots", (SITE.aboutShoots || SUBJECTS).join(", "), false],
      ["Archive", years.length ? `${years[0]}–${years[years.length - 1]} · ${PHOTOS.length} frames` : "", false],
      ["Awards", PHOTOS.filter((p) => p.award).map((p) => `“${p.title}”: ${p.award}`).join("; "), true],
    ].filter(([, v]) => v);
    $("#about-facts").replaceChildren(...facts.map(([k, v, isAward]) =>
      el("div", { class: "ledger-row" },
        el("dt", { text: k }),
        el("dd", { class: isAward ? "is-award" : null, text: v }))
    ));

    if (!SITE.formEndpoint) $("#f-submit").textContent = "Email this request";
    $("#contact-email").textContent = SITE.email;
    if (SITE.instagram) { const ig = $("#contact-ig"); ig.href = SITE.instagram; ig.hidden = false; }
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
      flex: "Flexible Window",
    };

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
        wiz.flex = b.dataset.flex || "Flexible Window";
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

    function syncWizard() {
      discWrap.querySelectorAll(".disc-card").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.val === wiz.type)));
      cityWrap.querySelectorAll(".city-card").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.val === wiz.city)));
      $("#wiz-flex").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.flex === wiz.flex)));

      const timingStr = wiz.date ? `${fmtDate(wiz.date)} · ${wiz.flex}` : wiz.flex;
      $("#draft-type").textContent = wiz.type;
      $("#draft-city").textContent = wiz.city;
      $("#draft-timing").textContent = timingStr;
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
        if (isDone) numEl.replaceChildren(svgCheck()); else numEl.textContent = String(n).padStart(2, "0");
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
        copyBtn.textContent = "Copied";
        clearTimeout(copyTimer);
        copyTimer = setTimeout(() => { copyBtn.textContent = "Copy"; }, 2200);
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

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (wiz.step < 3) {
        goToStep(wiz.step + 1);
        if (wiz.step === 2) $("#wiz-cities button")?.focus();
        else $("#f-name").focus();
        return;
      }
      status.className = "form-status";
      const bad = [...form.querySelectorAll("[required]")].find((f) => !f.value.trim() || !f.checkValidity());
      if (bad) {
        const lbl = form.querySelector(`label[for="${bad.id}"]`)?.textContent || "this field";
        status.className = "form-status err";
        status.textContent = bad.type === "email" && bad.value.trim()
          ? "Please enter a valid email address."
          : `Please fill in “${lbl}”.`;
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
        status.className = "form-status ok";
        status.textContent = `Your email app should open with this request filled in; press Send there. If nothing opened, email ${SITE.email}.`;
        return;
      }

      btn.disabled = true; status.textContent = "Sending…";
      try {
        const fd = new FormData(form);
        fd.set("request_type", wiz.type);
        fd.set("city", wiz.city);
        fd.set("flexibility", wiz.flex);
        const res = await fetch(SITE.formEndpoint, { method: "POST", body: fd, headers: { Accept: "application/json" } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        form.reset();
        wiz.date = "";
        syncWizard();
        status.className = "form-status ok";
        status.textContent = "Thanks, your request was sent. I'll reply within 48 hours.";
      } catch (err) {
        status.className = "form-status err";
        status.textContent = `Could not send (${err.message}). Please try again or email ${SITE.email}.`;
      } finally { btn.disabled = false; }
    });
  }

  /* ---------- Portfolio (Case-Study Dossiers & Scrim-Free Series Plates) ---------- */
  function renderPortfolio() {
    const order = typeof COLOR_ORDER !== "undefined" ? COLOR_ORDER : Object.keys(COLORS);
    $("#archive-pigment-strip").replaceChildren(
      ...order.filter((k) => COLORS[k]).map((k) => el("span", { style: `background:${COLORS[k]}` }))
    );
    $("#archive-entry-title").textContent = `All ${PHOTOS.length} Photos — Chromatic Archive`;
    $("#archive-entry-sub").textContent = "Browse by pigment, subject, or year";

    const coverOf = (c) => c.cover || (photosIn(c.slug)[0] || {}).src;
    $("#cats").replaceChildren(...photoRows(CATEGORIES, coverOf, (c, perRow) => {
      const n = photosIn(c.slug).length;
      return el("a", { class: "series-plate", href: `#cat-${c.slug}` },
        el("span", { class: "series-plate-frame" },
          img(coverOf(c), c.name, perRow === 2 ? "(max-width: 760px) 100vw, 640px" : "(max-width: 760px) 100vw, 430px")),
        el("span", { class: "series-plate-foot" },
          el("h3", { text: c.name }),
          el("span", { class: "series-plate-count mono" }, `${String(n).padStart(2, "0")} frames`, svgArrowR())));
    }, "cats-row"));

    $("#shoots").hidden = SHOOT_LIST.length === 0;
    $("#shoots-intro").textContent = SITE.shootsIntro || "";
    const shootCover = (sh) => sh.cover || (photosInShoot(sh.slug)[0] || {}).src;
    const shootRows = [];
    for (let i = 0; i < SHOOT_LIST.length; i += 3) shootRows.push(SHOOT_LIST.slice(i, i + 3));
    $("#shoot-grid").replaceChildren(...shootRows.map((row) => el("div", { class: "photo-row shoots-row" }, row.map((sh) => {
      const count = photosInShoot(sh.slug).length;
      return el("a", { class: "shoot", href: `#shoot-${sh.slug}`, style: `flex: ${ratioOf(shootCover(sh)).toFixed(4)} 1 0` },
        el("span", { class: "frame" }, img(shootCover(sh), sh.name, "(max-width: 700px) 100vw, 440px")),
        el("span", { class: "dossier-meta mono" }, el("span", { class: "tag", text: sh.type || "" }), el("span", { class: "date", text: fmtMonth(sh.date) })),
        el("h3", { text: sh.name }),
        el("p", { class: "client", text: [sh.client, sh.location, sh.blurb].filter(Boolean).join(" · ") }),
        el("span", { class: "dossier-link mono" }, `View shoot (${count} frames)`, svgArrowR()));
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
    const h = screenH - 56 - 96;
    return Math.max(1.2, w / Math.max(240, h));
  }
  let seqState = null;
  window.addEventListener("resize", () => {
    if (touchScreen && innerWidth === screenW) return;
    screenW = innerWidth; screenH = innerHeight; applyScreenH();
    if (!seqState || $("#view-category").hidden) return;
    const t = rowTarget();
    if (Math.abs(t - seqState.target) / seqState.target > 0.12) renderCategory(seqState.slug, seqState.kind);
  });

  function figure(p, list, lazy, sizes) {
    return el("figure", {},
      el("button", { type: "button", class: "open", "aria-label": `Open ${p.title} full screen`, onclick: () => openLightbox(list, list.indexOf(p)) }, imgEl(p, lazy, sizes)),
      el("figcaption", {}, el("span", { class: "t", text: p.title }),
        el("span", { class: "mono", text: [fmtDate(p.date), exif(p)].filter(Boolean).join(" · ") }),
        awardEl(p)));
  }
  const awardEl = (p) => p.award ? el("span", { class: "award mono" }, svgStar(), ` ${p.award}`) : null;

  function renderCategory(slug, kind) {
    const isShoot = kind === "shoot";
    const c = isShoot ? shootBySlug(slug) : catBySlug(slug);
    if (!c) { location.hash = isShoot ? "shoots" : "portfolio"; return; }
    const list = isShoot ? photosInShoot(slug) : photosIn(slug);
    $("#cat-title").textContent = c.name;
    $("#cat-count").textContent = `${String(list.length).padStart(2, "0")} FRAMES`;
    $("#cat-blurb").textContent = c.blurb || "";
    const back = $("#cat-back");
    back.href = isShoot ? "#shoots" : "#portfolio";
    $("#cat-back-text").textContent = isShoot ? "Past shoots" : "Portfolio";
    const meta = $("#cat-meta");
    meta.hidden = !isShoot;
    if (isShoot) meta.replaceChildren(...[c.type, fmtMonth(c.date), c.client, c.location].filter(Boolean)
      .map((t, i) => el("span", { class: i === 0 ? "tag" : null, text: t })));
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
    const group = isShoot ? SHOOT_LIST : CATEGORIES;
    const ci = group.indexOf(c), nxt = group[(ci + 1) % group.length];
    const nl = $("#cat-next-link");
    nl.hidden = group.length < 2;
    nl.href = `#${isShoot ? "shoot" : "cat"}-${nxt.slug}`;
    nl.replaceChildren(`Next: ${nxt.name}`, svgArrowR());
  }

  /* ---------- All photos: Chromatic Archive & Expanding Funnel Sort ---------- */
  const flt = { subject: null, color: null, year: "", sort: "new" };
  let filtered = [];

  function setupFilters() {
    $("#all-subtitle").textContent = `${PHOTOS.length} frames · Explore by pigment, subject, or sort order.`;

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
        type: "button", class: "seg-btn", "data-year": "", "aria-pressed": "true", text: "Any",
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

    const funnelUnit = $("#funnel-unit");
    const funnelBtn = $("#funnel-toggle");
    const funnelDrawer = $("#funnel-drawer");
    funnelDrawer.inert = true;
    funnelBtn.addEventListener("click", () => {
      const open = funnelUnit.classList.toggle("is-open");
      funnelBtn.setAttribute("aria-expanded", String(open));
      funnelDrawer.setAttribute("aria-hidden", String(!open));
      funnelDrawer.inert = !open;
    });

    const subjRow = $("#flt-subject");
    const mkSubj = (label, val) => el("button", {
      type: "button", class: "subj-chip", "aria-pressed": "false", "data-val": val ?? "", text: label,
      onclick: () => { flt.subject = flt.subject === val ? null : val; syncFilters(); },
    });
    subjRow.replaceChildren(mkSubj("All", null), ...SUBJECTS.map((s) => mkSubj(s, s)));

    $("#clear-filters").addEventListener("click", () => {
      Object.assign(flt, { subject: null, color: null, year: "", sort: "new" });
      syncFilters();
    });
    syncFilters();
  }

  function syncFilters() {
    $("#flt-color").querySelectorAll(".pigment-chip").forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.val || null) === flt.color)));
    $("#flt-subject").querySelectorAll(".subj-chip").forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.val || null) === flt.subject)));
    $("#flt-sort-group").querySelectorAll("button[data-sort]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.sort === flt.sort)));
    $("#flt-year-group").querySelectorAll("button[data-year]").forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.year || "") === flt.year)));
    $("#funnel-active-dot").hidden = flt.sort === "new" && !flt.year;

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
    $("#clear-filters").hidden = !any && flt.sort === "new";
    $("#result-count").textContent = `${filtered.length} of ${PHOTOS.length} frames`;
    $("#grid-empty").hidden = filtered.length > 0;
    $("#grid").replaceChildren(...filtered.map((p, idx) =>
      el("button", {
        type: "button", class: "tile", "data-color": p.color || "neutral",
        "aria-label": `Open ${p.title}`, onclick: () => openLightbox(filtered, idx),
      },
      el("span", { class: "tile-frame" }, imgEl(p, true, "(max-width: 600px) 100vw, (max-width: 1000px) 50vw, 440px")),
      el("span", { class: "tile-cap" },
        el("span", { class: "tile-title-row" },
          el("span", { class: "tile-swatch", style: `background:${COLORS[p.color] || "#888"}`, "aria-hidden": "true" }),
          el("span", { text: p.title })),
        el("span", { class: "mono tile-sub", text: [fmtDate(p.date), p.subject, p.settings].filter(Boolean).join(" · ") }),
        p.award ? el("span", { class: "mono tile-award" }, svgStar(), ` ${p.award}`) : null))));
  }

  /* ---------- Curator's Lightbox + Natural-Ratio Filmstrip ---------- */
  let lb = 0, lbList = [], lastFocus = null, lbInfoOpen = true;
  const setBgInert = (state) => {
    ["#site-header", "#app", ".site-footer"].forEach((sel) => {
      const n = $(sel);
      if (n) n.inert = state;
    });
  };
  function openLightbox(list, idx) {
    lastFocus = document.activeElement;
    lbList = list;
    lb = idx;
    $("#lightbox").hidden = false;
    setBgInert(true);
    document.body.style.overflow = "hidden";
    renderFilmstrip();
    drawLightbox();
    $("#lb-close").focus();
  }
  function closeLightbox() {
    $("#lightbox").hidden = true;
    setBgInert(false);
    document.body.style.overflow = "";
    lastFocus && lastFocus.focus();
  }
  function renderFilmstrip() {
    $("#lb-filmstrip").replaceChildren(...lbList.map((p, i) =>
      el("button", {
        type: "button",
        class: "lb-thumb",
        "aria-label": `View ${p.title}`,
        onclick: () => { lb = i; drawLightbox(); },
      }, img(p.src, p.title, "800px", true))
    ));
  }
  function drawLightbox() {
    const p = lbList[lb]; if (!p) return closeLightbox();
    setImg($("#lb-img"), p.src, "100vw");
    $("#lb-img").alt = p.title;
    const cat = p.shoot ? shootBySlug(p.shoot) : catBySlug(p.category);
    $("#lb-count").textContent = `${String(lb + 1).padStart(2, "0")} / ${String(lbList.length).padStart(2, "0")}${cat ? ` · ${cat.name}` : ""}`;
    $("#lb-cap").className = lbInfoOpen ? "" : "lb-meta-hidden";
    $("#lb-cap").replaceChildren(
      el("span", { class: "t", text: p.title }),
      el("span", { class: "mono lb-meta-text", text: [fmtDate(p.date), cat && cat.name, exif(p)].filter(Boolean).join(" · ") }),
      awardEl(p) || ""
    );
    const thumbs = $("#lb-filmstrip").querySelectorAll(".lb-thumb");
    thumbs.forEach((t, i) => {
      const active = i === lb;
      t.classList.toggle("active", active);
      if (active) t.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
    });
  }
  function stepLightbox(d) {
    lb = (lb + d + lbList.length) % lbList.length; drawLightbox();
    const n = lbList[(lb + d + lbList.length) % lbList.length];
    if (n) { const pre = new Image(), a = imgAttrs(n.src, "100vw"); if (a.srcset) { pre.sizes = a.sizes; pre.srcset = a.srcset; } pre.src = n.src; }
  }
  function setupLightbox() {
    $("#lb-close").addEventListener("click", closeLightbox);
    $("#lb-prev").addEventListener("click", () => stepLightbox(-1));
    $("#lb-next").addEventListener("click", () => stepLightbox(1));
    $("#lb-info").addEventListener("click", () => {
      lbInfoOpen = !lbInfoOpen;
      $("#lb-info").setAttribute("aria-pressed", String(lbInfoOpen));
      $("#lb-cap").classList.toggle("lb-meta-hidden", !lbInfoOpen);
    });
    $("#lb-wrap").addEventListener("click", (e) => { if (e.target === $("#lb-wrap")) closeLightbox(); });

    let touchX = null;
    $("#lb-wrap").addEventListener("touchstart", (e) => { touchX = e.changedTouches[0].clientX; }, { passive: true });
    $("#lb-wrap").addEventListener("touchend", (e) => {
      if (touchX == null) return;
      const dx = e.changedTouches[0].clientX - touchX;
      touchX = null;
      if (Math.abs(dx) >= 45) stepLightbox(dx < 0 ? 1 : -1);
    }, { passive: true });
  }

  /* ---------- Keyboard ---------- */
  document.addEventListener("keydown", (e) => {
    if (!$("#lightbox").hidden) {
      if (e.key === "Escape") { closeLightbox(); return; }
      if (e.key === "ArrowLeft" && !e.target.matches("input, textarea, select")) { stepLightbox(-1); return; }
      if (e.key === "ArrowRight" && !e.target.matches("input, textarea, select")) { stepLightbox(1); return; }
      if (e.key === "Tab") {
        const focusables = [...$("#lightbox").querySelectorAll('button:not([disabled]):not([hidden]), [href], [tabindex]:not([tabindex="-1"])')];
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
    if (e.target.matches("input, textarea, select")) return;
  });

  /* ---------- Routing ---------- */
  const views = ["home", "portfolio", "category", "all"];
  const scrollTopInstant = () => window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  function show(name) {
    views.forEach((v) => { $(`#view-${v}`).hidden = v !== name; });
  }
  function route() {
    const h = decodeURIComponent(location.hash.slice(1));
    let active = "";
    if (h === "portfolio") { show("portfolio"); active = "portfolio"; scrollTopInstant(); }
    else if (h === "all") { show("all"); active = "all"; scrollTopInstant(); }
    else if (h.startsWith("cat-")) { show("category"); active = "portfolio"; renderCategory(h.slice(4), "cat"); scrollTopInstant(); }
    else if (h.startsWith("shoot-")) { show("category"); active = "shoots"; renderCategory(h.slice(6), "shoot"); scrollTopInstant(); }
    else if (h === "shoots") {
      const wasHidden = $("#view-portfolio").hidden;
      show("portfolio"); active = "shoots";
      requestAnimationFrame(() => $("#shoots").scrollIntoView({ behavior: wasHidden ? "auto" : "smooth" }));
    }
    else {
      const wasHidden = $("#view-home").hidden;
      show("home");
      if (h === "about" || h === "contact") {
        active = h;
        requestAnimationFrame(() => $("#" + h).scrollIntoView({ behavior: wasHidden ? "auto" : "smooth" }));
      } else scrollTopInstant();
    }
    document.querySelectorAll("[data-nav]").forEach((a) => {
      if (a.dataset.nav === active) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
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
  function setupMenu() {
    $("#menu-btn").addEventListener("click", () => {
      const open = !$("#nav").classList.contains("open");
      if (open) {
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
  }
  function setupTheme() {
    $("#theme-toggle").addEventListener("click", () => {
      const next = currentTheme() === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try { localStorage.setItem("theme", next); } catch (e) {}
      syncSwitch();
    });
    syncSwitch();
  }

  /* ---------- Boot ---------- */
  fillSite();
  setupBookingWizard();
  renderPortfolio();
  setupFilters();
  setupLightbox();
  setupMenu();
  setupTheme();
  window.addEventListener("hashchange", route);
  route();
})();
