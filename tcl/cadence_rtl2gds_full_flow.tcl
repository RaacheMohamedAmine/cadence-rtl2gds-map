# ==============================================================================
# cadence_rtl2gds_full_flow.tcl — Complete Master RTL-to-GDSII Flow Script
# Cadence Stylus Common UI (Genus -> Innovus -> Quantus/Tempus/Voltus/Pegasus)
# ==============================================================================
# Usage:
#   1. Stage-by-stage: run 00_setup_mmmc.tcl through 08_signoff_rc_sta_power_pv.tcl
#   2. Or source this master file with FLOW_STAGE set to:
#      "GENUS" | "INNOVUS_PR" | "TEMPUS_SIGNOFF"
# ==============================================================================

if {![info exists FLOW_STAGE]} { set FLOW_STAGE "ALL_REFERENCE" }

# ------------------------------------------------------------------------------
# STAGE 0: Shared Variables & MMMC Setup (All Stylus Tools)
# ------------------------------------------------------------------------------
set DESIGN_NAME "riscv_soc_core"
set RTL_DIR     "./rtl"
set CONSTR_DIR  "./constraints"
set PDK_DIR     "/pdk/tsmc28hpc"
set OUT_DIR     "./outputs"
set RPT_DIR     "./reports"
set DB_DIR      "./dbs"
file mkdir $OUT_DIR $RPT_DIR $DB_DIR

set_db max_cpus_per_server 16 ;# Legacy: setMultiCpuUsage -localCpu 16

set LEF_FILES [list \
  "${PDK_DIR}/stdcell/lef/tech_1p9m_6x2z.lef" \
  "${PDK_DIR}/stdcell/lef/sc9m_macros.lef" \
  "${PDK_DIR}/stdcell/lef/sram_sp_64x256.lef" \
]
set MMMC_FILE "${OUT_DIR}/viewDefinition.tcl"

# ------------------------------------------------------------------------------
# STAGE 1 & 2: RTL Lint/Sim (Xcelium/JasperGold) -> Synthesis (Genus)
# ------------------------------------------------------------------------------
if {$FLOW_STAGE eq "GENUS" || $FLOW_STAGE eq "ALL_REFERENCE"} {
  set_db syn_generic_effort high
  set_db syn_map_effort     high
  set_db syn_opt_effort     high
  set_db lp_insert_clock_gating true

  read_mmmc $MMMC_FILE
  read_physical -lef $LEF_FILES
  read_hdl -sv [glob ${RTL_DIR}/*.sv]
  elaborate $DESIGN_NAME
  init_design

  check_design -unresolved
  check_timing_intent -verbose > ${RPT_DIR}/genus_check_timing.rpt

  # DFT Muxed-Scan Insertion
  set_db dft_scan_style muxed_scan
  define_shift_enable -name scan_en -active high -create_port scan_en
  define_scan_chain   -name chain_0 -sdi scan_in_0 -sdo scan_out_0 -shift_enable scan_en

  syn_generic ;# Legacy: synthesize -to_generic
  syn_map     ;# Legacy: synthesize -to_mapped
  connect_scan_chains -auto_create_chains
  syn_opt     ;# Legacy: synthesize -incremental

  write_hdl     > ${OUT_DIR}/${DESIGN_NAME}_syn.v
  write_sdc     > ${OUT_DIR}/${DESIGN_NAME}_syn.sdc
  write_scandef > ${OUT_DIR}/${DESIGN_NAME}_scan.def
  write_db      ${DB_DIR}/${DESIGN_NAME}_syn.db
}

# ------------------------------------------------------------------------------
# STAGE 3: Formal LEC (Conformal LEC — run via: lec -XL -nogui -dofile ...)
# ------------------------------------------------------------------------------
# read_library -liberty -both $LIB_SS
# read_design -sv -golden ... ; read_design -verilog -revised ...
# add_pin_constraints 0 scan_en -revised
# set_system_mode lec ; add_compared_points -all ; compare

# ------------------------------------------------------------------------------
# STAGE 4-7: Innovus P&R (Floorplan -> Place -> CCOpt CTS -> Route -> GDSII)
# ------------------------------------------------------------------------------
if {$FLOW_STAGE eq "INNOVUS_PR" || $FLOW_STAGE eq "ALL_REFERENCE"} {
  read_mmmc $MMMC_FILE
  read_physical -lef $LEF_FILES
  read_netlist ${OUT_DIR}/${DESIGN_NAME}_syn.v -top $DESIGN_NAME
  init_design

  # Floorplan + Macro Halos + Endcaps/Well Taps + PDN
  create_floorplan -site core -core_utilization 0.65 -core_to_left 10 -core_to_bottom 10 -core_to_right 10 -core_to_top 10
  add_endcaps -prefix ENDCAP
  add_well_taps -cell TAPCELLBWP -checker_board -cell_interval 30.0
  connect_global_net VDD -type pg_pin -pin_base_name VDD -all
  connect_global_net VSS -type pg_pin -pin_base_name VSS -all
  add_rings   -nets {VDD VSS} -type core_rings -layer {top M7 bottom M7 left M6 right M6} -width 4.0 -spacing 1.5 -offset 2.0
  add_stripes -nets {VDD VSS} -layer M6 -direction vertical   -width 2.0 -spacing 1.5 -set_to_set_distance 40.0
  add_stripes -nets {VDD VSS} -layer M7 -direction horizontal -width 2.0 -spacing 1.5 -set_to_set_distance 40.0
  route_special -connect {block_pin core_pin pad_pin} -nets {VDD VSS} -allow_layer_change true

  # Placement + Scan Reorder
  if {[file exists ${OUT_DIR}/${DESIGN_NAME}_scan.def]} { read_def ${OUT_DIR}/${DESIGN_NAME}_scan.def }
  set_db place_global_cong_effort high
  set_db opt_useful_skew true
  place_opt_design
  report_congestion -overflow -hot_spot > ${RPT_DIR}/place_congestion.rpt

  # Clock Tree Synthesis (CCOpt) with 2W2S NDR
  create_route_rule -name clk_ndr_2w2s -width {M3 0.14 M4 0.14 M5 0.20 M6 0.20} -spacing {M3 0.14 M4 0.14 M5 0.20 M6 0.20}
  create_route_type -name clk_trunk -route_rule clk_ndr_2w2s -top_preferred_layer M6 -bottom_preferred_layer M4 -shield_net VSS
  set_db cts_route_type_trunk clk_trunk
  set_db cts_target_skew 0.035
  create_clock_tree_spec -out_file ${OUT_DIR}/ccopt.spec
  source ${OUT_DIR}/ccopt.spec
  ccopt_design

  set_interactive_constraint_modes [all_constraint_modes -active]
  set_propagated_clock [all_clocks]
  opt_design -post_cts
  opt_design -post_cts -hold

  # NanoRoute + SI + Antenna + Finishing + GDSII
  set_db route_design_with_timing_driven true
  set_db route_design_with_si_driven true
  set_db route_design_antenna_diode_insertion true
  set_db route_design_antenna_cell_name "ANTENNABWP"
  route_design

  set_db delaycal_enable_si true
  opt_design -post_route -setup -hold

  add_fillers -base_cells {DCAP64BWP DCAP32BWP DCAP16BWP} -prefix DECAP
  add_fillers -base_cells {FILL64BWP FILL32BWP FILL16BWP FILL8BWP FILL4BWP FILL2BWP FILL1BWP} -prefix FILL

  check_drc > ${RPT_DIR}/innovus_drc.rpt
  check_connectivity > ${RPT_DIR}/innovus_connectivity.rpt
  write_stream ${OUT_DIR}/${DESIGN_NAME}.gds -map_file ${PDK_DIR}/gds/tsmc28_layer.map -lib_name DesignLib -unit 1000 -mode ALL
  write_netlist ${OUT_DIR}/${DESIGN_NAME}_postroute.v -phys -exclude_leaf_cells
  write_db ${DB_DIR}/${DESIGN_NAME}_route.db
}

# ------------------------------------------------------------------------------
# STAGE 8 & 9: Signoff STA (Tempus), Power/IR (Voltus), PV (Pegasus)
# ------------------------------------------------------------------------------
if {$FLOW_STAGE eq "TEMPUS_SIGNOFF" || $FLOW_STAGE eq "ALL_REFERENCE"} {
  read_mmmc $MMMC_FILE
  read_physical -lef $LEF_FILES
  read_netlist ${OUT_DIR}/${DESIGN_NAME}_postroute.v -top $DESIGN_NAME
  init_design
  read_spef -rc_corner rc_cworst_125c ${OUT_DIR}/${DESIGN_NAME}_cworst_125c.spef.gz
  set_db timing_analysis_type ocv
  set_db timing_analysis_cppr both
  set_db si_enable_analysis true
  report_timing -late  -max_paths 50 > ${RPT_DIR}/tempus_setup.rpt
  report_timing -early -max_paths 50 > ${RPT_DIR}/tempus_hold.rpt
}
