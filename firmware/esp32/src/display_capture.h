#pragma once
#include <stdint.h>
// GPIO6=CLK, GPIO5=DAT (swapped on bench 2026-12-13). Input only; internal pulls disabled.
bool startDisplayCapture();
const char* displayCaptureStartError();
void onBusSample(uint8_t bits, uint32_t time_us);  // bit0 CLK, bit1 DAT
enum class DisplayGapReason : uint8_t {
  None = 0, Startup, ClockMismatch, AuditUncertain, SamplingDelay, BurstLimit, TaskYield
};
void onDisplayGap(DisplayGapReason reason);
void onKeyGap();