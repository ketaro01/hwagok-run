# 화곡동 입체지도

**[GitHub Pages에서 3D 지도 열기](https://ketaro01.github.io/hwagok-run/)**

Three.js로 만든 까치산역과 화곡역 사이의 3D 지도입니다. 약 5.02km²의 지형과 건물, 화곡터널 양쪽 입구, 산책 코스 세 개를 둘러볼 수 있습니다. 차량과 보행자 움직임은 시뮬레이션이며 터널 외관과 일부 건물은 추정 모형입니다.

## 실행

저장소 루트의 `index.html`을 브라우저에서 열면 됩니다. WebGL 2를 지원하는 브라우저가 필요합니다. 왼쪽 드래그로 회전하고 오른쪽 드래그로 이동합니다. 휠로 확대하거나 축소합니다.

## 개발과 배포

Node.js와 npm을 설치한 환경에서 아래 명령을 실행합니다.

```sh
npm ci
npm run build
npm start
```

로컬 미리보기 주소는 [http://127.0.0.1:5173/](http://127.0.0.1:5173/)입니다. 소스를 변경한 뒤에는 다시 빌드해 브라우저를 새로고침합니다.

GitHub Pages 게시용 브랜치는 `gh-pages`입니다. 루트에 검증된 `index.html`과 `.nojekyll`만 둡니다. 소스 브랜치에 변경 사항을 커밋해도 게시용 브랜치는 자동으로 갱신되지 않습니다. 빌드와 지도 실행에는 인증 정보가 필요하지 않습니다. 환경 파일은 저장소에 추가하지 않습니다.

## 지도 자료

`src/map.json`에 가공한 지도 자료가 포함되어 있습니다. 원자료와 가공 환경은 `scripts/prepare.py` 상단에서 확인할 수 있습니다.

- [OpenStreetMap 기여자](https://www.openstreetmap.org/copyright) · ODbL
- [Overture Maps Foundation](https://docs.overturemaps.org/attribution/) · ODbL
- [동아시아 건물 자료, Qian Shi 외](https://doi.org/10.5281/zenodo.8174931) · CC BY 4.0
- [Mapzen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/)
