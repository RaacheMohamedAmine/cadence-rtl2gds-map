# ==============================================================================
# 01_rtl_lint_sim.tcl — RTL Verification, Superlint, CDC & Activity Capture
# Cadence Tools: Xcelium (xrun) + JasperGold (jg)
# ==============================================================================

# --- PART A: Xcelium RTL Simulation & SAIF/VCD Activity Dump (Shell/Tcl) ------
# Run from shell before synthesis to verify functionality & capture switching:
#
#   xrun -64bit -sv -access +rwc -f rtl/flist.f tb/tb_top.sv \
#        -tcl -input scripts/xrun_dump.tcl
#
# Inside xrun_dump.tcl:
#   database -open waves -shm -default
#   probe -create tb_top.dut -depth all -all -shm
#   dumpsaif -scope tb_top.dut -output outputs/rtl_activity.saif -overwrite
#   run 100 us
#   dumpsaif -end
#   exit

# --- PART B: JasperGold Superlint & Clock Domain Crossing (CDC) Tcl -----------
# Invoke: jg -superlint 01_rtl_lint_sim.tcl  (or jg -cdc ...)

clear -all

# 1. Analyze & Elaborate SystemVerilog RTL
analyze -sv12 -f ./rtl/flist.f
elaborate -top riscv_soc_core

# 2. Define Clocks and Resets
# [WHAT CAN GO WRONG]: Missing async clock declarations causes JasperGold to
#   either miss metastability crossings or flood reports with false CDC errors.
clock clk_core
clock clk_spi
reset -expression {!rst_n}

# 3. Superlint Checks (Latches, Width Mismatch, Multi-driven Nets, Dead Code)
# [WHAT CAN GO WRONG]: Incomplete if/case without default infers unintentional
#   latches that break scan-chain shifting and fail DFT/LEC downstream.
check_superlint -init
check_superlint -extract
report -summary -file ./reports/jg_superlint_summary.rpt

# 4. Clock Domain Crossing (CDC) Verification
# [WHAT CAN GO WRONG]: Unsynchronized 1-bit control or multi-bit bus crossing
#   between clk_core (1 GHz) and clk_spi (50 MHz) causes metastability in silicon
#   even if STA passes (when falsely masked by set_false_path).
check_cdc -init
check_cdc -protocol
check_cdc -metastability
report -cdc -summary -file ./reports/jg_cdc_summary.rpt

# [FIX]: Always insert 2-FF synchronizers (or async Gray-code FIFOs for buses)
#   and apply set_max_delay -datapath_only in SDC rather than blind false_path.
