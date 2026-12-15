#! /bin/sh

apps_dir=/root/RedPitayaMCA/server

fpgautil -b ./mcpha.bit.bin

$apps_dir/mcp-server &

