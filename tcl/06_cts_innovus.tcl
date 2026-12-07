# ==============================================================================
# 06_cts_innovus.tcl — Clock Tree Synthesis (CCOpt) & Post-CTS Setup/Hold Opt
# Cadence Innovus Implementation System — Stylus Common UI
# Invoke: innovus -stylus -files tcl/06_cts_innovus.tcl
# ==============================================================================

source ./tcl/00_setup_mmmc.tcl
read_db ${DB_DIR}/${DESIGN_NAME}_place.db

# --- 1. Clock Non-Default Routing Rule (NDR: 2W2S + Shielding) ----------------
# [WHAT CAN GO WRONG]: Routing clocks with default 1W1S rules causes severe
#   crosstalk delta-delay, high RC skew, and Electromigration (EM) failures.
create_route_rule -name clk_ndr_2w2s \
  -width   {M3 0.14 M4 0.14 M5 0.20 M6 0.20} \
  -spacing {M3 0.14 M4 0.14 M5 0.20 M6 0.20}

create_route_type -name clk_trunk_type -route_rule clk_ndr_2w2s \
  -top_preferred_layer M6 -bottom_preferred_layer M4 -shield_net VSS
create_route_type -name clk_leaf_type  -route_rule clk_ndr_2w2s \
  -top_preferred_layer M5 -bottom_preferred_layer M3

set_db cts_route_type_trunk clk_trunk_type
set_db cts_route_type_leaf  clk_leaf_type

# --- 2. Symmetric Clock Buffers / Inverters & Targets -------------------------
# Use balanced-rise/fall clock inverters (CKINV/CKBUF) to prevent duty-cycle
# distortion and pulse-width shrinking down long clock trees.
set_db cts_inverter_cells {CKINVD4BWP CKINVD8BWP CKINVD12BWP}
set_db cts_buffer_cells   {CKBUFD4BWP CKBUFD8BWP CKBUFD12BWP}
set_db cts_clock_gating_cells {CKLNQD4BWP CKLNQD8BWP}

set_db cts_target_max_transition_time 0.100
set_db cts_target_skew 0.035

# [WHAT CAN GO WRONG — NEGATIVE SKEW vs POSITIVE SKEW]:
# - Negative Skew (T_capture < T_launch): Hurts SETUP! Effectively steals
#   time from the clock period (T_clk - |skew|).
# - Positive Skew (T_capture > T_launch): Helps setup, but directly hurts HOLD!
#   If T_skew > T_logic_min + T_cq, data shoots through in 1 cycle at ANY freq.
#
# Useful Skew knob (set true to intentionally borrow slack from fast stages,
# or false for strict zero-skew balancing):
set_db opt_useful_skew_ccopt extreme

# --- 3. Build Clock Tree Spec & Run CCOpt -------------------------------------
create_clock_tree_spec -out_file ${OUT_DIR}/ccopt.spec
source ${OUT_DIR}/ccopt.spec

# Legacy equiv: ccopt_design
ccopt_design

# --- 4. Post-CTS Setup & Hold Optimization (Propagated Clocks!) ---------------
# Set propagated clocks so STA uses real physical clock insertion delays
set_interactive_constraint_modes [all_constraint_modes -active]
set_propagated_clock [all_clocks]

# Legacy equiv: optDesign -postCTS ; optDesign -postCTS -hold
opt_design -post_cts
opt_design -post_cts -hold

# --- 5. Clock Tree & Skew Reports ---------------------------------------------
report_clock_trees  > ${RPT_DIR}/cts_clock_trees.rpt
report_skew_groups  > ${RPT_DIR}/cts_skew_groups.rpt
time_design -post_cts       -report_dir ${RPT_DIR}/post_cts_setup
time_design -post_cts -hold -report_dir ${RPT_DIR}/post_cts_hold

write_db ${DB_DIR}/${DESIGN_NAME}_cts.db
puts "INFO: CTS (CCOpt) & post-CTS hold/setup optimization complete."
