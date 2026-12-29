# 기계연 보물찾기 (kimm-treasure)

한국기계연구원 대전 본원의 건물 배치를 공개 자료로 본떠 만든 브라우저 3D 게임입니다. 지도 없이 동과 동 사이를 가장 빨리 달리거나, 3분 동안 숨은 톱니를 찾습니다. **연구원 공식 서비스가 아닌 개인이 만든 비공식 게임입니다.**

- 하는 곳: https://orientpine.github.io/kimm-treasure/
- 대회 마감: 2027-01-03 23:59 (KST). 그 뒤에는 순위가 고정됩니다.

## 구조

| 폴더 | 하는 일 |
| --- | --- |
| `src/` | three.js 화면, 조작, UI |
| `shared/` | 캠퍼스 데이터와 화면·서버가 함께 쓰는 규칙 |
| `server/` | 점수 서버(Bun, SQLite). 위치·속도·벽·경유·시간·보물을 모두 서버가 판정 |
| `tools/` | 공개 지도 → 캠퍼스 데이터 변환, 재질 만들기, 부하 시험 |
| `deploy/` | 점수 서버를 홈 폴더와 네트워크가 없는 샌드박스로 띄우는 설정 |

```sh
bun install
bun run dev        # http://127.0.0.1:8830/kimm-treasure/
bun run check && bun run test
bash deploy/install.sh          # 점수 서버 설치·갱신
bun server/winners.ts [확인코드]  # 종합 상위 5명, 확인 코드 주인 찾기
```

저장하는 것은 닉네임과 기록, 기기 비밀값·확인 코드의 해시뿐입니다. 보물 자리는 서버에서만 만들고 이 저장소에는 없습니다.

## 자료 출처

- 건물 윤곽·길: © OpenStreetMap 기여자, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/). 여기서 나온 `shared/campus.json`도 ODbL을 따릅니다.
- 동 이름: 한국기계연구원 홈페이지의 공개 [전체 배치도](https://www.kimm.re.kr/daejeon)
- 높이: Mapzen/AWS Terrain Tiles (SRTM)
- 재질·하늘·잎: [Poly Haven](https://polyhaven.com) CC0
- 로봇: Tomás Laulhé의 RobotExpressive, Don McCurdy 수정, CC0 (three.js 예제)

실내, 보안 구역, 출입 통제 정보는 넣지 않았습니다. 외관은 단순화한 모형이라 실제와 다릅니다. 코드는 MIT입니다.
