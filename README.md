# 아파트 실거래가 비교

관심 단지와 평형, 기간을 골라 매매 실거래가와 상승률을 비교하는 웹입니다.

- `index.html`: 화면 전체 (GitHub Pages로 제공)
- `supabase/functions/apt-trades`: 국토교통부 실거래가 API 중계 함수. 받은 거래는 `apt_months` 표에 월별로 보관
- 인증키는 Supabase 비밀값 `DATA_GO_KR_KEY`에만 두며 이 저장소에는 넣지 않습니다.

- 앱 설치(PWA): `manifest.webmanifest`, `sw.js`, `icons/`
