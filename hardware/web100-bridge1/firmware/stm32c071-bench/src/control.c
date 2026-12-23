#include "control.h"
#include <string.h>
static bool elapsed(uint32_t now, uint32_t start, uint32_t duration) {
  return (uint32_t)(now - start) >= duration;
}
void control_cancel(control_t *s, uint32_t now) {
  gate_write(0);
  if (s->key) { s->cooling=true; s->released=now; }
  s->key=0; s->armed=false;
}
void control_tick(control_t *s, uint32_t now) {
  if (s->key && elapsed(now,s->since,PRESS_MS)) control_cancel(s,now);
  if (s->armed && elapsed(now,s->armed_since,ARM_MS)) s->armed=false;
  if (s->cooling && elapsed(now,s->released,COOLDOWN_MS)) s->cooling=false;
}
const char *control_line(control_t *s, const char *cmd, uint32_t now, bool ready) {
  control_tick(s,now);
  if (!ready) { control_cancel(s,now); return "ERR LINK\n"; }
  if (!strcmp(cmd,"PING")) return "OK BRIDGE1 0.1\n";
  if (!strcmp(cmd,"STOP")) { control_cancel(s,now); return "OK OFF\n"; }
  if (!strcmp(cmd,"ARM BENCH")) {
    if (s->key || s->cooling) return "ERR BUSY\n";
    s->armed=true; s->armed_since=now; return "OK ARMED\n";
  }
  if (strlen(cmd)==11 && !memcmp(cmd,"PRESS ",6) && cmd[6]>='1' && cmd[6]<='4' && !memcmp(cmd+7," 300",4)) {
    if (s->key || s->cooling) return "ERR BUSY\n";
    if (!s->armed) return "ERR DISARMED\n";
    s->armed=false; s->since=now; s->key=(uint8_t)(cmd[6]-'0');
    gate_write(s->key);
    return "OK ACCEPTED\n";
  }
  s->armed=false; return "ERR COMMAND\n";
}
