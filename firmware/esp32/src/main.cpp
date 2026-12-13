#include <Arduino.h>
#include <atomic>
#include <driver/gpio.h>
#include <esp_timer.h>
#include <esp_system.h>
#include "esp32s3/rom/rtc.h"
#include "display_capture.h"
#include "aip650_decode.h"
#include <Preferences.h>
#include "USB.h"
#include "USBHIDKeyboard.h"
#include "coin_inventory_core.h"

using coin_bench::Controller;
using coin_bench::LoadResult;
using coin_bench::Record;
using coin_bench::Result;
using coin_bench::Store;
using coin_bench::result_text;

#define FW_VERSION "0.4"

namespace {
constexpr gpio_num_t kKeys[4] = {GPIO_NUM_7, GPIO_NUM_8, GPIO_NUM_10, GPIO_NUM_9};  // 2026-12-13: K3/K4 wires are swapped on the bench
constexpr uint32_t kDebounceMs = 12;
struct Key {
  bool raw;
  bool stable;
  uint32_t changed;
  uint32_t presses;
};
Key keys[4]{};
bool keysReady = false;
bool captureReady = false;

aip650::Decoder decoder;
struct Display {
  aip650::Snapshot ram;
  int16_t control;  // -1: not observed in the current capture epoch.
  char lastFull[5];  // Diagnostic history only, never used for actuation.
  uint32_t lastFullMs;
};
Display lastDisplay{{"????", {0, 0, 0, 0}, 0, 0, 0}, -1, "????", 0};
int16_t controlByte = -1;
portMUX_TYPE displayLock = portMUX_INITIALIZER_UNLOCKED;

std::atomic<uint32_t> displayFrames{0};
std::atomic<uint32_t> rejectedFrames{0};
std::atomic<uint32_t> captureGaps{0};
std::atomic<uint32_t> gapReasons[7]{};
std::atomic<uint32_t> lastGapReason{0};
std::atomic<uint32_t> publishedRises{0};
uint32_t risingCount = 0;
bool previousClock = false;
bool sawClockSample = false;

void publish(const aip650::Snapshot& ram) {
  portENTER_CRITICAL(&displayLock);
  lastDisplay.ram = ram;
  lastDisplay.control = controlByte;
  if (ram.valid_mask == 0x0f && ram.recognized_mask == 0x0f &&
      controlByte >= 0 && (controlByte & 0x05) == 0x01) {
    memcpy(lastDisplay.lastFull, ram.display, sizeof(lastDisplay.lastFull));
    lastDisplay.lastFullMs = millis();
  }
  portEXIT_CRITICAL(&displayLock);
}

// Emulated press state (open-drain: LOW or released, never drives HIGH).
int pressKey = -1;
uint32_t pressUntil = 0;
bool pressSawLow = false;
bool lastPressLow = false;   // readback of the last finished press
uint32_t lastKeyMs = 0;      // last press seen on any button line (ours or a person's)

bool configureKeys() {
  gpio_config_t cfg{};
  for (gpio_num_t pin : kKeys) {
    cfg.pin_bit_mask |= 1ULL << pin;
    gpio_set_level(pin, 1);  // released (Hi-Z) before switching to open-drain
  }
  cfg.mode = GPIO_MODE_INPUT_OUTPUT_OD;
  cfg.pull_up_en = GPIO_PULLUP_DISABLE;
  cfg.pull_down_en = GPIO_PULLDOWN_DISABLE;
  cfg.intr_type = GPIO_INTR_DISABLE;
  if (gpio_config(&cfg) != ESP_OK) return false;
  const uint32_t now = millis();
  for (unsigned i = 0; i < 4; ++i) {
    const bool high = gpio_get_level(kKeys[i]) != 0;
    keys[i] = {high, high, now, 0};
  }
  return true;
}

void updateKeys(uint32_t now) {
  if (!keysReady) return;
  for (unsigned i = 0; i < 4; ++i) {
    const bool high = gpio_get_level(kKeys[i]) != 0;
    auto& key = keys[i];
    if (high != key.raw) {
      key.raw = high;
      key.changed = now;
    } else if (high != key.stable && now - key.changed >= kDebounceMs) {
      key.stable = high;
      if (!high) { ++key.presses; lastKeyMs = now; }
      if (Serial) Serial.printf("KEY%s K%u GPIO%d %s t_ms=%lu\n",
          static_cast<int>(i) == pressKey ? "(emu)" : "", i + 1,
          static_cast<int>(kKeys[i]), high ? "HIGH" : "LOW",
          static_cast<unsigned long>(now));
    }
  }
}

// ---------------- Inventory / coin / gate ----------------
constexpr int PIN_COIN = 1;   // CH-926 white COIN (LOW pulse per coin)
constexpr int PIN_GATE = 4;   // relay IN: HIGH = coin mech powered (accepting)

struct Config {
  uint32_t pps = 1;        // coin pulses per sale
  bool autodrop = true;    // no drop sensor yet: a sale completes on payment
  bool paused = false;     // manual stop from the app
  uint32_t pminMs = 20;    // accepted COIN LOW width
  uint32_t pmaxMs = 200;
  bool hidAuto = false;     // send 1 on payment and 2 on handle turn automatically
  uint32_t doneMs = 60000;  // after the countdown reaches its end, no FFFE for this long = dispensed
} cfg;

void loadConfig() {
  Preferences p; p.begin("cfg2", true);
  cfg.pps = p.getUInt("pps", 1); cfg.autodrop = p.getBool("adrop", true);
  cfg.paused = p.getBool("pause", false);
  cfg.pminMs = p.getUInt("pmin", 20); cfg.pmaxMs = p.getUInt("pmax", 200);
  cfg.doneMs = p.getUInt("done", 60000);
  cfg.hidAuto = p.getBool("hida", false);
  p.end();
  if (cfg.pps < 1 || cfg.pps > 20) cfg.pps = 1;
}
void saveConfig() {
  Preferences p; p.begin("cfg2", false);
  p.putUInt("pps", cfg.pps); p.putBool("adrop", cfg.autodrop); p.putBool("pause", cfg.paused);
  p.putUInt("pmin", cfg.pminMs); p.putUInt("pmax", cfg.pmaxMs); p.putUInt("done", cfg.doneMs); p.putBool("hida", cfg.hidAuto);
  p.end();
}

class NvsStore : public Store {
 public:
  LoadResult load(Record& r) override {
    Preferences p;
    if (!p.begin("ledger", true)) return LoadResult::Empty;
    if (!p.isKey("rec")) { p.end(); return LoadResult::Empty; }
    if (p.getBytesLength("rec") != sizeof(Record)) { p.end(); return LoadResult::Error; }
    const size_t n = p.getBytes("rec", &r, sizeof(Record));
    p.end();
    return n == sizeof(Record) ? LoadResult::Loaded : LoadResult::Error;
  }
  bool save(const Record& r) override {
    Preferences p;
    if (!p.begin("ledger", false)) return false;
    const size_t n = p.putBytes("rec", &r, sizeof(Record));
    p.end();
    return n == sizeof(Record);
  }
};
USBHIDKeyboard Keyboard;
uint32_t keysSent = 0;
uint32_t lastKey1Ms = 0, key2AtMs = 0;  // ETV V8.0.0.2: key 2 must arrive while the red "payment" clip (5 s) plays
NvsStore store;
Controller ctl(store);
uint32_t soldTotal = 0;
uint32_t credit = 0, coinValid = 0, coinRejected = 0, coinWhileClosed = 0;

void loadStats() { Preferences p; p.begin("stats", true); soldTotal = p.getUInt("sold", 0); p.end(); }
void saveStats() { Preferences p; p.begin("stats", false); p.putUInt("sold", soldTotal); p.end(); }

QueueHandle_t coinQ;
volatile uint32_t coinFallUs = 0;
volatile bool coinLow = false;
void IRAM_ATTR onCoinEdge() {
  const uint32_t now = micros();
  if (gpio_get_level(static_cast<gpio_num_t>(PIN_COIN)) == 0) { coinFallUs = now; coinLow = true; }
  else if (coinLow) {
    coinLow = false;
    uint32_t w = now - coinFallUs;
    BaseType_t hp = pdFALSE;
    xQueueSendFromISR(coinQ, &w, &hp);
    if (hp) portYIELD_FROM_ISR();
  }
}

// ---------------- WEB100 menu state (the job itself is defined after servicePress) ----------------
bool menuActive = false;   // a MREAD/MWRITE job is pressing the buttons
bool menuCoin = false;     // a coin pulse arrived during the job
uint32_t lastCoinMs = 0;   // last COIN pulse of any width (idle check)

bool waitingReopens();  // defined with the sale watcher
bool gateOpen() { return !menuActive && !cfg.paused && (ctl.ready() || waitingReopens()); }
void applyGate() { digitalWrite(PIN_GATE, gateOpen() ? HIGH : LOW); }

// ---------------- Boot info (hello) ----------------
// boot: NVS counter incremented on every ESP boot. seq: event number within this boot.
// reset: why the ESP restarted. POWERON after an Android reboot means USB VBUS was cut.
uint32_t bootCount = 0, evSeq = 0;
int rstRaw = 0;
const char* rstName = "UNKNOWN";
char espId[13] = "";

const char* resetName(esp_reset_reason_t r) {
  switch (r) {
    case ESP_RST_POWERON: return "POWERON";
    case ESP_RST_EXT: return "EXT";
    case ESP_RST_SW: return "SW";
    case ESP_RST_PANIC: return "PANIC";
    case ESP_RST_INT_WDT: return "INT_WDT";
    case ESP_RST_TASK_WDT: return "TASK_WDT";
    case ESP_RST_WDT: return "WDT";
    case ESP_RST_DEEPSLEEP: return "DEEPSLEEP";
    case ESP_RST_BROWNOUT: return "BROWNOUT";
    case ESP_RST_SDIO: return "SDIO";
    default: return "OTHER";
  }
}

void initBootInfo() {
  Preferences p; p.begin("sys", false);
  bootCount = p.getUInt("boot", 0) + 1;
  p.putUInt("boot", bootCount);
  p.end();
  rstName = resetName(esp_reset_reason());
  rstRaw = static_cast<int>(rtc_get_reset_reason(0));
  snprintf(espId, sizeof(espId), "%012llx", static_cast<unsigned long long>(ESP.getEfuseMac()));
}

void emitHello(const char* why) {
  Serial.printf("J {\"t\":\"hello\",\"v\":1,\"fw\":\"" FW_VERSION "\",\"esp_id\":\"%s\",\"boot\":%lu,"
    "\"reset\":\"%s\",\"rst_raw\":%d,\"mono\":%lu,\"why\":\"%s\"}\n",
    espId, static_cast<unsigned long>(bootCount), rstName, rstRaw,
    static_cast<unsigned long>(millis()), why);
}

void emitEvent(const char* ev, const char* detail) {
  ++evSeq;
  Serial.printf("J {\"t\":\"ev\",\"ev\":\"%s\",\"detail\":\"%s\",\"stock\":%lu,\"sold\":%lu,\"ms\":%lu,\"boot\":%lu,\"seq\":%lu}\n",
    ev, detail, static_cast<unsigned long>(ctl.record().stock),
    static_cast<unsigned long>(soldTotal), static_cast<unsigned long>(millis()),
    static_cast<unsigned long>(bootCount), static_cast<unsigned long>(evSeq));
}
void emitResult(const char* cmd, const char* r) {
  Serial.printf("J {\"t\":\"res\",\"cmd\":\"%s\",\"r\":\"%s\"}\n", cmd, r);
}

void armIfPossible() { ctl.arm(); }

void sendHidKey(char c, const char* why) {
  Keyboard.write(static_cast<uint8_t>(c));
  ++keysSent;
  if (c == '1') lastKey1Ms = millis();
  char d[24];
  snprintf(d, sizeof(d), "%c %s", c, why);
  emitEvent("key_sent", d);
}

const char* completeSale(const char* source) {
  const Result r = ctl.drop();
  if (r == Result::Ok) { ++soldTotal; saveStats(); emitEvent("dispensed", source); }
  else emitEvent("drop_error", result_text(r));
  return result_text(r);
}

void handleCoinPulse() {
  ++coinValid;
  if (!gateOpen()) {
    ++coinWhileClosed;
    credit = 0;
    if (!cfg.paused) { const Result r = ctl.coin(); emitEvent("coin_while_closed", result_text(r)); }
    else emitEvent("coin_while_paused", "");
    return;
  }
  ++credit;
  if (credit < cfg.pps) { emitEvent("coin", "partial"); return; }
  credit = 0;
  const Result r = ctl.coin();
  if (r != Result::Ok) { emitEvent("sale_error", result_text(r)); return; }
  emitEvent("sale", "paid");
  if (cfg.autodrop) completeSale("auto");
}

void serviceCoins() {
  uint32_t w;
  while (xQueueReceive(coinQ, &w, 0) == pdTRUE) {
    lastCoinMs = millis();
    if (menuActive) menuCoin = true;
    const uint32_t ms = w / 1000;
    if (ms < cfg.pminMs || ms > cfg.pmaxMs) { ++coinRejected; emitEvent("coin_rejected", String(ms).c_str()); continue; }
    handleCoinPulse();
  }
}

Display readDisplay() {
  Display d;
  portENTER_CRITICAL(&displayLock);
  d = lastDisplay;
  portEXIT_CRITICAL(&displayLock);
  return d;
}

// ---------------- Sale detection from the 4-digit LED ----------------
// Idle shows a number (e.g. 0001). A paid coin makes it jump up (0014) and count down by 1
// about every 1.2 s to 0001. If the dispense fails the board blinks FFFE.
enum class SaleState { Idle, Candidate, Counting, Waiting, Failed };
SaleState saleState = SaleState::Idle;
const char* saleName() {
  switch (saleState) {
    case SaleState::Idle: return "idle";
    case SaleState::Candidate: return "candidate";
    case SaleState::Counting: return "countdown";
    case SaleState::Waiting: return "waiting";
    case SaleState::Failed: return "failed";
  }
  return "?";
}
int lastNum = -1, candNum = -1, countNum = -1;
uint32_t candMs = 0, waitMs = 0, normalSinceMs = 0;
char lastText[5] = "";

int numericValue(const char* s) {
  int v = 0;
  for (int i = 0; i < 4; ++i) { if (s[i] < '0' || s[i] > '9') return -1; v = v * 10 + (s[i] - '0'); }
  return v;
}
bool isError(const char* s) { return s[0] == 'F' && s[1] == 'F' && s[2] == 'F' && s[3] == 'E'; }

// Handle turned (dispense): show green. If red has ended, reopen it with 1 and follow with 2.
void dispenseKeys(uint32_t now) {
  if (lastKey1Ms && now - lastKey1Ms < 4000) { sendHidKey('2', "auto"); return; }
  sendHidKey('1', "auto");
  key2AtMs = now + 800;
}
void serviceKeys(uint32_t now) {
  if (key2AtMs && static_cast<int32_t>(now - key2AtMs) >= 0) { key2AtMs = 0; sendHidKey('2', "auto"); }
}

void saleStarted() {
  saleState = SaleState::Counting;
  const Result r = ctl.coin();  // closes the gate while the sale is open
  emitEvent("sale_started", r == Result::Ok ? "paid" : result_text(r));
  if (cfg.hidAuto) sendHidKey('1', "auto");
}
void saleFailed(const char* why) {
  saleState = SaleState::Failed;
  normalSinceMs = 0;
  ctl.fail();  // gate stays closed until the stock is reconciled from the app
  emitEvent("dispense_failed", why);
}

void watchDisplay(uint32_t now) {
  const Display d = readDisplay();
  if (d.ram.valid_mask != 0xF) return;  // ignore partial reads and blank phases
  const char* s = d.ram.display;
  const bool changed = strncmp(s, lastText, 4) != 0;
  if (changed) { memcpy(lastText, s, 4); lastText[4] = 0; }
  const int v = numericValue(s);
  if (isError(s)) {
    if (saleState != SaleState::Failed) saleFailed("FFFE");
    normalSinceMs = 0;
    return;
  }
  // Menu labels (A001...) and values are not sales. While the menu is on screen, a job runs,
  // or a button was pressed in the last 8 s, do not start a sale from a number jump.
  const bool menuish = s[0] == 'A' || menuActive || (lastKeyMs && now - lastKeyMs < 8000);
  if (menuish && (saleState == SaleState::Idle || saleState == SaleState::Candidate)) {
    saleState = SaleState::Idle;
    lastNum = (s[0] == 'A') ? -1 : v;
    return;
  }
  switch (saleState) {
    case SaleState::Idle:
      if (changed && v >= 2 && lastNum >= 0 && v > lastNum + 1) { saleState = SaleState::Candidate; candNum = v; candMs = now; }
      break;
    case SaleState::Candidate:
      if (changed && v == candNum - 1) { countNum = v; saleStarted(); }
      else if ((changed && v != candNum) || now - candMs > 3000) saleState = SaleState::Idle;
      break;
    case SaleState::Counting:
      if (changed && v >= 0 && v < countNum) {
        const bool turned = v <= 1 && countNum > 2;  // jumped to 1: the handle was turned mid-countdown
        countNum = v;
        if (countNum <= 1) { saleState = SaleState::Waiting; waitMs = now; emitEvent("countdown_end", turned ? "turned" : "timeout"); if (cfg.hidAuto) dispenseKeys(now); }
      }
      break;
    case SaleState::Waiting:
      if (changed && v >= 2 && lastNum >= 0 && v > lastNum + 1) {
        // A new countdown started: the previous dispense finished without FFFE.
        completeSale("next_sale");
        armIfPossible();
        saleState = SaleState::Candidate; candNum = v; candMs = now;
      } else if (now - waitMs >= cfg.doneMs) { saleState = SaleState::Idle; completeSale("display"); }
      break;
    case SaleState::Failed:
      if (v >= 0) { if (!normalSinceMs) normalSinceMs = now; else if (now - normalSinceMs > 5000) { saleState = SaleState::Idle; emitEvent("display_normal", ""); } }
      break;
  }
  if (v >= 0) lastNum = v;
}

// While waiting for the dispense result, accept the next coin if stock remains after this one.
bool waitingReopens() {
  const Record& r = ctl.record();
  return saleState == SaleState::Waiting && r.pending_txid != 0 && r.stock >= 2 &&
         !ctl.reconcile_required() && !ctl.audit_required() && ctl.storage_ok();
}

void emitStatus() {
  const Display d = readDisplay();
  const Record& r = ctl.record();
  const char* visible = d.control < 0 ? "unknown"
    : (d.control & 0x04) ? "sleep" : (d.control & 0x01) ? "enabled" : "blank";
  char k[5] = "????";
  if (keysReady) for (int i = 0; i < 4; ++i) k[i] = keys[i].stable ? 'H' : 'L';
  Serial.printf("J {\"t\":\"st\",\"fw\":\"" FW_VERSION "\",\"stock\":%lu,\"counted\":%s,"
    "\"ready\":%s,\"gate\":%s,\"paused\":%s,\"pending\":%s,\"audit\":%s,\"reconcile\":%s,"
    "\"storage\":%s,\"sold\":%lu,\"credit\":%lu,\"pps\":%lu,\"autodrop\":%s,"
    "\"coins\":%lu,\"rejected\":%lu,\"closedCoins\":%lu,\"ram\":\"%s\",\"valid\":%u,"
    "\"display\":\"%s\",\"keys\":\"%s\",\"capture\":%s,\"sale\":\"%s\",\"doneMs\":%lu,\"hidAuto\":%s,\"keysSent\":%lu,\"uptime\":%lu,\"boot\":%lu,\"mono\":%lu,\"menu\":%s,"
    "\"led_diag\":{\"rev\":1,\"gaps\":%lu,\"last_reason\":%lu,\"by_reason\":[%lu,%lu,%lu,%lu,%lu,%lu],\"last_full\":\"%s\",\"last_full_ms\":%lu}}\n",
    static_cast<unsigned long>(r.stock), r.counted ? "true" : "false",
    ctl.ready() ? "true" : "false", gateOpen() ? "true" : "false", cfg.paused ? "true" : "false",
    r.pending_txid ? "true" : "false", ctl.audit_required() ? "true" : "false",
    ctl.reconcile_required() ? "true" : "false", ctl.storage_ok() ? "true" : "false",
    static_cast<unsigned long>(soldTotal), static_cast<unsigned long>(credit),
    static_cast<unsigned long>(cfg.pps), cfg.autodrop ? "true" : "false",
    static_cast<unsigned long>(coinValid), static_cast<unsigned long>(coinRejected),
    static_cast<unsigned long>(coinWhileClosed), d.ram.display,
    static_cast<unsigned>(d.ram.valid_mask), visible, k, captureReady ? "true" : "false",
    saleName(), static_cast<unsigned long>(cfg.doneMs), cfg.hidAuto ? "true" : "false",
    static_cast<unsigned long>(keysSent), static_cast<unsigned long>(millis() / 1000),
    static_cast<unsigned long>(bootCount), static_cast<unsigned long>(millis()), menuActive ? "true" : "false",
    static_cast<unsigned long>(captureGaps.load(std::memory_order_relaxed)),
    static_cast<unsigned long>(lastGapReason.load(std::memory_order_relaxed)),
    static_cast<unsigned long>(gapReasons[1].load(std::memory_order_relaxed)),
    static_cast<unsigned long>(gapReasons[2].load(std::memory_order_relaxed)),
    static_cast<unsigned long>(gapReasons[3].load(std::memory_order_relaxed)),
    static_cast<unsigned long>(gapReasons[4].load(std::memory_order_relaxed)),
    static_cast<unsigned long>(gapReasons[5].load(std::memory_order_relaxed)),
    static_cast<unsigned long>(gapReasons[6].load(std::memory_order_relaxed)),
    d.lastFull, static_cast<unsigned long>(d.lastFullMs));
}

void report() {
  Display d;
  portENTER_CRITICAL(&displayLock);
  d = lastDisplay;
  portEXIT_CRITICAL(&displayLock);
  const char* visible = d.control < 0 ? "unknown"
    : (d.control & 0x04) ? "sleep" : (d.control & 0x01) ? "enabled" : "blank";
  Serial.printf("WEB100_COMBO v" FW_VERSION " mode=read+press keys=%s capture=%s "
    "K1=%c K2=%c K3=%c K4=%c low_counts=%lu,%lu,%lu,%lu "
    "CP=%d DAT=%d clock_rises=%lu ram=[%s] valid=0x%X dp=0x%X "
    "display=%s frames=%lu invalid=%lu gaps=%lu\n",
    keysReady ? "ok" : "error", captureReady ? "ok" : displayCaptureStartError(),
    keysReady ? (keys[0].stable ? 'H' : 'L') : '?',
    keysReady ? (keys[1].stable ? 'H' : 'L') : '?',
    keysReady ? (keys[2].stable ? 'H' : 'L') : '?',
    keysReady ? (keys[3].stable ? 'H' : 'L') : '?',
    static_cast<unsigned long>(keys[0].presses), static_cast<unsigned long>(keys[1].presses),
    static_cast<unsigned long>(keys[2].presses), static_cast<unsigned long>(keys[3].presses),
    gpio_get_level(GPIO_NUM_6), gpio_get_level(GPIO_NUM_5),  // CP=GPIO6, DAT=GPIO5 (swapped bench)
    static_cast<unsigned long>(publishedRises.load(std::memory_order_relaxed)),
    d.ram.display, static_cast<unsigned>(d.ram.valid_mask),
    static_cast<unsigned>(d.ram.dp_mask), visible,
    static_cast<unsigned long>(displayFrames.load(std::memory_order_relaxed)),
    static_cast<unsigned long>(rejectedFrames.load(std::memory_order_relaxed)),
    static_cast<unsigned long>(captureGaps.load(std::memory_order_relaxed)));
}
}  // namespace

void onBusSample(uint8_t bits, uint32_t timeUs) {
  const bool clock = (bits & 1u) != 0;
  if (sawClockSample && clock && !previousClock) ++risingCount;
  sawClockSample = true;
  previousClock = clock;
  if ((risingCount & 63u) == 1u && clock)
    publishedRises.store(risingCount, std::memory_order_relaxed);

  aip650::Event ev;
  if (!decoder.feed(timeUs, clock, (bits & 2u) != 0, ev)) return;
  publishedRises.store(risingCount, std::memory_order_relaxed);
  if (ev.kind == aip650::Kind::InvalidFrame) {
    rejectedFrames.fetch_add(1, std::memory_order_relaxed);
    return;
  }
  if (ev.kind == aip650::Kind::Control || ev.kind == aip650::Kind::DigitChanged
      || ev.kind == aip650::Kind::Resend)
    displayFrames.fetch_add(1, std::memory_order_relaxed);
  if (ev.kind == aip650::Kind::Control) {
    controlByte = ev.data;
    publish(ev.state);
  } else if (ev.kind == aip650::Kind::DigitChanged) {
    publish(ev.state);
  }
}

void onDisplayGap(DisplayGapReason reason) {
  aip650::Event ev;
  decoder.mark_gap(static_cast<uint32_t>(esp_timer_get_time()), ev);
  controlByte = -1;
  sawClockSample = false;
  const auto n = static_cast<unsigned>(reason);
  gapReasons[n].fetch_add(1, std::memory_order_relaxed);
  lastGapReason.store(n, std::memory_order_relaxed);
  captureGaps.fetch_add(1, std::memory_order_relaxed);
  publish(ev.state);
}
void onKeyGap() {}  // Keys use a separate millisecond debounce loop.

void startPress(int k, uint32_t ms) {
  if (pressKey >= 0) { Serial.println("PRESS BUSY"); return; }
  pressKey = k; pressSawLow = false; pressUntil = millis() + ms;
  gpio_set_level(kKeys[k], 0);  // open-drain LOW
  Serial.printf("PRESS K%d GPIO%d %lums start\n", k + 1, static_cast<int>(kKeys[k]),
                static_cast<unsigned long>(ms));
}

void servicePress(uint32_t now) {
  if (pressKey < 0) return;
  if (gpio_get_level(kKeys[pressKey]) == 0) pressSawLow = true;
  if (static_cast<int32_t>(now - pressUntil) >= 0) {
    gpio_set_level(kKeys[pressKey], 1);  // release (Hi-Z)
    lastPressLow = pressSawLow;
    Serial.printf("PRESS K%d done readback=%s\n", pressKey + 1, pressSawLow ? "LOW_OK" : "NOT_LOW");
    pressKey = -1;
  }
}

bool parseNum(const String& s, long& v) {
  if (!s.length()) return false;
  for (size_t i = 0; i < s.length(); ++i) if (!isDigit(s[i]) && !(i == 0 && s[i] == '-')) return false;
  v = s.toInt(); return true;
}

// ---------------- WEB100 menu jobs: MREAD / MWRITE ----------------
// Learned on the bench 2026-12-13 (AndroidGachaStock/menu-explore*.json, menu-walk*.out):
//  - From the idle number, OK opens A001. + / - step through A001..A00E and wrap.
//  - OK on a label shows its value. Editable values blink (value / blank).
//  - BACK on a value returns to the label and SAVES the value. BACK on a label returns to idle.
//  - Never press OK on A008 (clears the totals) or A00B (runs the motor), per the WEB035 manual.
// Every step is checked on the LED. On a mismatch the job stops and walks back to idle.
namespace {
const char* const kMenuLabel[15] = {"", "A001", "A002", "A003", "A004", "A005", "A006", "A007",
                                    "A008", "A009", "A00A", "A00b", "A00C", "A00d", "A00E"};
constexpr int K_OK = 0, K_MINUS = 1, K_PLUS = 2, K_BACK = 3;
constexpr uint32_t kMenuStepWaitMs = 2500, kMenuJobMs = 150000, kMenuQuietCoinMs = 10000;
enum Expect { kExact, kValue, kNotLabel };

bool menuForbidden(int item) { return item == 8 || item == 11; }
bool menuWritable(int item) { return item == 4 || item == 7; }

int parseMenuItem(const char* t) {
  if (strlen(t) == 4 && t[0] == 'A' && t[1] == '0' && t[2] == '0') {
    const char h = t[3];
    if (h >= '1' && h <= '9') return h - '0';
    if (h >= 'A' && h <= 'E') return 10 + (h - 'A');
    return -1;
  }
  if (!*t) return -1;
  for (const char* p = t; *p; ++p) if (!isdigit(static_cast<unsigned char>(*p))) return -1;
  return atoi(t);
}

// Keeps the essentials running while a job waits for the board.
void menuPump() {
  const uint32_t now = millis();
  updateKeys(now);
  servicePress(now);
  serviceCoins();
  serviceKeys(now);
  applyGate();
  static uint32_t lastSt = 0;
  if (Serial && now - lastSt >= 1000) { lastSt = now; emitStatus(); }
  delay(2);
}

// The 4 digits if all are known and none is blank; "" during a blink phase or a partial read.
String ledText() {
  const Display d = readDisplay();
  if (d.ram.valid_mask != 0xF) return "";
  char t[5];
  memcpy(t, d.ram.display, 4);
  t[4] = 0;
  for (int i = 0; i < 4; ++i) if (t[i] == ' ') return "";
  return String(t);
}
bool isLabel(const String& s) { return s.length() == 4 && s[0] == 'A'; }

// Presses key k and waits until the LED shows what is expected. Presses once more if the
// screen did not change (the board sometimes misses a press). Returns the text, or "" with fail set.
String pressAndWait(int k, const String& before, Expect e, const char* want, const char*& fail, int& presses) {
  for (int attempt = 0; attempt < 2; ++attempt) {
    if (pressKey >= 0) { fail = "busy"; return ""; }
    startPress(k, 250);
    ++presses;
    while (pressKey >= 0) menuPump();
    if (!lastPressLow) { fail = "led_mismatch"; return ""; }  // the button line never went LOW
    String last;
    const uint32_t t0 = millis();
    while (millis() - t0 < kMenuStepWaitMs) {
      menuPump();
      if (menuCoin) { fail = "not_idle"; return ""; }
      const String t = ledText();
      if (!t.length()) continue;
      last = t;
      if (t == before) continue;
      if (e == kExact ? t == want : !isLabel(t)) return t;
    }
    if (last.length() && last != before) { fail = "led_mismatch"; return ""; }
  }
  fail = "timeout";
  return "";
}

// Presses a key and reports what the LED shows afterwards (stops early on a label).
String pressObserve(int k, int& presses) {
  if (pressKey >= 0) return "";
  startPress(k, 250);
  ++presses;
  while (pressKey >= 0) menuPump();
  String last;
  const uint32_t t0 = millis();
  while (millis() - t0 < kMenuStepWaitMs) {
    menuPump();
    const String t = ledText();
    if (!t.length()) continue;
    last = t;
    if (isLabel(t)) break;
  }
  return last;
}

// Walks back to idle from wherever the job stopped. BACK on a label goes to idle; BACK on a value
// goes to its label (saving it). A number that does not change on BACK is the idle screen.
bool menuExit(int& presses) {
  for (int i = 0; i < 5; ++i) {
    String t;
    const uint32_t t0 = millis();
    while (millis() - t0 < 1500) { menuPump(); t = ledText(); if (t.length()) break; }
    const String after = pressObserve(K_BACK, presses);
    if (isLabel(t) && after.length() && !isLabel(after)) return true;
    if (!isLabel(t) && t.length() && after == t) return true;
  }
  return false;
}

void menuReport(const char* op, int item, const String& before, const String& value, const char* r,
                const char* step, int presses, uint32_t t0) {
  Serial.printf("J {\"t\":\"menu\",\"op\":\"%s\",\"item\":\"%s\",\"before\":\"%s\",\"value\":\"%s\",\"r\":\"%s\","
                "\"step\":\"%s\",\"presses\":%d,\"ms\":%lu,\"boot\":%lu}\n",
                op, (item >= 1 && item <= 14) ? kMenuLabel[item] : "?", before.c_str(), value.c_str(), r, step,
                presses, static_cast<unsigned long>(millis() - t0), static_cast<unsigned long>(bootCount));
}

void runMenu(bool write, int item, long target) {
  const char* op = write ? "write" : "read";
  const uint32_t t0 = millis();
  int presses = 0;
  String before, value;
  if (pressKey >= 0 || menuActive) { menuReport(op, item, "", "", "busy", "check", 0, t0); return; }
  if (!keysReady || !captureReady) { menuReport(op, item, "", "", "led_unavailable", "check", 0, t0); return; }
  String idle;
  for (const uint32_t w = millis(); millis() - w < 3000;) { menuPump(); idle = ledText(); if (idle.length()) break; }
  if (!idle.length()) { menuReport(op, item, "", "", "led_unavailable", "screen", 0, t0); return; }
  if (isLabel(idle) || numericValue(idle.c_str()) < 0 || saleState != SaleState::Idle ||
      ctl.record().pending_txid != 0 || (lastCoinMs && millis() - lastCoinMs < kMenuQuietCoinMs)) {
    menuReport(op, item, "", idle, "not_idle", "check", 0, t0);
    return;
  }
  menuActive = true;
  menuCoin = false;
  applyGate();  // closed while the buttons are in use
  const char* fail = nullptr;
  const char* step = "open";
  String cur = pressAndWait(K_OK, idle, kExact, "A001", fail, presses);
  for (int i = 2; !fail && i <= item; ++i) { step = "nav"; cur = pressAndWait(K_PLUS, cur, kExact, kMenuLabel[i], fail, presses); }
  if (!fail) { step = "value"; cur = pressAndWait(K_OK, cur, kValue, "", fail, presses); before = cur; value = cur; }
  if (!fail && write) {
    step = "edit";
    const long orig = numericValue(before.c_str());
    long v = orig;
    if (orig < 0) fail = "led_mismatch";
    else if (labs(target - orig) > 50) fail = "too_many_steps";
    while (!fail && v != target) {
      const long nv = target > v ? v + 1 : v - 1;
      char want[8];
      snprintf(want, sizeof(want), "%04ld", nv);
      cur = pressAndWait(target > v ? K_PLUS : K_MINUS, cur, kExact, want, fail, presses);
      if (fail) break;
      v = nv;
      if (millis() - t0 > kMenuJobMs) fail = "timeout";
    }
    // Interrupted at a known value: step back to the original before BACK saves it.
    if (fail && (strcmp(fail, "not_idle") == 0 || strcmp(fail, "timeout") == 0) && orig >= 0 && v != orig) {
      const char* rf = nullptr;
      menuCoin = false;
      while (!rf && v != orig) {
        const long nv = orig > v ? v + 1 : v - 1;
        char want[8];
        snprintf(want, sizeof(want), "%04ld", nv);
        cur = pressAndWait(orig > v ? K_PLUS : K_MINUS, cur, kExact, want, rf, presses);
        if (!rf) v = nv;
      }
    }
    if (orig >= 0) { char vb[8]; snprintf(vb, sizeof(vb), "%04ld", v); value = vb; }
  }
  if (!fail) { step = "save"; cur = pressAndWait(K_BACK, cur, kExact, kMenuLabel[item], fail, presses); }
  if (!fail && write) {
    step = "verify";
    cur = pressAndWait(K_OK, cur, kValue, "", fail, presses);
    if (!fail) {
      value = cur;
      if (numericValue(cur.c_str()) != target) fail = "led_mismatch";
      const char* bf = nullptr;
      cur = pressAndWait(K_BACK, cur, kExact, kMenuLabel[item], bf, presses);
      if (bf && !fail) fail = bf;
    }
  }
  if (!fail) { step = "exit"; cur = pressAndWait(K_BACK, cur, kNotLabel, "", fail, presses); }
  if (fail) menuExit(presses);
  const int n = numericValue(ledText().c_str());
  if (n >= 0) lastNum = n;   // resync the sale watcher with the idle screen
  saleState = SaleState::Idle;
  menuActive = false;
  menuCoin = false;
  applyGate();
  menuReport(op, item, before, value, fail ? fail : "OK", fail ? step : "done", presses, t0);
}
}  // namespace

void handleCommand(String line) {  line.trim(); line.toUpperCase();
  if (!line.length()) return;
  const int sp = line.indexOf(' ');
  const String cmd = sp < 0 ? line : line.substring(0, sp);
  const String rest = sp < 0 ? "" : line.substring(sp + 1);
  long a = 0, b = 0;
  if (cmd == "STATUS") { emitStatus(); return; }
  if (cmd == "HELLO") { emitHello("cmd"); return; }
  if (cmd == "PRESS") {
    const int n = sscanf(rest.c_str(), "%ld %ld", &a, &b);
    if (n < 2) b = 300;
    if (n >= 1 && a >= 1 && a <= 4 && b >= 20 && b <= 3000) { startPress(a - 1, b); emitResult("PRESS", "OK"); }
    else emitResult("PRESS", "BAD_ARGS");
    return;
  }
  if (cmd == "COUNT" || cmd == "RECONCILE" || cmd == "ADD") {
    if (!parseNum(rest, a) || a < 0 || a > 9999) { emitResult(cmd.c_str(), "BAD_ARGS"); return; }
    uint32_t target = a;
    if (cmd == "ADD") target = ctl.record().stock + a;
    const Result r = (cmd == "RECONCILE") ? ctl.reconcile(target) : ctl.count(target);
    if (r == Result::Ok) { credit = 0; armIfPossible(); applyGate(); emitEvent("stock_set", cmd.c_str()); }
    emitResult(cmd.c_str(), result_text(r));
    return;
  }
  if (cmd == "DROP") { emitResult("DROP", completeSale("manual")); return; }
  if (cmd == "PAUSE") {
    if (!parseNum(rest, a)) { emitResult("PAUSE", "BAD_ARGS"); return; }
    cfg.paused = a != 0; saveConfig(); applyGate(); emitResult("PAUSE", "OK"); return;
  }
  if (cmd == "PPS") {
    if (!parseNum(rest, a) || a < 1 || a > 20) { emitResult("PPS", "BAD_ARGS"); return; }
    cfg.pps = a; credit = 0; saveConfig(); emitResult("PPS", "OK"); return;
  }
  if (cmd == "AUTODROP") {
    if (!parseNum(rest, a)) { emitResult("AUTODROP", "BAD_ARGS"); return; }
    cfg.autodrop = a != 0; saveConfig(); emitResult("AUTODROP", "OK"); return;
  }
  if (cmd == "PULSE") {
    if (sscanf(rest.c_str(), "%ld %ld", &a, &b) != 2 || a < 5 || b <= a || b > 1000) { emitResult("PULSE", "BAD_ARGS"); return; }
    cfg.pminMs = a; cfg.pmaxMs = b; saveConfig(); emitResult("PULSE", "OK"); return;
  }
  if (cmd == "KEY") {
    if (rest.length() != 1 || !isAlphaNumeric(rest[0])) { emitResult("KEY", "BAD_ARGS"); return; }
    sendHidKey(rest[0], "manual"); emitResult("KEY", "OK"); return;
  }
  if (cmd == "HIDAUTO") {
    if (!parseNum(rest, a)) { emitResult("HIDAUTO", "BAD_ARGS"); return; }
    cfg.hidAuto = a != 0; saveConfig(); emitResult("HIDAUTO", "OK"); return;
  }
  if (cmd == "DONE") {
    if (!parseNum(rest, a) || a < 5 || a > 600) { emitResult("DONE", "BAD_ARGS"); return; }
    cfg.doneMs = a * 1000; saveConfig(); emitResult("DONE", "OK"); return;
  }
  if (cmd == "MREAD" || cmd == "MWRITE") {
    char tok[8] = "";
    long val = -1;
    const int n = sscanf(rest.c_str(), "%7s %ld", tok, &val);
    const int item = n >= 1 ? parseMenuItem(tok) : -1;
    const bool w = cmd == "MWRITE";
    if (item < 1 || item > 14) { emitResult(cmd.c_str(), "BAD_ARGS"); return; }
    if (menuForbidden(item) || (w && !menuWritable(item))) { emitResult(cmd.c_str(), "FORBIDDEN_ITEM"); return; }
    if (w && (n < 2 || val < 0 || val > 9999)) { emitResult(cmd.c_str(), "BAD_ARGS"); return; }
    emitResult(cmd.c_str(), "STARTED");
    runMenu(w, item, val);
    return;
  }
  if (cmd == "HELP") {
    Serial.println("STATUS | HELLO | MREAD item | MWRITE 4|7 value | COUNT n | ADD n | RECONCILE n | DROP | PAUSE 0/1 | PPS n | AUTODROP 0/1 | DONE sec | KEY c | HIDAUTO 0/1 | PRESS k ms");
    return;
  }
  emitResult(cmd.c_str(), "UNKNOWN_COMMAND");
}

void handleSerial() {
  static String line;
  while (Serial.available()) {
    const char ch = Serial.read();
    if (ch != '\n' && ch != '\r') { if (line.length() < 60) line += ch; continue; }
    handleCommand(line);
    line = "";
  }
}

void setup() {
  pinMode(PIN_GATE, OUTPUT);
  digitalWrite(PIN_GATE, LOW);  // closed until the ledger says otherwise
  keysReady = configureKeys();
  captureReady = startDisplayCapture();
  Keyboard.begin();
  USB.productName("Gacha WEB100 bridge");
  USB.begin();
  Serial.begin(115200);
  initBootInfo();
  loadConfig();
  loadStats();
  ctl.begin();
  armIfPossible();
  coinQ = xQueueCreate(16, sizeof(uint32_t));
  applyGate();
}

void loop() {
  static uint32_t lastReport = 0;
  const uint32_t now = millis();
  updateKeys(now);
  servicePress(now);
  static bool hostWas = false;
  const bool host = static_cast<bool>(Serial);  // true while the app holds DTR
  if (host && !hostWas) emitHello("connect");
  hostWas = host;
  handleSerial();
  watchDisplay(now);
  serviceKeys(now);
  applyGate();
  static uint32_t lastHuman = 0;
  if (Serial && now - lastReport >= 1000) {
    lastReport = now;
    emitStatus();
    if (now - lastHuman >= 10000) { lastHuman = now; report(); }
  }
  delay(1);
}
