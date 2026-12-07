# Cadence RTL-to-GDSII Flow Map, Stylus Tcl Suite & Failure Atlas

Live public interactive reference: **https://raacheamine.dev/cadence-rtl2gds-map/**

## What's Inside
- **Interactive 9-Stage RTL-to-GDSII Flow Map**: Click any stage (Xcelium/JasperGold → Genus → Conformal LEC → Innovus Floorplan/Place/CCOpt/NanoRoute → Quantus/Tempus/Voltus/Pegasus) to inspect inputs, outputs, commands, failure hotspots, and ECO loops.
- **Interactive Setup/Hold & Clock Skew Lab**: Experiment with negative skew (setup failure), positive skew (hold shoot-through), and useful skew.
- **10 Circuit Failure Modes**: Real tool report snippets and Stylus Tcl fixes for negative skew, hold violations, routing congestion, OCV/CRPR, SI crosstalk, DRV slew/cap, dynamic IR drop & EM, process antenna, DRC/LVS/latch-up, and CDC/LEC mismatches.
- **Complete Cadence Stylus Common UI Tcl Suite** (`tcl/`):
  - `00_setup_mmmc.tcl` — PDK variables & `viewDefinition.tcl` generator
  - `01_rtl_lint_sim.tcl` — Xcelium simulation + JasperGold Superlint & CDC
  - `02_synthesis_genus.tcl` — Genus synthesis & muxed-scan DFT
  - `03_lec_conformal.tcl` — Conformal LEC RTL-vs-gate equivalence
  - `04_floorplan_power_innovus.tcl` — Floorplan, macro halos, well taps & PDN
  - `05_placement_innovus.tcl` — Scan-reorder, congestion & pre-CTS opt
  - `06_cts_innovus.tcl` — CCOpt clock tree synthesis (2W2S NDR) & post-CTS hold/setup
  - `07_routing_innovus.tcl` — NanoRoute, SI/antenna opt, decap/fill & GDSII stream-out
  - `08_signoff_rc_sta_power_pv.tcl` — Quantus, Tempus OCV/CPPR/SI, Voltus IR/EM & Pegasus DRC/LVS
  - `cadence_rtl2gds_full_flow.tcl` — Master unified script

## Regenerating the JS Tcl Bundle
If you edit any `.tcl` file under `tcl/`, run:
```bash
python3 scripts/build_tcl_bundle.py
```
