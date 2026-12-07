# ==============================================================================
# 00_setup_mmmc.tcl — Shared Project Variables & MMMC View Definition
# Cadence Stylus Common UI (Genus / Innovus / Tempus / Voltus)
# ==============================================================================

# --- 1. Design & PDK Paths ----------------------------------------------------
set DESIGN_NAME   "riscv_soc_core"
set RTL_DIR       "./rtl"
set CONSTR_DIR    "./constraints"
set PDK_DIR       "/pdk/tsmc28hpc"
set LIB_DIR       "${PDK_DIR}/stdcell/lib"
set LEF_DIR       "${PDK_DIR}/stdcell/lef"
set QRC_DIR       "${PDK_DIR}/qrc"
set OUT_DIR       "./outputs"
set RPT_DIR       "./reports"
set DB_DIR        "./dbs"

file mkdir $OUT_DIR $RPT_DIR $DB_DIR

# Power intent (IEEE 1801 UPF or Cadence CPF)
set UPF_FILE      "${CONSTR_DIR}/${DESIGN_NAME}.upf"

# Multi-CPU threading (Stylus CUI)
# Legacy equiv: setMultiCpuUsage -localCpu 16
set_db max_cpus_per_server 16

# --- 2. Library Lists (PVT Corners) -------------------------------------------
# Worst-case Setup corner: Slow-Slow, Low Voltage, High Temp (SS_0P72V_125C)
set LIB_SS_125C [list \
  "${LIB_DIR}/sc9m_ss_0p72v_125c.lib" \
  "${LIB_DIR}/sram_sp_ss_0p72v_125c.lib" \
  "${LIB_DIR}/io_pad_ss_0p72v_125c.lib" \
]

# Best-case Hold corner: Fast-Fast, High Voltage, Cold Temp (FF_0P88V_M40C)
set LIB_FF_M40C [list \
  "${LIB_DIR}/sc9m_ff_0p88v_m40c.lib" \
  "${LIB_DIR}/sram_sp_ff_0p88v_m40c.lib" \
  "${LIB_DIR}/io_pad_ff_0p88v_m40c.lib" \
]

# Typical corner for Power/IR (TT_0P80V_25C)
set LIB_TT_25C [list \
  "${LIB_DIR}/sc9m_tt_0p80v_25c.lib" \
  "${LIB_DIR}/sram_sp_tt_0p80v_25c.lib" \
  "${LIB_DIR}/io_pad_tt_0p80v_25c.lib" \
]

# Physical LEF files: Tech LEF MUST come BEFORE cell macro LEFs!
# [WHAT CAN GO WRONG]: Loading cell LEF before tech LEF causes missing layer/via
#   definitions and "Unknown layer M1" fatal errors during read_physical.
set LEF_FILES [list \
  "${LEF_DIR}/tech_1p9m_6x2z.lef" \
  "${LEF_DIR}/sc9m_macros.lef" \
  "${LEF_DIR}/sram_sp_64x256.lef" \
  "${LEF_DIR}/io_pad.lef" \
]

# --- 3. Write viewDefinition.tcl (MMMC Binding) -------------------------------
# MMMC binds: (Library Set + RC Corner) -> Delay Corner
#             (Delay Corner + Constraint Mode) -> Analysis View
set MMMC_FILE "${OUT_DIR}/viewDefinition.tcl"

set fh [open $MMMC_FILE w]
puts $fh "# Auto-generated MMMC View Definition for ${DESIGN_NAME}"
puts $fh ""
puts $fh "# 1. Library Sets"
puts $fh "create_library_set -name lib_ss_125c -timing \[list ${LIB_SS_125C}\]"
puts $fh "create_library_set -name lib_ff_m40c -timing \[list ${LIB_FF_M40C}\]"
puts $fh "create_library_set -name lib_tt_25c  -timing \[list ${LIB_TT_25C}\]"
puts $fh ""
puts $fh "# 2. RC Corners (QRC TechFiles + Temperature)"
puts $fh "create_rc_corner -name rc_cworst_125c -T 125 -qx_tech_file \"${QRC_DIR}/cworst_T/qrcTechFile\""
puts $fh "create_rc_corner -name rc_cbest_m40c  -T -40 -qx_tech_file \"${QRC_DIR}/cbest_T/qrcTechFile\""
puts $fh "create_rc_corner -name rc_typ_25c     -T 25  -qx_tech_file \"${QRC_DIR}/typical/qrcTechFile\""
puts $fh ""
puts $fh "# 3. Delay Corners (Library Set + RC Corner)"
puts $fh "create_delay_corner -name dc_setup_ss -library_set lib_ss_125c -rc_corner rc_cworst_125c"
puts $fh "create_delay_corner -name dc_hold_ff  -library_set lib_ff_m40c -rc_corner rc_cbest_m40c"
puts $fh "create_delay_corner -name dc_typ      -library_set lib_tt_25c  -rc_corner rc_typ_25c"
puts $fh ""
puts $fh "# 4. Constraint Modes (SDC files)"
puts $fh "create_constraint_mode -name cm_func -sdc_files \[list \"${CONSTR_DIR}/${DESIGN_NAME}_func.sdc\"\]"
puts $fh "create_constraint_mode -name cm_scan -sdc_files \[list \"${CONSTR_DIR}/${DESIGN_NAME}_scan.sdc\"\]"
puts $fh ""
puts $fh "# 5. Analysis Views (Delay Corner + Constraint Mode)"
puts $fh "create_analysis_view -name view_func_ss -constraint_mode cm_func -delay_corner dc_setup_ss"
puts $fh "create_analysis_view -name view_func_ff -constraint_mode cm_func -delay_corner dc_hold_ff"
puts $fh "create_analysis_view -name view_scan_ff -constraint_mode cm_scan -delay_corner dc_hold_ff"
puts $fh "create_analysis_view -name view_func_tt -constraint_mode cm_func -delay_corner dc_typ"
puts $fh ""
puts $fh "# 6. Active Views (Setup vs Hold)"
puts $fh "# [WHAT CAN GO WRONG]: Forgetting -hold view_func_ff hides shoot-through"
puts $fh "#   hold violations in fast silicon until post-silicon bring-up!"
puts $fh "set_analysis_view -setup \[list view_func_ss\] -hold \[list view_func_ff view_scan_ff\]"
close $fh

puts "INFO: Generated MMMC file at $MMMC_FILE"
