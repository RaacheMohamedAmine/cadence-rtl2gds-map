# ==============================================================================
# 03_lec_conformal.tcl — Formal Logic Equivalence Checking (RTL vs Gate)
# Cadence Conformal LEC (Dofile / Tcl Mode)
# Invoke: lec -XL -nogui -dofile tcl/03_lec_conformal.tcl
# ==============================================================================

set DESIGN_NAME "riscv_soc_core"
set LIB_SS      "/pdk/tsmc28hpc/stdcell/lib/sc9m_ss_0p72v_125c.lib"

# --- 1. Read Liberty & Golden RTL ---------------------------------------------
read_library -liberty -both $LIB_SS

read_design -sv -golden -lastmod -noelab [glob ./rtl/*.sv]
elaborate_design -golden -root $DESIGN_NAME

# --- 2. Read Revised Gate-Level Netlist ---------------------------------------
read_design -verilog -revised -lastmod ./outputs/${DESIGN_NAME}_syn.v
elaborate_design -revised -root $DESIGN_NAME

# --- 3. Pin Constraints for Test/Scan Modes -----------------------------------
# [WHAT CAN GO WRONG]: Leaving scan_en unconstrained causes EVERY scan flop
#   in the revised netlist to fail comparison against RTL (D vs SI mux)!
add_pin_constraints 0 scan_en -revised
add_ignored_outputs scan_out_0 -revised

# --- 4. Mapping & Formal Comparison -------------------------------------------
set_system_mode lec

# Map key points (FFs, latches, primary outputs)
map_key_points
report_unmapped_points > ./reports/lec_unmapped.rpt

add_compared_points -all
compare

# --- 5. Verification & Non-Equivalence Debug ----------------------------------
report_verification > ./reports/lec_verification.rpt
report_compare_data -class nonequivalent > ./reports/lec_noneq.rpt

# [FIX / DEBUG]: If non-equivalent points appear:
#   1) Check if Genus optimized away constant/unreachable registers (add_renaming_rule)
#   2) Verify clock-gating or phase inversion mapping
#   3) Run: diagnose -noneq ; analyze_nonequivalent -all
exit -force
