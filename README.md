# RedPitayaMCA
Multichannel Pulse height analyzer for Red Pitaya

This repository contains a set of files that can be used to run the multichannel Pulse Height Analyzer of [Pavel Demin](https://pavel-demin.github.io/red-pitaya-notes/mcpha/) on a Red Pitaya Gen 2 board. Important to mention is that the scope part is not integrated in this set of files. This works is only an adaption to make (part of) his software work on the Red Pitaya gen 2 board.

This software is tested on a [STEMlab 125-14 PRO Gen 2](https://redpitaya.com/stemlab-125-14-gen2/). The installed version of the operating system is [3.00-57](https://redpitaya.com/rtd-iframe/?iframe=https://redpitaya.readthedocs.io/en/latest/developerGuide/hardware/hardware.html).

How to make this software work:
1) Log in with SSH to your Red Pitaya

	ssh root@rp-xxxxxx.local

2) Copy the files to your Red Pitaya by cloning this repository

	git clone https://github.com/barthuyck/RedPitayaMCA.git
	
	
Option 1: remote controlled user interface:

3) Compile the server with "make" in the "/remote/server" directory.

4) Move one directory up and start the software with "start.sh". De FPGA image will be loaded and the server started. In case it is not working:
	a) is our OS writable? if not: 
	
		$ rw
	
	b) is the script exceutable? if not: 
	
		$ chmod -x ./start.sh
		
	c) Verify the directories. Can all files be found?

5) Copy the "client" files to your computer. These files contain the original client files from [Pavel Demin](https://pavel-demin.github.io/red-pitaya-notes/mcpha/) and are not adapted. I only used and tested the Python version.

6) Install the necessary python libraries in a virtual environment.

	sudo apt-get install python3-numpy python3-matplotlib python3-pyqt6
	
7) Run python3 mcpha.py. Be aware: only the two histogram tabs will work! 

Option 2: use the webapp.

8) Move the files in the webapp directory [to the appropriate directory](https://redpitaya.readthedocs.io/en/latest/developerGuide/software/app_development/webapp/firstApp.html):

		$ cd /opt/redpitaya/www/apps	
	
		$ cp -r /root/RedPitayaMCA/webapp/ ./mcpha
	
		$ cd mcpha
	
9) Build the c-code (Remark, in case you moved the FPGA-image to an other directory, adapt the c-code. To do this search for the line with the word "fpgautil")

		$ make INSTALL_DIR=/opt/redpitaya
	
10) Go the the webserver and click on the application. I should work.


known issues / features':
- The scope and generator of the python UI are not working. This is intended.
- The 'save figure' button is not working in the webUI.
