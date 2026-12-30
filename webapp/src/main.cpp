#include <limits.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
#include <sys/types.h>
#include <sys/sysinfo.h>
#include <vector>

#include <stdint.h>
#include <string.h>
#include <fcntl.h>
#include <math.h>
#include <sys/mman.h>
#include <sys/ioctl.h>
#include <sys/socket.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <arpa/inet.h>

#include "main.h"


//Memory adresses FPGA
#define CFG_FPGA_ADDR	0x40000000	// configuration memory adress
#define STS_FPGA_ADDR	0x41000000	// status memory adress
#define GEN_FPGA_ADDR	0x42000000	// Memory adress for signal to generate
#define HST0_FPGA_ADDR	0x43000000	// Memory adress histogram for input 1
#define HST1_FPGA_ADDR	0x44000000	// Memory adress histogram for input 2



//Signal size
#define SIGNAL_SIZE_DEFAULT      4096 // was 1024
#define STS_SIZE_DEFAULT      36 // was 1024
#define SIGNAL_UPDATE_INTERVAL      500 // was 10

//Signal
CFloatSignal HISTOGRAM("HISTOGRAM", SIGNAL_SIZE_DEFAULT, 0.0f);
std::vector<uint32_t> g_data(SIGNAL_SIZE_DEFAULT);
// Status of input 0 and 1 MCA
CIntSignal STATUS("STATUS", CBaseParameter::RW, 2, 0);
// 0: Not Started
// 1: Stopped
// 2: Running

// status register
//std::vector<uint32_t> sts_data(STS_SIZE_DEFAULT);
//CIntSignal STSSTATUS("STSSTATUS", CBaseParameter::RW, STS_SIZE_DEFAULT, 0);


// Timer for inputs 0 and 1 of MCA
CIntSignal TIMER_STATUS("TIMER_STATUS", CBaseParameter::RW, 2, 0);
CIntSignal TIMER_CONFIG("TIMER_CONFIG", CBaseParameter::RW, 2, 0);

//Parameters
CIntParameter COMMAND_CODE("COMMAND_CODE", CBaseParameter::RW, -1, 0, -1, 255);
CIntParameter COMMAND_CHAN("COMMAND_CHAN", CBaseParameter::RW, 0, 0, 0, 255);
CIntParameter COMMAND_DATA("COMMAND_DATA", CBaseParameter::RW, 0, 0, -2147483648,  2147483647); // Max range for a 32bit integer

/*int fd;
volatile uint32_t *slcr, *axi_hp0;
volatile uint8_t *sts, *cfg, *gen;
void* hst0;
void* hst1;
void *ram, *buf;
volatile uint8_t *rst[4];
volatile uint32_t *trg;*/

int status[2];
int timer_status[2];
int timer_config[2];


// Pavel Demin
volatile void *cfg;
volatile void *sts;
volatile int32_t *gen;
// volatile void *gen;
volatile uint32_t *hst[2];
// volatile void *hst[2];

uint32_t rate = 1000;
uint32_t dist = 0;
int64_t hist[4096];

int i, fd; //, sock_server, sock_client;
struct sched_param param;
//pthread_attr_t attr;
//pthread_t thread;

void *buf;
//void *buf2;
volatile uint16_t *iir_params, *rst;
volatile int16_t *iir_limits;

// struct sockaddr_in addr;
// uint32_t timeout = 3000, one = 1, cnt = 5;
// uint64_t command, data;
// uint8_t code, chan;
// uint16_t fall, rise, f, r, s;
// uint32_t spectrum[4096];
// int64_t value, total, y[3];
// int keep_pulsing = 0;



/*int enable_thread = 0;
int active_thread = 0;*/

//void *pulser_handler(void *arg);

static inline int lower_bound(int64_t *array, int size, int value)
{
  int i = 0, j = size, k;
  while(i < j)
  {
    k = i + (j - i) / 2;
    if(value > array[k]) i = k + 1;
    else j = k;
  }
  return i;
}


const char *rp_app_desc(void)
{
    return (const char *)"Multi Channel Analyser.\n";
}


int rp_app_init(void)
{
	
	fprintf(stderr, "Loading Multi Channel Analyser\n");

    status[0] = 0;
    status[1] = 0;
    timer_status[0] = 0;
    timer_status[1] = 0;
    timer_config[0] = 0;
    timer_config[1] = 0;
	
	// TODO: Find a way to not reset everything in some cases
    int do_reset = 1;

    if (do_reset) {

      int exit_code = system("fpgautil -b /root/RedPitayaMCA/fpga/z10_125_pro_v2/mcpha.bit.bin");

      fprintf(stderr, "Loaded MCA FPGA image? %d\n", exit_code);
      
      if (exit_code != 0)
      {
          perror("Could not load custom FPGA image.");
          return 1;
      }

		  // Open /dev/mem so we can memmap for FPGA stuff
		  if ((fd = open("/dev/mem", O_RDWR)) < 0)
		  {
			  perror("Could not open /dev/mem");
			  return EXIT_FAILURE;
		  }
		  
	  
			cfg 	= 				mmap(NULL, sysconf(_SC_PAGESIZE), PROT_READ|PROT_WRITE, MAP_SHARED, fd, CFG_FPGA_ADDR);
			sts 	= 				mmap(NULL, sysconf(_SC_PAGESIZE), PROT_READ|PROT_WRITE, MAP_SHARED, fd, STS_FPGA_ADDR);
			gen 	= (int32_t*)	mmap(NULL, 16*sysconf(_SC_PAGESIZE), PROT_READ|PROT_WRITE, MAP_SHARED, fd, GEN_FPGA_ADDR);			
			hst[0] 	= (uint32_t*)	mmap(NULL, 16*sysconf(_SC_PAGESIZE), PROT_READ|PROT_WRITE, MAP_SHARED, fd, HST0_FPGA_ADDR);
			hst[1] 	= (uint32_t*)	mmap(NULL, 16*sysconf(_SC_PAGESIZE), PROT_READ|PROT_WRITE, MAP_SHARED, fd, HST1_FPGA_ADDR);

			close(fd);

		  buf = malloc(65536);
		  //buf2 = malloc(65536);

		  rst = (uint16_t *)cfg + 0; // koppel volatile uint16_t rst aan cfg met offset 0
		  //rst = cfg + 0; // koppel volatile uint16_t rst aan cfg met offset 0

		  /* set sample rate */
		  *(uint16_t *)(cfg + 4) = 4; 

		  /* reset timers and histograms */
		  rst[0] &= ~0x0303; 
		  rst[0] |= 0x0303;

		  /* reset generator */
		  rst[1] &= ~0x8000;
		  rst[1] |= 0x8000;

		  //fall = 50;
		  //rise = 50;

		  iir_params = (uint16_t *)cfg + 88;
		  //iir_params = cfg + 88;
		  iir_params[0] = 6932;
		  iir_params[1] = 65528;
		  iir_params[2] = 58655;

		  iir_limits = (int16_t *)cfg + 94;
		  //iir_limits = cfg + 94;
		  iir_limits[0] = -8192;
		  iir_limits[1] = 8191;

		  /* reset spectrum */
		  // memset(spectrum, 0, 16384);
	}

    //Set signal update interval
    CDataManager::GetInstance()->SetSignalInterval(SIGNAL_UPDATE_INTERVAL);
    CDataManager::GetInstance()->SetParamInterval(SIGNAL_UPDATE_INTERVAL);


    return 0;
}


int rp_app_exit(void)
{
    fprintf(stderr, "Unloading read voltage application\n");

    rpApp_Release();

    return 0;
}


int rp_set_params(rp_app_params_t *p, int len)
{
    return 0;
}


int rp_get_params(rp_app_params_t **p)
{
    return 0;
}


int rp_get_signals(float ***s, int *sig_num, int *sig_len)
{
    return 0;
}



void UpdateSignals(void)
{
    /*float val;
    uint32_t raw;

    //Read data from pin
    rp_AIpinGetValue(0, &val,&raw);

    //Push it to vector
    g_data.erase(g_data.begin());
    g_data.push_back(val);

    //Write data to signal
    for(int i = 0; i < SIGNAL_SIZE_DEFAULT; i++)
    {
        VOLTAGE[i] = g_data[i];
    }*/
	
	STATUS[0] = status[0];
    STATUS[1] = status[1];

    TIMER_STATUS[0] = timer_status[0];
    TIMER_STATUS[1] = timer_status[1];
    TIMER_CONFIG[0] = timer_config[0];
    TIMER_CONFIG[1] = timer_config[1];

    //Write data to signal
    for(int i = 0; i < SIGNAL_SIZE_DEFAULT; i++) 
    {
        HISTOGRAM[i] = g_data[i];
    }	
	/*for(int j = 0; j < STS_SIZE_DEFAULT; j++) 
    {
        STSSTATUS[j] = sts_data[j];
    }*/
}


void UpdateParams(void){}


void OnNewParams(void) {
	
	COMMAND_CODE.Update();
    COMMAND_CHAN.Update();
    COMMAND_DATA.Update();

    int code = (uint8_t)  COMMAND_CODE.Value();
    int chan = (uint8_t)  COMMAND_CHAN.Value();
    uint32_t data = (uint32_t) COMMAND_DATA.Value(); // is uint64_t in mcp-server.c!

    // Print out what commands we receive.
    // Skip this for the update histogram and update timer commands
    // since we get so many of them.
    if (code!=14 && code!=13) {
      fprintf(stderr, "-------------------\n");
      fprintf(stderr, "Command code: %d\n", code);
      fprintf(stderr, "Command chan: %d\n", chan);
      fprintf(stderr, "Command data: %zu\n", data);
    }
	
	if (chan < 0 || chan > 1) {
      fprintf(stderr, "ERROR: Channel must be 0 or 1");
    }
    else if (code==-1) {
        // Nothing to do
    }
	else if(code == 0) // aangepast
	{
		/* reset histogram */
		if(chan == 0)
		{
			rst[0] &= ~0x0001;
			rst[0] |= 0x0001;
			//for(i = 0; i < 4096; ++i) ((volatile uint32_t *)hst[0])[i]; // hst[0][i] = 0; Is dit wel correct? Moet het niet de oude versie zijn?
			for(i = 0; i < 4096; ++i){
				hst[0][i] = 0; 				
			}
		}
		else if(chan == 1)
		{
			rst[0] &= ~0x0100;
			rst[0] |= 0x0100;
			//for(i = 0; i < 4096; ++i) ((volatile uint32_t *)hst[1])[i]; // hst[1][i] = 0; Is dit wel correct? Moet het niet de oude versie zijn?
			for(i = 0; i < 4096; ++i){
				hst[1][i] = 0; 
			} 
		}
	}
	else if(code == 1) // aangepast
	{
		/* reset timer */
		if(chan == 0)
		{
			rst[0] &= ~0x0002;
			rst[0] |= 0x0002;
		}
		else if(chan == 1)
		{
			rst[0] &= ~0x0200;
			rst[0] |= 0x0200;
		}
	}
	else if(code == 3)
	{
		/* reset generator */
		rst[1] &= ~0x8000;
		rst[1] |= 0x8000;
	}
	else if(code == 4)
	{
		/* set sample rate */
		if(data < 4)
		{
			rst[0] &= ~0x0008;
			*(uint16_t *)(cfg + 4) = 4;
		}
		else
		{
			rst[0] |= 0x0008;
			*(uint16_t *)(cfg + 4) = data;
		}
	}
	else if(code == 5)
	{
		/* set negator mode (0 for disabled, 1 for enabled) */
		if(chan == 0)
		{
			if(data == 0)
			{
				rst[0] &= ~0x0010;
			}
			else if(data == 1)
			{
				rst[0] |= 0x0010;
			}
		}
		else if(chan == 1)
		{
			if(data == 0)
			{
				rst[0] &= ~0x1000;
			}
			else if(data == 1)
			{
				rst[0] |= 0x1000;
			}
		}
	}
	else if(code == 6) // was 6
	{
		/* set pha delay */
		if(chan == 0)
		{
			*(uint16_t *)(cfg + 16) = data;
		}
		else if(chan == 1)
		{
			*(uint16_t *)(cfg + 32) = data;
		}
	}
	else if(code == 7) // was 7
	{
		/* set pha min threshold */
		if(chan == 0)
		{
			*(uint16_t *)(cfg + 18) = data;
		}
		else if(chan == 1)
		{
			*(uint16_t *)(cfg + 34) = data;
		}
	}
	else if(code == 8) // was 8
	{
		/* set pha max threshold */
		if(chan == 0)
		{
			*(uint16_t *)(cfg + 20) = data;
		}
		else if(chan == 1)
		{
			*(uint16_t *)(cfg + 36) = data;
		}
	}
	else if(code == 9) // was 9
	{
		/* set timer */
		if(chan == 0)
		{
			*(uint64_t *)(cfg + 8) = ((uint64_t)data)*125000000ULL; // data; Is different in mcp-server.c
		}
		else if(chan == 1)
		{
			*(uint64_t *)(cfg + 24) = ((uint64_t)data)*125000000ULL; // data; Is different in mcp-server.c
		}
	}
	else if(code == 10) // was 10
	{
		/* set timer mode (0 for stop, 1 for running) */
		if(chan == 0)
		{
			if(data == 0)
			{
				rst[0] &= ~0x0004;
			}
			else if(data == 1)
			{
				rst[0] |= 0x0004;
			}
		}
		else if(chan == 1)
		{
			if(data == 0)
			{
				rst[0] &= ~0x0400;
			}
			else if(data == 1)
			{
				rst[0] |= 0x0400;
			}
		}
		else if(chan == 2)
		{
			if(data == 0)
			{
				rst[0] &= ~0x0404;
			}
			else if(data == 1)
			{
				rst[0] |= 0x0404;
			}
		}
	}
	else if(code == 11) // was 11
	{
		/* read status */
		memcpy(buf, (const void *)sts, 36);
		//memcpy(sts_data.data(), buf2, SIGNAL_SIZE_DEFAULT);
		
		//if(send(sock_client, buf, 36, MSG_NOSIGNAL) < 0) break;
		uint64_t data1 = 0;
		uint64_t data2 = 0;
		/* read timer */
		if(chan == 0)
		{
		  data1 = *(uint64_t *)(sts + 12)/125000000ULL;
		  data2 = *(uint64_t *)(cfg + 8)/125000000ULL;
		}
		else if(chan == 1)
		{
		  data1 = *(uint64_t *)(sts + 20)/125000000ULL;
		  data2 = *(uint64_t *)(cfg + 24)/125000000ULL;
		}
		timer_status[chan] = (int) data1;
		timer_config[chan] = (int) data2;

		// fprintf(stderr, "STATUS (%d) / (%d)\n",  (int) data1, (int) data2);

		// Reset status if timer has completed
		if (timer_status[chan] >= timer_config[chan] && status[chan] != 0) {
		  status[chan] = 2;
		}
	}
	else if(code == 12) // was 12
	{
		/* read histogram */
		if(chan == 0)
		{
			memcpy(buf, (const void *)hst[0], 16384);
			memcpy(g_data.data(), buf, 16384);
			
			//if(send(sock_client, buf, 16384, MSG_NOSIGNAL) < 0) break;
		}
		else if(chan == 1)
		{
			memcpy(buf, (const void *)hst[1], 16384);
			memcpy(g_data.data(), buf, 16384);
			//if(send(sock_client, buf, 16384, MSG_NOSIGNAL) < 0) break;
		}
	}	
}


void OnNewSignals(void){}


void PostUpdateSignals(void){}