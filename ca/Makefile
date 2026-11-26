VERSION := 1.1.0
APP_NAME := ca
INSTL_DIR := /usr/local/bin
CPP := g++
INCS := -I inc/ -I ../libhttp/inc -I ../libmsg/inc -I ../libcrypt/inc -I ../liblogc/inc -I ../libsqlite3/inc
MY_LIBS := -L../libhttp/build -L../libmsg/build -L../libcrypt/build -L../liblogc/build -lus_http -lus_httpclient -lus_crypt -lus_msg -lus_logc
LIBS := -pthread -lcurl -lssl -lz -lcrypto -lboost_json -lboost_program_options \
        -Wl,-rpath,$(shell cd ../libhttp/build && pwd) \
        -Wl,-rpath,$(shell cd ../libmsg/build && pwd) \
        -Wl,-rpath,$(shell cd ../libcrypt/build && pwd) \
        -Wl,-rpath,$(shell cd ../liblogc/build && pwd)
CPPFLAGS := --std=c++20 -pipe -pthread # -Wall -Werror
BUILD_DIR = build
$(shell mkdir -p $(BUILD_DIR))

#--------
all: $(BUILD_DIR)/$(APP_NAME).out
$(BUILD_DIR)/$(APP_NAME).out:	$(BUILD_DIR)/main.o
	$(CPP) $^ $(LIBS) $(MY_LIBS) -o $@
$(BUILD_DIR)/main.o:	src/main.cpp inc/DbC.hpp inc/ExpBase.hpp inc/LocalTime.hpp
	$(CPP) $(CPPFLAGS) -c $< $(INCS) -o $@
clear:
	@rm -rvf build/
