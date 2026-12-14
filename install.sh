#!/usr/bin/env bash
# 매일 미션 점수판 설치 스크립트 — Proxmox LXC(Debian 12·13 / Ubuntu 22.04+) 안에서 root로 실행
#
#   소스 폴더 안에서:      ./install.sh
#   Git 저장소에서 받기:   REPO_URL=https://github.com/<you>/mission-board.git ./install.sh
#
# 바꿀 수 있는 값 (환경변수): PORT(3000) APP_DIR(/opt/mission-board) DATA_DIR(/var/lib/mission-board)
set -euo pipefail
export LANG=C.UTF-8 LC_ALL=C.UTF-8 LANGUAGE=   # 없는 로캘로 인한 perl/apt 경고 방지

PORT="${PORT:-3000}"
APP_DIR="${APP_DIR:-/opt/mission-board}"
DATA_DIR="${DATA_DIR:-/var/lib/mission-board}"
REPO_URL="${REPO_URL:-}"
BRANCH="${BRANCH:-main}"
SERVICE=mission-board
APP_USER=missionboard
ENV_FILE=/etc/mission-board.env
NODE_MAJOR=22
NODE_MIN="22.13.0"   # node:sqlite가 플래그 없이 동작하는 최소 버전
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

say()  { printf '\033[1;33m==>\033[0m %s\n' "$*"; }
ok()   { printf '\033[1;32m✔\033[0m %s\n' "$*"; }
die()  { printf '\033[1;31m✖ %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "root로 실행해 주세요 (sudo ./install.sh)"
[ -r /etc/os-release ] && . /etc/os-release
case "${ID:-}${ID_LIKE:-}" in *debian*|*ubuntu*) ;; *) die "Debian 또는 Ubuntu LXC에서 실행해 주세요 (현재: ${PRETTY_NAME:-알 수 없음})";; esac
command -v systemctl >/dev/null && [ -d /run/systemd/system ] || die "systemd가 필요해요. Debian/Ubuntu LXC 템플릿을 써 주세요."
[[ "$PORT" =~ ^[0-9]+$ ]] || die "PORT는 숫자여야 해요"

version_ge() { [ "$(printf '%s\n%s\n' "$2" "$1" | sort -V | head -n1)" = "$2" ]; }

# 1) 기본 패키지
say "기본 패키지 설치"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq ca-certificates curl gnupg rsync >/dev/null
[ -n "$REPO_URL" ] && apt-get install -y -qq git >/dev/null

# 2) Node.js 22
if command -v node >/dev/null && version_ge "$(node -v | tr -d v)" "$NODE_MIN"; then
  ok "Node.js $(node -v) 이미 설치됨"
else
  say "Node.js ${NODE_MAJOR} 설치 (NodeSource)"
  install -d -m 0755 /etc/apt/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_${NODE_MAJOR}.x nodistro main" > /etc/apt/sources.list.d/nodesource.list
  apt-get update -qq
  apt-get install -y -qq nodejs >/dev/null
  version_ge "$(node -v | tr -d v)" "$NODE_MIN" || die "Node.js ${NODE_MIN} 이상이 필요해요 (설치됨: $(node -v))"
  ok "Node.js $(node -v) 설치 완료"
fi
NODE_BIN="$(command -v node)"

# 3) 실행 계정과 폴더
id -u "$APP_USER" >/dev/null 2>&1 || useradd --system --home-dir "$DATA_DIR" --no-create-home --shell /usr/sbin/nologin "$APP_USER"
install -d -m 0750 -o "$APP_USER" -g "$APP_USER" "$DATA_DIR" "$DATA_DIR/backups"
install -d -m 0755 "$APP_DIR"

# 4) 프로그램 파일
if [ -n "$REPO_URL" ]; then
  say "Git에서 받기: $REPO_URL ($BRANCH)"
  if [ -d "$APP_DIR/.git" ]; then git -C "$APP_DIR" fetch -q origin "$BRANCH" && git -C "$APP_DIR" reset -q --hard "origin/$BRANCH"
  else rm -rf "$APP_DIR" && git clone -q --depth 1 -b "$BRANCH" "$REPO_URL" "$APP_DIR"; fi
elif [ "$SRC" != "$APP_DIR" ]; then
  [ -f "$SRC/server.js" ] && [ -d "$SRC/public" ] || die "server.js가 있는 폴더에서 실행하거나 REPO_URL을 지정해 주세요"
  say "파일 복사: $SRC → $APP_DIR"
  rsync -a --delete --exclude '.git/' --exclude 'data/' --exclude 'dist-demo/' --exclude 'node_modules/' "$SRC/" "$APP_DIR/"
fi
chown -R root:root "$APP_DIR"
chmod +x "$APP_DIR/install.sh" "$APP_DIR/update.sh"
ln -sf "$APP_DIR/update.sh" /usr/local/bin/mission-board-update
# 컨테이너 콘솔에서 'update' 한 단어로 업데이트 (다른 update 명령이 있으면 건드리지 않음)
if [ ! -e /usr/bin/update ] || [ "$(readlink /usr/bin/update)" = "$APP_DIR/update.sh" ]; then
  ln -sf "$APP_DIR/update.sh" /usr/bin/update
fi

# 5) 설정 파일 (이미 있으면 그대로 둠)
if [ ! -f "$ENV_FILE" ]; then
  cat > "$ENV_FILE" <<EOF
# 매일 미션 점수판 설정 — 바꾼 뒤: systemctl restart $SERVICE
PORT=$PORT
DATA_DIR=$DATA_DIR
APP_DIR=$APP_DIR
REPO_URL=$REPO_URL
BRANCH=$BRANCH
TZ=${TZ_NAME:-Asia/Seoul}
EOF
  chmod 0644 "$ENV_FILE"
  ok "설정 파일 생성: $ENV_FILE"
else
  ok "기존 설정 파일 유지: $ENV_FILE"
  # shellcheck disable=SC1090
  . "$ENV_FILE"
fi

# 6) systemd 서비스
cat > /etc/systemd/system/$SERVICE.service <<EOF
[Unit]
Description=Mission board (매일 미션 점수판)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$APP_USER
Group=$APP_USER
EnvironmentFile=$ENV_FILE
WorkingDirectory=$APP_DIR
ExecStart=$NODE_BIN --no-warnings $APP_DIR/server.js
Restart=on-failure
RestartSec=3
NoNewPrivileges=true
UMask=0027

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable -q "$SERVICE"
systemctl restart "$SERVICE"

# 7) 동작 확인
say "서버 시작 확인"
for _ in $(seq 1 20); do
  curl -fs -o /dev/null "http://127.0.0.1:${PORT}/" && break
  sleep 0.5
done
if ! curl -fsS -o /dev/null "http://127.0.0.1:${PORT}/"; then
  journalctl -u "$SERVICE" -n 30 --no-pager || true
  die "서버가 응답하지 않아요. 위 로그를 확인해 주세요."
fi

IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
ok "설치 완료"
cat <<EOF

  접속 주소:   http://${IP:-<LXC IP>}:${PORT}
  데이터:      $DATA_DIR  (mission.db, secret.key, backups/)
  설정:        $ENV_FILE
  로그 보기:   journalctl -u $SERVICE -f
  업데이트:    update  (컨테이너 콘솔에서)

  휴대폰에서 쓸 때는 HTTPS 리버스 프록시(예: Caddy, Nginx Proxy Manager)를 앞에 두는 걸 권해요.
EOF
