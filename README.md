# 설맞이 연날리기

눈꽃마을 연날리기 마당에서 연을 날려 1000m 달까지 올라가는 미니게임이에요. (React + Vite, 픽셀아트 캔버스)

- 플레이: https://snowy-newyear.github.io/kite-game/
- 눈꽃마을 포탈 id: `kite` — 마을의 `minigames/games.js`에서 `MINIGAMES.kite = 'https://snowy-newyear.github.io/kite-game/';` 로 연결할 수 있어요.

## 게임 방법
1. **STEP 1** 좌우로 오가는 표시가 빨간 칸에 들어올 때 버튼을 눌러요. 5번 맞히면 연이 떠요.
2. **STEP 2** 버튼을 누르면 노란 막대가 오르고, 떼면 내려가요. 움직이는 초록 구간에 막대를 맞추면 연이 높이 올라가요. 게이지 위에 초록 구간에 연속으로 머문 시간이 떠요.
3. 3분 동안 가장 높이 올라간 높이가 기록! 1000m에 닿으면 달토끼가 연줄을 낚아채며 클리어.

## 높이별 하늘
| 높이 | 풍경 |
|---|---|
| 0m | 눈꽃마을 연날리기 마당 (가게 애들이 응원해요) |
| 0~300m | 뭉게구름, 까치 |
| 300~800m | 층구름·양떼구름, 구름 사이 햇살(~680m), 풍등 |
| 560m~ | 노을빛 → 밤하늘, 별, 새털구름 |
| 740m~ | 떡방아 찧는 달토끼 |
| 1000m | 클리어: 달토끼가 연줄을 잡아 달로 |

## 개발
```
npm install
npm run dev      # 개발 서버 (화면 아래 DEV 버튼으로 높이 이동, 배포본엔 안 보여요)
npm test         # 테스트
npm run build    # dist/ 로 빌드
```
`main`에 푸시하면 GitHub Actions가 GitHub Pages로 배포해요.

그림 에셋(마을·캐릭터·풍등)은 [snow-village](https://github.com/Snowy-NewYear/snow-village)의 것을 그대로 썼어요.
