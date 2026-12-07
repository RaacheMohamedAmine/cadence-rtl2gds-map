# ==============================================================================
# 05_placement_innovus.tcl — Timing & Congestion-Driven Placement
# Cadence Innovus Implementation System — Stylus Common UI
# Invoke: innovus -stylus -files tcl/05_placement_innovus.tcl
# ==============================================================================

source ./tcl/00_setup_mmmc.tcl
read_db ${DB_DIR}/${DESIGN_NAME}_fp.db

# --- 1. Load Scan DEF for Scan-Chain Reordering -------------------------------
# [WHAT CAN GO WRONG]: Skipping scan DEF prevents Innovus from reordering scan
#   flops to match physical placement, creating massive M2/M3 wire congestion!
if {[file exists ${OUT_DIR}/${DESIGN_NAME}_scan.def]} {
  read_def ${OUT_DIR}/${DESIGN_NAME}_scan.def
}

# --- 2. Placement & Congestion Controls ---------------------------------------
# Legacy equiv: setPlaceMode -congEffort high -place_global_place_io_pins false
set_db place_global_cong_effort high
set_db place_global_timing_effort high
set_db place_global_clock_gate_aware true
set_db place_global_max_density 0.78

# Enable useful skew during pre-CTS optimization if needed
set_db opt_useful_skew true

# [FIX FOR CONGESTION HOTSPOTS]:
# 1) Add cell padding around pin-dense 4-input AOI/OAI/MUX cells:
#    set_db [get_db base_cells AOI22D1*] .cell_padding {0 0 1 1}
# 2) Add partial placement blockage (max 50% density) in narrow macro channels:
#    create_place_blockage -type partial -density 50 -rects {{100 20 120 180}}

# --- 3. Run Placement & Pre-CTS Optimization ----------------------------------
# Legacy equiv: place_opt_design
place_opt_design

# --- 4. Congestion, Legality & Pre-CTS Timing Checks --------------------------
check_place > ${RPT_DIR}/innovus_check_place.rpt
report_congestion -overflow -hot_spot > ${RPT_DIR}/innovus_place_congestion.rpt

# [WHAT CAN GO WRONG]: If pre-CTS WNS is worse than -15% of clock period or
#   global routing overflow > 2%, DO NOT proceed to CTS — fix floorplan/RTL!
time_design -pre_cts -report_dir ${RPT_DIR}/pre_cts_timing

write_db ${DB_DIR}/${DESIGN_NAME}_place.db
puts "INFO: Placement & pre-CTS optimization complete."
