#ifndef AIP650_DECODE_H
#define AIP650_DECODE_H

#include <stdint.h>

namespace aip650 {

enum class Kind : uint8_t {
  DigitChanged,
  Resend,
  Control,
  Ignored,
  InvalidFrame,
  Gap,
};

struct Snapshot {
  char display[5];
  uint8_t raw[4];
  uint8_t valid_mask;
  uint8_t recognized_mask;
  uint8_t dp_mask;
};

struct Event {
  Kind kind;
  uint32_t time_us;
  uint8_t address;
  uint8_t data;
  uint8_t digit;  // 0..3 for a digit write, 0xff otherwise.
  Snapshot state;
};

class Decoder {
 public:
  Decoder() { reset(); }

  void reset() {
    have_previous_ = false;
    previous_clk_ = false;
    previous_dio_ = false;
    clearFrame();
    valid_mask_ = 0;
    recognized_mask_ = 0;
    dp_mask_ = 0;
    for (uint8_t index = 0; index < 4; ++index) {
      raw_[index] = 0;
      glyph_[index] = '?';
    }
  }

  void snapshot(Snapshot& out) const {
    for (uint8_t index = 0; index < 4; ++index) {
      out.display[index] = glyph_[index];
      out.raw[index] = raw_[index];
    }
    out.display[4] = '\0';
    out.valid_mask = valid_mask_;
    out.recognized_mask = recognized_mask_;
    out.dp_mask = dp_mask_;
  }

  // Call only when the caller knows that samples were lost. Long idle time is
  // normal on this bus and does not imply a gap.
  void mark_gap(uint32_t time_us, Event& out) {
    reset();
    setEvent(out, Kind::Gap, time_us, 0, 0, 0xff);
  }

  // Supply the first level and then every observed CLK/DIO change. Returns
  // true only when out has been filled with a completed or rejected frame.
  bool feed(uint32_t time_us, bool clk, bool dio, Event& out) {
    if (!have_previous_) {
      previous_clk_ = clk;
      previous_dio_ = dio;
      have_previous_ = true;
      return false;
    }

    const bool start = previous_clk_ && clk && previous_dio_ && !dio;
    const bool stop = previous_clk_ && clk && !previous_dio_ && dio;
    const bool clock_rise = !previous_clk_ && clk;
    const bool simultaneous_change = (previous_clk_ != clk) && (previous_dio_ != dio);
    previous_clk_ = clk;
    previous_dio_ = dio;

    if (start) {
      const bool interrupted = active_;
      beginFrame();
      if (interrupted) {
        setEvent(out, Kind::InvalidFrame, time_us, 0, 0, 0xff);
        return true;
      }
      return false;
    }
    if (stop) {
      if (!active_) return false;
      const uint8_t address = bytes_[0];
      const uint8_t data = bytes_[1];
      const bool valid = !invalid_ && phase_ == Phase::Tail;
      clearFrame();
      if (!valid) {
        setEvent(out, Kind::InvalidFrame, time_us, address, data, 0xff);
      } else {
        applyFrame(time_us, address, data, out);
      }
      return true;
    }
    if (!active_) return false;
    if (simultaneous_change) invalid_ = true;
    if (clock_rise) clockRise(dio);
    return false;
  }

 private:
  enum class Phase : uint8_t { Byte0, Ack0, Byte1, Ack1, Tail };

  bool have_previous_;
  bool previous_clk_;
  bool previous_dio_;
  bool active_;
  bool invalid_;
  Phase phase_;
  uint8_t bytes_[2];
  uint8_t bit_count_;
  uint8_t tail_rises_;
  char glyph_[4];
  uint8_t raw_[4];
  uint8_t valid_mask_;
  uint8_t recognized_mask_;
  uint8_t dp_mask_;

  void clearFrame() {
    active_ = false;
    invalid_ = false;
    phase_ = Phase::Byte0;
    bytes_[0] = 0;
    bytes_[1] = 0;
    bit_count_ = 0;
    tail_rises_ = 0;
  }

  void beginFrame() {
    clearFrame();
    active_ = true;
  }

  void clockRise(bool dio) {
    if (phase_ == Phase::Byte0 || phase_ == Phase::Byte1) {
      const uint8_t index = phase_ == Phase::Byte0 ? 0 : 1;
      bytes_[index] = static_cast<uint8_t>((bytes_[index] << 1) | (dio ? 1 : 0));
      if (++bit_count_ == 8) {
        bit_count_ = 0;
        phase_ = index == 0 ? Phase::Ack0 : Phase::Ack1;
      }
    } else if (phase_ == Phase::Ack0 || phase_ == Phase::Ack1) {
      if (dio) invalid_ = true;
      phase_ = phase_ == Phase::Ack0 ? Phase::Byte1 : Phase::Tail;
    } else if (++tail_rises_ > 1) {
      invalid_ = true;
    }
  }

  static int8_t digitIndex(uint8_t address) {
    switch (address) {
      case 0x68: return 0;
      case 0x6a: return 1;
      case 0x6c: return 2;
      case 0x6e: return 3;
      default: return -1;
    }
  }

  static char segmentGlyph(uint8_t mask) {
    switch (mask) {
      case 0x00: return ' ';
      case 0x3f: return '0';
      case 0x06: return '1';
      case 0x5b: return '2';
      case 0x4f: return '3';
      case 0x66: return '4';
      case 0x6d: return '5';
      case 0x7d: return '6';
      case 0x07: return '7';
      case 0x7f: return '8';
      case 0x6f: return '9';
      case 0x77: return 'A';
      case 0x7c: return 'b';
      case 0x39: return 'C';
      case 0x5e: return 'd';
      case 0x79: return 'E';
      case 0x71: return 'F';
      case 0x40: return '-';
      default: return '?';
    }
  }

  void setEvent(Event& out, Kind kind, uint32_t time_us,
                uint8_t address, uint8_t data, uint8_t digit) const {
    out.kind = kind;
    out.time_us = time_us;
    out.address = address;
    out.data = data;
    out.digit = digit;
    snapshot(out.state);
  }

  void applyFrame(uint32_t time_us, uint8_t address, uint8_t data, Event& out) {
    if (address == 0x48) {
      setEvent(out, Kind::Control, time_us, address, data, 0xff);
      return;
    }
    const int8_t index = digitIndex(address);
    if (index < 0) {
      setEvent(out, Kind::Ignored, time_us, address, data, 0xff);
      return;
    }
    const uint8_t digit = static_cast<uint8_t>(index);
    const uint8_t bit = static_cast<uint8_t>(1u << digit);
    const bool resend = (valid_mask_ & bit) && raw_[digit] == data;
    raw_[digit] = data;
    glyph_[digit] = segmentGlyph(data & 0x7f);
    valid_mask_ |= bit;
    if (glyph_[digit] == '?') recognized_mask_ &= static_cast<uint8_t>(~bit);
    else recognized_mask_ |= bit;
    if (data & 0x80) dp_mask_ |= bit;
    else dp_mask_ &= static_cast<uint8_t>(~bit);
    setEvent(out, resend ? Kind::Resend : Kind::DigitChanged,
             time_us, address, data, digit);
  }
};

}  // namespace aip650

#endif
