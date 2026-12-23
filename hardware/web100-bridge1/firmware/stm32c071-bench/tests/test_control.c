#include "control.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>
static uint8_t out;
static unsigned starts;
void gate_write(uint8_t key) { assert(key<=4); out=key; if(key) ++starts; }
static void expect(control_t *s,const char *cmd,uint32_t ms,bool link,const char *result) {
 assert(!strcmp(control_line(s,cmd,ms,link),result));
}
int main(void) {
 control_t s={0};
 expect(&s,"PRESS 1 300",0,true,"ERR DISARMED\n");
 expect(&s,"PING",1,true,"OK BRIDGE1 0.1\n");
 for (unsigned k=1;k<=4;k++) {
   uint32_t t=k*1000; char command[]="PRESS 1 300"; command[6]=(char)('0'+k);
   expect(&s,"ARM BENCH",t,true,"OK ARMED\n");
   expect(&s,command,t+1,true,"OK ACCEPTED\n"); assert(out==k);
   expect(&s,command,t+2,true,"ERR BUSY\n"); assert(starts==k);
   control_tick(&s,t+300); assert(out==k);
   control_tick(&s,t+301); assert(!out);
   expect(&s,"ARM BENCH",t+450,true,"ERR BUSY\n");
   expect(&s,command,t+451,true,"ERR DISARMED\n");
 }
 expect(&s,"ARM BENCH",5000,true,"OK ARMED\n");
 expect(&s,"PRESS 4 300",10000,true,"ERR DISARMED\n");
 expect(&s,"ARM BENCH",10001,true,"OK ARMED\n");
 expect(&s,"PRESS 4 301",10002,true,"ERR COMMAND\n");
 expect(&s,"PRESS 4 300",10003,true,"ERR DISARMED\n");
 expect(&s,"ARM BENCH",10004,true,"OK ARMED\n");
 expect(&s,"PRESS 4 300",10005,true,"OK ACCEPTED\n");
 expect(&s,"STOP",10006,true,"OK OFF\n"); assert(!out);
 expect(&s,"ARM BENCH",10200,true,"OK ARMED\n");
 expect(&s,"PRESS 2 300",10201,true,"OK ACCEPTED\n");
 control_cancel(&s,10202); assert(!out);
 expect(&s,"PRESS 2 300",10400,false,"ERR LINK\n");
 expect(&s,"PRESS 2 300",10401,true,"ERR DISARMED\n");
 expect(&s,"ARM BENCH",UINT32_MAX-100,true,"OK ARMED\n");
 expect(&s,"PRESS 3 300",UINT32_MAX-99,true,"OK ACCEPTED\n");
 control_tick(&s,199); assert(out==3);
 control_tick(&s,200); assert(!out);
 puts("PASS: K1-K4, exact framing, no false BUSY success, one-shot, timeout, cooldown, STOP, link loss, tick wrap");
}
