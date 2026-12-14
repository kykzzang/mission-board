#!/usr/bin/env bash
# 매일 미션 점수판 업데이트 스크립트 — LXC 안에서 root로 실행
#
#   Git으로 설치했으면:        mission-board-update
#   새 소스 폴더에서 올리기:   /path/to/new/mission-board/update.sh
#   (또는)                    mission-board-update --from /path/to/new/mission-board
#   백업으로 되돌리기:          mission-board-update --restore [백업파일]
#
# 하는 일: DB 백업 → 새 코드 받기 → Node.js 버전 확인 → 서비스 재시작 → 동작 확인
set -euo pipefail

# 업데이트 중에 이 파일 자체가 바뀌어도 안전하도록 임시 사본으로 다시 실행
if [ -z "${MB_UPDATE_SELF:-}" ]; then
  tmp="$(mktemp /tmp/mission-board-update.XXXXXX)"; cp "$0" "$tmp"
  MB_UPDATE_SELF="$(readlink -f "$0")" exec bash "$tmp" "$@"
fi
trap 'rm -f "$0"' EXIT
export LANG=C.UTF-8 LC_ALL=C.UTF-8 LANGUAGE=   # 없는 로캘로 인한 perl/apt 경고 방지

SERVICE=mission-board
ENV_FILE=/etc/mission-board.env
NODE_MIN="22.13.0"
KEEP_BACKUPS="${KEEP_BACKUPS:-14}"

say()  { printf '\033[1;33m==>\033[0m %s\n' "$*"; }
ok()   { printf '\033[1;32m✔\033[0m %s\n' "$*"; }
die()  { printf '\033[1;31m✖ %s\033[0m\n' "$*" >&2; exit 1; }
version_ge() { [ "$(printf '%s\n%s\n' "$2" "$1" | sort -V | head -n1)" = "$2" ]; }

[ "$(id -u)" -eq 0 ] || die "root로 실행해 주세요"
[ -f "$ENV_FILE" ] || die "$ENV_FILE 이 없어요. 먼저 install.sh 로 설치해 주세요."
# shellcheck disable=SC1090
. "$ENV_FILE"
PORT="${PORT:-3000}"; APP_DIR="${APP_DIR:-/opt/mission-board}"; DATA_DIR="${DATA_DIR:-/var/lib/mission-board}"
BRANCH="${BRANCH:-main}"; REPO_URL="${REPO_URL:-}"
DB="$DATA_DIR/mission.db"; BK="$DATA_DIR/backups"

SELF="$MB_UPDATE_SELF"; SELF_DIR="$(dirname "$SELF")"
FROM=""; RESTORE=""
while [ $# -gt 0 ]; do
  case "$1" in
    --from) FROM="$(readlink -f "${2:?폴더를 적어 주세요}")"; shift 2;;
    --restore) RESTORE="${2:-latest}"; shift $(( $# > 1 ? 2 : 1 ));;
    -h|--help) sed -n '2,10p' "$SELF"; exit 0;;
    *) die "알 수 없는 옵션: $1";;
  esac
done
# 설치 폴더 밖에 있는 update.sh를 실행했다면 그 폴더를 새 소스로 본다
[ -z "$FROM" ] && [ "$SELF_DIR" != "$(readlink -f "$APP_DIR")" ] && FROM="$SELF_DIR"

health() {
  for _ in $(seq 1 20); do
    curl -fsS -o /dev/null "http://127.0.0.1:${PORT}/" 2>/dev/null && return 0
    sleep 0.5
  done
  return 1
}

backup() {
  [ -f "$DB" ] || { ok "아직 DB가 없어 백업을 건너뜀"; return; }
  local out; out="$BK/mission-$(date +%Y%m%d-%H%M%S).db"
  install -d -m 0750 -o missionboard -g missionboard "$BK"
  # 실행 중에도 안전한 온라인 백업 (WAL 포함)
  node --no-warnings -e '
    const { DatabaseSync } = require("node:sqlite");
    const db = new DatabaseSync(process.argv[1]);
    db.exec("VACUUM INTO \x27" + process.argv[2].replace(/\x27/g, "\x27\x27") + "\x27");
  ' "$DB" "$out"
  chown missionboard:missionboard "$out"; chmod 0640 "$out"
  ok "DB 백업: $out"
  ls -1t "$BK"/mission-*.db 2>/dev/null | tail -n +"$((KEEP_BACKUPS + 1))" | xargs -r rm -f
}

if [ -n "$RESTORE" ]; then
  [ "$RESTORE" = latest ] && RESTORE="$(ls -1t "$BK"/mission-*.db 2>/dev/null | head -n1 || true)"
  [ -f "$RESTORE" ] || die "백업 파일을 찾을 수 없어요: ${RESTORE:-없음}"
  say "되돌리기: $RESTORE"
  backup
  systemctl stop "$SERVICE"
  rm -f "$DB-wal" "$DB-shm"
  install -m 0640 -o missionboard -g missionboard "$RESTORE" "$DB"
  systemctl start "$SERVICE"
  health && ok "되돌리기 완료" || die "서버가 응답하지 않아요: journalctl -u $SERVICE -n 50"
  exit 0
fi

# 1) 백업
say "DB 백업"
backup

# 2) 새 코드
OLD_REV="$( [ -d "$APP_DIR/.git" ] && git -C "$APP_DIR" rev-parse --short HEAD || echo '-')"
if [ -n "$FROM" ]; then
  [ -f "$FROM/server.js" ] && [ -d "$FROM/public" ] || die "$FROM 에 server.js가 없어요"
  say "새 파일 복사: $FROM → $APP_DIR"
  rsync -a --delete --exclude '.git/' --exclude 'data/' --exclude 'dist-demo/' --exclude 'node_modules/' "$FROM/" "$APP_DIR/"
elif [ -d "$APP_DIR/.git" ]; then
  say "Git에서 받기 ($BRANCH)"
  git -C "$APP_DIR" fetch -q origin "$BRANCH"
  git -C "$APP_DIR" reset -q --hard "origin/$BRANCH"
  ok "버전: $OLD_REV → $(git -C "$APP_DIR" rev-parse --short HEAD)"
else
  die "새 코드를 받을 곳이 없어요. 새 소스 폴더의 update.sh를 실행하거나 --from 폴더를 지정해 주세요."
fi
chown -R root:root "$APP_DIR"; chmod +x "$APP_DIR/install.sh" "$APP_DIR/update.sh"

# 3) Node.js 확인
if ! command -v node >/dev/null || ! version_ge "$(node -v | tr -d v)" "$NODE_MIN"; then
  say "Node.js 업데이트"
  apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq nodejs >/dev/null
  version_ge "$(node -v | tr -d v)" "$NODE_MIN" || die "Node.js ${NODE_MIN} 이상이 필요해요. install.sh를 다시 실행해 주세요."
fi

# 4) 재시작과 확인
say "서비스 재시작"
systemctl daemon-reload
systemctl restart "$SERVICE"
ln -sf "$APP_DIR/update.sh" /usr/local/bin/mission-board-update
# 컨테이너 콘솔에서 'update' 한 단어로 업데이트 (다른 update 명령이 있으면 건드리지 않음)
if [ ! -e /usr/bin/update ] || [ "$(readlink /usr/bin/update)" = "$APP_DIR/update.sh" ]; then
  ln -sf "$APP_DIR/update.sh" /usr/bin/update
fi
if health; then
  ok "업데이트 완료 — http://$(hostname -I 2>/dev/null | awk '{print $1}'):${PORT}"
else
  journalctl -u "$SERVICE" -n 30 --no-pager || true
  die "서버가 응답하지 않아요. 데이터는 '$BK'에 백업돼 있어요. 되돌리려면: mission-board-update --restore"
fi
