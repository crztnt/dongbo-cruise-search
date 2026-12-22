# cruise-reserve 배포 안내 (Supabase Edge Function)

예약 신청 페이지가 보낸 내용을 검사해 Resend 로 crz@dongboairgroup.co.kr 에 메일로 전달합니다. 저장은 하지 않습니다.

## 배포 (대시보드에서)
1. Supabase 프로젝트 > **Edge Functions** > **Deploy a new function** > **Via Editor**
2. 함수 이름: `cruise-reserve` (이름이 다르면 `public/reserve.js` 의 ENDPOINT 도 맞춰야 합니다)
3. 에디터의 기본 코드를 모두 지우고 `index.js` 전체를 붙여넣은 뒤 **Deploy**
4. 함수 **Settings** 에서 **Verify JWT** 를 **끕니다** (로그인 없이 방문자가 호출하는 공개 접수 창구입니다)
5. 비밀값(Edge Functions > Secrets)에 `RESEND_API_KEY` 가 이미 있으면 그대로 쓰입니다. 없으면 추가하세요.
   - 선택: `NOTIFY_TO`(받는 주소, 기본 crz@dongboairgroup.co.kr), `MAIL_FROM`(보내는 주소), `ALLOWED_ORIGINS`(허용 사이트 추가)

## 보내는 주소에 대해
기본 보내는 주소 `onboarding@resend.dev` 는 Resend 가입 주소로만 보낼 수 있습니다.
가입 주소가 crz@dongboairgroup.co.kr 이면 그대로 동작합니다. 다른 주소로도 보내려면 Resend 에서 도메인을 인증하고 `MAIL_FROM` 을 설정하세요.

## 남용 방지
허용된 사이트(GitHub Pages, 아임웹)에서 온 요청만 받고, 숨은 입력칸·IP 당 10분 5건 제한·16KB 크기 제한이 있습니다. 로그에는 신청자 개인정보를 남기지 않습니다.
