# 저장함 설치 안내 (Firebase + GitHub Pages)

플래너를 만드셨던 방식과 같습니다. 약 15분 걸립니다.

## 1. Firebase 프로젝트 만들기
1. https://console.firebase.google.com 에서 새 프로젝트를 만듭니다. (예: jangham) Google Analytics는 꺼도 됩니다.
2. 빌드 > Authentication > 시작하기 > 로그인 방법 > **Google** 사용 설정.
3. 같은 화면 > 설정 > **승인된 도메인**에 `sumin137.github.io`를 추가합니다. (이걸 빠뜨리면 로그인 창이 오류를 냅니다)
4. 빌드 > Firestore Database > 데이터베이스 만들기 > 프로덕션 모드 > 위치는 가까운 곳(예: asia-northeast3 서울).
5. Firestore > 규칙 탭에 `firestore.rules` 내용을 붙여넣고 **게시**합니다.
6. 프로젝트 설정(톱니바퀴) > 내 앱 > 웹(</>) 앱 추가 > 나오는 `firebaseConfig` 값을 복사합니다.

## 2. 설정값 넣기
`firebase-config.js`를 열어 `YOUR_...` 자리에 6번에서 복사한 값을 붙여넣습니다.

## 3. GitHub Pages에 올리기
1. GitHub에서 새 저장소를 만듭니다. (예: jangham, **Public**) Pages는 공개 저장소를 쓰는 게 무료입니다.
2. 이 폴더의 파일을 **전부** 올립니다. (Add file > Upload files) `cards.json`은 올리지 마세요. 개인 저장 목록입니다.
3. Settings > Pages > Branch를 main / (root)로 지정하고 저장합니다.
4. 1~2분 뒤 `https://sumin137.github.io/jangham/` 에서 열립니다.

## 4. 첫 실행
1. 위 주소를 열고 Google로 로그인합니다.
2. 화면 아래 **가져오기 · 내보내기 · 계정**을 열고 `cards.json` 파일을 선택한 뒤 **가져오기**를 누릅니다. 218개 카드가 들어갑니다.
3. 갤럭시에서는 Chrome으로 같은 주소를 열고 로그인한 뒤 메뉴 > **홈 화면에 추가**(앱 설치)를 합니다. 첫 로그인은 앱이 아니라 Chrome 탭에서 하는 편이 안전합니다.

## 새 항목 추가
Claude 채팅에 피클 텍스트를 붙여넣고 "저장함 JSON으로 만들어줘"라고 하면 카드 JSON을 줍니다. 그걸 **가져오기** 칸에 붙여넣고 누르면 됩니다. 같은 카드를 다시 가져와도 체크 상태는 유지됩니다.
카드를 지우려면 JSON에 `"deleted": true`를 넣어 같은 id로 가져옵니다.

## 주의
- 데이터는 Firestore에만 저장됩니다. 저장소에는 올리지 마세요.
- `firebase-config.js` 값은 공개되어도 되는 식별자입니다. 보호는 로그인과 `firestore.rules`가 합니다.
- 화면을 고친 뒤 폰이 옛 화면을 보여주면 앱을 완전히 닫았다가 다시 여세요.
