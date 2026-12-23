#include "tusb.h"
// TinyUSB example IDs for isolated evaluation only. Set allocated IDs for production.
#ifndef BRIDGE_USB_VID
#define BRIDGE_USB_VID 0xCAFE
#endif
#ifndef BRIDGE_USB_PID
#define BRIDGE_USB_PID 0x4001
#endif
static tusb_desc_device_t const dev = {
 .bLength=sizeof(tusb_desc_device_t), .bDescriptorType=TUSB_DESC_DEVICE,
 .bcdUSB=0x0200, .bDeviceClass=TUSB_CLASS_MISC, .bDeviceSubClass=MISC_SUBCLASS_COMMON,
 .bDeviceProtocol=MISC_PROTOCOL_IAD, .bMaxPacketSize0=CFG_TUD_ENDPOINT0_SIZE,
 .idVendor=BRIDGE_USB_VID, .idProduct=BRIDGE_USB_PID, .bcdDevice=0x0100,
 .iManufacturer=1, .iProduct=2, .iSerialNumber=0, .bNumConfigurations=1
};
uint8_t const *tud_descriptor_device_cb(void) { return (uint8_t const *)&dev; }
static uint8_t const conf[] = {
 TUD_CONFIG_DESCRIPTOR(1,2,0,TUD_CONFIG_DESC_LEN+TUD_CDC_DESC_LEN,0,100),
 TUD_CDC_DESCRIPTOR(0,3,0x81,8,0x02,0x82,64)
};
uint8_t const *tud_descriptor_configuration_cb(uint8_t index) { return index == 0 ? conf : NULL; }
uint16_t const *tud_descriptor_string_cb(uint8_t index, uint16_t lang) {
 (void)lang;
 static uint16_t out[32];
 static const char *const strings[]={"", "Bridge1 Lab", "Bridge1 CDC Bench", "Bench CDC"};
 if (index >= TU_ARRAY_SIZE(strings)) return NULL;
 size_t n=0;
 if (!index) { out[1]=0x0409; n=1; }
 else { const char *p=strings[index]; while (*p && n<31) { out[n+1]=(uint8_t)*p++; ++n; } }
 out[0]=(uint16_t)((TUSB_DESC_STRING<<8)|((n+1)*2));
 return out;
}
