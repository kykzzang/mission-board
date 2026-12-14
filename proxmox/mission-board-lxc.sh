#!/usr/bin/env bash
# 매일 미션 점수판 — Proxmox VE 호스트용 도우미 스크립트
# Proxmox 호스트 셸에서 root로 실행한다. LXC 만들기부터 설치까지 한 번에 해 준다.
#
#   새로 설치:   bash mission-board-lxc.sh
#   업데이트:    bash mission-board-lxc.sh update <CTID>
#   상태 보기:   bash mission-board-lxc.sh status <CTID>
#   콘솔 자동 로그인 켜기: bash mission-board-lxc.sh autologin <CTID>
#   root 비밀번호(SSH용): bash mission-board-lxc.sh passwd <CTID>
#   도움말:      bash mission-board-lxc.sh help
#
# 질문 없이 설치 (원하는 값만 환경변수로):
#   YES=1 CTID=120 REPO_URL=https://gitea.example/me/mission-board.git bash mission-board-lxc.sh
#
# 환경변수: CTID CT_HOSTNAME CORES RAM SWAP DISK STORAGE TEMPLATE_STORAGE BRIDGE NET GW VLAN
#           PORT REPO_URL BRANCH TZ_NAME ROOT_PW(선택, SSH용) SSH_KEY(공개키 파일)
#           DEBIAN_VERSION(비우면 최신, 예: 12)
#           YES=1(질문 생략) DRY_RUN=1(실행하지 않고 명령만 출력)
set -euo pipefail

APP=mission-board
GH_REPO="${GH_REPO:-kykzzang/mission-board}"
SELF_URL="${SELF_URL:-https://raw.githubusercontent.com/$GH_REPO/main/proxmox/mission-board-lxc.sh}"
SELF_BIN=/usr/local/sbin/mission-board-lxc
# bash -c "$(curl ...)" 로 실행하면 스크립트 파일이 없다 → 소스 폴더도 없음
if [ -n "${BASH_SOURCE[0]:-}" ] && [ -f "${BASH_SOURCE[0]}" ]; then
  SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; ME="bash ${BASH_SOURCE[0]}"
  [ "$(readlink -f "${BASH_SOURCE[0]}")" = "$SELF_BIN" ] && ME=mission-board-lxc
else
  SCRIPT_DIR=/nonexistent; ME=mission-board-lxc
fi
# 이 스크립트가 소스 폴더 안(proxmox/)에 있으면 그 소스를 그대로 LXC에 넣을 수 있다
LOCAL_SRC=""
for d in "$SCRIPT_DIR/.." "$SCRIPT_DIR"; do
  [ -f "$d/server.js" ] && [ -f "$d/install.sh" ] && { LOCAL_SRC="$(cd "$d" && pwd)"; break; }
done

c_y=$'\033[1;33m'; c_g=$'\033[1;32m'; c_r=$'\033[1;31m'; c_b=$'\033[1m'; c_0=$'\033[0m'
say()  { printf '%s==>%s %s\n' "$c_y" "$c_0" "$*"; }
ok()   { printf '%s✔%s %s\n' "$c_g" "$c_0" "$*"; }
die()  { printf '%s✖ %s%s\n' "$c_r" "$*" "$c_0" >&2; exit 1; }
warn() { printf '%s!%s %s\n' "$c_y" "$c_0" "$*"; }
# 바꾸는 명령은 run으로 실행: DRY_RUN=1이면 출력만 한다
run()  {
  if [ -z "${DRY_RUN:-}" ]; then "$@"; return; fi
  { printf '  [dry-run] %q' "$1"; shift; printf ' %q' "$@"; echo; } | sed -E 's#://[^/@ ]+@#://***@#g'   # 토큰은 가린다
}

# 질문: ask 변수이름 "질문" 기본값  (환경변수로 이미 정했거나 YES=1이면 묻지 않는다)
ask() {
  local var="$1" q="$2" def="$3" ans
  if [ -n "${!var:-}" ]; then return; fi
  if [ -n "${YES:-}" ] || [ ! -t 0 ]; then printf -v "$var" '%s' "$def"; return; fi
  read -r -p "  $q [${def:-없음}]: " ans || true
  printf -v "$var" '%s' "${ans:-$def}"
}
# 비밀번호 질문 (화면에 안 보이게, 두 번 확인). 비우면 정하지 않음
ask_pw() {
  local var="$1" a b
  if [ -n "${!var:-}" ] || [ -n "${YES:-}" ] || [ ! -t 0 ]; then return; fi
  while :; do
    read -r -s -p "  ${2:-컨테이너 root 비밀번호}: " a; echo
    [ -z "$a" ] && return
    [ "${#a}" -ge 6 ] || { echo "  6자 이상으로 정해 주세요."; continue; }
    read -r -s -p "  한 번 더: " b; echo
    [ "$a" = "$b" ] && { printf -v "$var" '%s' "$a"; return; }
    echo "  두 번 입력한 값이 달라요."
  done
}
gen_pw() { local p; p="$(tr -dc 'A-HJ-NP-Za-km-z2-9' </dev/urandom 2>/dev/null | head -c 14 || true)"; echo "${p:-$(date +%s%N | sha256sum | head -c 14)}"; }
# Proxmox 웹 콘솔에서 비밀번호 없이 바로 root로 들어가게 (콘솔 getty 자동 로그인)
enable_autologin() {
  if [ -n "${DRY_RUN:-}" ]; then echo "  [dry-run] 콘솔 자동 로그인 설정 (container-getty@1, console-getty)"; return; fi
  pct exec "$1" -- bash -s <<'SH'
set -e
for unit in container-getty@1 console-getty; do
  dir="/etc/systemd/system/$unit.service.d"; mkdir -p "$dir"
  if [ "$unit" = console-getty ]; then tty=console; else tty='tty%I'; fi
  printf '[Service]\nExecStart=\nExecStart=-/sbin/agetty --autologin root --noclear --keep-baud %s 115200,38400,9600 $TERM\n' "$tty" > "$dir/autologin.conf"
done
systemctl daemon-reload
systemctl restart container-getty@1.service console-getty.service 2>/dev/null || true
SH
}
# 컨테이너 root 비밀번호 설정 (명령줄에 비밀번호가 드러나지 않게 표준입력으로)
set_root_pw() {
  if [ -n "${DRY_RUN:-}" ]; then echo "  [dry-run] root 비밀번호 설정 (chpasswd)"; return; fi
  printf 'root:%s\n' "$2" | pct exec "$1" -- chpasswd
}
confirm() {
  [ -n "${YES:-}" ] && return 0
  local ans; read -r -p "  $1 [Y/n]: " ans || true
  [[ ! "$ans" =~ ^[Nn] ]]
}

need_host() {
  [ "$(id -u)" -eq 0 ] || die "Proxmox 호스트에서 root로 실행해 주세요"
  for c in pct pveam pvesh pvesm; do command -v "$c" >/dev/null || die "'$c' 명령이 없어요. Proxmox VE 호스트에서 실행해 주세요"; done
}
ct_exists() { pct status "$1" >/dev/null 2>&1; }
# 컨테이너 안에서 실행. 호스트의 LANG(en_US.UTF-8 등)이 넘어가면 템플릿에 없는 로캘이라
# perl/apt가 locale 경고를 쏟아내므로, 어디에나 있는 C.UTF-8로 고정한다.
cexec() { local id="$1"; shift; pct exec "$id" -- env LANG=C.UTF-8 LC_ALL=C.UTF-8 LANGUAGE= "$@"; }
ct_ip() { cexec "$1" hostname -I 2>/dev/null | awk '{print $1}'; }

usage() {
  if [ -f "${BASH_SOURCE[0]:-}" ]; then sed -n '2,15p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  else echo "사용법: mission-board-lxc [create|update|status|passwd|autologin|help] [CTID]"; fi
}
# 호스트에 mission-board-lxc 명령을 설치/갱신 (bash -c "$(curl ...)" 로 실행했을 때)
install_self() {
  [ "$SCRIPT_DIR" = /nonexistent ] || return 0
  if [ -n "${DRY_RUN:-}" ]; then echo "  [dry-run] $SELF_URL → $SELF_BIN"; return 0; fi
  local t; t="$(mktemp)"
  if curl -fsSL "$SELF_URL" -o "$t" && head -1 "$t" | grep -q '^#!'; then
    install -m 755 "$t" "$SELF_BIN" && ok "호스트에 'mission-board-lxc' 명령을 설치했어요"
  else warn "mission-board-lxc 명령 설치는 건너뛰었어요 ($SELF_URL)"; fi
  rm -f "$t"
}

# 로컬 소스를 압축해서 LXC 안 경로에 풀어 넣는다
push_local_src() {
  local ctid="$1" dest="$2" tmp
  tmp="$(mktemp /tmp/${APP}-src.XXXXXX.tgz)"
  tar czf "$tmp" -C "$LOCAL_SRC" --exclude=./data --exclude=./dist-demo --exclude=./node_modules --exclude=./.git --exclude='*.log' .
  run cexec "$ctid" bash -c "rm -rf '$dest' && mkdir -p '$dest'"
  run pct push "$ctid" "$tmp" "/root/${APP}-src.tgz"
  run cexec "$ctid" bash -c "tar xzf /root/${APP}-src.tgz -C '$dest' && rm -f /root/${APP}-src.tgz"
  rm -f "$tmp"
}

# ---------------------------------------------------------------- 새로 설치
cmd_create() {
  need_host
  install_self
  echo
  echo "${c_b}매일 미션 점수판 — 새 LXC 만들기${c_0}"
  echo "  Enter를 누르면 [ ] 안의 기본값을 써요."
  echo

  local next; next="$(pvesh get /cluster/nextid 2>/dev/null || echo 120)"
  local def_storage def_tstorage
  def_storage="$(pvesm status -content rootdir 2>/dev/null | awk 'NR>1 && $3=="active"{print $1}' | grep -x local-lvm || true)"
  [ -n "$def_storage" ] || def_storage="$(pvesm status -content rootdir 2>/dev/null | awk 'NR>1 && $3=="active"{print $1; exit}')"
  def_tstorage="$(pvesm status -content vztmpl 2>/dev/null | awk 'NR>1 && $3=="active"{print $1}' | grep -x local || true)"
  [ -n "$def_tstorage" ] || def_tstorage="$(pvesm status -content vztmpl 2>/dev/null | awk 'NR>1 && $3=="active"{print $1; exit}')"
  [ -n "$def_storage" ] || die "컨테이너 디스크를 둘 저장소(rootdir)가 없어요"
  [ -n "$def_tstorage" ] || die "템플릿을 둘 저장소(vztmpl)가 없어요"

  ask CTID "컨테이너 ID" "$next"
  ask CT_HOSTNAME "호스트 이름" "$APP"
  ask CORES "CPU 코어 수" "1"
  ask RAM "메모리(MB)" "512"
  ask SWAP "스왑(MB)" "512"
  ask DISK "디스크(GB)" "4"
  ask STORAGE "디스크 저장소" "$def_storage"
  ask TEMPLATE_STORAGE "템플릿 저장소" "$def_tstorage"
  ask BRIDGE "네트워크 브리지" "vmbr0"
  ask NET "IP 주소 (dhcp 또는 192.168.0.50/24)" "dhcp"
  if [ "$NET" != dhcp ]; then ask GW "게이트웨이" ""; fi
  ask VLAN "VLAN 태그 (없으면 비움)" ""
  ask PORT "서비스 포트" "3000"
  ask TZ_NAME "시간대" "Asia/Seoul"
  ask_pw ROOT_PW "root 비밀번호 (SSH용, 콘솔은 자동 로그인이라 Enter로 건너뛰어도 돼요)"
  ask SSH_KEY "SSH 공개키 파일 (선택, 예: /root/.ssh/id_ed25519.pub)" ""
  if [ -n "${SSH_KEY:-}" ]; then [ -f "$SSH_KEY" ] || die "SSH 공개키 파일이 없어요: $SSH_KEY"; fi

  if [ -n "$LOCAL_SRC" ] && [ -z "${REPO_URL:-}" ]; then
    echo "  소스 가져올 곳: 비워 두면 이 폴더($LOCAL_SRC)를 그대로 넣어요."
    ask REPO_URL "Git 저장소 주소 (Gitea 미러 등, 선택)" ""
  else
    ask REPO_URL "Git 저장소 주소" "https://github.com/$GH_REPO.git"
  fi
  ask BRANCH "브랜치" "main"
  [ -n "$REPO_URL" ] || [ -n "$LOCAL_SRC" ] || die "소스가 없어요. REPO_URL을 지정하거나 소스 폴더의 proxmox/ 에서 실행해 주세요"

  [[ "$CTID" =~ ^[0-9]+$ ]] || die "컨테이너 ID는 숫자예요"
  [[ "$PORT" =~ ^[0-9]+$ ]] || die "포트는 숫자예요"
  ct_exists "$CTID" && die "컨테이너 $CTID 이(가) 이미 있어요. 업데이트는: $ME update $CTID"
  if [ "$NET" != dhcp ]; then [[ "$NET" == */* ]] || die "IP는 192.168.0.50/24 처럼 /숫자까지 적어 주세요"; fi

  local net0="name=eth0,bridge=$BRIDGE,ip=$NET"
  [ -n "${GW:-}" ] && net0+=",gw=$GW"
  [ -n "${VLAN:-}" ] && net0+=",tag=$VLAN"
  local src_desc; if [ -n "$REPO_URL" ]; then src_desc="Git: ${REPO_URL//:*@/://***@} ($BRANCH)"; else src_desc="로컬 폴더: $LOCAL_SRC"; fi

  echo
  echo "${c_b}설정 확인${c_0}"
  printf '  %-10s %s\n' "ID" "$CTID" "이름" "$CT_HOSTNAME" "CPU/메모리" "${CORES}코어 / ${RAM}MB (스왑 ${SWAP}MB)" \
    "디스크" "$STORAGE ${DISK}GB" "네트워크" "$net0" "포트" "$PORT" "시간대" "$TZ_NAME" "소스" "$src_desc" \
    "콘솔" "자동 로그인 (비밀번호 없이)" "root 암호" "$([ -n "${ROOT_PW:-}" ] && echo '입력한 비밀번호' || echo '없음')" \
    "SSH 키" "${SSH_KEY:-없음}"
  echo
  confirm "이대로 만들까요?" || die "취소했어요"

  # 1) 템플릿: 이 Proxmox가 내려받을 수 있는 가장 최신 Debian (DEBIAN_VERSION=12 처럼 고정 가능)
  say "Debian 템플릿 확인"
  pveam update >/dev/null 2>&1 || true
  local tmpl
  tmpl="$(pveam available --section system 2>/dev/null | awk '{print $2}' \
    | grep -E "^debian-${DEBIAN_VERSION:-[0-9]+}-standard_.*_amd64\.tar\.(zst|gz|xz)$" | sort -V | tail -n1 || true)"
  [ -n "$tmpl" ] || die "Debian ${DEBIAN_VERSION:-} 템플릿을 찾지 못했어요 (pveam available --section system 확인)"
  if pveam list "$TEMPLATE_STORAGE" 2>/dev/null | grep -q "$tmpl"; then ok "템플릿 있음: $tmpl"
  else say "템플릿 내려받기: $tmpl"; run pveam download "$TEMPLATE_STORAGE" "$tmpl"; fi

  # 2) 컨테이너 생성
  say "컨테이너 $CTID 만들기"
  run pct create "$CTID" "$TEMPLATE_STORAGE:vztmpl/$tmpl" \
    --hostname "$CT_HOSTNAME" --cores "$CORES" --memory "$RAM" --swap "$SWAP" \
    --rootfs "$STORAGE:$DISK" --net0 "$net0" \
    --unprivileged 1 --features nesting=1 --onboot 1 --tags "$APP" \
    --description "매일 미션 점수판 (포트 $PORT)" \
    ${SSH_KEY:+--ssh-public-keys "$SSH_KEY"}
  run pct start "$CTID"
  sleep 2
  enable_autologin "$CTID"
  if [ -n "${ROOT_PW:-}" ]; then set_root_pw "$CTID" "$ROOT_PW"; fi

  # 3) 네트워크 기다리기
  say "네트워크 기다리는 중"
  if [ -z "${DRY_RUN:-}" ]; then
    local i
    for i in $(seq 1 45); do
      cexec "$CTID" getent hosts deb.debian.org >/dev/null 2>&1 && break
      [ "$i" = 45 ] && die "컨테이너에서 인터넷에 연결되지 않아요 (브리지/IP/게이트웨이/DNS 확인)"
      sleep 2
    done
  fi
  ok "네트워크 연결됨"
  run cexec "$CTID" bash -c "ln -sf /usr/share/zoneinfo/$TZ_NAME /etc/localtime && echo '$TZ_NAME' > /etc/timezone"

  # 4) 소스 넣기
  if [ -n "$REPO_URL" ]; then
    say "Git에서 소스 받기"
    run cexec "$CTID" env DEBIAN_FRONTEND=noninteractive bash -c "apt-get update -qq && apt-get install -y -qq git ca-certificates >/dev/null"
    run cexec "$CTID" env REPO_URL="$REPO_URL" BRANCH="$BRANCH" bash -c 'rm -rf /root/mission-board && git clone -q --depth 1 -b "$BRANCH" "$REPO_URL" /root/mission-board'
  else
    say "로컬 소스 넣기: $LOCAL_SRC"
    push_local_src "$CTID" /root/mission-board
  fi

  # 5) 설치
  say "설치 (install.sh)"
  run cexec "$CTID" env PORT="$PORT" REPO_URL="$REPO_URL" BRANCH="$BRANCH" TZ_NAME="$TZ_NAME" bash /root/mission-board/install.sh

  local ip; ip="$( [ -n "${DRY_RUN:-}" ] && echo '<IP>' || ct_ip "$CTID")"
  echo
  ok "완료!"
  cat <<EOF

  접속 주소:  ${c_b}http://${ip:-<IP>}:${PORT}${c_0}
  업데이트:   $ME update $CTID
  상태 보기:  $ME status $CTID
  콘솔:       Proxmox 웹 → $CTID → Console (비밀번호 없이 바로 root)
  SSH용 root 비밀번호가 필요하면: $ME passwd $CTID

  휴대폰에서 처음 열고 "가족 만들기"를 누르면 시작돼요.
  밖에서도 쓰려면 HTTPS 리버스 프록시(Nginx Proxy Manager, Caddy, Cloudflare Tunnel 등)를 앞에 두세요.
EOF
}

# ---------------------------------------------------------------- 업데이트
cmd_update() {
  need_host
  local ctid="${1:-${CTID:-}}"
  [ -n "$ctid" ] || die "컨테이너 ID를 적어 주세요: $ME update <CTID>"
  ct_exists "$ctid" || die "컨테이너 $ctid 이(가) 없어요"
  [ "$(pct status "$ctid" | awk '{print $2}')" = running ] || { say "컨테이너 시작"; run pct start "$ctid"; sleep 3; }
  cexec "$ctid" test -f /etc/mission-board.env || die "컨테이너 $ctid 에 미션 점수판이 설치돼 있지 않아요"

  if cexec "$ctid" test -d /opt/mission-board/.git; then
    say "Git에서 최신 버전 받기"
    run cexec "$ctid" mission-board-update
    # 예전에 설치한 컨테이너에도 콘솔용 'update' 명령 만들기
    run cexec "$ctid" bash -c '[ -e /usr/bin/update ] || ln -s /opt/mission-board/update.sh /usr/bin/update'
  elif [ -n "$LOCAL_SRC" ]; then
    say "로컬 소스로 업데이트: $LOCAL_SRC"
    push_local_src "$ctid" /root/mission-board-new
    run cexec "$ctid" bash /root/mission-board-new/update.sh
  else
    die "이 컨테이너는 Git으로 설치되지 않았어요. 소스 폴더의 proxmox/ 에서 이 스크립트를 실행해 주세요"
  fi
  ok "업데이트 끝 — http://$(ct_ip "$ctid"):$(cexec "$ctid" bash -c '. /etc/mission-board.env; echo $PORT')"
}

# ---------------------------------------------------------------- 콘솔 자동 로그인 (이미 만든 컨테이너용)
cmd_autologin() {
  need_host
  local ctid="${1:-${CTID:-}}"
  [ -n "$ctid" ] || die "컨테이너 ID를 적어 주세요: $ME autologin <CTID>"
  ct_exists "$ctid" || die "컨테이너 $ctid 이(가) 없어요"
  [ "$(pct status "$ctid" | awk '{print $2}')" = running ] || { say "컨테이너 시작"; run pct start "$ctid"; sleep 3; }
  enable_autologin "$ctid"
  ok "컨테이너 $ctid 콘솔 자동 로그인을 켰어요. Proxmox 웹 → $ctid → Console 을 다시 열어 보세요."
}

# ---------------------------------------------------------------- root 비밀번호
cmd_passwd() {
  need_host
  local ctid="${1:-${CTID:-}}"
  [ -n "$ctid" ] || die "컨테이너 ID를 적어 주세요: $ME passwd <CTID>"
  ct_exists "$ctid" || die "컨테이너 $ctid 이(가) 없어요"
  [ "$(pct status "$ctid" | awk '{print $2}')" = running ] || { say "컨테이너 시작"; run pct start "$ctid"; sleep 3; }
  ask_pw ROOT_PW
  local gen=""; if [ -z "${ROOT_PW:-}" ]; then ROOT_PW="$(gen_pw)"; gen=1; fi
  set_root_pw "$ctid" "$ROOT_PW"
  ok "컨테이너 $ctid root 비밀번호를 바꿨어요"
  [ -n "$gen" ] && echo "  새 비밀번호: ${c_b}${ROOT_PW}${c_0}  (지금 적어 두세요)"
  echo "  Proxmox 웹 → $ctid → Console 에서 root 로 로그인하면 돼요."
}

# ---------------------------------------------------------------- 상태
cmd_status() {
  need_host
  local ctid="${1:-${CTID:-}}"
  [ -n "$ctid" ] || die "컨테이너 ID를 적어 주세요: $ME status <CTID>"
  ct_exists "$ctid" || die "컨테이너 $ctid 이(가) 없어요"
  pct status "$ctid"
  cexec "$ctid" bash -c '
    . /etc/mission-board.env 2>/dev/null || { echo "미션 점수판이 설치돼 있지 않아요"; exit 1; }
    echo "서비스: $(systemctl is-active mission-board)"
    echo "주소:   http://$(hostname -I | awk "{print \$1}"):$PORT"
    [ -d "$APP_DIR/.git" ] && echo "버전:   $(git -C "$APP_DIR" log -1 --format="%h %ci %s")"
    echo "DB:     $(du -h "$DATA_DIR/mission.db" 2>/dev/null | cut -f1 || echo 없음)"
    echo "백업:   $(ls "$DATA_DIR/backups" 2>/dev/null | wc -l)개 ($DATA_DIR/backups)"'
}

case "${1:-create}" in
  create|install) shift || true; cmd_create "$@";;
  update|upgrade) shift; cmd_update "$@";;
  status) shift; cmd_status "$@";;
  passwd|password) shift; cmd_passwd "$@";;
  autologin) shift; cmd_autologin "$@";;
  help|-h|--help) usage;;
  *) usage; exit 1;;
esac
