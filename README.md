# 철도안전법 학습 도구 · 시험지 생성기

PRD v1.1(2026-12-18)에 따라 만든 저장소입니다.

| 폴더 | 내용 |
|---|---|
| `web/` | **철도안전법 학습 도구** — 4지선다 풀이, 자동 채점, 오답 복습, 학습 기록(브라우저 저장 + 백업·복원). 서버 없는 순수 HTML/CSS/JS. |
| `web/data/questions.json` | 학습 도구 문제은행 (50문항, 법령 기준일 2026-12-17) |
| `generator/` | **시험지 DOCX 생성기** — `문제은행.txt` → 문제편·정답해설편·합본 DOCX. 사용법은 `generator/README.md` |
| `tools/validate.js` | 배포 전 문제 파일 검증 (`npm run validate`) |

## 1. 내 PC에서 학습 도구 미리 보기

`index.html`을 더블클릭하면 문제 파일을 불러오지 못합니다(브라우저 보안 정책). 아래처럼 간단한 로컬 서버로 여세요.

```
cd web
python -m http.server 8000
```

브라우저에서 <http://localhost:8000> 접속.

## 2. GitHub(비공개) + Cloudflare Pages로 배포하기

1. GitHub에서 **Private** 저장소를 새로 만들고 이 폴더 전체를 올립니다.
   ```
   git init
   git add .
   git commit -m "철도안전법 학습 도구 1차 버전"
   git branch -M main
   git remote add origin https://github.com/<계정>/<저장소>.git
   git push -u origin main
   ```
2. Cloudflare 대시보드 → **Workers & Pages** → **Create** → **Pages** → **Connect to Git** → 위 저장소 선택.
3. 빌드 설정:
   - Framework preset: **None**
   - Build command: **(비워 둠)**
   - Build output directory: **`web`**
4. **Save and Deploy**. 완료되면 `https://<프로젝트명>.pages.dev` 주소가 생깁니다. 이 주소를 교육생에게 공유하세요.
5. 이후 `main` 브랜치에 올릴 때마다 자동으로 다시 배포됩니다.

> 출력 폴더를 `web`으로 지정해야 `generator/`의 문제은행 원본과 스크립트가 웹에 공개되지 않습니다.

## 3. 문제를 고칠 때

1. `web/data/questions.json`을 고칩니다. 형식:
   ```json
   { "id": "Q01", "question": "문제", "choices": ["①", "②", "③", "④"], "answer": 2,
     "clause": "제1조", "explanation": "해설" }
   ```
   `id`·`question`·`choices`(4개)·`answer`(1~4)는 필수, `clause`·`explanation`은 선택입니다.
2. `npm run validate`(Node.js 필요)로 오류가 없는지 확인합니다. 오류 문항은 사이트에서 자동으로 제외되고 홈 화면에 경고가 표시됩니다.
3. 시험지도 같은 내용으로 만들려면 `generator/문제은행.txt`도 함께 고칩니다.
4. GitHub에 올리면 자동 배포됩니다.

## 알아 둘 점

- **학습 기록**은 각 교육생의 브라우저에만 저장되며 외부로 전송되지 않습니다. 브라우저 데이터를 지우면 기록도 지워지므로 [기록 백업]을 안내하세요.
- **접속 정보**: 사이트에 접속하면 호스팅 서비스(Cloudflare)에 접속 요청(IP 주소, 브라우저 정보 등)이 전달됩니다. 학습 기록과는 별개입니다.
- **정답 노출 한계**: 문제와 정답이 함께 브라우저로 내려가므로 개발자 도구로 정답을 볼 수 있습니다. 학습용이며 공식 평가에는 적합하지 않습니다.
- 방문자 통계 도구는 넣지 않았습니다.
