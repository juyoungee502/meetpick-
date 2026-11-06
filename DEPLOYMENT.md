# MeetPick 배포 준비

현재 앱은 Node 서버와 Supabase 데이터베이스를 함께 사용한다. 정적 HTML 호스팅만으로는 `/api/meetings`가 동작하지 않는다.

## 서버 설정

- Node.js 20.12 이상
- 설치: `npm ci`
- 실행: `npm start`
- 서버 환경 변수: `MEETPICK_SUPABASE_URL`, `MEETPICK_SUPABASE_PUBLISHABLE_KEY`
- 호스팅 서비스에서 제공하는 `PORT`를 사용한다.
- 운영 서버는 DB 환경 변수가 누락되면 로컬 저장소로 자동 전환하지 않고 시작을 중단한다.
- `sb_secret_` 또는 `service_role` 키는 브라우저, 저장소, 로그에 넣지 않는다.

로컬 개발은 `npm run dev`로 실행한다. `.env.local`과 `.data/`는 Git에서 제외되어 있으므로 원격 저장소를 내려받은 환경에서는 별도 설정해야 한다.

## 공개 전 확인

- 새 Supabase 프로젝트에 `supabase/meetpick-v2.sql`, `supabase/meeting-finalization.sql`, `supabase/participant-results.sql`, `supabase/tester-improvements.sql`을 순서대로 한 번씩 적용한다. 푸시를 사용하려면 `node setup-push.mjs`로 생성한 비공개 `supabase/.host-push-private.sql`도 한 번 적용하고 `.env.push`의 값을 서버에 설정한다. 비공개 파일과 환경 변수는 저장소에 올리지 않는다. 기존 `dream`이나 예전 프로젝트에는 적용하지 않는다.
- 실제 도메인에서 별도 브라우저나 휴대폰으로 모임 생성, 참여, 수정, 결과 조회, 재접속을 검증한다.
- 현재 Supabase RPC는 익명으로 호출할 수 있으므로 공개 배포 전 요청 제한과 남용 방지 대책이 필요하다. 서버 앞단 제한만으로 직접 RPC 호출까지 제한되지는 않는다.
- 모임은 45일이 지나면 접근할 수 없지만, 만료 데이터의 자동 삭제는 아직 구현되지 않았다.
- 개인정보 안내와 데이터 삭제 방침을 제공한다.
- Supabase 데이터 접근은 토큰으로 제어한다. 주최자는 관리 화면에서 비밀 링크를 따로 보관해 다른 브라우저에서 복원할 수 있다. 비밀 링크를 보관하지 않고 브라우저 데이터를 지우면 복구할 수 없다.
