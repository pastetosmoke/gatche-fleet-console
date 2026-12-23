SHELL := /bin/sh
CROSS ?= arm-none-eabi-
TINYUSB ?= ../tinyusb
CC_ARM=$(CROSS)gcc
OBJCOPY=$(CROSS)objcopy
SIZE=$(CROSS)size
MCU=$(TINYUSB)/hw/mcu/st/cmsis_device_c0
HAL=$(TINYUSB)/hw/mcu/st/stm32c0xx_hal_driver
ARM_FLAGS=-mcpu=cortex-m0plus -mthumb -mfloat-abi=soft
CPP=-Isrc -I$(TINYUSB)/src -I$(MCU)/Include -I$(HAL)/Inc \
 -I$(TINYUSB)/lib/CMSIS_5/CMSIS/Core/Include -I$(TINYUSB)/hw/bsp/stm32c0 \
 -DSTM32C071xx -DUSE_HAL_DRIVER
TINY_SRCS=$(addprefix $(TINYUSB)/src/,tusb.c common/tusb_fifo.c device/usbd.c device/usbd_control.c \
 class/cdc/cdc_device.c portable/st/stm32_fsdev/dcd_stm32_fsdev.c)
HAL_SRCS=$(addprefix $(HAL)/Src/stm32c0xx_hal, .c _cortex.c _gpio.c _rcc.c _rcc_ex.c)
SOURCES=src/main.c src/control.c src/usb_desc.c $(TINY_SRCS) $(HAL_SRCS) \
 $(MCU)/Source/Templates/system_stm32c0xx.c $(MCU)/Source/Templates/gcc/startup_stm32c071xx.s
HEADERS=$(wildcard src/*.h)
LIBS ?= --specs=nano.specs --specs=nosys.specs
NEWLIB_FLAGS ?=
.PHONY: all clean test
all: build/bridge1.bin build/bridge1.hex
build/bridge1.ld:
	mkdir -p build
	sed 's/128K/64K/g' $(TINYUSB)/hw/bsp/stm32c0/boards/stm32c071nucleo/STM32C071RBTx_FLASH.ld > $@
build/bridge1.elf: $(SOURCES) $(HEADERS) Makefile build/bridge1.ld
	$(CC_ARM) $(ARM_FLAGS) $(CPP) $(NEWLIB_FLAGS) -std=gnu11 -Os -g2 -ffunction-sections -fdata-sections \
	  -nostartfiles -Tbuild/bridge1.ld -Wl,--gc-sections,-Map=build/bridge1.map \
	  -Wall -Wextra $(SOURCES) -o $@ $(LIBS)
	$(SIZE) $@
build/bridge1.bin: build/bridge1.elf
	$(OBJCOPY) -O binary $< $@
build/bridge1.hex: build/bridge1.elf
	$(OBJCOPY) -O ihex $< $@
test:
	mkdir -p build
	cc -std=c11 -O2 -Wall -Wextra -Werror -Isrc src/control.c tests/test_control.c -o build/test_control
	./build/test_control
clean:
	rm -f build/bridge1.elf build/bridge1.bin build/bridge1.hex build/bridge1.ld build/bridge1.map build/test_control
