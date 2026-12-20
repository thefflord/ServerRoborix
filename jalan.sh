#!/data/data/com.termux/files/usr/bin/bash
# Menyalakan server Roborix + tunnel, lalu mengumumkan alamat barunya ke game lewat ntfy.sh.
# Harus SAMA dengan DEFAULT_TOPIC di MainActivity.java. Jaga kerahasiaannya.
TOPIC="roborix-hlsxvxgv3t5c"

cd "$(dirname "$0")" || exit 1
pkill node 2>/dev/null
pkill cloudflared 2>/dev/null
termux-wake-lock 2>/dev/null

node server.js &
sleep 2

while true; do
  : > "$HOME/cf.log"
  cloudflared tunnel --protocol http2 --edge-ip-version 4 --url http://localhost:3000 > "$HOME/cf.log" 2>&1 &
  CF=$!

  URL=""
  for i in $(seq 1 60); do
    URL=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$HOME/cf.log" | grep -v '^https://api\.' | head -1)
    [ -n "$URL" ] && break
    sleep 1
  done

  if [ -n "$URL" ]; then
    # tunggu sampai alamat benar-benar aktif (maks 30 detik)
    for i in $(seq 1 10); do
      curl -s --max-time 5 "$URL/ping" | grep -q '"ok":true' && break
      sleep 3
    done
    echo "ALAMAT SERVER: $URL"
    curl -s -d "$URL" "https://ntfy.sh/$TOPIC" > /dev/null
  else
    echo "Alamat tunnel belum muncul, mencoba ulang..."
  fi

  n=0
  while kill -0 "$CF" 2>/dev/null; do
    sleep 10
    n=$((n + 1))
    # umumkan ulang tiap 20 menit supaya tidak kedaluwarsa di ntfy
    if [ $((n % 120)) -eq 0 ] && [ -n "$URL" ]; then
      curl -s -d "$URL" "https://ntfy.sh/$TOPIC" > /dev/null
    fi
  done
  echo "Tunnel putus, memulai ulang..."
  sleep 3
done
