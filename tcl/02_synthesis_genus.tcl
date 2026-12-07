# ==============================================================================
# 02_synthesis_genus.tcl — RTL Synthesis & DFT Scan Insertion
# Cadence Genus Synthesis Solution — Stylus Common UI
# Invoke: genus -f tcl/02_synthesis_genus.tcl
# ==============================================================================

source ./tcl/00_setup_mmmc.tcl

# --- 1. Global Stylus Synthesis Attributes ------------------------------------
# Legacy equiv: set_attribute information_level 9 /
set_db information_level 9
# Legacy equiv: set_attribute hdl_track_filename_row_col true /
set_db hdl_track_filename_row_col true

# Prevent unintended latch inference & preserve clock-gating opportunities
set_db lp_insert_clock_gating true
set_db syn_generic_effort high
set_db syn_map_effort high
set_db syn_opt_effort high

# --- 2. Read MMMC, Physical LEFs & RTL ----------------------------------------
# Physical-aware synthesis needs LEF to estimate wire capacitance accurately
read_mmmc $MMMC_FILE
read_physical -lef $LEF_FILES

# Read SystemVerilog RTL
# Legacy equiv: read_hdl -sv ...
read_hdl -sv [glob ${RTL_DIR}/*.sv]
elaborate $DESIGN_NAME

# Initialize design & power intent (UPF) if present
if {[file exists $UPF_FILE]} {
  read_power_intent -1801 $UPF_FILE
}
init_design

# --- 3. Design & Timing Sanity Checks -----------------------------------------
# [WHAT CAN GO WRONG]: Unconstrained I/O ports or missing clock definitions
#   cause Genus to leave paths unoptimized, resulting in massive WNS in Innovus.
check_design -unresolved
check_timing_intent -verbose > ${RPT_DIR}/genus_check_timing.rpt

# --- 4. DFT Muxed-Scan Configuration ------------------------------------------
# [WHAT CAN GO WRONG]: Synthesizing without DFT scan-chain planning forces
#   manual ECO flop replacement later or breaks ATPG coverage.
set_db dft_scan_style muxed_scan
set_db dft_prefix DFT_
define_shift_enable -name scan_en -active high -create_port scan_en
define_scan_chain -name chain_0 -sdi scan_in_0 -sdo scan_out_0 -shift_enable scan_en
check_dft_rules > ${RPT_DIR}/genus_dft_rules.rpt

# --- 5. Three-Stage Synthesis: Generic -> Map -> Opt --------------------------
# Legacy equiv: synthesize -to_generic ; synthesize -to_mapped ; synthesize -incremental
syn_generic
syn_map

# Connect scan chains after mapping to scan-capable flip-flops
connect_scan_chains -auto_create_chains
syn_opt

# --- 6. Reports & Gate-Level Handoff ------------------------------------------
report_timing -max_paths 20 > ${RPT_DIR}/genus_timing.rpt
report_area                 > ${RPT_DIR}/genus_area.rpt
report_power                > ${RPT_DIR}/genus_power.rpt
report_gates                > ${RPT_DIR}/genus_gates.rpt
report_scan_chains          > ${RPT_DIR}/genus_scan_chains.rpt

# Write outputs for Conformal LEC and Innovus P&R
# Legacy equiv: write_hdl > ... ; write_sdc > ...
write_hdl  > ${OUT_DIR}/${DESIGN_NAME}_syn.v
write_sdc  > ${OUT_DIR}/${DESIGN_NAME}_syn.sdc
write_scandef > ${OUT_DIR}/${DESIGN_NAME}_scan.def
write_do_lec -revised_design ${OUT_DIR}/${DESIGN_NAME}_syn.v \
             -logfile ${RPT_DIR}/lec_rtl2syn.log \
             > ${OUT_DIR}/rtl2syn.do

# Full Innovus handoff directory (netlist, MMMC, DEF, scripts)
write_design -innovus -basename ${OUT_DIR}/genus2innovus/${DESIGN_NAME}
write_db ${DB_DIR}/${DESIGN_NAME}_syn.db

puts "INFO: Genus synthesis complete."
