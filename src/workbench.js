"use strict";
const Workbench = (() => {
  const $ = (id) => document.getElementById(id);
  const all = (sel) => [...document.querySelectorAll(sel)];
  const P = Projects;
  const dom = (tag, cls, value) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (value !== undefined) el.textContent = value;
    return el;
  };
  function create({ icon, download, load, switchTo, workspace, studio, operations, draftPending, flight }) {
    const buttons = all("#toolNav [data-tab]");
    const current = () => document.body.dataset.tab;
    const narrow = matchMedia("(max-width: 1150px)");
    let store,
      project,
      id,
      baseline,
      screen = "all",
      layout = "grid",
      timer,
      collapsed = false,
      pendingFile = 0;
    const studioHome = () => current() === "projects";
    let library = { projects: [], stars: [] };
    function toast(message) {
      clearTimeout(timer);
      $("studioToast").textContent = message;
      $("studioToast").hidden = false;
      timer = setTimeout(() => ($("studioToast").hidden = true), 4200);
    }
    function explain(e) {
      if (e.name === "QuotaExceededError")
        return "Local storage is full. Download a project file to keep your work.";
      return e.message;
    }
    try {
      store = P.shelf(window.localStorage);
      library = store.library;
    } catch {
      $("storageWarning").hidden = false;
      $("storageWarning").textContent =
        "The local library is unavailable. You can still work with project files.";
      $("localStatus").lastChild.textContent = "File storage only";
    }
    function persist(action) {
      if (!store) throw Error("Local saving is unavailable. Download your project to keep it.");
      action(store);
    }
    function sidebar(show) {
      const overlay = narrow.matches && show;
      $("shade").hidden = !overlay;
      document.body.classList.toggle("drawer", overlay);
      document.body.classList.toggle("collapsed", collapsed && !narrow.matches);
      $("openRail").setAttribute("aria-expanded", narrow.matches ? show : !collapsed);
      $("rail").inert = narrow.matches && !show;
      $("top").inert = document.querySelector("main").inert = overlay;
      if (overlay) $("hideRail").focus();
    }
    function close() {
      sidebar(false);
      $("openRail").focus({ preventScroll: true });
    }
    narrow.onchange = () => sidebar(false);
    $("openRail").onclick = () => {
      if (!narrow.matches) collapsed = !collapsed;
      sidebar(true);
    };
    $("hideRail").onclick = $("shade").onclick = close;
    $("help").addEventListener("click", () => sidebar(false));
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !$("shade").hidden && !document.querySelector("dialog[open]")) close();
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "s" &&
        !studioHome() &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        $("saveProject").click();
      }
    });
    function tab(view) {
      sidebar(false);
      const home = view === "projects";
      $("hubNav").hidden = $("hubActions").hidden = !home;
      $("toolNav").hidden = $("fileActions").hidden = home;
      if (home) renderLibrary();
      else {
        $("toolTitle").textContent = buttons.find((b) => b.dataset.tab === view).textContent;
        $("projectTitle").textContent = project.name;
        $("editProject").setAttribute("aria-label", "Edit project details for " + project.name);
      }
    }
    function snapshot() {
      return P.validate({
        ...project,
        ...flight(),
        view: current(),
        comparison: studio.comparison(),
        pilot: $("pilotWho").value,
        lesson: $("lesson").value,
        scenario: workspace.snapshot(),
        fleet: operations.fleetInputs(),
      });
    }
    function content({ view, time, ...data }) {
      return JSON.stringify(data);
    }
    const dirty = () => !studioHome() && (draftPending() || baseline !== content(snapshot()));
    function readyToSave() {
      if (!draftPending()) return true;
      $("leaveProject").close();
      switchTo("plan");
      toast("Run the mission to apply your edits before saving, or reset changes.");
      return false;
    }
    function open(raw, localId = null, { imported = false, live = false } = {}) {
      const data = P.validate(raw);
      pendingFile++;
      project = data;
      id = localId;
      studio.prepareProject(data);
      const preset = Object.keys(Tandem.presets).find(
        (key) => JSON.stringify(Tandem.presets[key]) === JSON.stringify(data.plan),
      );
      load(data.plan, preset || "Project plan", data.time);
      operations.restoreFleet(data.fleet);
      if (!live) workspace.restore(data.scenario);
      if (data.view !== "deck") switchTo(data.view);
      baseline = imported ? null : content(snapshot());
      $("editProject").focus({ preventScroll: true });
    }
    function uid() {
      return "p-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
    }
    function save() {
      const key = id || uid();
      const value = snapshot();
      persist((db) => db.save(key, value));
      id = key;
      baseline = content(value);
      toast("Project saved in this browser.");
    }
    function exportFile(data) {
      const name = data.name.replace(/[^\p{L}\p{N}._-]+/gu, "-");
      download("Tandem-" + name + ".json", JSON.stringify(data, null, 2) + "\n", "application/json");
    }
    $("saveProject").onclick = () => {
      if (!readyToSave()) return;
      try {
        save();
      } catch (e) {
        toast(explain(e));
      }
    };
    $("downloadProject").onclick = () => {
      if (readyToSave()) exportFile(snapshot());
    };
    function goHome() {
      pendingFile++;
      project = null;
      id = null;
      baseline = null;
      $("findProject").value = "";
      screen = "all";
      switchTo("projects");
      $("newProject").focus({ preventScroll: true });
    }
    $("backHome").onclick = () => {
      sidebar(false);
      if (!dirty()) return goHome();
      studio.freeze();
      $("leaveError").textContent = "";
      $("leaveProject").showModal();
    };
    $("leaveAnyway").onclick = () => {
      $("leaveProject").close();
      goHome();
    };
    $("saveAndLeave").onclick = () => {
      if (!readyToSave()) return;
      try {
        save();
        $("leaveProject").close();
        goHome();
      } catch (e) {
        $("leaveError").textContent = explain(e);
      }
    };
    $("downloadAndStay").onclick = () => {
      if (readyToSave()) {
        exportFile(snapshot());
        $("leaveProject").close();
      }
    };
    window.addEventListener("beforeunload", (e) => {
      if (dirty()) {
        e.preventDefault();
        e.returnValue = true;
      }
    });
    $("openProject").onclick = () => $("projectFile").click();
    $("projectFile").onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      e.target.value = "";
      const ticket = ++pendingFile;
      try {
        if (file.size > P.limit) throw Error("Choose a project file up to 2 MB.");
        const data = P.decode(await file.text());
        if (ticket !== pendingFile || !studioHome()) return;
        open(data, null, { imported: true });
        toast("Opened file. Save project to add a local copy.");
      } catch (err) {
        if (ticket === pendingFile)
          toast(err instanceof SyntaxError ? "Choose a valid JSON file." : explain(err));
      }
    };
    function editor(template, record = null) {
      pendingFile++;
      sidebar(false);
      const editing = !!record;
      const active = editing && !studioHome();
      const raw = record?.data || P.create(template);
      $("projectHeading").textContent = editing ? "Project details" : "New project";
      $("projectName").value = editing ? raw.name : "";
      $("projectNotes").value = editing ? raw.notes : "";
      $("templateLabel").hidden = $("templateHint").hidden = editing;
      $("template").value = raw.template;
      $("template").onchange();
      $("commitProject").textContent = editing
        ? active
          ? "Apply changes"
          : "Save changes"
        : "Create project";
      $("editMessage").hidden = true;
      $("projectForm").onsubmit = (e) => {
        e.preventDefault();
        try {
          const value = P.validate({
            ...(editing ? raw : P.create($("template").value)),
            name: $("projectName").value,
            notes: $("projectNotes").value,
          });
          if (active) {
            project = value;
            $("projectTitle").textContent = value.name;
            $("editProject").setAttribute("aria-label", "Edit project details for " + value.name);
          } else {
            const nextId = record?.id || uid();
            let local = false;
            if (store) {
              try {
                persist((db) => db.save(nextId, value));
                local = true;
              } catch (error) {
                if (editing || error.name !== "QuotaExceededError") throw error;
                toast(explain(error));
              }
            }
            if (editing) renderLibrary();
            else open(value, local ? nextId : null, { imported: !local });
          }
          $("projectEditor").close();
        } catch (err) {
          $("editMessage").hidden = false;
          $("editMessage").textContent = explain(err);
        }
      };
      $("projectEditor").showModal();
      $("projectName").focus();
    }
    for (const [key, [name, tool]] of Object.entries(P.templates)) {
      $("template").add(new Option(name + " · " + tool, key));
    }
    $("template").onchange = () => ($("templateHint").textContent = P.templates[$("template").value][2]);
    $("newProject").onclick = () => editor("custom");
    $("editProject").onclick = () => {
      studio.freeze();
      editor(project.template, { data: project });
    };
    for (const b of all("[data-start-project]")) b.onclick = () => editor(b.dataset.startProject);
    for (const b of all("[data-discard]")) b.onclick = () => b.closest("dialog").close();
    function details(entry) {
      const { id: key, data } = entry;
      const dlg = $("projectMenu");
      $("detailTitle").textContent = data.name;
      $("detailNotes").textContent = data.notes || "No project notes.";
      $("renameLocal").onclick = () => {
        dlg.close();
        editor(data.template, entry);
      };
      $("downloadLocal").onclick = () => exportFile(data);
      const change = (fn) => {
        dlg.close();
        try {
          persist(fn);
          renderLibrary();
        } catch (e) {
          toast(explain(e));
        }
      };
      $("copyLocal").onclick = () =>
        change((db) => db.save(uid(), { ...data, name: data.name.slice(0, 65) + " (copy)" }));
      $("deleteLocal").onclick = () => {
        if (confirm("Delete “" + data.name + "” from this browser?")) change((db) => db.remove(key));
      };
      dlg.showModal();
    }
    function show(which) {
      screen = which;
      $("findProject").value = "";
      sidebar(false);
      renderLibrary();
      window.scrollTo(0, 0);
    }
    const isStarred = (key) => library.stars.includes(key);
    function star(b, key, name) {
      function refresh() {
        b.setAttribute("aria-pressed", isStarred(key));
        b.title = (isStarred(key) ? "Unstar " : "Star ") + name;
        b.setAttribute("aria-label", b.title);
      }
      refresh();
      b.onclick = () => {
        try {
          persist((db) => db.star(key));
          refresh();
          if (screen === "starred") renderLibrary();
        } catch (e) {
          toast(explain(e));
        }
      };
    }
    function action(label, glyph, cls) {
      const b = dom("button", cls);
      b.innerHTML = icon(glyph);
      b.title = label;
      b.setAttribute("aria-label", label);
      return b;
    }
    function card(entry, sample, template) {
      const { id: key, data } = entry;
      const [, tool, , , symbol] = P.templates[data.template];
      const article = dom("article", "projectCard " + data.template);
      const b = dom("button", "openCard");
      const cover = Covers.tile(data.template);
      const body = dom("span", "cardBody");
      const kind = dom("span", "category");
      kind.innerHTML = icon(symbol);
      kind.append(tool);
      body.append(kind, dom("strong", null, data.name));
      if (template) body.append(dom("span", "brief", data.notes));
      else if (!sample) {
        const date = new Date(entry.updated).toLocaleDateString(undefined, {
          day: "numeric",
          month: "short",
          year: "numeric",
        });
        body.append(dom("span", "cardDate", "Saved " + date));
      }
      b.append(cover, body);
      b.onclick = () => (template ? editor(data.template) : open(data, sample ? null : key));
      b.title = template ? "Create from " + data.name : data.notes || data.name;
      article.append(b);
      const extra = dom("div", "cardButtons");
      if (!template) {
        const fave = action("Star", "star", "starCard");
        star(fave, key, data.name);
        extra.append(fave);
      }
      if (!sample) {
        const menu = action("Manage " + data.name, "more", "manage");
        menu.onclick = () => details(entry);
        extra.append(menu);
      }
      article.append(extra);
      return article;
    }
    function renderLibrary() {
      const template = screen === "templates";
      const query = $("findProject").value.toLowerCase().trim();
      const visible = ({ id, data }) =>
        (screen !== "starred" || isStarred(id)) &&
        [data.name, data.notes, P.templates[data.template][1]].join(" ").toLowerCase().includes(query);
      const saved = template ? [] : library.projects.filter(visible);
      if ($("sortProjects").value === "name") saved.sort((a, b) => a.data.name.localeCompare(b.data.name));
      $("projects").classList.toggle("listMode", layout === "list");
      const featured = screen === "all" && !query && layout === "grid" && !library.projects.length;
      $("featured").hidden = !featured;
      if (featured) {
        Covers.feature($("cover"));
        star($("starFeature"), "docking", "CubeSat docking");
      }
      const samples = Object.keys(P.templates)
        .slice(featured ? 1 : 0, template ? undefined : 4)
        .map((key) => ({ id: key, data: P.create(key) }))
        .filter(visible);
      $("libraryTitle").textContent = { all: "All projects", starred: "Starred", templates: "Templates" }[
        screen
      ];
      for (const b of all("[data-hub]")) {
        if (b.dataset.hub === screen) b.setAttribute("aria-current", "page");
        else b.removeAttribute("aria-current");
      }
      $("mySection").hidden = !saved.length;
      $("myGrid").replaceChildren(...saved.map((x) => card(x, false, false)));
      $("examples").hidden = !samples.length;
      $("examplesTitle").textContent = template ? "Choose a starting point" : "Example projects";
      $("seeAll").hidden = screen !== "all";
      $("exampleGrid").replaceChildren(...samples.map((x) => card(x, true, template)));
      $("emptyProjects").hidden = !!(saved.length + samples.length);
      $("emptyProjects").querySelector("h2").textContent = query
        ? "No matching projects"
        : "No starred projects";
      $("emptyProjects").querySelector("p").textContent = query
        ? "Try another name or search term."
        : "Select the star on a project to keep it here.";
      $("recentLinks").replaceChildren();
      if (library.projects.length) {
        $("recentLinks").append(dom("div", "railLabel", "Recently saved"));
        for (const entry of library.projects.slice(0, 4)) {
          const b = dom("button");
          b.innerHTML = icon(P.templates[entry.data.template][4]);
          b.append(dom("span", null, entry.data.name));
          b.title = entry.data.name;
          b.onclick = () => open(entry.data, entry.id);
          $("recentLinks").append(b);
        }
      }
    }
    $("emptyProjects").querySelector("button").onclick = () => show("all");
    $("seeAll").innerHTML += " " + icon("right");
    $("seeAll").onclick = () => show("templates");
    $("openFeatured").innerHTML += " " + icon("right");
    $("openFeatured").onclick = () => open(P.create());
    $("previewDock").onclick = () => {
      $("openFeatured").click();
      $("dockReplay").click();
    };
    for (const b of all("[data-hub]")) b.onclick = () => show(b.dataset.hub);
    for (const b of all("[data-layout]"))
      b.onclick = () => {
        layout = b.dataset.layout;
        for (const x of all("[data-layout]")) x.setAttribute("aria-pressed", x === b);
        renderLibrary();
      };
    $("sortProjects").onchange = $("findProject").oninput = renderLibrary;
    function start() {
      if (workspace.connected || location.hash === "#scenario") {
        const data = P.create("orbit");
        if (workspace.connected) data.name = "Live scenario";
        open(data, null, { live: workspace.connected });
      } else if (location.hash === "#deck") open(P.create());
      else switchTo("projects");
    }
    return { start, tab, ticket: () => ++pendingFile, isCurrent: (n) => n === pendingFile };
  }
  return { create };
})();
