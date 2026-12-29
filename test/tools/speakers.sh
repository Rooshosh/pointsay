#!/bin/sh
# Firefox plays and hears nothing on a computer without a sound card. This gives it one that is silent, and private to
# the command that follows:  test/tools/speakers.sh npm test
set -eu
home=$(mktemp -d)
export PULSE_SERVER="unix:$home/socket"
# Without a session bus: where PulseAudio already runs, it holds the name there, and a second one gives up without it.
HOME=$home XDG_RUNTIME_DIR=$home DBUS_SESSION_BUS_ADDRESS="unix:path=$home/no-bus" \
  pulseaudio -n --daemonize=no --exit-idle-time=-1 --log-target=stderr \
  --load=module-null-sink --load="module-native-protocol-unix socket=$home/socket auth-anonymous=1" 2>"$home/log" &
sound=$!
# PulseAudio tidies up in that folder as it ends, so it goes first.
trap 'kill $sound 2>/dev/null || true; wait $sound 2>/dev/null || true; rm -rf "$home"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
# The socket is there a moment before PulseAudio is ready, and it can still give up then: ask it.
tries=0
until pactl info >/dev/null 2>&1; do
  tries=$((tries + 1))
  if [ $tries -gt 100 ] || ! kill -0 $sound 2>/dev/null; then
    echo "speakers.sh: PulseAudio did not start:" >&2
    cat "$home/log" >&2
    exit 1
  fi
  sleep 0.1
done
"$@"
