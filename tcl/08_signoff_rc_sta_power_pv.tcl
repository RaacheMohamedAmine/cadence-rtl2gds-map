# ==============================================================================
# 08_signoff_rc_sta_power_pv.tcl — Quantus RC, Tempus STA/SI, Voltus IR/EM & PV
# Cadence Signoff Suite (Stylus Common UI + Batch Signoff Commands)
# ==============================================================================

# --- PART A: Quantus QRC Extraction (Run in shell: quantus -cmd qrc.cmd) -----
# qrc.cmd template:
#   process_technology -technology_library_file ./tech/qrcTechFile.lib \
#                      -technology_name tsmc28hpc -temperature 125
#   extract -selection all -type rc_coupled
#   output_db -type spef -subtype star_n \
#             -file_name ./outputs/riscv_soc_core_cworst_125c.spef.gz

# --- PART B: Tempus Signoff STA with OCV/SOCV, CPPR & SI Crosstalk ------------
# Invoke: tempus -stylus -files tempus_signoff.tcl

source ./tcl/00_setup_mmmc.tcl

read_mmmc $MMMC_FILE
read_physical -lef $LEF_FILES
read_netlist ${OUT_DIR}/${DESIGN_NAME}_postroute.v -top $DESIGN_NAME
init_design

# Read multi-corner coupled SPEF parasitics from Quantus
read_spef -rc_corner rc_cworst_125c ${OUT_DIR}/${DESIGN_NAME}_cworst_125c.spef.gz
read_spef -rc_corner rc_cbest_m40c  ${OUT_DIR}/${DESIGN_NAME}_cbest_m40c.spef.gz

# Enable On-Chip Variation (OCV/AOCV), CPPR & Signal Integrity (SI)
# [WHAT CAN GO WRONG]: Disabling CPPR leaves artificial common-path pessimism on
#   clock trees, causing false negative skew/hold failures and wasted ECOs!
set_db timing_analysis_type ocv
set_db timing_analysis_cppr both
set_db si_enable_analysis true
set_db timing_report_enable_si_delta_delay true

# Signoff Setup (Late) & Hold (Early) Timing Reports
report_timing -late  -max_paths 50 -path_type full_clock > ${RPT_DIR}/tempus_setup_signoff.rpt
report_timing -early -max_paths 50 -path_type full_clock > ${RPT_DIR}/tempus_hold_signoff.rpt
report_noise  -threshold 0.25 > ${RPT_DIR}/tempus_si_glitch.rpt

# Export ECO database for Innovus eco_opt_design if violations remain:
write_eco_opt_db -dir ${OUT_DIR}/tempus_eco_db

# --- PART C: Voltus Power, Static/Dynamic IR Drop & Electromigration (EM) -----
# Invoke inside Voltus / Tempus-Voltus Stylus:
#   set_power_analysis_mode -method dynamic_vectorbased -corner max
#   read_activity_file -format SAIF -scope tb_top/dut ./outputs/rtl_activity.saif
#   report_power -outfile ./reports/voltus_power.rpt
#   set_rail_analysis_mode -method dynamic -accuracy hd -power_grid_library ${PDK_DIR}/pgv/stdcell.cl
#   set_pg_nets -net VDD -voltage 0.80 -threshold 0.72
#   set_pg_nets -net VSS -voltage 0.00 -threshold 0.08
#   analyze_rail -type domain -results_directory ./reports/voltus_rail ALL

# --- PART D: Pegasus Physical Verification (DRC / LVS / Antenna / Density) ----
# Run from shell using foundry signoff rule decks:
#   pegasus -drc -dp 16 -gds ./outputs/riscv_soc_core.gds \
#           -top_cell riscv_soc_core -run_dir ./pv/drc ./pdk/pegasus/drc.rul
#   pegasus -lvs -dp 16 -gds ./outputs/riscv_soc_core.gds \
#           -source_cdl ./outputs/riscv_soc_core_lvs.cdl \
#           -top_cell riscv_soc_core -run_dir ./pv/lvs ./pdk/pegasus/lvs.rul

puts "INFO: Signoff STA/SI & verification flow complete."
