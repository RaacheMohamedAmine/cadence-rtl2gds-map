/* ==========================================================================
   Cadence RTL-to-GDSII Flow Map — Structured Technical Datasets
   ========================================================================== */

window.FLOW_DATA = {
  stages: [
    {
      id: "s1",
      num: "01",
      title: "RTL Sim, Superlint & CDC",
      shortTitle: "RTL / Lint / CDC",
      phase: "fe",
      phaseLabel: "Front-End",
      tool: "Xcelium & JasperGold",
      cli: "xrun -64bit -sv ... | jg -superlint",
      tclScriptId: "s1",
      x: 40,
      y: 78,
      inputs: [
        { name: "*.sv / *.v (RTL)", type: "design" },
        { name: "tb_top.sv (Testbench)", type: "design" },
        { name: "flist.f", type: "design" }
      ],
      outputs: [
        { name: "rtl_activity.saif", type: "handoff" },
        { name: "jg_superlint.rpt", type: "handoff" },
        { name: "jg_cdc.rpt", type: "handoff" }
      ],
      keyCommands: [
        "xrun -64bit -sv -access +rwc -f rtl/flist.f",
        "dumpsaif -scope tb_top.dut -output rtl_activity.saif",
        "analyze -sv12 -f rtl/flist.f ; elaborate -top riscv_soc_core",
        "check_superlint -extract ; check_cdc -metastability"
      ],
      failureIds: ["err-constraints-lec"],
      exitCriteria: [
        "0 simulation functional mismatches on regression suite",
        "0 inferred latches or multi-driven nets in JasperGold Superlint",
        "All async clock crossings verified with 2-FF sync or Gray-code FIFO"
      ]
    },
    {
      id: "s2",
      num: "02",
      title: "RTL Synthesis & DFT Scan",
      shortTitle: "Synthesis (Genus)",
      phase: "fe",
      phaseLabel: "Front-End",
      tool: "Cadence Genus",
      cli: "genus -f tcl/02_synthesis_genus.tcl",
      tclScriptId: "s2",
      x: 295,
      y: 78,
      inputs: [
        { name: "*.sv (Verified RTL)", type: "design" },
        { name: "*.sdc (Constraints)", type: "design" },
        { name: "*.upf / *.cpf", type: "design" },
        { name: "*.lib (CCS/ECSM)", type: "pdk" },
        { name: "tech.lef + cell.lef", type: "pdk" }
      ],
      outputs: [
        { name: "*_syn.v (Gate Netlist)", type: "handoff" },
        { name: "*_syn.sdc", type: "handoff" },
        { name: "*_scan.def", type: "handoff" },
        { name: "viewDefinition.tcl", type: "handoff" }
      ],
      keyCommands: [
        "read_mmmc viewDefinition.tcl ; read_physical -lef $LEF_FILES",
        "read_hdl -sv *.sv ; elaborate $DESIGN_NAME ; init_design",
        "syn_generic ; syn_map ; connect_scan_chains ; syn_opt",
        "write_hdl ; write_sdc ; write_scandef ; write_design -innovus"
      ],
      failureIds: ["err-constraints-lec", "err-drv"],
      exitCriteria: [
        "check_design -unresolved = 0; check_timing_intent clean",
        "Scan chains connected and DRC-clean for ATPG",
        "Synthesis WNS >= 0 (or within expected wire-load margin)"
      ]
    },
    {
      id: "s3",
      num: "03",
      title: "Formal Equivalence (LEC)",
      shortTitle: "Formal LEC",
      phase: "fe",
      phaseLabel: "Front-End",
      tool: "Conformal LEC",
      cli: "lec -XL -nogui -dofile tcl/03_lec_conformal.tcl",
      tclScriptId: "s3",
      x: 550,
      y: 78,
      inputs: [
        { name: "*.sv (Golden RTL)", type: "design" },
        { name: "*_syn.v (Revised Netlist)", type: "handoff" },
        { name: "*.lib (Cell Truth Tables)", type: "pdk" }
      ],
      outputs: [
        { name: "lec_verification.rpt", type: "handoff" },
        { name: "lec_noneq.rpt", type: "handoff" }
      ],
      keyCommands: [
        "read_library -liberty -both $LIB_SS",
        "read_design -sv -golden ... ; read_design -verilog -revised ...",
        "add_pin_constraints 0 scan_en -revised",
        "set_system_mode lec ; add_compared_points -all ; compare"
      ],
      failureIds: ["err-constraints-lec"],
      exitCriteria: [
        "100% key points mapped (0 unmapped reachable FFs)",
        "0 Non-Equivalent compare points (100% Equivalent)",
        "scan_en / test_mode properly constrained during functional check"
      ]
    },
    {
      id: "s4",
      num: "04",
      title: "Floorplan, Macros & PDN",
      shortTitle: "Floorplan & PDN",
      phase: "pr",
      phaseLabel: "Place & Route",
      tool: "Cadence Innovus",
      cli: "innovus -stylus -files tcl/04_floorplan_power_innovus.tcl",
      tclScriptId: "s4",
      x: 40,
      y: 238,
      inputs: [
        { name: "*_syn.v + *_syn.sdc", type: "handoff" },
        { name: "viewDefinition.tcl", type: "handoff" },
        { name: "pins.io", type: "design" },
        { name: "tech.lef + cell.lef + sram.lef", type: "pdk" }
      ],
      outputs: [
        { name: "*_fp.db", type: "handoff" },
        { name: "check_floorplan.rpt", type: "handoff" }
      ],
      keyCommands: [
        "create_floorplan -site core -core_utilization 0.65",
        "create_place_halo ; create_route_halo",
        "add_endcaps ; add_well_taps -cell_interval 30.0",
        "add_rings ; add_stripes ; route_special"
      ],
      failureIds: ["err-congestion", "err-ir-em", "err-pv-drc-lvs"],
      exitCriteria: [
        "Initial utilization <= 65-70% (headroom for CTS & hold buffers)",
        "Macro channels >= 15-20 um with 5 um placement/routing halos",
        "Well taps <= max PDK spacing (e.g. 30 um) & PDN stripes connected"
      ]
    },
    {
      id: "s5",
      num: "05",
      title: "Placement & Pre-CTS Opt",
      shortTitle: "Placement",
      phase: "pr",
      phaseLabel: "Place & Route",
      tool: "Cadence Innovus",
      cli: "innovus -stylus -files tcl/05_placement_innovus.tcl",
      tclScriptId: "s5",
      x: 295,
      y: 238,
      inputs: [
        { name: "*_fp.db", type: "handoff" },
        { name: "*_scan.def", type: "handoff" }
      ],
      outputs: [
        { name: "*_place.db", type: "handoff" },
        { name: "place_congestion.rpt", type: "handoff" },
        { name: "pre_cts_timing/", type: "handoff" }
      ],
      keyCommands: [
        "read_def *_scan.def",
        "set_db place_global_cong_effort high",
        "place_opt_design",
        "report_congestion -overflow -hot_spot ; time_design -pre_cts"
      ],
      failureIds: ["err-congestion", "err-drv", "err-neg-skew-setup"],
      exitCriteria: [
        "check_place = 0 legality/overlap errors",
        "Global routing overflow < 1-2% (no red hotspot clusters)",
        "Pre-CTS Setup WNS within budget before launching CTS"
      ]
    },
    {
      id: "s6",
      num: "06",
      title: "Clock Tree Synthesis (CCOpt)",
      shortTitle: "CTS (CCOpt)",
      phase: "pr",
      phaseLabel: "Place & Route",
      tool: "Cadence Innovus CCOpt",
      cli: "innovus -stylus -files tcl/06_cts_innovus.tcl",
      tclScriptId: "s6",
      x: 550,
      y: 238,
      inputs: [
        { name: "*_place.db", type: "handoff" },
        { name: "2W2S NDR / Shield Spec", type: "design" }
      ],
      outputs: [
        { name: "*_cts.db", type: "handoff" },
        { name: "cts_clock_trees.rpt", type: "handoff" },
        { name: "cts_skew_groups.rpt", type: "handoff" }
      ],
      keyCommands: [
        "create_route_rule -name clk_ndr_2w2s ; create_route_type -shield_net VSS",
        "create_clock_tree_spec ; ccopt_design",
        "set_propagated_clock [all_clocks]",
        "opt_design -post_cts ; opt_design -post_cts -hold"
      ],
      failureIds: ["err-neg-skew-setup", "err-pos-skew-hold", "err-cts-ocv"],
      exitCriteria: [
        "Global clock skew <= target (e.g. 35 ps) & slew <= 100 ps",
        "Post-CTS Setup WNS >= 0 and Hold WNS >= 0 across FF/SS views",
        "Balanced CKINV/CKBUF cells used to avoid pulse-width shrinking"
      ]
    },
    {
      id: "s7",
      num: "07",
      title: "NanoRoute, Finishing & GDSII",
      shortTitle: "Route & GDSII",
      phase: "pr",
      phaseLabel: "Place & Route",
      tool: "Cadence Innovus NanoRoute",
      cli: "innovus -stylus -files tcl/07_routing_innovus.tcl",
      tclScriptId: "s7",
      x: 805,
      y: 238,
      inputs: [
        { name: "*_cts.db", type: "handoff" },
        { name: "tsmc28_layer.map", type: "pdk" },
        { name: "stdcell.gds + sram.gds", type: "pdk" }
      ],
      outputs: [
        { name: "*.gds (Merged GDSII)", type: "handoff" },
        { name: "*_postroute.v / .def / .sdf", type: "handoff" }
      ],
      keyCommands: [
        "set_db route_design_with_si_driven true",
        "set_db route_design_antenna_diode_insertion true",
        "route_design ; opt_design -post_route -setup -hold",
        "add_fillers (DECAP + FILL) ; write_stream *.gds -map_file ..."
      ],
      failureIds: ["err-si-crosstalk", "err-antenna", "err-pv-drc-lvs"],
      exitCriteria: [
        "check_drc = 0, check_connectivity = 0, check_process_antenna = 0",
        "DECAP cells placed prior to regular FILL cells",
        "GDSII stream-out merged with standard-cell & SRAM macro GDS"
      ]
    },
    {
      id: "s8",
      num: "08",
      title: "RC Extract & Signoff STA/SI",
      shortTitle: "Quantus & Tempus",
      phase: "so",
      phaseLabel: "Signoff",
      tool: "Quantus QRC & Tempus",
      cli: "quantus -cmd qrc.cmd | tempus -stylus -files ...",
      tclScriptId: "s8",
      x: 295,
      y: 398,
      inputs: [
        { name: "*_postroute.v + .def", type: "handoff" },
        { name: "qrcTechFile (Cworst/Cbest)", type: "pdk" },
        { name: "*.cdb (SI Noise Models)", type: "pdk" }
      ],
      outputs: [
        { name: "*_cworst.spef.gz / _cbest.spef.gz", type: "handoff" },
        { name: "tempus_setup/hold_signoff.rpt", type: "handoff" },
        { name: "tempus_eco_db/", type: "handoff" }
      ],
      keyCommands: [
        "quantus: extract -type rc_coupled ; output_db -type spef",
        "read_spef -rc_corner rc_cworst_125c ...",
        "set_db timing_analysis_type ocv ; set_db timing_analysis_cppr both",
        "set_db si_enable_analysis true ; report_timing -late/-early"
      ],
      failureIds: ["err-neg-skew-setup", "err-pos-skew-hold", "err-si-crosstalk", "err-cts-ocv"],
      exitCriteria: [
        "Setup WNS/TNS = 0 across all SS/FF MMMC views with OCV + CPPR",
        "Hold WNS/TNS = 0 across FF_M40C and scan shift views",
        "SI delta-delay & crosstalk glitch < threshold (e.g. 25% VDD)"
      ]
    },
    {
      id: "s9",
      num: "09",
      title: "Power/IR/EM & Physical PV",
      shortTitle: "Voltus & Pegasus",
      phase: "so",
      phaseLabel: "Signoff",
      tool: "Voltus & Pegasus (PV)",
      cli: "voltus ... | pegasus -drc / -lvs ...",
      tclScriptId: "s8",
      x: 680,
      y: 398,
      inputs: [
        { name: "*.gds (Full-Chip GDSII)", type: "handoff" },
        { name: "*_lvs.cdl / _lvs.v", type: "handoff" },
        { name: "rtl_activity.saif", type: "handoff" },
        { name: "drc.rul / lvs.rul / pgv.cl", type: "pdk" }
      ],
      outputs: [
        { name: "voltus_rail/ (IR & EM)", type: "handoff" },
        { name: "pegasus_drc.db / lvs.rpt", type: "handoff" },
        { name: "Tape-Out GDSII Signoff", type: "handoff" }
      ],
      keyCommands: [
        "read_activity_file -format SAIF ; report_power",
        "analyze_rail -type domain ALL (Static & Dynamic IR + EM)",
        "pegasus -drc -gds riscv_soc_core.gds drc.rul",
        "pegasus -lvs -gds riscv_soc_core.gds -source_cdl ... lvs.rul"
      ],
      failureIds: ["err-ir-em", "err-antenna", "err-pv-drc-lvs"],
      exitCriteria: [
        "Static IR drop < 2-3% VDD; Dynamic IR droop < 8-10% VDD",
        "0 Electromigration (DC/AC RMS/Peak) violations on PG & signal/clk",
        "Pegasus DRC = 0, LVS = Clean (Matched), Antenna = 0, Density = Pass"
      ]
    }
  ],

  ecoLoops: [
    { id: "eco-lec", from: "s3", to: "s2", label: "LEC Fail: Fix RTL/Constraints", color: "var(--c-alert)" },
    { id: "eco-cong", from: "s5", to: "s4", label: "Overflow > 2%: Re-Floorplan Macros", color: "var(--c-warn)" },
    { id: "eco-sta", from: "s8", to: "s7", label: "Tempus ECO: eco_opt_design", color: "var(--c-fe)" },
    { id: "eco-ir", from: "s9", to: "s4", label: "IR/EM Fail: Widen PDN Stripes", color: "var(--c-so)" },
    { id: "eco-pv", from: "s9", to: "s7", label: "DRC/Antenna: Metal/Via ECO", color: "var(--c-alert)" }
  ],

  softwareMatrix: [
    { tool: "Xcelium", stage: "01 · Functional Sim", cli: "xrun -64bit -sv", stylus: "Tcl + SimVision", inputs: "*.sv, tb_top.sv, flist.f", outputs: "waves.shm, rtl_activity.saif", role: "Cycle-accurate & gate-level Verilog/SV simulation; dumps SAIF/VCD toggle activity for Voltus." },
    { tool: "JasperGold", stage: "01 · Lint & CDC", cli: "jg -superlint / -cdc", stylus: "Jasper Tcl", inputs: "*.sv, clock/reset intent", outputs: "Superlint & CDC reports", role: "Formal static checks for latches, width mismatches, dead code, and unsynchronized CDC metastability." },
    { tool: "Genus", stage: "02 · Synthesis & DFT", cli: "genus -f synth.tcl", stylus: "Yes (Stylus CUI)", inputs: "*.sv, *.sdc, *.upf, *.lib, *.lef", outputs: "*_syn.v, *_syn.sdc, *_scan.def", role: "Translates RTL to mapped standard-cell gate netlist, inserts muxed-scan DFT chains, runs physical-aware opt." },
    { tool: "Conformal LEC", stage: "03 · Formal LEC", cli: "lec -XL -nogui -dofile", stylus: "Conformal Dofile/Tcl", inputs: "Golden RTL, Revised *_syn.v, *.lib", outputs: "lec_verification.rpt", role: "Mathematically proves RTL and gate netlists are logically equivalent without needing test vectors." },
    { tool: "Innovus", stage: "04–07 · P&R + GDSII", cli: "innovus -stylus -files", stylus: "Yes (Stylus CUI)", inputs: "*_syn.v, MMMC, *.lef, *.io, *.gds", outputs: "*.gds, *_postroute.v/.def/.sdf", role: "Full physical implementation: floorplan, PDN, placement, CCOpt CTS, NanoRoute, finishing, GDSII stream-out." },
    { tool: "Quantus QRC", stage: "08 · RC Extraction", cli: "quantus -cmd qrc.cmd", stylus: "QRC Cmd / Innovus", inputs: "*_postroute.def, qrcTechFile", outputs: "*_cworst.spef.gz, *_cbest.spef.gz", role: "3D field-solver parasitic R & coupled-C extraction across temperature/process corners." },
    { tool: "Tempus", stage: "08 · Signoff STA/SI", cli: "tempus -stylus -files", stylus: "Yes (Stylus CUI)", inputs: "*_postroute.v, *.spef, MMMC, *.cdb", outputs: "Setup/Hold/SI reports, eco_opt_db", role: "Golden signoff static timing analysis with OCV/AOCV/SOCV, CPPR, and SI crosstalk delta-delay/glitch." },
    { tool: "Voltus", stage: "09 · Power, IR & EM", cli: "voltus -stylus -files", stylus: "Yes (Stylus CUI)", inputs: "*.def, *.spef, *.saif, pgv.cl", outputs: "IR droop maps, EM violation rpts", role: "Static/dynamic rail voltage droop, power calculation, and electromigration checks on PDN & signal wires." },
    { tool: "Pegasus", stage: "09 · Physical PV", cli: "pegasus -drc / -lvs", stylus: "Batch CLI + PVL", inputs: "*.gds, *_lvs.cdl, drc.rul, lvs.rul", outputs: "DRC/LVS/Antenna/Density DB", role: "Foundry signoff physical verification: DRC spacing/width, LVS netlist-vs-layout, antenna, CMP density." },
    { tool: "Virtuoso Studio", stage: "09 · Custom / Debug", cli: "virtuoso", stylus: "SKILL / GUI", inputs: "*.gds, *.oas, OA PDK", outputs: "Inspected/edited GDSII", role: "Visual GDSII layout inspection, analog/SRAM macro creation, and manual DRC/LVS hotspot debugging." }
  ],

  fileMatrix: [
    { ext: "*.sv / *.v", cat: "Design Inputs", producer: "RTL Designer", consumer: "Xcelium, JasperGold, Genus, LEC", desc: "Synthesizable SystemVerilog/Verilog RTL source files." },
    { ext: "*.sdc", cat: "Design Inputs", producer: "RTL / Timing Architect", consumer: "Genus, Innovus, Tempus", desc: "Synopsys Design Constraints: create_clock, clock uncertainty, input/output delays, false/multicycle paths." },
    { ext: "*.upf / *.cpf", cat: "Design Inputs", producer: "Low-Power Architect", consumer: "Genus, Innovus, Tempus, Voltus", desc: "Power intent: power domains, isolation cells, level shifters, retention flops, and power switches." },
    { ext: "*.io", cat: "Design Inputs", producer: "Package / Floorplan Eng", consumer: "Innovus", desc: "I/O pad ring and pin location constraints around the die perimeter." },
    { ext: "*.lib (CCS/ECSM)", cat: "Foundry / PDK Collateral", producer: "Foundry / IP Vendor", consumer: "Genus, LEC, Innovus, Tempus", desc: "Liberty timing, power, and noise models characterized at PVT corners (SS_0P72V_125C, FF_0P88V_M40C, TT)." },
    { ext: "*.lef (Tech & Cell)", cat: "Foundry / PDK Collateral", producer: "Foundry / IP Vendor", consumer: "Genus, Innovus, Tempus", desc: "Abstract physical geometry: metal layers, vias, design rules (Tech LEF) + cell/macro pins & blockages (Cell LEF)." },
    { ext: "qrcTechFile / *.captbl", cat: "Foundry / PDK Collateral", producer: "Foundry", consumer: "Quantus, Innovus", desc: "Process stack dielectric/metal thickness and resistance/capacitance tables for RC extraction." },
    { ext: "*.cdb", cat: "Foundry / PDK Collateral", producer: "Foundry / IP Vendor", consumer: "Tempus, Innovus", desc: "Cadence Signal Integrity noise characterization models for crosstalk glitch & delta-delay." },
    { ext: "*.gds / *.oas", cat: "Foundry / PDK Collateral", producer: "IP Vendor -> Innovus Out", consumer: "Innovus (merge), Pegasus, Foundry", desc: "Full binary polygon layout database (GDSII/OASIS) for standard cells, SRAMs, and final tape-out chip." },
    { ext: "*.map (Layer Map)", cat: "Foundry / PDK Collateral", producer: "Foundry", consumer: "Innovus (write_stream)", desc: "Maps Innovus LEF layer names (M1, VIA1) to foundry GDSII layer/datatype numbers." },
    { ext: "*.rul (DRC / LVS)", cat: "Foundry / PDK Collateral", producer: "Foundry", consumer: "Pegasus", desc: "Signoff foundry rule decks defining minimum widths, spacings, antenna ratios, density, and LVS device extraction." },
    { ext: "*.cdl / *.spi", cat: "Foundry / PDK Collateral", producer: "IP Vendor / Netlist Out", consumer: "Pegasus LVS", desc: "SPICE/CDL transistor-level reference netlist for standard cells and SRAMs used in LVS comparison." },
    { ext: "viewDefinition.tcl", cat: "Inter-Tool Handoffs", producer: "Setup / Genus", consumer: "Genus, Innovus, Tempus, Voltus", desc: "MMMC configuration binding Library Sets + RC Corners -> Delay Corners + SDC Modes -> Analysis Views." },
    { ext: "*_syn.v / *_postroute.v", cat: "Inter-Tool Handoffs", producer: "Genus -> Innovus", consumer: "LEC, Innovus, Tempus", desc: "Gate-level Verilog netlist (with physical/PG ports for LVS)." },
    { ext: "*_scan.def", cat: "Inter-Tool Handoffs", producer: "Genus", consumer: "Innovus", desc: "Scan-chain topology DEF allowing Innovus to physically reorder scan flops to minimize wirelength." },
    { ext: "*.def", cat: "Inter-Tool Handoffs", producer: "Innovus", consumer: "Quantus, Tempus, Voltus", desc: "Design Exchange Format containing exact cell coordinates, die size, and detailed metal/via routing." },
    { ext: "*.spef.gz", cat: "Inter-Tool Handoffs", producer: "Quantus QRC", consumer: "Tempus, Voltus", desc: "Standard Parasitic Exchange Format: extracted R and coupled-C networks for every routed net." },
    { ext: "*.saif / *.vcd", cat: "Inter-Tool Handoffs", producer: "Xcelium", consumer: "Genus, Voltus", desc: "Switching activity interchange format capturing real toggle rates for dynamic power & IR drop." }
  ],

  failureModes: [
    {
      id: "err-neg-skew-setup",
      cat: "Timing & Skew",
      stage: "Stage 06 / 08 (CTS & Tempus)",
      severity: "CRITICAL",
      title: "Negative Clock Skew & Setup Violation (WNS / TNS)",
      example: "1.0 GHz (1.0 ns period) RISC-V MAC-to-ALU pipeline path: Launch FF (u_mac_reg) receives clock at 420 ps, Capture FF (u_alu_reg) receives clock early at 310 ps -> Skew = T_cap - T_launch = -110 ps. With T_comb = 860 ps, T_cq = 75 ps, T_setup = 45 ps, Required Time = 1000 - 110 - 45 = 845 ps vs Arrival = 935 ps -> WNS = -90 ps!",
      cause: "Capture clock arrives earlier than launch clock (negative skew), effectively shrinking the available clock period. Often caused by unbalanced clock tree branches, missing NDR on long trunks, or heavy clock-gating load on the capture branch.",
      reportSnippet: `Path 1: VIOLATED (-0.090 ns) Setup Check with Pin u_alu_reg/CK
  Endpoint:   u_alu_reg/D       (^) checked with leading edge of 'clk_core'
  Beginpoint: u_mac_reg/Q       (^) triggered by leading edge of 'clk_core'
  ---------------------------------------------------------------------------
  Data Path:  Launch Clk (0.420) + T_cq (0.075) + T_comb (0.860) = 1.355 ns
  Clk Path:   Period (1.000) + Capture Clk (0.310) - T_setup (0.045) = 1.265 ns
  Slack (VIOLATED): 1.265 - 1.355 = -0.090 ns  [Skew = -0.110 ns]`,
      tclFix: `# 1. Enable useful skew (pull launch earlier / push capture later)
set_db opt_useful_skew_ccopt extreme
# 2. Enforce tighter skew & 2W2S NDR in CCOpt
set_db cts_target_skew 0.030
# 3. Post-route incremental setup ECO in Innovus/Tempus
opt_design -post_route -setup`
    },
    {
      id: "err-pos-skew-hold",
      cat: "Timing & Skew",
      stage: "Stage 06 / 08 (CTS & Tempus)",
      severity: "CRITICAL",
      title: "Positive Clock Skew & Hold Violation (Shoot-Through)",
      example: "Back-to-back scan-shift path (u_regA/Q -> u_regB/D) with only 1 buffer (T_comb = 25 ps, T_cq = 55 ps). At FF_0P88V_M40C, Capture FF clock arrives 130 ps AFTER Launch FF clock (Positive Skew = +130 ps). Arrival = 80 ps < Required = 130 + 20 (T_hold) = 150 ps -> Hold WNS = -70 ps! Fails at ANY clock frequency.",
      cause: "Positive skew helps setup but directly eats into hold margin. If T_cq + T_comb < T_skew + T_hold, new data overwrites the capture flop on the same clock edge (functional chip failure that cannot be fixed by slowing down the clock).",
      reportSnippet: `Path 1: VIOLATED (-0.070 ns) Hold Check with Pin u_regB/CK (FF_0P88V_M40C)
  Beginpoint: u_regA/Q  ->  Endpoint: u_regB/D  (scan_shift_mode)
  ---------------------------------------------------------------------------
  Arrival:    Launch Clk (0.280) + T_cq (0.055) + T_comb (0.025) = 0.360 ns
  Required:   Capture Clk (0.410) + T_hold (0.020)               = 0.430 ns
  Slack (VIOLATED): 0.360 - 0.430 = -0.070 ns  [Positive Skew = +0.130 ns]`,
      tclFix: `# Ensure FF_M40C + scan views are active in -hold!
set_analysis_view -setup {view_func_ss} -hold {view_func_ff view_scan_ff}
# Run dedicated hold fixing (inserts delay buffers on fast data paths)
opt_design -post_cts -hold
opt_design -post_route -hold`
    },
    {
      id: "err-congestion",
      cat: "Congestion & Routing",
      stage: "Stage 04 / 05 (Floorplan & Placement)",
      severity: "HIGH",
      title: "Routing Congestion, Narrow Macro Channels & Pin Access Shorts",
      example: "Two 64KB SRAM macros placed 8 um apart with standard cells crammed inside the channel. M2/M3 horizontal routing demand exceeds track supply by 18% overflow, causing NanoRoute to detour nets by 400 um and leave 140 DRC shorts.",
      cause: "Insufficient macro-to-macro channel width, missing placement/routing halos, high local cell density (>85%), or pin-dense AOI22/MUX4 cells clustered together without padding.",
      reportSnippet: `report_congestion -overflow -hot_spot:
  Routing Overflow: H = 4.82% (Max 18.4% at GCell [142, 88])  V = 2.15%
  HotSpot Count: 14 regions > 10% overflow (Channel between u_sram0 & u_sram1)
  WARNING: High congestion will degrade timing and cause DRC shorts in NanoRoute.`,
      tclFix: `# 1. Widen macro channels >= 20 um and add 5 um halos in floorplan
create_place_halo -inst u_sram0 -halo_deltas {5.0 5.0 5.0 5.0}
# 2. Limit density in narrow channels with partial placement blockage
create_place_blockage -type partial -density 45 -rects {{100 20 122 180}}
# 3. Pad pin-dense cells & raise congestion effort
set_db [get_db base_cells AOI22D1*] .cell_padding {0 0 1 1}
set_db place_global_cong_effort high`
    },
    {
      id: "err-cts-ocv",
      cat: "Timing & Skew",
      stage: "Stage 06 / 08 (CTS & Tempus)",
      severity: "HIGH",
      title: "Clock Tree Anomalies: OCV/CRPR Pessimism & Duty-Cycle Shrinking",
      example: "A 1.2 ns clock tree built with asymmetric regular buffers (t_rise = 32 ps, t_fall = 58 ps) shrinks a 500 ps high pulse down to 210 ps at the leaf, violating minimum pulse width. Meanwhile, without CPPR, Tempus double-counts OCV derates on the shared trunk, creating a fake -65 ps hold violation.",
      cause: "Using non-clock-grade buffers (unequal rise/fall delay) instead of CKINV/CKBUF cells, or running STA with OCV enabled while CPPR (Common Path Pessimism Removal) is disabled.",
      reportSnippet: `report_min_pulse_width:
  Pin u_pc_reg/CK: Required = 0.240 ns, Actual = 0.210 ns -> VIOLATED (-0.030 ns)
  Reason: Cumulative rise/fall asymmetry across 11 BUFD4 stages.`,
      tclFix: `# 1. Restrict CCOpt to symmetric-rise/fall CKINV/CKBUF cells
set_db cts_inverter_cells {CKINVD4BWP CKINVD8BWP CKINVD12BWP}
set_db cts_buffer_cells   {CKBUFD4BWP CKBUFD8BWP CKBUFD12BWP}
# 2. Enable CPPR in Tempus/Innovus when OCV/SOCV is active
set_db timing_analysis_type ocv
set_db timing_analysis_cppr both`
    },
    {
      id: "err-si-crosstalk",
      cat: "Signal Integrity",
      stage: "Stage 07 / 08 (NanoRoute & Tempus)",
      severity: "HIGH",
      title: "Signal Integrity: Crosstalk Delta-Delay & Static Glitch",
      example: "A critical M4 data net runs parallel for 350 um next to two fast-switching bus aggressors at minimum spacing. Simultaneous opposite-direction switching adds +115 ps Miller coupling delta-delay (breaking setup), while a quiet victim suffers a 0.31V glitch spike (39% of 0.8V VDD).",
      cause: "Long parallel minimum-spacing routes on M3/M4 without SI-driven routing, weak victim driver resistance, or unshielded clock/critical nets.",
      reportSnippet: `Tempus SI Report (view_func_ss):
  Net: u_core/alu_res_31   Base Delay: 0.145 ns   SI Delta-Delay: +0.115 ns
  Aggressors: u_bus/wdata_12 (+0.068 ns), u_bus/wdata_13 (+0.047 ns)
  Glitch Peak: 0.312 V (> 0.25 * VDD limit = 0.200 V) -> VIOLATED`,
      tclFix: `# 1. Enable SI-driven NanoRoute & post-route SI delay calculation
set_db route_design_with_si_driven true
set_db delaycal_enable_si true
# 2. Upsize weak victim driver or apply 2W2S NDR + VSS shield
create_route_rule -name si_2w2s -width {M4 0.14} -spacing {M4 0.14}`
    },
    {
      id: "err-drv",
      cat: "Timing & Skew",
      stage: "Stage 02 / 05 (Genus & Innovus)",
      severity: "MEDIUM",
      title: "Design Rule Violations (Max Transition / Slew, Max Cap, Max Fanout)",
      example: "A global soft_reset_sync net fans out to 1,450 flip-flops without buffer-tree synthesis. Net capacitance reaches 1.8 pF (limit 0.35 pF) and transition time degrades to 680 ps (limit 150 ps), causing massive cell delay inflation and unreliable NLDM/CCS table extrapolation.",
      cause: "High-fanout nets (resets, scan_en, enables) left unbuffered, or weak D1 drivers driving long post-route RC wires.",
      reportSnippet: `report_constraint -all_violators:
  max_transition: Pin u_rf_reg_912/RN  Actual: 0.680 ns  Limit: 0.150 ns (VIOLATED)
  max_capacitance: Net soft_reset_sync  Actual: 1.820 pF  Limit: 0.350 pF (VIOLATED)`,
      tclFix: `# Ensure high-fanout nets are NOT marked dont_touch unless intentional
# Run DRV-focused optimization in Innovus:
set_db opt_fix_fanout_load true
opt_design -post_cts -drv`
    },
    {
      id: "err-ir-em",
      cat: "Power & IR/EM",
      stage: "Stage 04 / 09 (PDN & Voltus)",
      severity: "CRITICAL",
      title: "Dynamic IR Drop (Voltage Droop) & Electromigration (EM)",
      example: "During simultaneous 64-lane MAC switching, local VDD droops from 0.80V down to 0.67V (16.2% dynamic IR drop) because M6 stripes are spaced 120 um apart with no DECAP cells nearby. Meanwhile, an M2 via feeding a clock driver exceeds DC EM current limit by 1.4x.",
      cause: "Sparse PDN stripes, missing VIA stacking from M7 down to M1 followpins, lack of DECAP cells near high-switching blocks, or single-cut vias on high-current clock/power nets.",
      reportSnippet: `Voltus Dynamic Rail Analysis (VDD = 0.800 V):
  Worst Dynamic IR Drop: 130.4 mV (16.3% > 10% limit) at (x=412.5, y=288.0)
  EM Violation: Net clk_root_0, Layer V2_M2_M3, I_rms = 0.42 mA > Limit 0.30 mA`,
      tclFix: `# 1. Tighten PDN stripe pitch in Floorplan (e.g. 40 um instead of 120 um)
add_stripes -nets {VDD VSS} -layer M6 -direction vertical -width 2.0 -set_to_set_distance 40.0
# 2. Insert DECAP cells BEFORE regular FILL cells
add_fillers -base_cells {DCAP64BWP DCAP32BWP DCAP16BWP} -prefix DECAP
# 3. Enable multi-cut (double) vias for EM robustness
set_db route_design_detail_use_multi_cut_via_effort high`
    },
    {
      id: "err-antenna",
      cat: "Physical / PV",
      stage: "Stage 07 / 09 (NanoRoute & Pegasus)",
      severity: "MEDIUM",
      title: "Process Antenna Effect (Plasma Gate-Oxide Charging)",
      example: "An M5 wire of length 950 um connects to a single tiny INV_D1 gate. During M5 plasma etching, the exposed metal area-to-gate-area ratio reaches 620:1 (foundry limit 400:1), risking permanent threshold voltage shift or gate-oxide breakdown.",
      cause: "Long lower/mid-layer metal segments connected directly to small transistor gates before upper-metal jumper layers are fabricated.",
      reportSnippet: `check_process_antenna:
  Net: u_dec/branch_taken_q   Pin: u_alu/U412/A   Layer: M5
  Ratio: 620.4 > Max Allowed: 400.0  (Antenna Violation)`,
      tclFix: `# Enable automatic antenna diode insertion & top-layer jumping in NanoRoute
set_db route_design_antenna_diode_insertion true
set_db route_design_antenna_cell_name "ANTENNABWP"
set_db route_design_fix_top_layer_antenna true`
    },
    {
      id: "err-pv-drc-lvs",
      cat: "Physical / PV",
      stage: "Stage 07 / 09 (GDSII & Pegasus)",
      severity: "CRITICAL",
      title: "Physical Verification: DRC Shorts, LVS Mismatch, Latch-Up & Density",
      example: "Pegasus DRC reports 42 M1 End-of-Line spacing violations and 3 NWELL latch-up errors (distance to tap > 30 um). Pegasus LVS fails with 2 Floating Gate nets and 1 VDD/VSS short caused by a wrong GDS layer .map entry.",
      cause: "Missing well taps/endcaps, unmerged macro GDS, wrong stream-out layer map, or skipped dummy metal fill causing CMP metal density (<20% or >80%) failures.",
      reportSnippet: `Pegasus LVS Summary:
  Status: INCORRECT (Discrepancies found)
  Layout Nets: 148,210   Source CDL Nets: 148,212
  Error: Open net 'VDD_AUX' in layout; Missing M1-M2 via at (184.2, 92.4)`,
      tclFix: `# 1. Always add endcaps & well taps in Floorplan
add_endcaps -prefix ENDCAP
add_well_taps -cell TAPCELLBWP -checker_board -cell_interval 30.0
# 2. Verify GDS layer map & include PG ports in LVS netlist
write_stream out.gds -map_file tsmc28_layer.map -merge {sc9m.gds sram.gds}
write_netlist out_lvs.v -include_pg_ports -exclude_leaf_cells`
    },
    {
      id: "err-constraints-lec",
      cat: "Constraints & LEC",
      stage: "Stage 01–03 (SDC, CDC & Conformal)",
      severity: "HIGH",
      title: "Constraint & Functional Bugs: False-Path Abuse, CDC & LEC Fail",
      example: "A designer puts set_false_path -from clk_core -to clk_spi on a 32-bit bus without an async FIFO/Gray-code synchronizer -> STA reports 0 violations, but silicon fails due to bus skew & metastability. Separately, Conformal LEC reports 1,024 Non-Equivalent points because scan_en was left unconstrained.",
      cause: "Masking real CDC paths with blind set_false_path instead of synchronizers + set_max_delay -datapath_only, or forgetting test-pin constraints in Conformal LEC.",
      reportSnippet: `Conformal LEC compare:
  Compared points: 12,480   Equivalent: 11,456   Non-equivalent: 1,024
  Diagnose: Revised netlist muxes scan_in (SI) when scan_en=1; Golden RTL has no SI.`,
      tclFix: `# 1. In Conformal LEC: constrain scan_en=0 for functional equivalence
add_pin_constraints 0 scan_en -revised
# 2. In SDC for synchronized CDC buses: bound skew instead of blind false_path
set_max_delay 2.0 -datapath_only -from [get_clocks clk_core] -to [get_clocks clk_spi]`
    }
  ],

  stylusVsLegacy: [
    { area: "CPU Cores", stylus: "set_db max_cpus_per_server 16", legacy: "setMultiCpuUsage -localCpu 16", tool: "Genus / Innovus / Tempus" },
    { area: "Verbosity", stylus: "set_db information_level 9", legacy: "set_attribute information_level 9 /", tool: "Genus" },
    { area: "Read MMMC", stylus: "read_mmmc viewDefinition.tcl", legacy: "set init_mmmc_file viewDefinition.tcl", tool: "Innovus / Tempus" },
    { area: "Read LEF", stylus: "read_physical -lef $LEF_FILES", legacy: "set init_lef_file $LEF_FILES", tool: "Genus / Innovus" },
    { area: "Synthesis Flow", stylus: "syn_generic ; syn_map ; syn_opt", legacy: "synthesize -to_generic ; -to_mapped ; -incremental", tool: "Genus" },
    { area: "Write Netlist", stylus: "write_hdl > net.v (Genus) | write_netlist net.v (Innovus)", legacy: "write_hdl > net.v | saveNetlist net.v", tool: "Genus / Innovus" },
    { area: "Floorplan", stylus: "create_floorplan -site core -core_utilization 0.65", legacy: "floorPlan -site core -r 1.0 0.65 ...", tool: "Innovus" },
    { area: "Global PG", stylus: "connect_global_net VDD -type pg_pin -pin_base_name VDD -all", legacy: "globalNetConnect VDD -type pgpin -pin VDD -all", tool: "Innovus" },
    { area: "Special Route", stylus: "route_special -connect {block_pin core_pin}", legacy: "sroute -connect {blockPin corePin}", tool: "Innovus" },
    { area: "Place & Opt", stylus: "set_db place_global_cong_effort high ; place_opt_design", legacy: "setPlaceMode -congEffort high ; place_opt_design", tool: "Innovus" },
    { area: "CTS (CCOpt)", stylus: "set_db cts_target_skew 0.035 ; ccopt_design", legacy: "set_ccopt_property target_skew 0.035 ; ccopt_design", tool: "Innovus" },
    { area: "Post-CTS Opt", stylus: "opt_design -post_cts ; opt_design -post_cts -hold", legacy: "optDesign -postCTS ; optDesign -postCTS -hold", tool: "Innovus" },
    { area: "Routing", stylus: "set_db route_design_with_si_driven true ; route_design", legacy: "setNanoRouteMode -routeWithSiDriven true ; routeDesign", tool: "Innovus" },
    { area: "Post-Route Opt", stylus: "opt_design -post_route -setup -hold", legacy: "optDesign -postRoute -setup -hold", tool: "Innovus" },
    { area: "Add Fillers", stylus: "add_fillers -base_cells {FILL64BWP ...} -prefix FILL", legacy: "addFiller -cell {FILL64BWP ...} -prefix FILL", tool: "Innovus" },
    { area: "GDSII Out", stylus: "write_stream design.gds -map_file layer.map", legacy: "streamOut design.gds -mapFile layer.map", tool: "Innovus" },
    { area: "OCV / CPPR", stylus: "set_db timing_analysis_type ocv ; set_db timing_analysis_cppr both", legacy: "setAnalysisMode -analysisType onChipVariation -cppr both", tool: "Innovus / Tempus" },
    { area: "SI Analysis", stylus: "set_db si_enable_analysis true", legacy: "setSIMode -enable_delay_report true", tool: "Tempus" }
  ]
};
