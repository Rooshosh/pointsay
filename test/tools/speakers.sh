#!/bin/sh
# Firefox plays and hears nothing on a computer without a sound card. This gives it one that is silent, and private to
# the command that follows:  test/tools/speakers.sh npm test
set -eu
home=$(mktemp -d)
export PULSE_SERVER="unix:$home/socket"
HOME=$home XDG_RUNTIME_DIR=$home pulseaudio -n --daemonize=no --exit-idle-time=-1 --log-target=null \
  --load=module-null-sink --load="module-native-protocol-unix socket=$home/socket auth-anonymous=1" 2>/dev/null &
sound=$!
trap 'kill $sound 2>/dev/null; rm -rf "$home"' EXIT INT TERM
while [ ! -S "$home/socket" ] && kill -0 $sound 2>/dev/null; do sleep 0.1; done
"$@"
