#include "stm32c0xx_hal.h"
#include "tusb.h"
#include "device/dcd.h"
#include "control.h"
#include <string.h>
static control_t state;
static volatile bool physical_on, drop_link, tick_enabled;
static volatile bool dtr;
static char line[24], levels[20];
static size_t count;
static bool invalid;
#define A_GATE GPIO_PIN_6
#define B_GATES (GPIO_PIN_3 | GPIO_PIN_0 | GPIO_PIN_1)
static void all_off(void) {
 GPIOA->BSRR=(uint32_t)A_GATE<<16;
 GPIOB->BSRR=(uint32_t)B_GATES<<16;
 physical_on=false;
}
void gate_write(uint8_t key) {
 all_off();
 if (key==1) GPIOA->BSRR=A_GATE;
 else if (key==2) GPIOB->BSRR=GPIO_PIN_3;
 else if (key==3) GPIOB->BSRR=GPIO_PIN_0;
 else if (key==4) GPIOB->BSRR=GPIO_PIN_1;
 physical_on=key>=1 && key<=4;
}
static void trip(void) { all_off(); dtr=false; drop_link=true; }
static uint32_t lock(void) { uint32_t mask=__get_PRIMASK(); __disable_irq(); __DMB(); return mask; }
static void unlock(uint32_t mask) { __DMB(); __set_PRIMASK(mask); }
void SysTick_Handler(void) {
 HAL_IncTick();
 if (tick_enabled) control_tick(&state,HAL_GetTick());
}
uint32_t tusb_time_millis_api(void) { return HAL_GetTick(); }
void HardFault_Handler(void) { __disable_irq(); all_off(); NVIC_SystemReset(); for (;;) {} }
void USB_DRD_FS_IRQHandler(void) { tud_int_handler(0); }
void USB_IRQHandler(void) { USB_DRD_FS_IRQHandler(); }
void tud_event_hook_cb(uint8_t port,uint32_t event,bool isr) {
 (void)port; (void)isr;
 if (event==DCD_EVENT_BUS_RESET || event==DCD_EVENT_UNPLUGGED || event==DCD_EVENT_SUSPEND) trip();
}
void tud_suspend_cb(bool remote) { (void)remote; trip(); }
void tud_umount_cb(void) { trip(); }
void tud_cdc_line_state_cb(uint8_t itf,bool new_dtr,bool rts) {
 (void)itf; (void)rts;
 if (!new_dtr) trip();
 dtr=new_dtr;
}
void _init(void) {}
void _fini(void) {}
static bool start_clock(void) {
 RCC_OscInitTypeDef osc={.OscillatorType=RCC_OSCILLATORTYPE_HSI48,.HSI48State=RCC_HSI48_ON};
 if (HAL_RCC_OscConfig(&osc)!=HAL_OK) return false;
 RCC_ClkInitTypeDef clk={
  .ClockType=RCC_CLOCKTYPE_HCLK|RCC_CLOCKTYPE_SYSCLK|RCC_CLOCKTYPE_PCLK1,
  .SYSCLKSource=RCC_SYSCLKSOURCE_HSIUSB48,.SYSCLKDivider=RCC_SYSCLK_DIV1,
  .AHBCLKDivider=RCC_HCLK_DIV1,.APB1CLKDivider=RCC_APB1_DIV1};
 if (HAL_RCC_ClockConfig(&clk,FLASH_LATENCY_1)!=HAL_OK) return false;
 __HAL_RCC_CRS_CLK_ENABLE();
 RCC_CRSInitTypeDef crs={.Prescaler=RCC_CRS_SYNC_DIV1,.Source=RCC_CRS_SYNC_SOURCE_USB,
  .Polarity=RCC_CRS_SYNC_POLARITY_RISING,.ReloadValue=__HAL_RCC_CRS_RELOADVALUE_CALCULATE(48000000,1000),
  .ErrorLimitValue=34,.HSI48CalibrationValue=32};
 HAL_RCCEx_CRSConfig(&crs);
 return true;
}
static const char *command(void) {
 uint32_t m=lock();
 bool ok=!drop_link && dtr && tud_mounted() && !tud_suspended();
 uint32_t now=HAL_GetTick();
 const char *answer;
 if (!invalid && ok && !strcmp(line,"LEVELS")) {
   memcpy(levels,"OK RAW 000000 0\n",17);
   uint32_t sample=GPIOA->IDR;
   for (unsigned i=0;i<6;i++) levels[7+i]=(sample&(1u<<i))?'1':'0';
   levels[14]=physical_on?'1':'0';
   answer=levels;
 } else answer=control_line(&state,invalid?"":line,now,ok);
 unlock(m); return answer;
}
int main(void) {
 __HAL_RCC_GPIOA_CLK_ENABLE();
 __HAL_RCC_GPIOB_CLK_ENABLE();
 all_off(); // preload output latch before selecting output mode
 GPIO_InitTypeDef gp={.Pin=A_GATE,.Mode=GPIO_MODE_OUTPUT_PP,.Pull=GPIO_NOPULL,.Speed=GPIO_SPEED_FREQ_LOW};
 HAL_GPIO_Init(GPIOA,&gp);
 gp.Pin=B_GATES; HAL_GPIO_Init(GPIOB,&gp);
 gp.Mode=GPIO_MODE_INPUT; gp.Pin=0x3Fu; HAL_GPIO_Init(GPIOA,&gp);
 if (HAL_Init()!=HAL_OK || !start_clock()) for (;;) { all_off(); }
 __HAL_RCC_SYSCFG_CLK_ENABLE();
 __HAL_RCC_PWR_CLK_ENABLE();
 __HAL_RCC_USB_CLK_ENABLE();
 HAL_NVIC_SetPriority(USB_DRD_FS_IRQn,2,0);
 tick_enabled=true;
 const tusb_rhport_init_t cfg={.role=TUSB_ROLE_DEVICE,.speed=TUSB_SPEED_FULL};
 if (!tud_rhport_init(0,&cfg)) for (;;) { all_off(); }
 for (;;) {
   tud_task();
   if (drop_link) {
     uint32_t m=lock();
     control_cancel(&state,HAL_GetTick());
     count=0; invalid=false; drop_link=false;
     unlock(m);
     tud_cdc_read_flush();
   }
   if (dtr && tud_cdc_available() && tud_cdc_write_available()>=32) {
     int32_t c=tud_cdc_read_char();
     if (c=='\n') {
       if (count && line[count-1]=='\r') --count;
       line[count]=0;
       const char *reply=command();
       tud_cdc_write_str(reply); tud_cdc_write_flush();
       count=0; invalid=false;
     } else if (c>=0) {
       if (count+1>=sizeof line || (c!='\r' && (c<32 || c>126))) invalid=true;
       else line[count++]=(char)c;
     }
   }
 }
}
