CFLAGS = -O3 -march=armv7-a -mtune=cortex-a9 -mfpu=neon -mfloat-abi=hard

all: mcp-server

mcp-server: mcp-server.c
	gcc $(CFLAGS) -o $@ $^ -lm -lpthread

clean:
	rm -f mcp-server
