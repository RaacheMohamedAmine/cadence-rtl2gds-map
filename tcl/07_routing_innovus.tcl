# ==============================================================================
# 07_routing_innovus.tcl — NanoRoute, Post-Route SI/Timing, Finishing & GDSII
# Cadence Innovus Implementation System — Stylus Common UI
# Invoke: innovus -stylus -files tcl/07_routing_innovus.tcl
# ==============================================================================

source ./tcl/00_setup_mmmc.tcl
read_db ${DB_DIR}/${DESIGN_NAME}_cts.db

# --- 1. NanoRoute Settings (Timing, SI & Process Antenna) ---------------------
# Legacy equiv: setNanoRouteMode -routeWithTimingDriven true -routeWithSiDriven true
set_db route_design_with_timing_driven true
set_db route_design_with_si_driven     true
set_db route_design_detail_use_multi_cut_via_effort high

# [WHAT CAN GO WRONG — PROCESS ANTENNA]:
# Long upper-metal wires connected to small transistor gates collect plasma
# charge during fabrication, rupturing gate oxide. Enable diode fixing + layer jump:
set_db route_design_antenna_diode_insertion true
set_db route_design_antenna_cell_name "ANTENNABWP"
set_db route_design_fix_top_layer_antenna true

# --- 2. Global & Detailed Routing ---------------------------------------------
# Legacy equiv: routeDesign
route_design

# --- 3. Post-Route SI-Aware Setup & Hold Optimization -------------------------
# Extract RC and run SI-aware post-route optimization
set_db extract_rc_engine post_route
set_db extract_rc_effort_level medium
set_db delaycal_enable_si true

# Legacy equiv: optDesign -postRoute -setup -hold
opt_design -post_route -setup -hold

# --- 4. Chip Finishing: Decaps, Filler Cells & Metal Fill ---------------------
# [WHAT CAN GO WRONG]: Insert DECAP cells BEFORE regular fillers so high-current
#   switching regions get local charge reservoirs to suppress dynamic IR droop!
add_fillers -base_cells {DCAP64BWP DCAP32BWP DCAP16BWP} -prefix DECAP
add_fillers -base_cells {FILL64BWP FILL32BWP FILL16BWP FILL8BWP FILL4BWP FILL2BWP FILL1BWP} -prefix FILL

# Dummy metal fill for CMP planarity / metal density rules
# add_metal_fill -layer {M1 M2 M3 M4 M5 M6 M7} -timing_aware sta

# --- 5. Signoff Pre-Checks inside Innovus -------------------------------------
check_drc             > ${RPT_DIR}/innovus_drc.rpt
check_connectivity    > ${RPT_DIR}/innovus_connectivity.rpt
check_process_antenna > ${RPT_DIR}/innovus_antenna.rpt
time_design -post_route       -report_dir ${RPT_DIR}/post_route_setup
time_design -post_route -hold -report_dir ${RPT_DIR}/post_route_hold

# --- 6. GDSII Stream-Out & Signoff Handoffs -----------------------------------
# [WHAT CAN GO WRONG]: Missing or mismatched streamout layer .map file shifts
#   metal layers in GDSII, causing catastrophic Pegasus DRC/LVS failures!
write_stream ${OUT_DIR}/${DESIGN_NAME}.gds \
  -map_file ${PDK_DIR}/gds/tsmc28_layer.map \
  -lib_name DesignLib -unit 1000 -mode ALL \
  -merge [list ${PDK_DIR}/stdcell/gds/sc9m.gds ${PDK_DIR}/sram/gds/sram_sp.gds]

# Legacy equiv: saveNetlist / defOut / write_sdf
write_netlist ${OUT_DIR}/${DESIGN_NAME}_postroute.v -phys -exclude_leaf_cells
write_netlist ${OUT_DIR}/${DESIGN_NAME}_lvs.v -include_pg_ports -exclude_leaf_cells
def_out -floorplan -netlist -routing ${OUT_DIR}/${DESIGN_NAME}_postroute.def
write_sdf -ideal_clock_network false ${OUT_DIR}/${DESIGN_NAME}_postroute.sdf
write_db ${DB_DIR}/${DESIGN_NAME}_route.db

puts "INFO: Routing, finishing & GDSII stream-out complete."
