#include "display_capture.h"

#include <Arduino.h>
#include <driver/gpio.h>
#include <driver/pcnt.h>
#include <esp_rom_gpio.h>
#include <esp_timer.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <soc/gpio_reg.h>
#include <soc/gpio_pins.h>
#include <soc/gpio_sig_map.h>
#include <soc/pcnt_struct.h>
#include <soc/soc.h>
#include <xtensa/hal.h>

namespace {

constexpr uint64_t kInputPins = (1ULL << 5) | (1ULL << 6)  /* S3-Zero版: 表示CLK/DIOのみ */;
constexpr int16_t kPcntHighLimit = 30000;
constexpr uint32_t kAuditEveryUs = 1000;
constexpr uint32_t kYieldEveryUs = 250000;
constexpr uint32_t kKeyGapUs = 2;
constexpr uint32_t kLongDisplayGapUs = 10;
constexpr uint32_t kLongUnobservedUs = 100000;
constexpr uint32_t kTaskStackBytes = 6144;
constexpr UBaseType_t kTaskPriority = tskIDLE_PRIORITY + 2;

TaskHandle_t capture_task = nullptr;
pcnt_isr_handle_t pcnt_isr_handle = nullptr;
const char* start_error = "not_started";
volatile uint32_t pcnt_wraps = 0;
volatile bool pcnt_unexpected_event = false;
uint32_t cpu_mhz = 0;

inline uint8_t readBusBits() {
  // A single volatile read captures CLK, DIO, and the three key lines together.
  const uint32_t raw = REG_READ(GPIO_IN_REG);
  return static_cast<uint8_t>(((raw >> 6) & 0x01) | (((raw >> 5) & 0x01) << 1));  // 2026-12-13: wires swapped on bench -> GPIO6=CLK(bit0), GPIO5=DIO(bit1)
}

inline uint32_t commonTimeUs() {
  return static_cast<uint32_t>(esp_timer_get_time());
}

void IRAM_ATTR onPcntHighLimit(void*) {
  if (PCNT.int_st.cnt_thr_event_u0_int_st) {
    const bool high = PCNT.status_unit[0].cnt_thr_h_lim_lat_un;
    if (high) ++pcnt_wraps;
    else pcnt_unexpected_event = true;
    // Publish the extended count before clearing the pending bit. Readers
    // reject any snapshot while the interrupt is still pending.
    PCNT.int_clr.cnt_thr_event_u0_int_clr = 1;
  }
}

bool readHardwareRises(uint32_t& result) {
  // The PCNT hardware clears at the high limit; its ISR extends the counter.
  // Reject a read that straddles the reset/ISR boundary and retry later.
  for (uint8_t tries = 0; tries < 4; ++tries) {
    const uint32_t before = pcnt_wraps;
    const uint32_t pending_before = PCNT.int_st.val & 1u;
    const uint32_t count = PCNT.cnt_unit[0].pulse_cnt_un;
    const uint32_t pending_after = PCNT.int_st.val & 1u;
    const uint32_t after = pcnt_wraps;
    if (before == after && !pending_before && !pending_after &&
        count < kPcntHighLimit) {
      result = after * static_cast<uint32_t>(kPcntHighLimit) + count;
      return true;
    }
  }
  return false;
}

// 2026-12-13: a display write lasts about 1 ms. Once the bus starts moving,
// record it with interrupts masked (raw cycles only), then decode afterwards.
constexpr int kBurstMax = 4096;
constexpr uint32_t kBurstIdleUs = 200;
constexpr uint32_t kBurstMaxUs = 4000;
uint32_t burst_cycles[kBurstMax];
uint8_t burst_bits[kBurstMax];

void acceptSampleAt(uint8_t bits, uint8_t& previous, uint32_t& observed_rises, uint32_t t_us) {
  if (bits == previous) return;
  if (!(previous & 1u) && (bits & 1u)) ++observed_rises;
  previous = bits;
  onBusSample(bits, t_us);
}

void acceptSample(uint8_t bits, uint8_t& previous, uint32_t& observed_rises) {
  if (bits == previous) return;
  if (!(previous & 1u) && (bits & 1u)) ++observed_rises;
  previous = bits;
  onBusSample(bits, commonTimeUs());
}

void auditClock(uint8_t& previous, uint32_t& observed_rises,
                uint32_t& base_hardware, uint32_t& base_observed,
                uint32_t& last_valid_audit_us) {
  uint32_t before = 0;
  uint32_t after = 0;
  if (!readHardwareRises(before)) return;
  const uint8_t bits = readBusBits();
  const bool valid_after = readHardwareRises(after);
  // The polling path owns all transitions. Do not consume the first edge
  // here (without immediately starting the buffered capture).
  if (!valid_after || before != after || bits != previous) return;

  const uint32_t now_us = commonTimeUs();
  const bool uncertain = pcnt_unexpected_event ||
      static_cast<uint32_t>(now_us - last_valid_audit_us) > kLongUnobservedUs;
  const uint32_t hardware_delta = after - base_hardware;
  const uint32_t observed_delta = observed_rises - base_observed;
  if (uncertain || hardware_delta != observed_delta) {
    // A PCNT mismatch proves at least one CLK rise was not observed. Long
    // unobserved intervals also cover a possible coalesced PCNT overflow.
    onDisplayGap(uncertain ? DisplayGapReason::AuditUncertain : DisplayGapReason::ClockMismatch);
    onBusSample(bits, now_us);
  }
  pcnt_unexpected_event = false;
  base_hardware = after;
  base_observed = observed_rises;
  last_valid_audit_us = now_us;
}

void captureLoop(void*) {
  uint32_t base_hardware = 0;
  uint8_t previous = readBusBits();
  bool aligned = false;
  for (uint8_t tries = 0; tries < 16; ++tries) {
    uint32_t before = 0;
    uint32_t after = 0;
    if (!readHardwareRises(before)) continue;
    const uint8_t bits = readBusBits();
    if (readHardwareRises(after) && before == after) {
      previous = bits;
      base_hardware = after;
      aligned = true;
      break;
    }
  }
  if (!aligned) {
    // Do not assert continuity if capture started on an unalignable counter.
    onDisplayGap(DisplayGapReason::Startup);
    readHardwareRises(base_hardware);
    previous = readBusBits();
  }
  uint32_t observed_rises = 0;
  uint32_t base_observed = 0;
  uint32_t previous_cycle = xthal_get_ccount();
  uint32_t last_audit_cycle = previous_cycle;
  uint32_t last_yield_cycle = previous_cycle;
  uint32_t last_valid_audit_us = commonTimeUs();
  bool key_gap_this_audit = false;
  onBusSample(previous, last_valid_audit_us);

  const uint32_t key_gap_cycles = cpu_mhz * kKeyGapUs;
  const uint32_t display_gap_cycles = cpu_mhz * kLongDisplayGapUs;
  const uint32_t audit_cycles = cpu_mhz * kAuditEveryUs;
  const uint32_t yield_cycles = cpu_mhz * kYieldEveryUs;

  for (;;) {
    const uint8_t bits = readBusBits();
    const uint32_t cycle = xthal_get_ccount();
    const uint32_t sample_gap = cycle - previous_cycle;
    previous_cycle = cycle;
    const bool display_changed = ((bits ^ previous) & 0x03u) != 0;
    if (display_changed) {
      // Buffer the first change as well. No decoder, cross-core lock or
      // wall-clock call until we've recorded the raw burst.
      portDISABLE_INTERRUPTS();
      int count = 1;
      bool overflow = false;
      const uint32_t idle_cycles = cpu_mhz * kBurstIdleUs;
      const uint32_t max_cycles = cpu_mhz * kBurstMaxUs;
      uint8_t last_bits = bits;
      uint32_t last_change = cycle;
      burst_cycles[0] = cycle;
      burst_bits[0] = bits;
      uint32_t end_cycle = cycle;
      for (;;) {
        const uint8_t b2 = readBusBits();
        const uint32_t c2 = xthal_get_ccount();
        end_cycle = c2;
        if (c2 - cycle >= max_cycles) {
          overflow = (b2 != last_bits) || (c2 - last_change <= idle_cycles);
          break;
        }
        if (b2 != last_bits) {
          if (count >= kBurstMax) { overflow = true; break; }
          burst_cycles[count] = c2; burst_bits[count] = b2; ++count;
          last_bits = b2; last_change = c2;
        } else if (c2 - last_change > idle_cycles) {
          break;
        }
      }
      // Anchor the burst without running esp_timer before the critical first
      // edges; esp_timer is read immediately after capture is unmasked.
      portENABLE_INTERRUPTS();
      const uint32_t anchor_cycle = xthal_get_ccount();
      const uint32_t anchor_us = commonTimeUs();
      if (sample_gap > display_gap_cycles) {
        onDisplayGap(DisplayGapReason::SamplingDelay);
        onBusSample(previous, anchor_us - (anchor_cycle - cycle) / cpu_mhz);
      }
      for (int i = 0; i < count; ++i)
        acceptSampleAt(burst_bits[i], previous, observed_rises,
                       anchor_us - (anchor_cycle - burst_cycles[i]) / cpu_mhz);
      if (overflow) {
        onDisplayGap(DisplayGapReason::BurstLimit);
        onBusSample(previous, anchor_us - (anchor_cycle - end_cycle) / cpu_mhz);
      }
      previous_cycle = xthal_get_ccount();
    }
    if (sample_gap > key_gap_cycles && !key_gap_this_audit) {
      onKeyGap();
      key_gap_this_audit = true;
    }

    if (static_cast<uint32_t>(cycle - last_audit_cycle) >= audit_cycles) {
      auditClock(previous, observed_rises, base_hardware, base_observed,
                 last_valid_audit_us);
      last_audit_cycle = xthal_get_ccount();
      key_gap_this_audit = false;
    }

    if (static_cast<uint32_t>(cycle - last_yield_cycle) >= yield_cycles) {
      // Core 0's idle task is WDT-monitored. The pause is audited by PCNT
      // immediately afterward. Stable idle with no CLK pulse is not a
      // display gap, but key-only transitions can be missed.
      uint32_t before_yield_rises = 0;
      const bool before_yield_valid = readHardwareRises(before_yield_rises);
      onKeyGap();
      vTaskDelay(1);
      const uint8_t resumed = readBusBits();
      uint32_t after_yield_rises = 0;
      const bool after_yield_valid = readHardwareRises(after_yield_rises);
      const uint32_t resumed_cycle = xthal_get_ccount();
      previous_cycle = resumed_cycle;
      last_yield_cycle = resumed_cycle;
      const bool state_changed = ((resumed ^ previous) & 0x03u) != 0;
      const bool yield_display_gap = !before_yield_valid || !after_yield_valid ||
          before_yield_rises != after_yield_rises || state_changed;
      if (yield_display_gap) onDisplayGap(DisplayGapReason::TaskYield);
      acceptSample(resumed, previous, observed_rises);
      if (yield_display_gap && !state_changed) onBusSample(resumed, commonTimeUs());
      auditClock(previous, observed_rises, base_hardware, base_observed,
                 last_valid_audit_us);
      last_audit_cycle = xthal_get_ccount();
      key_gap_this_audit = false;
    }
  }
}

bool failStart(const char* cause) {
  start_error = cause;
  return false;
}

}  // namespace

const char* displayCaptureStartError() { return start_error; }

bool startDisplayCapture() {
  if (capture_task != nullptr) return true;
  cpu_mhz = ESP.getCpuFreqMHz();
  if (cpu_mhz == 0 || cpu_mhz > 500) return failStart("cpu_frequency");

  gpio_config_t inputs = {};
  inputs.pin_bit_mask = kInputPins;
  inputs.mode = GPIO_MODE_INPUT;
  inputs.pull_up_en = GPIO_PULLUP_DISABLE;
  inputs.pull_down_en = GPIO_PULLDOWN_DISABLE;
  inputs.intr_type = GPIO_INTR_DISABLE;
  if (gpio_config(&inputs) != ESP_OK) return failStart("gpio_config");

  pcnt_config_t counter = {};
  // IDF 4.4's pcnt_set_pin() enables an internal pull-up for a real pulse
  // GPIO. Configure the channel without a pad, then route the already
  // floating GPIO5 input through the matrix without changing its pull mode.
  counter.pulse_gpio_num = PCNT_PIN_NOT_USED;
  counter.ctrl_gpio_num = PCNT_PIN_NOT_USED;
  counter.lctrl_mode = PCNT_MODE_KEEP;
  counter.hctrl_mode = PCNT_MODE_KEEP;
  counter.pos_mode = PCNT_COUNT_INC;
  counter.neg_mode = PCNT_COUNT_DIS;
  counter.counter_h_lim = kPcntHighLimit;
  counter.counter_l_lim = -1;
  counter.unit = PCNT_UNIT_0;
  counter.channel = PCNT_CHANNEL_0;
  if (pcnt_unit_config(&counter) != ESP_OK) return failStart("pcnt_unit_config");
  if (pcnt_set_filter_value(PCNT_UNIT_0, 40) != ESP_OK ||  // 2026-12-13: ignore CLK glitches < 0.5us (80MHz APB x 40)
      pcnt_filter_enable(PCNT_UNIT_0) != ESP_OK) return failStart("pcnt_filter");
  esp_rom_gpio_connect_in_signal(6, PCNT_SIG_CH0_IN0_IDX, false);  // CLK is GPIO6 on this bench
  esp_rom_gpio_connect_in_signal(GPIO_MATRIX_CONST_ONE_INPUT,
                                  PCNT_CTRL_CH0_IN0_IDX, false);
  if (pcnt_counter_pause(PCNT_UNIT_0) != ESP_OK ||
      pcnt_counter_clear(PCNT_UNIT_0) != ESP_OK) return failStart("pcnt_counter_reset");
  pcnt_wraps = 0;
  pcnt_unexpected_event = false;
  if (pcnt_event_enable(PCNT_UNIT_0, PCNT_EVT_H_LIM) != ESP_OK)
    return failStart("pcnt_high_limit_event");
  if (pcnt_isr_register(onPcntHighLimit, nullptr, ESP_INTR_FLAG_IRAM,
                        &pcnt_isr_handle) != ESP_OK)
    return failStart("pcnt_isr_register");
  if (pcnt_intr_enable(PCNT_UNIT_0) != ESP_OK ||
      pcnt_counter_resume(PCNT_UNIT_0) != ESP_OK) {
    pcnt_isr_unregister(pcnt_isr_handle);
    pcnt_isr_handle = nullptr;
    return failStart("pcnt_start");
  }

  if (xTaskCreatePinnedToCore(captureLoop, "bus_capture", kTaskStackBytes,
                              nullptr, kTaskPriority, &capture_task, 0) != pdPASS) {
    pcnt_counter_pause(PCNT_UNIT_0);
    pcnt_intr_disable(PCNT_UNIT_0);
    pcnt_isr_unregister(pcnt_isr_handle);
    pcnt_isr_handle = nullptr;
    return failStart("capture_task_create");
  }
  start_error = "none";
  return true;
}
