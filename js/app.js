/* ==========================================================================
   Cadence RTL-to-GDSII Flow Map — Interactive Application Controller
   ========================================================================== */

(function () {
  "use strict";

  const DATA = window.FLOW_DATA;
  const SCRIPTS = window.TCL_SCRIPTS || [];

  const state = {
    selectedStageId: "s6",
    mapMode: "pipeline",
    fileCat: "all",
    failCat: "all",
    highlightedFailId: null,
    activeScriptId: SCRIPTS.length ? SCRIPTS[0].id : "master",
    tclSearch: "",
    highlightLegacy: true,
    legacyQuery: ""
  };

  // --- Utilities ------------------------------------------------------------
  function escHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function highlightTclLine(rawLine) {
    const trimmed = rawLine.trim();
    // Full-line comment
    if (trimmed.startsWith("#")) {
      const escaped = escHtml(rawLine);
      if (rawLine.includes("Legacy equiv:") || rawLine.includes("WHAT CAN GO WRONG") || rawLine.includes("[FIX")) {
        return `<span class="tok-legacy">${escaped}</span>`;
      }
      return `<span class="tok-cmt">${escaped}</span>`;
    }

    let escaped = escHtml(rawLine);
    // Inline comment (; # ... or ;# ...)
    const cmtIdx = escaped.indexOf("#");
    let codePart = escaped;
    let cmtPart = "";
    if (cmtIdx !== -1) {
      codePart = escaped.slice(0, cmtIdx);
      cmtPart = `<span class="tok-cmt">${escaped.slice(cmtIdx)}</span>`;
    }

    // Highlight strings, variables, flags, and leading Cadence commands
    codePart = codePart
      .replace(/(&quot;[^&]*?&quot;)/g, '<span class="tok-str">$1</span>')
      .replace(/(\$\{?[A-Za-z0-9_]+\}?)/g, '<span class="tok-var">$1</span>')
      .replace(/(\s)(-[A-Za-z0-9_]+)/g, '$1<span class="tok-flag">$2</span>')
      .replace(
        /^(\s*)(set_db|get_db|read_mmmc|read_physical|read_hdl|read_netlist|elaborate|init_design|check_design|check_timing_intent|syn_generic|syn_map|syn_opt|connect_scan_chains|create_floorplan|create_place_halo|create_route_halo|add_endcaps|add_well_taps|connect_global_net|add_rings|add_stripes|route_special|place_opt_design|create_route_rule|create_route_type|create_clock_tree_spec|ccopt_design|opt_design|route_design|add_fillers|write_stream|write_hdl|write_sdc|write_scandef|write_netlist|write_db|read_spef|report_timing|report_congestion|check_drc|check_connectivity|check_process_antenna|time_design|set_analysis_view|create_library_set|create_rc_corner|create_delay_corner|create_constraint_mode|create_analysis_view|source|set|if|foreach|puts)\b/,
        '$1<span class="tok-cmd">$2</span>'
      );

    return codePart + cmtPart;
  }

  // --- 1. Interactive SVG Flow Map ------------------------------------------
  const NODE_W = 215;
  const NODE_H = 84;

  function phaseColors(phase) {
    if (phase === "fe") return { stroke: "var(--c-fe)", bg: "var(--c-fe-bg)" };
    if (phase === "pr") return { stroke: "var(--c-pr)", bg: "var(--c-pr-bg)" };
    return { stroke: "var(--c-so)", bg: "var(--c-so-bg)" };
  }

  function renderFlowMap() {
    const svg = document.getElementById("flow-map-svg");
    const mode = state.mapMode;

    const lanes = [
      { y: 52, h: 132, label: "PHASE 1 · FRONT-END & FORMAL", color: "var(--c-fe)", bg: "var(--c-fe-bg)" },
      { y: 212, h: 132, label: "PHASE 2 · PHYSICAL IMPLEMENTATION (INNOVUS)", color: "var(--c-pr)", bg: "var(--c-pr-bg)" },
      { y: 372, h: 132, label: "PHASE 3 · SIGNOFF EXTRACTION, STA, IR/EM & PV", color: "var(--c-so)", bg: "var(--c-so-bg)" }
    ];

    let html = `
      <defs>
        <marker id="arr-fwd" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
          <path d="M0,1 L7,4 L0,7 Z" fill="var(--ink-muted)" />
        </marker>
        <marker id="arr-eco" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
          <path d="M0,1 L7,4 L0,7 Z" fill="var(--c-alert)" />
        </marker>
      </defs>
    `;

    // Swimlanes
    lanes.forEach((ln) => {
      html += `
        <rect x="14" y="${ln.y}" width="1072" height="${ln.h}" rx="6"
              fill="${ln.bg}" fill-opacity="0.35" stroke="var(--border-hair)" stroke-width="1"/>
        <text x="26" y="${ln.y + 18}" class="mono" font-size="10.5" font-weight="700"
              letter-spacing="0.06em" fill="${ln.color}">${ln.label}</text>
      `;
    });

    // Forward Connections
    const fwdEdges = [
      { from: "s1", to: "s2", label: "*.sv + SAIF" },
      { from: "s2", to: "s3", label: "*_syn.v" },
      { from: "s3", to: "s4", label: "LEC Clean + SDC", elbow: true },
      { from: "s4", to: "s5", label: "*_fp.db" },
      { from: "s5", to: "s6", label: "*_place.db" },
      { from: "s6", to: "s7", label: "*_cts.db" },
      { from: "s7", to: "s8", label: ".v / .def / .gds", elbow: true },
      { from: "s8", to: "s9", label: ".spef + STA Clean" }
    ];

    const stageById = Object.fromEntries(DATA.stages.map((s) => [s.id, s]));

    fwdEdges.forEach((e) => {
      const a = stageById[e.from];
      const b = stageById[e.to];
      let d = "";
      let lx = 0;
      let ly = 0;

      if (!e.elbow) {
        const x1 = a.x + NODE_W;
        const y1 = a.y + NODE_H / 2;
        const x2 = b.x - 4;
        const y2 = b.y + NODE_H / 2;
        d = `M${x1},${y1} L${x2},${y2}`;
        lx = (x1 + x2) / 2;
        ly = y1 - 8;
      } else if (e.from === "s3" && e.to === "s4") {
        const x1 = a.x + NODE_W / 2;
        const y1 = a.y + NODE_H;
        const x2 = b.x + NODE_W / 2;
        const y2 = b.y - 4;
        const midY = (y1 + y2) / 2;
        d = `M${x1},${y1} L${x1},${midY} L${x2},${midY} L${x2},${y2}`;
        lx = (x1 + x2) / 2;
        ly = midY - 6;
      } else {
        // s7 -> s8
        const x1 = a.x + NODE_W / 2;
        const y1 = a.y + NODE_H;
        const x2 = b.x + NODE_W / 2;
        const y2 = b.y - 4;
        const midY = (y1 + y2) / 2;
        d = `M${x1},${y1} L${x1},${midY} L${x2},${midY} L${x2},${y2}`;
        lx = (x1 + x2) / 2;
        ly = midY - 6;
      }

      const edgeOpacity = mode === "eco" ? "0.35" : "0.95";
      html += `<path d="${d}" stroke="var(--ink-muted)" stroke-width="1.8" fill="none" opacity="${edgeOpacity}" marker-end="url(#arr-fwd)"/>`;
      if (mode === "files" || mode === "pipeline") {
        html += `<text x="${lx}" y="${ly}" text-anchor="middle" class="mono" font-size="10" font-weight="600" fill="var(--ink-secondary)">${escHtml(e.label)}</text>`;
      }
    });

    // ECO Loops Overlay
    if (mode === "eco") {
      const ecoPaths = [
        { id: "eco-lec", d: "M655,78 C655,34 405,34 405,74", lx: 530, ly: 30, text: "LEC Fail -> Fix RTL/Syn" },
        { id: "eco-cong", d: "M405,238 C405,196 150,196 150,234", lx: 277, ly: 192, text: "Congestion >2% -> Re-Floorplan" },
        { id: "eco-sta", d: "M405,398 C405,356 890,356 890,326", lx: 650, ly: 352, text: "Tempus ECO -> eco_opt_design" },
        { id: "eco-ir", d: "M680,440 C580,510 110,510 110,326", lx: 380, ly: 505, text: "Voltus IR/EM Fail -> Widen PDN Stripes" },
        { id: "eco-pv", d: "M895,440 C990,440 990,280 1024,280", lx: 950, ly: 368, text: "PV DRC/Ant ECO" }
      ];
      ecoPaths.forEach((ep) => {
        html += `
          <path d="${ep.d}" stroke="var(--c-alert)" stroke-width="2" stroke-dasharray="5,4" fill="none" marker-end="url(#arr-eco)"/>
          <text x="${ep.lx}" y="${ep.ly}" text-anchor="middle" class="mono" font-size="10" font-weight="700" fill="var(--c-alert)">${escHtml(ep.text)}</text>
        `;
      });
    }

    // Stage Nodes
    DATA.stages.forEach((st) => {
      const col = phaseColors(st.phase);
      const isSel = st.id === state.selectedStageId;
      const selClass = isSel ? "selected" : "";

      let subline = st.tool;
      if (mode === "files") {
        subline = st.outputs[0] ? "Out: " + st.outputs[0].name : st.tool;
      } else if (mode === "failures") {
        subline = `${st.failureIds.length} Failure Mode(s)`;
      }

      const hotspotBadge =
        mode === "failures" && st.failureIds.length
          ? `<rect x="${st.x + NODE_W - 64}" y="${st.y - 10}" width="64" height="18" rx="3" fill="var(--c-alert)"/>
             <text x="${st.x + NODE_W - 32}" y="${st.y + 3}" text-anchor="middle" class="mono" font-size="9.5" font-weight="700" fill="#ffffff">${st.failureIds.length} HOTSPOT</text>`
          : "";

      html += `
        <g class="flow-node ${selClass}" data-stage-id="${st.id}">
          <rect class="node-box" x="${st.x}" y="${st.y}" width="${NODE_W}" height="${NODE_H}" rx="5"
                fill="var(--bg-plate)" stroke="${col.stroke}" stroke-width="${isSel ? 3 : 1.6}"/>
          <rect x="${st.x}" y="${st.y}" width="${NODE_W}" height="22" rx="4" fill="${col.bg}"/>
          <text x="${st.x + 10}" y="${st.y + 15}" class="mono" font-size="10.5" font-weight="700" fill="${col.stroke}">STAGE ${st.num} · ${st.phaseLabel.toUpperCase()}</text>
          <text x="${st.x + 10}" y="${st.y + 44}" font-size="13.5" font-weight="700" fill="var(--ink-primary)">${escHtml(st.shortTitle)}</text>
          <text x="${st.x + 10}" y="${st.y + 66}" class="mono" font-size="11" fill="var(--ink-muted)">${escHtml(subline)}</text>
          ${hotspotBadge}
        </g>
      `;
    });

    svg.innerHTML = html;

    svg.querySelectorAll(".flow-node").forEach((node) => {
      node.addEventListener("click", () => {
        state.selectedStageId = node.getAttribute("data-stage-id");
        renderFlowMap();
        renderStageInspector();
      });
    });
  }

  function renderStageInspector() {
    const container = document.getElementById("stage-inspector");
    const st = DATA.stages.find((s) => s.id === state.selectedStageId) || DATA.stages[0];
    const phaseClass = st.phase === "fe" ? "badge-fe" : st.phase === "pr" ? "badge-pr" : "badge-so";

    const failById = Object.fromEntries(DATA.failureModes.map((f) => [f.id, f]));
    const failLinks = st.failureIds
      .map((fid) => failById[fid])
      .filter(Boolean)
      .map(
        (f) =>
          `<button type="button" class="chip-btn" data-jump-fail="${f.id}" style="border-color:var(--c-alert);color:var(--c-alert);">${escHtml(f.title)}</button>`
      )
      .join("");

    container.innerHTML = `
      <div class="inspector-top">
        <div>
          <span class="badge ${phaseClass}">Stage ${st.num} · ${escHtml(st.phaseLabel)}</span>
          <h3 class="inspector-title" style="margin-top:6px;">${escHtml(st.title)} — <span class="mono" style="font-size:14px;">${escHtml(st.tool)}</span></h3>
          <div class="mono" style="font-size:12px;color:var(--ink-muted);margin-top:2px;">CLI: <code>${escHtml(st.cli)}</code></div>
        </div>
        <button type="button" class="btn btn-primary" data-open-script="${st.tclScriptId}">Open Stage Tcl Script</button>
      </div>

      <div class="inspector-grid">
        <div class="insp-panel">
          <h4>Required Inputs (Design / PDK / Handoff)</h4>
          <div class="file-chips">
            ${st.inputs.map((i) => `<span class="file-chip ${i.type}">${escHtml(i.name)}</span>`).join("")}
          </div>
          <h4 style="margin-top:12px;">Generated Outputs</h4>
          <div class="file-chips">
            ${st.outputs.map((o) => `<span class="file-chip ${o.type}">${escHtml(o.name)}</span>`).join("")}
          </div>
        </div>

        <div class="insp-panel">
          <h4>Signoff Stage-Gate Exit Criteria</h4>
          <ul class="checklist">
            ${st.exitCriteria.map((c) => `<li>${escHtml(c)}</li>`).join("")}
          </ul>
          <h4 style="margin-top:12px;">What Can Go Wrong Here (Click to Inspect)</h4>
          <div class="chip-group">${failLinks || '<span class="mono" style="font-size:12px;">None</span>'}</div>
        </div>
      </div>

      <div style="margin-top:12px;">
        <div class="code-label"><span>Core Stylus CUI Commands</span></div>
        <pre class="code-block">${escHtml(st.keyCommands.join("\n"))}</pre>
      </div>
    `;

    container.querySelectorAll("[data-jump-fail]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const fid = btn.getAttribute("data-jump-fail");
        state.failCat = "all";
        state.highlightedFailId = fid;
        syncFailureFilterUI();
        renderFailureAtlas();
        const el = document.getElementById(fid);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    });

    const openBtn = container.querySelector("[data-open-script]");
    if (openBtn) {
      openBtn.addEventListener("click", () => {
        state.activeScriptId = openBtn.getAttribute("data-open-script");
        renderTclViewer();
        document.getElementById("sec-5").scrollIntoView({ behavior: "smooth" });
      });
    }
  }

  // --- 2. Software & File Matrices ------------------------------------------
  function renderSoftwareMatrix() {
    const tbody = document.getElementById("software-table-body");
    tbody.innerHTML = DATA.softwareMatrix
      .map(
        (r) => `
      <tr>
        <td><strong>${escHtml(r.tool)}</strong></td>
        <td class="mono">${escHtml(r.stage)}</td>
        <td><code>${escHtml(r.cli)}</code></td>
        <td class="mono">${escHtml(r.stylus)}</td>
        <td class="mono" style="font-size:12px;">${escHtml(r.inputs)}</td>
        <td class="mono" style="font-size:12px;">${escHtml(r.outputs)}</td>
        <td>${escHtml(r.role)}</td>
      </tr>`
      )
      .join("");
  }

  function renderFileMatrix() {
    const tbody = document.getElementById("file-table-body");
    const rows =
      state.fileCat === "all"
        ? DATA.fileMatrix
        : DATA.fileMatrix.filter((f) => f.cat === state.fileCat);

    tbody.innerHTML = rows
      .map((f) => {
        const bCls =
          f.cat === "Design Inputs"
            ? "badge-fe"
            : f.cat === "Foundry / PDK Collateral"
            ? "badge-warn"
            : "badge-pr";
        return `
        <tr>
          <td><code>${escHtml(f.ext)}</code></td>
          <td><span class="badge ${bCls}">${escHtml(f.cat)}</span></td>
          <td>${escHtml(f.producer)}</td>
          <td class="mono" style="font-size:12px;">${escHtml(f.consumer)}</td>
          <td>${escHtml(f.desc)}</td>
        </tr>`;
      })
      .join("");
  }

  // --- 3. Interactive Setup / Hold & Clock Skew Lab -------------------------
  const SKEW_PRESETS = {
    "neg-setup": { tclk: 1000, tlaunch: 420, tcap: 310, tdata: 935 },
    "pos-hold": { tclk: 1000, tlaunch: 280, tcap: 410, tdata: 80 },
    "useful-skew": { tclk: 1000, tlaunch: 310, tcap: 420, tdata: 935 },
    balanced: { tclk: 1000, tlaunch: 350, tcap: 350, tdata: 850 }
  };

  function updateSkewLab() {
    const tclk = Number(document.getElementById("sl-tclk").value);
    const tlaunch = Number(document.getElementById("sl-tlaunch").value);
    const tcap = Number(document.getElementById("sl-tcap").value);
    const tdata = Number(document.getElementById("sl-tdata").value);
    const tsetup = 45;
    const thold = 20;

    document.getElementById("val-tclk").textContent = `${tclk} ps`;
    document.getElementById("val-tlaunch").textContent = `${tlaunch} ps`;
    document.getElementById("val-tcap").textContent = `${tcap} ps`;
    document.getElementById("val-tdata").textContent = `${tdata} ps`;

    const skew = tcap - tlaunch;
    const setupSlack = tclk + skew - tsetup - tdata;
    const holdSlack = tdata - skew - thold;

    // Render SVG Waveform
    const svg = document.getElementById("skew-wave-svg");
    const scale = (ps) => 120 + (ps / (tclk + 700)) * 780;
    const xL = scale(tlaunch);
    const xC0 = scale(tcap);
    const xC1 = scale(tclk + tcap);
    const xArr = scale(tlaunch + tdata);
    const xReqSetup = scale(tclk + tcap - tsetup);
    const xReqHold = scale(tcap + thold);

    const skewType = skew < 0 ? "NEGATIVE SKEW" : skew > 0 ? "POSITIVE SKEW" : "ZERO SKEW";
    const skewColor = skew < 0 ? "var(--c-alert)" : skew > 0 ? "var(--c-warn)" : "var(--c-ok)";

    svg.innerHTML = `
      <text x="16" y="42" class="mono" font-size="11" font-weight="700" fill="var(--c-fe)">Launch CLK</text>
      <path d="M120,48 L${xL},48 L${xL},22 L${xL + 160},22 L${xL + 160},48 L900,48" stroke="var(--c-fe)" stroke-width="2" fill="none"/>
      <circle cx="${xL}" cy="35" r="4" fill="var(--c-fe)"/>
      <text x="${xL}" y="15" text-anchor="middle" class="mono" font-size="10" fill="var(--c-fe)">T_launch=${tlaunch}ps</text>

      <text x="16" y="102" class="mono" font-size="11" font-weight="700" fill="var(--c-pr)">Capture CLK</text>
      <path d="M120,108 L${xC0},108 L${xC0},82 L${xC0 + 140},82 L${xC0 + 140},108 L${xC1},108 L${xC1},82 L900,82" stroke="var(--c-pr)" stroke-width="2" fill="none"/>
      <circle cx="${xC0}" cy="95" r="4" fill="var(--c-pr)"/>
      <circle cx="${xC1}" cy="95" r="4" fill="var(--c-pr)"/>
      <text x="${xC0}" y="75" text-anchor="middle" class="mono" font-size="10" fill="var(--c-pr)">Edge0=${tcap}ps</text>
      <text x="${xC1}" y="75" text-anchor="middle" class="mono" font-size="10" fill="var(--c-pr)">Edge1=${tclk + tcap}ps</text>

      <!-- Skew indicator -->
      <line x1="${xL}" y1="48" x2="${xL}" y2="112" stroke="${skewColor}" stroke-dasharray="3,3"/>
      <line x1="${xC0}" y1="48" x2="${xC0}" y2="112" stroke="${skewColor}" stroke-dasharray="3,3"/>
      <text x="${(xL + xC0) / 2}" y="128" text-anchor="middle" class="mono" font-size="10.5" font-weight="700" fill="${skewColor}">${skewType}: ${skew >= 0 ? "+" : ""}${skew} ps</text>

      <!-- Data Arrival -->
      <text x="16" y="168" class="mono" font-size="11" font-weight="700" fill="var(--ink-primary)">Data @ FF2/D</text>
      <rect x="${xL}" y="150" width="${Math.max(12, xArr - xL)}" height="24" rx="3" fill="${setupSlack < 0 || holdSlack < 0 ? "var(--c-alert-bg)" : "var(--c-ok-bg)"}" stroke="${setupSlack < 0 || holdSlack < 0 ? "var(--c-alert)" : "var(--c-ok)"}" stroke-width="1.5"/>
      <text x="${(xL + xArr) / 2}" y="166" text-anchor="middle" class="mono" font-size="10.5" fill="var(--ink-primary)">Arrival = ${tlaunch + tdata} ps</text>

      <!-- Setup / Hold Markers -->
      <line x1="${xReqSetup}" y1="138" x2="${xReqSetup}" y2="195" stroke="var(--c-so)" stroke-width="1.6" stroke-dasharray="4,2"/>
      <text x="${xReqSetup}" y="207" text-anchor="middle" class="mono" font-size="10" fill="var(--c-so)">Setup Req (${tclk + tcap - tsetup}ps)</text>

      <line x1="${xReqHold}" y1="138" x2="${xReqHold}" y2="195" stroke="var(--c-warn)" stroke-width="1.6" stroke-dasharray="4,2"/>
      <text x="${xReqHold}" y="207" text-anchor="middle" class="mono" font-size="10" fill="var(--c-warn)">Hold Req (${tcap + thold}ps)</text>
    `;

    const metrics = document.getElementById("skew-metrics");
    metrics.innerHTML = `
      <div class="metric-card">
        <div class="m-label">Clock Skew (T_cap - T_launch)</div>
        <div class="m-val" style="color:${skewColor}">${skew >= 0 ? "+" : ""}${skew} ps (${skewType})</div>
        <div class="m-eq">${tcap} - ${tlaunch} = ${skew} ps</div>
      </div>
      <div class="metric-card ${setupSlack < 0 ? "fail" : "pass"}">
        <div class="m-label">Setup Slack (T_setup = 45 ps)</div>
        <div class="m-val">${setupSlack >= 0 ? "+" : ""}${setupSlack} ps · ${setupSlack < 0 ? "VIOLATED" : "MET"}</div>
        <div class="m-eq">${tclk} + (${skew}) - 45 - ${tdata} = ${setupSlack} ps</div>
      </div>
      <div class="metric-card ${holdSlack < 0 ? "fail" : "pass"}">
        <div class="m-label">Hold Slack (T_hold = 20 ps)</div>
        <div class="m-val">${holdSlack >= 0 ? "+" : ""}${holdSlack} ps · ${holdSlack < 0 ? "VIOLATED" : "MET"}</div>
        <div class="m-eq">${tdata} - (${skew}) - 20 = ${holdSlack} ps</div>
      </div>
    `;
  }

  // --- 4. Failure Mode Atlas ------------------------------------------------
  function syncFailureFilterUI() {
    document.querySelectorAll("#failure-filter-bar .chip-btn").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-fail-cat") === state.failCat);
    });
  }

  function renderFailureAtlas() {
    const grid = document.getElementById("failure-grid");
    const items =
      state.failCat === "all"
        ? DATA.failureModes
        : DATA.failureModes.filter((f) => f.cat === state.failCat);

    grid.innerHTML = items
      .map((f) => {
        const sevCls = f.severity === "CRITICAL" ? "badge-alert" : f.severity === "HIGH" ? "badge-warn" : "badge-fe";
        const hlCls = state.highlightedFailId === f.id ? "highlighted" : "";
        return `
        <article id="${f.id}" class="failure-card ${hlCls}">
          <div class="failure-head">
            <div>
              <span class="badge ${sevCls}">${escHtml(f.severity)}</span>
              <span class="badge badge-pr" style="margin-left:6px;">${escHtml(f.cat)}</span>
              <span class="mono" style="font-size:11.5px;color:var(--ink-muted);margin-left:8px;">${escHtml(f.stage)}</span>
              <h3 style="margin-top:6px;">${escHtml(f.title)}</h3>
            </div>
          </div>
          <p style="margin:6px 0;font-size:13.5px;"><strong>Circuit Example:</strong> ${escHtml(f.example)}</p>
          <p style="margin:6px 0;font-size:13.5px;color:var(--ink-secondary);"><strong>Root Cause:</strong> ${escHtml(f.cause)}</p>
          <div class="failure-cols">
            <div>
              <div class="code-label"><span>Tool Report Snippet</span></div>
              <pre class="code-block">${escHtml(f.reportSnippet)}</pre>
            </div>
            <div>
              <div class="code-label">
                <span>Cadence Stylus Tcl Fix</span>
                <button type="button" class="btn copy-fix-btn" data-fix-id="${f.id}" style="padding:2px 8px;font-size:10.5px;">Copy Fix</button>
              </div>
              <pre class="code-block">${escHtml(f.tclFix)}</pre>
            </div>
          </div>
        </article>`;
      })
      .join("");

    grid.querySelectorAll(".copy-fix-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = DATA.failureModes.find((x) => x.id === btn.getAttribute("data-fix-id"));
        if (item && navigator.clipboard) {
          navigator.clipboard.writeText(item.tclFix);
          btn.textContent = "Copied!";
          setTimeout(() => (btn.textContent = "Copy Fix"), 1400);
        }
      });
    });
  }

  // --- 5. Tabbed Tcl Script Viewer ------------------------------------------
  function renderTclViewer() {
    const tabs = document.getElementById("tcl-tabs");
    tabs.innerHTML = SCRIPTS.map(
      (s) =>
        `<button type="button" class="chip-btn ${s.id === state.activeScriptId ? "active" : ""}" data-script-id="${s.id}">${escHtml(s.title)}</button>`
    ).join("");

    tabs.querySelectorAll("[data-script-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeScriptId = btn.getAttribute("data-script-id");
        renderTclViewer();
      });
    });

    const active = SCRIPTS.find((s) => s.id === state.activeScriptId) || SCRIPTS[0];
    if (!active) return;

    document.getElementById("tcl-active-filename").textContent = active.filename;
    document.getElementById("tcl-active-tool").textContent = active.tool;

    const dlBtn = document.getElementById("tcl-download-btn");
    dlBtn.href = `tcl/${active.filename}`;
    dlBtn.setAttribute("download", active.filename);

    const query = state.tclSearch.trim().toLowerCase();
    const lines = active.code.split("\n");
    const htmlLines = lines.map((line) => {
      const isLegacy = state.highlightLegacy && line.includes("Legacy equiv:");
      const isMatch = query && line.toLowerCase().includes(query);
      const cls = isMatch ? "tcl-line search-hl" : isLegacy ? "tcl-line legacy-hl" : "tcl-line";
      return `<span class="${cls}">${highlightTclLine(line)}</span>`;
    });

    document.getElementById("tcl-code-viewer").innerHTML = htmlLines.join("");
  }

  // --- 6. Stylus vs Legacy Table --------------------------------------------
  function renderLegacyTable() {
    const tbody = document.getElementById("legacy-table-body");
    const q = state.legacyQuery.trim().toLowerCase();
    const rows = q
      ? DATA.stylusVsLegacy.filter(
          (r) =>
            r.area.toLowerCase().includes(q) ||
            r.stylus.toLowerCase().includes(q) ||
            r.legacy.toLowerCase().includes(q) ||
            r.tool.toLowerCase().includes(q)
        )
      : DATA.stylusVsLegacy;

    tbody.innerHTML = rows
      .map(
        (r) => `
      <tr>
        <td><strong>${escHtml(r.area)}</strong></td>
        <td><code>${escHtml(r.stylus)}</code></td>
        <td><code>${escHtml(r.legacy)}</code></td>
        <td class="mono">${escHtml(r.tool)}</td>
      </tr>`
      )
      .join("");
  }

  // --- Event Wiring & Init --------------------------------------------------
  function init() {
    // Map mode toggles (both sidebar & section toolbar)
    document.querySelectorAll("[data-map-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.mapMode = btn.getAttribute("data-map-mode");
        document.querySelectorAll("[data-map-mode]").forEach((b) => {
          b.classList.toggle("active", b.getAttribute("data-map-mode") === state.mapMode);
        });
        renderFlowMap();
      });
    });

    // File category filter
    document.querySelectorAll("#file-filter-bar .chip-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.fileCat = btn.getAttribute("data-file-cat");
        document.querySelectorAll("#file-filter-bar .chip-btn").forEach((b) => {
          b.classList.toggle("active", b.getAttribute("data-file-cat") === state.fileCat);
        });
        renderFileMatrix();
      });
    });

    // Failure category filter
    document.querySelectorAll("#failure-filter-bar .chip-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.failCat = btn.getAttribute("data-fail-cat");
        state.highlightedFailId = null;
        syncFailureFilterUI();
        renderFailureAtlas();
      });
    });

    // Skew Lab presets & sliders
    document.querySelectorAll("#skew-presets .chip-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = SKEW_PRESETS[btn.getAttribute("data-preset")];
        if (!p) return;
        document.querySelectorAll("#skew-presets .chip-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        document.getElementById("sl-tclk").value = p.tclk;
        document.getElementById("sl-tlaunch").value = p.tlaunch;
        document.getElementById("sl-tcap").value = p.tcap;
        document.getElementById("sl-tdata").value = p.tdata;
        updateSkewLab();
      });
    });

    ["sl-tclk", "sl-tlaunch", "sl-tcap", "sl-tdata"].forEach((id) => {
      document.getElementById(id).addEventListener("input", () => {
        document.querySelectorAll("#skew-presets .chip-btn").forEach((b) => b.classList.remove("active"));
        updateSkewLab();
      });
    });

    // Tcl viewer search & copy
    document.getElementById("tcl-search-input").addEventListener("input", (e) => {
      state.tclSearch = e.target.value;
      renderTclViewer();
    });
    document.getElementById("tcl-legacy-toggle").addEventListener("change", (e) => {
      state.highlightLegacy = e.target.checked;
      renderTclViewer();
    });
    document.getElementById("tcl-copy-btn").addEventListener("click", () => {
      const active = SCRIPTS.find((s) => s.id === state.activeScriptId);
      if (active && navigator.clipboard) {
        navigator.clipboard.writeText(active.code);
        const b = document.getElementById("tcl-copy-btn");
        b.textContent = "Copied!";
        setTimeout(() => (b.textContent = "Copy Tcl"), 1400);
      }
    });

    // Legacy cheatsheet search
    document.getElementById("legacy-search-input").addEventListener("input", (e) => {
      state.legacyQuery = e.target.value;
      renderLegacyTable();
    });

    // Theme toggle
    const themeBtn = document.getElementById("theme-toggle");
    themeBtn.addEventListener("click", () => {
      const isDark = document.documentElement.getAttribute("data-theme") === "blueprint";
      if (isDark) {
        document.documentElement.removeAttribute("data-theme");
        themeBtn.textContent = "Theme: Paper Spec";
      } else {
        document.documentElement.setAttribute("data-theme", "blueprint");
        themeBtn.textContent = "Theme: Blueprint Dark";
      }
    });

    // Mobile drawer
    const sidebar = document.getElementById("sidebar");
    document.getElementById("mobile-menu-btn").addEventListener("click", () => {
      sidebar.classList.toggle("open");
    });
    document.querySelectorAll(".nav-link").forEach((link) => {
      link.addEventListener("click", () => {
        sidebar.classList.remove("open");
        document.querySelectorAll(".nav-link").forEach((l) => l.classList.remove("active"));
        link.classList.add("active");
      });
    });

    // Initial renders
    renderFlowMap();
    renderStageInspector();
    renderSoftwareMatrix();
    renderFileMatrix();
    updateSkewLab();
    renderFailureAtlas();
    renderTclViewer();
    renderLegacyTable();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
