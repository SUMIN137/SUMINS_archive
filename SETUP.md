# Archive 설치·업데이트 안내 (Firebase + GitHub Pages)

## 이미 설정을 끝낸 경우 (업데이트만 하기)
1. 이 zip을 풀고, 안의 파일을 **전부** GitHub 저장소(SUMINS_archive)에 업로드합니다. (Add file > Upload files)
2. 같은 이름의 파일은 덮어써집니다. `firebase-config.js`에는 sumins-archive 설정값이 이미 들어 있습니다.
3. Commit changes 후 1~2분 기다리고, 폰은 앱을 완전히 닫았다가 다시 엽니다.
4. 홈 화면에 이미 추가했다면 아이콘 모양은 바로 바뀌지 않을 수 있습니다. 기존 바로가기를 지우고 다시 추가하세요.

## 처음 설치하는 경우
1. Firebase 콘솔에서 프로젝트 생성 > Authentication에서 Google 로그인 사용 > 승인된 도메인에 `sumin137.github.io` 추가.
2. Firestore Database 생성 > 규칙 탭에 `firestore.rules` 내용을 붙여넣고 게시.
3. 프로젝트 설정 > 내 앱(웹)의 설정값을 `firebase-config.js`에 붙여넣기.
4. GitHub 저장소(Public)에 파일을 올리고 Settings > Pages에서 main / (root)로 켜기.
5. 주소(https://sumin137.github.io/저장소이름/)를 열고 Google 로그인.

## 카드 데이터 넣기
화면 맨 아래 "가져오기 · 내보내기 · 계정"을 열어 `cards-to-import.json`을 선택하고 "가져오기"를 누릅니다. (`cards-to-import.json`은 GitHub에 올리지 마세요.)
같은 카드를 다시 가져와도 체크 상태는 유지됩니다.

## 카드 삭제
- 카드의 휴지통 버튼이나 상세 창의 "삭제" 버튼을 누르고 확인하면 영구 삭제됩니다.
- 삭제한 카드는 기록해 두어서, 전체 JSON을 다시 가져와도 되살아나지 않습니다.
- 되살리고 싶으면 "삭제 기록 비우기"를 누른 뒤 다시 가져오세요.

## 새 항목 추가
Claude 채팅에 피클 텍스트를 붙여넣고 "Archive JSON으로 만들어줘"라고 하면 카드 JSON을 줍니다. 가져오기 칸에 붙여넣으면 됩니다.

## 주의
- 데이터는 Firestore에만 저장됩니다. 저장소에는 올리지 마세요.
- `firebase-config.js` 값은 공개되어도 되는 식별자입니다. 보호는 로그인과 `firestore.rules`가 합니다.
