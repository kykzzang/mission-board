#!/usr/bin/env bash
# 서버 없이 브라우저에서만 돌아가는 체험판을 dist-demo/ 에 만든다.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist-demo && mkdir -p dist-demo
cp public/app.js public/style.css demo/demo-api.js dist-demo/
cat > dist-demo/index.html <<'HTML'
<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>매일 미션 점수판 체험판</title>
<meta name="claude:search" content="부모와 아이가 함께 쓰는 매일 미션 점수판 체험판입니다. 아이가 한 일을 미션으로 적고 부모가 점수를 주며, 목표 점수를 채우면 상품을 받습니다. 버터 노랑 모바일 화면에 달력 요약과 목표 진행 막대가 있습니다. 칭찬 스티커판, 용돈 기록장 같은 가족 앱입니다.">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<link rel="stylesheet" href="style.css">
</head>
<body>
<div id="app"><div class="empty" style="min-height:100dvh;align-content:center">불러오는 중…</div></div>
<div id="layer"></div>
<script src="demo-api.js"></script>
<script src="app.js"></script>
</body>
</html>
HTML
echo "dist-demo/ 준비 완료"
