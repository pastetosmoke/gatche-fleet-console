#ifndef CONTROL_H
#define CONTROL_H
#include <stdbool.h>
#include <stdint.h>
#define PRESS_MS 300u
#define ARM_MS 5000u
#define COOLDOWN_MS 150u
typedef struct {
  uint32_t since, armed_since, released;
  uint8_t key;
  bool armed, cooling;
} control_t;
void gate_write(uint8_t key);  /* 0 = all outputs off */
void control_tick(control_t *s, uint32_t now);
void control_cancel(control_t *s, uint32_t now);
const char *control_line(control_t *s, const char *cmd, uint32_t now, bool ready);
#endif
