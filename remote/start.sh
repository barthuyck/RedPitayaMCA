#! /bin/sh


MODEL=$(/opt/redpitaya/bin/monitor -f)
fpga_dir=/root/RedPitayaMCA/fpga/$MODEL
apps_dir=/root/RedPitayaMCA/remote/server

fpgautil -b $fpga_dir/mcpha.bit.bin

$apps_dir/mcp-server &

