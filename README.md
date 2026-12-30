# 기계연 보물찾기 (kimm-treasure)

한국기계연구원 대전 본원의 건물 배치를 공개 자료로 본떠 만든 브라우저 3D 게임입니다. 지도 없이 동과 동 사이를 가장 빨리 달리거나, 3분 동안 숨은 톱니를 찾습니다. **연구원 공식 서비스가 아닌 개인이 만든 비공식 게임입니다.**

- 하는 곳: https://orientpine.github.io/kimm-treasure/
- 대회 마감: 2027-01-03 23:59 (KST). 그 뒤에는 순위가 고정됩니다.

## 구조

| 폴더 | 하는 일 |
| --- | --- |
| `src/` | three.js 화면, 조작, UI |
| `shared/` | 캠퍼스 데이터와 화면·서버가 함께 쓰는 규칙 |
| `server/` | 점수 서버(Bun, SQLite). 받은 발자취를 다시 달려 보며 속도·벽·경유·시간·보물을 판정 |
| `tools/` | 공개 지도 → 캠퍼스 데이터 변환, 재질 만들기, 부하 시험 |
| `deploy/` | 점수 서버를 홈 폴더와 네트워크가 없는 샌드박스로 띄우는 설정 |

```sh
bun install
bun run dev        # http://127.0.0.1:8830/kimm-treasure/
bun run check && bun run test
bash deploy/install.sh          # 점수 서버 설치·갱신
bash deploy/reset.sh --yes      # 지금까지 기록을 백업으로 옮기고 순위 비우기
bun server/winners.ts [확인코드]  # 종합 상위 5명, 확인 코드 주인, 확인이 필요한 판
bun server/winners.ts 1등         # 마감 뒤 1등과 그 사람의 판을 모두 다시 돌려 보기
bun server/winners.ts 보기 <판>   # 달린 자취를 다시 돌려 보기
bun server/winners.ts 넣기 <판>   # 확인한 판을 순위에 넣기 (빼기 <판>은 거절하거나 순위에서 빼기)
```

기계연 레이스(`kart.html`, `src/kart/`, `server/kart.ts`)는 점수 서버를 따로 씁니다.

```sh
bash deploy/kart-test.sh          # 시험판 설치·갱신
bash deploy/open.sh --yes         # 공개 주소를 레이스로 바꾸기 (--update 고친 판, --undo 되돌리기)
bun server/kart-winners.ts 1등     # 마감 뒤 1등부터 3등까지와 그 사람들의 판을 다시 달려 보기 (보기, 넣기, 빼기, 모두빼기 <닉네임>도 같음)
bun server/erase.ts 닉네임 <닉네임>   # 지금 그 이름을 쓰는 사람을 모든 기록과 백업에서 진짜로 지우기(이름을 바꿨어도 사람 번호로 찾음). 먼저 보여 주기만 하고, 끝에 --진짜 를 붙이면 지움(되돌릴 수 없음)
bun server/erase.ts 전부              # 모든 사람과, 폰 속도와 대전 방에서 있었던 일을 적은 기록까지 지우기 (대회가 끝난 뒤 일괄 삭제)
```

저장하는 것은 닉네임과 기록, 달린 자취(최고 기록 몇 판), 기기 비밀값·확인 코드의 해시뿐입니다. 보물 자리는 서버에서만 만들고 이 저장소에는 없습니다. 다만 각 판의 자리는 가려서 브라우저로 보내므로 코드를 읽을 줄 아는 사람은 미리 풀 수 있습니다. 그래서 저장된 판은 발자취도 함께 두어 상품을 주기 전에 확인합니다. 레이스 시험판은 여기에 더해 화면 크기, 프레임 시간, 느렸던 자리를, 대전 시험판은 폰과 브라우저 종류, 방에 들어오고 출발하고 끊기고 나간 때도 남기는데 이름, 주소, 방 코드는 없습니다. 정식판은 이런 것도 남기지 않습니다.

달리는 동안에는 서버와 연결을 쥐지 않습니다. 시작할 때와 끝날 때만 1초 안쪽의 짧은 연결을 엽니다. 공개 터널이 한 IP에서 동시에 20개쯤만 받아 주기 때문에, 회사 망 하나에서 100명이 하더라도 막히지 않게 하려는 구조입니다. 신호가 없으면 기록을 기기에 두었다가 다시 보냅니다.

마감 직전 몰림과 끊김 시험(따로 띄운 서버로, 순위에 영향 없음): `bun tools/rush.ts`

부하 시험: `bun tools/bot_runs.ts > runs.json; python3 tools/load.py runs.json ori0a83.taila51692.ts.net 100 40 0`. 이 시험은 순위에 기록을 남기니 대회를 열기 전에만 하고, 끝나면 순위를 비웁니다.

## 자료 출처

- 건물 윤곽·길: © OpenStreetMap 기여자, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/). 여기서 나온 `shared/campus.json`도 ODbL을 따릅니다.
- 동 이름: 한국기계연구원 홈페이지의 공개 [전체 배치도](https://www.kimm.re.kr/daejeon)
- 높이: Copernicus DEM GLO-30 (© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved). 길의 오르막, 건물 터, 개울은 이 자료를 바탕으로 공개 거리뷰와 사진을 눈으로 보고 맞춘 값입니다.
- 건물 겉모습: 연구원 홈페이지의 공개 자료(50년사, 준공 소식)와 거리뷰를 눈으로 보고 새로 만든 모형입니다. 사진이나 위성영상은 저장소와 게임에 없습니다.
- 잔디, 숲, 가로수 자리: 손으로 그린 구역에서 계산합니다 (`tools/build_campus.py`).
- 재질·하늘·잎: [Poly Haven](https://polyhaven.com) CC0
- 로봇: Tomás Laulhé의 RobotExpressive, Don McCurdy 수정, CC0 (three.js 예제)

실내, 보안 구역, 출입 통제 정보는 넣지 않았습니다. 외관은 단순화한 모형이라 실제와 다릅니다. 코드는 MIT입니다.
