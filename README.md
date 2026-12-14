# 매일 미션 점수판

자녀가 매일 한 일(미션)을 적고, 부모가 점수를 주는 모바일 웹서비스입니다.
점수를 모아 부모가 정한 목표를 채우면 약속한 상품을 받습니다.

## 빠른 설치 (Proxmox 호스트 셸에서 한 줄)

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/kykzzang/mission-board/main/proxmox/mission-board-lxc.sh)"
```

새 LXC를 만들고 GitHub 소스로 설치합니다. 호스트에는 `mission-board-lxc` 명령도 함께 설치됩니다.
질문에 Enter만 누르면 기본값(다음 빈 ID, 최신 Debian, 1코어, 512MB, 4GB, DHCP, 포트 3000)으로 진행됩니다.
질문 없이 만들려면 앞에 `YES=1 CTID=120 NET=192.168.0.50/24 GW=192.168.0.1` 처럼 원하는 값을 붙이세요.
다른 저장소(예: Gitea 미러)에서 받으려면 `REPO_URL=https://.../mission-board.git` 를 붙이세요.

업데이트: Proxmox 웹에서 컨테이너 → Console을 열고 `update` 를 치면 됩니다 (DB 자동 백업).

호스트 셸에서는:

```bash
mission-board-lxc update 120      # 앱 업데이트 (DB 자동 백업)
mission-board-lxc status 120      # 상태·주소·버전·백업 개수
mission-board-lxc autologin 120   # 콘솔 자동 로그인 켜기
```


## 실행

Node.js 22.13 이상이 필요합니다. 설치할 패키지는 없습니다(내장 `node:sqlite` 사용).

```bash
npm start            # http://localhost:3000
PORT=8080 npm start  # 포트 바꾸기
```

| 환경변수 | 기본값 | 설명 |
|---|---|---|
| `PORT` | 3000 | 서버 포트 |
| `DATA_DIR` | `./data` | SQLite DB와 서명 키 저장 위치 (백업 대상) |
| `SECRET` | 자동 생성 | 로그인 토큰 서명 키 |

배포할 때는 HTTPS 리버스 프록시(예: Caddy, Nginx) 뒤에 두고, `data/` 폴더를 영구 디스크에 두세요.

## Proxmox LXC에 설치

### 가장 쉬운 방법: 도우미 스크립트 (Proxmox 호스트 셸에서)

`proxmox/mission-board-lxc.sh`가 최신 Debian 템플릿(지금은 13) 받기 → LXC 만들기 → 소스 넣기 → 설치까지 한 번에 합니다.
질문(ID, 메모리, 디스크, IP, 포트, 소스 주소)에 Enter만 눌러도 기본값으로 진행됩니다.

```bash
# 방법 A) 이 소스 폴더를 호스트에 두고 실행 — 폴더 그대로 LXC에 넣음
bash mission-board/proxmox/mission-board-lxc.sh

# 방법 B) Git 저장소(예: Gitea 미러)에서 받아 설치 — 이후 업데이트도 Git으로
REPO_URL=https://<gitea주소>/<계정>/mission-board.git bash mission-board-lxc.sh

# 질문 없이 (원하는 값만 지정)
YES=1 CTID=120 NET=192.168.0.50/24 GW=192.168.0.1 REPO_URL=... bash mission-board-lxc.sh

# 실제로 만들지 않고 실행될 명령만 보기
DRY_RUN=1 bash mission-board-lxc.sh
```

설치 후 관리:

```bash
bash mission-board-lxc.sh update 120   # 업데이트 (Git 설치면 git, 아니면 이 폴더의 소스로)
bash mission-board-lxc.sh status 120   # 서비스 상태, 주소, 버전, DB·백업 크기
bash mission-board-lxc.sh autologin 120  # 이미 만든 컨테이너에 콘솔 자동 로그인 켜기
bash mission-board-lxc.sh passwd 120   # 컨테이너 root 비밀번호 정하기 (SSH용)
```

| 환경변수 | 기본값 | 설명 |
|---|---|---|
| `CTID` | 다음 빈 번호 | 컨테이너 ID |
| `CT_HOSTNAME` | mission-board | 호스트 이름 |
| `CORES` / `RAM` / `SWAP` / `DISK` | 1 / 512 / 512 / 4 | CPU, 메모리(MB), 스왑(MB), 디스크(GB) |
| `STORAGE` / `TEMPLATE_STORAGE` | local-lvm / local | 디스크 저장소, 템플릿 저장소 |
| `BRIDGE` / `NET` / `GW` / `VLAN` | vmbr0 / dhcp / - / - | 네트워크 (`NET`는 `dhcp` 또는 `192.168.0.50/24`) |
| `PORT` / `TZ_NAME` | 3000 / Asia/Seoul | 서비스 포트, 시간대 |
| `DEBIAN_VERSION` | 최신 | 템플릿 Debian 버전 고정 (예: `12`) |
| `REPO_URL` / `BRANCH` | - / main | Git 소스 (비공개면 `https://계정:토큰@...`) |
| `ROOT_PW` / `SSH_KEY` | - / - | SSH용 root 비밀번호, SSH 공개키 파일 (콘솔은 자동 로그인) |

컨테이너는 비특권(unprivileged), `nesting=1`, 부팅 시 자동 시작으로 만들어집니다.
Proxmox 웹 → 컨테이너 → Console을 누르면 비밀번호 없이 바로 root로 들어가도록 콘솔 자동 로그인을 켜 둡니다.
SSH로 들어가려면 설치할 때 root 비밀번호를 넣거나(`ROOT_PW`), `SSH_KEY=공개키파일`로 키를 넣으세요.

### 직접 하는 방법

#### 1. 컨테이너 만들기 (Proxmox 호스트 셸)

```bash
pveam update && pveam available --section system | grep debian   # 받을 수 있는 템플릿 이름 확인
pveam download local debian-13-standard_13.1-2_amd64.tar.zst      # 위에서 본 이름으로
pct create 120 local:vztmpl/debian-13-standard_13.1-2_amd64.tar.zst \
  --hostname mission-board --memory 512 --cores 1 --rootfs local-lvm:4 \
  --net0 name=eth0,bridge=vmbr0,ip=dhcp --unprivileged 1 --features nesting=1 --onboot 1
pct start 120
```

512MB 메모리, 4GB 디스크면 충분합니다.

#### 2. 소스 넣고 설치

GitHub 같은 Git 저장소에 올려 두었다면 (LXC 안에서):

```bash
apt-get update && apt-get install -y git
git clone https://github.com/<you>/mission-board.git /root/mission-board
cd /root/mission-board && REPO_URL=https://github.com/<you>/mission-board.git ./install.sh
```

Git 없이 파일로 넣으려면 (Proxmox 호스트에서):

```bash
tar czf mission-board.tgz mission-board
pct push 120 mission-board.tgz /root/mission-board.tgz
pct exec 120 -- bash -c "cd /root && tar xzf mission-board.tgz && cd mission-board && ./install.sh"
```

`install.sh`가 하는 일: Node.js 22 설치(NodeSource) → `missionboard` 시스템 계정 생성 →
`/opt/mission-board`에 복사 → `/etc/mission-board.env` 설정 → systemd 서비스 등록·시작 → 동작 확인.
포트를 바꾸려면 `PORT=8080 ./install.sh`.

#### 3. 업데이트

```bash
mission-board-update                          # Git으로 설치한 경우: 최신 코드 받기
/root/mission-board-new/update.sh             # 새 소스 폴더를 넣은 경우: 그 폴더의 update.sh 실행
mission-board-update --restore                # 문제가 생기면 가장 최근 DB 백업으로 되돌리기
```

업데이트할 때마다 먼저 DB를 `/var/lib/mission-board/backups/`에 백업합니다(최근 14개 보관).

#### 4. 휴대폰에서 쓰기

같은 와이파이에서는 `http://<LXC IP>:3000`으로 바로 열 수 있습니다.
밖에서도 쓰려면 Nginx Proxy Manager, Caddy, Cloudflare Tunnel 같은 HTTPS 프록시를 앞에 두세요.
휴대폰 브라우저에서 "홈 화면에 추가"를 누르면 앱처럼 쓸 수 있습니다.

## 체험판 (서버 없이)

```bash
scripts/build-demo.sh   # dist-demo/ 생성
```

`dist-demo/`는 서버 없이 브라우저 안에서만 돌아가는 체험판입니다. 데이터는 그 기기 브라우저에만 저장됩니다.

## 사용 흐름

1. **부모**: "가족 만들기" → 부모 PIN 4자리 → 6자리 **가족 코드** 발급
   - 이어서(또는 나중에 설정에서) 한글이 들어간 **가족 이름**을 정하면, 코드를 몰라도 이름만으로 들어올 수 있음
   - 가족 이름은 다른 가족과 겹칠 수 없고, 들어올 때 띄어쓰기와 영문 대소문자는 무시하고 찾음 (예: `행복한 콩이네` = `행복한콩이네`)
2. **부모 · 설정**: 아이 추가(별명, 그림, PIN은 선택). 아이마다 "매일 미션" 판이 자동으로 생기고, 판을 더 만들거나(공부·집안일 등) 쉬게 할 수 있음. 미션 판은 미션의 종류(분류)이고, 점수는 판과 상관없이 아이 총점 하나로 모임
3. **아이**: 가족 이름이나 코드 입력 → 자기 이름 선택 → (PIN) → 오늘 한 일을 원하는 만큼 등록
   - 입력칸 아래 "전에 했던 미션"에서 본인이 전에 등록한 미션을 눌러 바로 다시 등록 (미션 판별, 최근 순 최대 30개, 그날 이미 등록한 것은 ✓ 표시)
4. **부모 · 오늘**: 미션을 눌러 고르고 +1/+2/+3/+5 또는 직접 입력
   - 1개만 골라 개별로 주거나, 여러 개(또는 "모두 선택")를 골라 한꺼번에 줄 수 있음
   - 같은 미션에 하루 여러 번 줄 수 있고, 칩의 ×로 취소
   - 맨 위 "보너스 점수 주기"로 미션과 상관없는 점수 (음수도 가능). 미션 등록은 아이만 함
5. **부모 · 목표·상품**: 아이별로 목표를 여러 개 등록(목표 점수 + 상품 + 시작일). 각 목표는 시작일부터 모은 점수로 채워지고, 달성하면 "선물을 줬어요"로 표시
6. **달력**: 한 달 동안 날짜별 점수 합과 미션 수를 색 농도로 보여 주고, 월 합계·미션 수·미션 한 날·최고의 날을 요약합니다. 부모 화면에는 점수를 기다리는 미션이 있는 날에 주황 점이 찍히고, 날짜를 누르면 그날 미션으로 이동합니다
7. 아이 화면은 15초마다 새로고침되고, 점수를 받으면 축하 효과가 나옵니다

## 입력 가능한 날짜

| 누가 | 입력·수정할 수 있는 날 |
|---|---|
| 아이 | 오늘, 어제 (미션 등록·삭제) |
| 부모 | 오늘과 지난 7일 (미션 삭제, 점수 주기·취소, 보너스) |

서버에서도 같은 규칙으로 막습니다. 그보다 이전 날짜는 내용 보기만 되고, 미래 날짜로는 넘어가지 않습니다.
달력에는 지금 보는 사람이 입력할 수 있는 날짜에 주황 테두리와 "오늘/어제/수정" 표시가 붙습니다.
기간은 `server.js`의 `EDIT_BACK`에서 바꿀 수 있습니다.
날짜 기준 시간대는 `TZ`(기본 `Asia/Seoul`, `/etc/mission-board.env`)입니다.

## 개인정보

이름, 전화번호, 이메일, 생일 같은 개인정보를 받지 않습니다. 별명과 숫자 PIN(해시로 저장)만 씁니다.
부모는 설정에서 가족 기록을 모두 지울 수 있습니다. 지운 데이터 자리는 0으로 덮어쓰고(`secure_delete`),
작업 파일(`mission.db-wal`)도 바로 비워서 DB 파일에 흔적이 남지 않습니다.
단, 그 전에 만든 업데이트 백업(`/var/lib/mission-board/backups/`, 최근 14개)에는 남아 있습니다.

## 구조

```
server.js            API + 정적 파일 서버 (node:http, node:sqlite)
public/index.html    모바일 단일 페이지
public/app.js        화면 로직 (바닐라 JS)
public/style.css     Butter 테마 디자인 토큰과 컴포넌트
public/fonts/        Pretendard Variable (SIL OFL 1.1), 직접 호스팅
install.sh           Proxmox LXC(Debian/Ubuntu) 설치
update.sh            백업 + 업데이트 + 되돌리기
proxmox/mission-board-lxc.sh  Proxmox 호스트용 도우미 (LXC 생성·설치·업데이트·상태)
demo/demo-api.js     체험판용 브라우저 안 가짜 API
scripts/build-demo.sh 체험판 빌드
```
