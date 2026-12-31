# 상하이 2박 3일 여행 앱 (PWA)

## 깃허브에 올리기
1. GitHub에서 New repository를 누르고 이름을 정합니다(예: `shanghai`). 무료 계정은 Public이어야 Pages를 쓸 수 있습니다.
2. 압축을 푼 뒤 **폴더 안의 파일과 폴더 전부**를 저장소의 Add file > Upload files에 끌어다 놓고 Commit changes를 누릅니다. `index.html`이 저장소 맨 위에 있어야 합니다.
3. Settings > Pages에서 Source는 Deploy from a branch, Branch는 `main` / `(root)`로 고르고 Save를 누릅니다.
4. 1~3분 뒤 `https://아이디.github.io/shanghai/` 가 열립니다.

## 아이폰에 설치하기
Safari로 주소를 열고 공유 버튼 > 홈 화면에 추가 > 추가. 출국 전에 설치하고 인터넷이 될 때 한 번 열어 두면 오프라인에서도 일정과 회화를 볼 수 있습니다.

## 고치기
- 일정, 장소, 전화번호: `data.js`
- `shanghai-trip.ics`는 원래 일정의 캘린더 파일입니다. `data.js`의 일정을 바꾸면 앱의 "캘린더로 내보내기 > 파일로 받기"로 새로 받아 교체하세요.
- 고친 뒤에는 `sw.js` 첫 줄의 `sh-v9`를 `sh-v10`처럼 올려 주세요. 그래야 설치된 앱도 새 버전을 받습니다.

## 알아둘 점
- 공개 저장소라 주소를 아는 사람은 일정과 숙소 이름을 볼 수 있습니다. 객실 번호, 예약 번호, 일행 연락처, 지출은 각자 휴대폰에만 저장됩니다.
- 지도 연결과 길찾기는 모두 고덕지도(高德地图)입니다. 앱 안의 미리보기 지도만 OpenStreetMap을 씁니다.
- 실시간 그룹 방은 공개 MQTT 서버(EMQX, HiveMQ)를 거칩니다. 위치는 방 코드로 암호화되지만 무료 서버라 연결을 보장하지 않습니다. 안 되면 "내 위치 보내기" 링크를 쓰세요.
- 외부 서비스: Open-Meteo, MET Norway, ExchangeRate-API, MyMemory. 라이브러리: Leaflet(BSD-2), MQTT.js(MIT), Tesseract.js(Apache-2.0).
- 음식 사진(`food/`)은 위키미디어 공용의 자유 이용 사진을 자르고 줄인 것입니다. 찍은 사람과 라이선스는 `photos.js`와 앱의 사진 화면에 적혀 있고, CC BY-SA 사진은 같은 라이선스를 따릅니다. 사진을 바꿀 때는 새 파일 이름을 쓰세요.
