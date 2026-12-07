# ==============================================================================
# 04_floorplan_power_innovus.tcl — Floorplan, Macro Halos, Well Taps & PDN
# Cadence Innovus Implementation System — Stylus Common UI
# Invoke: innovus -stylus -files tcl/04_floorplan_power_innovus.tcl
# ==============================================================================

source ./tcl/00_setup_mmmc.tcl

# --- 1. Read MMMC, LEF & Synthesized Netlist ----------------------------------
# Legacy equiv: set init_mmmc_file ... ; set init_lef_file ... ; init_design
read_mmmc $MMMC_FILE
read_physical -lef $LEF_FILES
read_netlist ${OUT_DIR}/${DESIGN_NAME}_syn.v -top $DESIGN_NAME
init_design

# --- 2. Core Die Area & IO Pin Assignment -------------------------------------
# Target 65% initial utilization (leave room for CTS buffers, hold fixes, ECOs)
# Legacy equiv: floorPlan -site core -r 1.0 0.65 10 10 10 10
create_floorplan -site core -core_utilization 0.65 -core_to_left 10 -core_to_bottom 10 -core_to_right 10 -core_to_top 10

# Assign IO pins (or load .io file: read_io_file constraints/pins.io)
edit_pin -pin clk_core -layer M4 -side TOP    -fixed_pin
edit_pin -pin rst_n    -layer M4 -side LEFT   -fixed_pin
edit_pin -pin {*}      -layer M3 -spread_type side -edge 1

# --- 3. Macro Placement & Keep-Out Halos --------------------------------------
# [WHAT CAN GO WRONG]: Placing SRAM macros too close together (< 15 um channel)
#   or without placement/routing halos causes severe routing congestion (>15%
#   overflow), pin access DRC shorts, and unroutable clock nets.
# Example macro placement:
# place_inst u_sram_icache 20.0 20.0 R0 -fixed
# place_inst u_sram_dcache 20.0 180.0 R0 -fixed

# Add 5 um placement & routing halos around all SRAM macros
foreach macro [get_db insts -if {.base_cell.base_class == block}] {
  create_place_halo   -inst $macro -halo_deltas {5.0 5.0 5.0 5.0}
  create_route_halo -inst $macro -space 2.0 -bottom_layer M1 -top_layer M5
}

# --- 4. Physical Boundary Cells (Endcaps & Well Taps) -------------------------
# [WHAT CAN GO WRONG]: Missing well taps causes CMOS Latch-Up failures in
#   Pegasus DRC/ERC; missing endcaps violates row-end poly/well rules.
add_endcaps -prefix ENDCAP
add_well_taps -cell TAPCELLBWP -checker_board -cell_interval 30.0

# --- 5. Power Delivery Network (PDN): Rings, Stripes & Followpins -------------
# Connect global power/ground pins
# Legacy equiv: globalNetConnect VDD -type pgpin -pin VDD -all
connect_global_net VDD -type pg_pin -pin_base_name VDD -all
connect_global_net VSS -type pg_pin -pin_base_name VSS -all
connect_global_net VDD -type tie_hi -all
connect_global_net VSS -type tie_lo -all

# Core Power Rings (M6/M7)
add_rings -nets {VDD VSS} -type core_rings -layer {top M7 bottom M7 left M6 right M6} \
          -width 4.0 -spacing 1.5 -offset 2.0

# Vertical & Horizontal Power Stripes
# [WHAT CAN GO WRONG]: Too sparse power stripes cause >10% dynamic IR droop
#   in high-switching MAC/ALU regions, slowing cells and causing silicon fails!
add_stripes -nets {VDD VSS} -layer M6 -direction vertical   -width 2.0 -spacing 1.5 -set_to_set_distance 40.0
add_stripes -nets {VDD VSS} -layer M7 -direction horizontal -width 2.0 -spacing 1.5 -set_to_set_distance 40.0

# Route M1 Standard-Cell Followpins & Macro PG Pins
# Legacy equiv: sroute -connect {blockPin corePin}
route_special -connect {block_pin core_pin pad_pin} -nets {VDD VSS} -allow_layer_change true

# --- 6. Floorplan Verification & Save -----------------------------------------
check_floorplan > ${RPT_DIR}/innovus_check_floorplan.rpt
write_db ${DB_DIR}/${DESIGN_NAME}_fp.db

puts "INFO: Floorplan & PDN complete."
