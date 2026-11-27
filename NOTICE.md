# 출처와 라이선스

이 저장소의 코드와 직접 쓴 글(`data/bank.js`의 예시 문장·키워드 문장, `tests/fixtures/plan-*`의 시험용 평가계획서)은 MIT 라이선스이다.
아래 자료는 각각의 조건을 따른다.

## 성취기준 (`data/std-*.js`)

- **원문**: 교육부 고시 제2022-33호 「초·중등학교 교육과정」(2022. 12. 22.)과 그 별책에 실린 성취기준 문장이다. 국가교육과정정보센터(NCIC, https://ncic.re.kr)에서 확인할 수 있다.
  아래 자료 저장소는 이 원문을 저작권법 제7조 제2호(국가의 고시)에 따라 보호받지 못하는 저작물로 이해하고 있으며, 교육부의 명시적 확인은 아직 없다고 밝히고 있다. 상업적으로 다시 쓸 때에는 교육부에 직접 확인하기를 권한다.
- **구조화 자료**: [greatsong/k-curriculum-2022](https://github.com/greatsong/k-curriculum-2022) v3.0.1 (2026-09-06). 구조화·식별자·메타데이터는 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ko).
  - 바꾼 점: 성취기준 코드와 문장만 뽑아 학교급별 파일로 나누었고, 과목 이름의 괄호를 정리했으며, 가운뎃점 등 기호를 통일했다.
- **띄어쓰기 대조**: [jalnanco/korea-learning-map](https://github.com/jalnanco/korea-learning-map) (MIT, © 2026 Conan). 두 자료의 문장이 띄어쓰기만 다를 때 덜 끊긴 쪽을 썼다.

단계별 기준 문장(루브릭)의 기본값은 이 프로젝트가 성취기준 문장에서 자동으로 만든 것이다. 교육부나 한국교육과정평가원의 성취수준 자료가 아니다.

## 함께 넣은 프로그램 (`vendor/`)

| 이름 | 버전 | 라이선스 | 쓰는 곳 |
| --- | --- | --- | --- |
| [pdf.js](https://github.com/mozilla/pdf.js) (Mozilla) | 3.11.174 | Apache-2.0 (`vendor/pdfjs-LICENSE.txt`) | PDF 읽기 |
| Adobe CMap 자료 (`vendor/cmaps.js`) | pdf.js 3.11.174에 포함된 것 | BSD 3-Clause (`vendor/cmaps-LICENSE.txt`) | 옛 방식 한글 PDF의 글자 풀기. 한국어 글자표 24개를 `tools/pack-cmaps.mjs`로 한 파일에 묶었다 |
| [fflate](https://github.com/101arrowz/fflate) (© 2023 Arjun Barrett) | 0.8.2 | MIT (`vendor/fflate-LICENSE.txt`) | HWPX(압축 파일) 풀기 |

한 파일 판(Claude 아티팩트·Gemini 캔버스)에서는 `vendor/` 폴더가 없으므로 pdf.js 3.11.174를 공개 CDN(cdnjs.cloudflare.com)에서 받는다. 저장소에 넣은 파일과 바이트까지 같은 사본이며, 무결성(SRI) 값(`sha512`)을 확인한 뒤에만 실행한다.

## 저장소에 넣지 않았지만 함께 쓰는 프로그램

사용자가 직접 설치해서 쓰는 외부 프로그램이다. 이 저장소에는 들어 있지 않다.

| 이름 | 라이선스 | 쓰는 곳 |
| --- | --- | --- |
| [AutoHotkey](https://www.autohotkey.com/) v2 | GPL-2.0 | 내보내기 화면이 만든 `.ahk` 스크립트(나이스에 초안 붙여넣기)를 실행한다. 이 도구는 스크립트 글만 만들고 AutoHotkey를 내려받거나 실행하지 않는다 |
| [OpenCode](https://opencode.ai/) | 해당 프로젝트의 조건을 따른다 | 내 컴퓨터에서 `opencode serve`로 켜 두면, 이 페이지가 `127.0.0.1`로 글만 보내 무료 모델을 쓴다 |

## 글꼴

Noto Sans KR(SIL Open Font License 1.1)을 Google Fonts에서 불러온다. 글꼴 파일은 저장소에 넣지 않았다. 불러오지 못하면 기기에 있는 글꼴로 보인다.

## 시험용 파일

- `tests/fixtures/table.hwp`, `tests/fixtures/merged-cells.hwp`: [neolord0/hwplib](https://github.com/neolord0/hwplib)의 시험용 문서(Apache-2.0).
- `tests/fixtures/plan-*.hwpx`, `tests/fixtures/plan-table.pdf`, `tests/fixtures/plan-multipage-*.pdf`: `tests/make-fixtures.cjs`로 만든 예시이다. 실제 학교의 문서가 아니다. 여러 쪽짜리 PDF에 든 성취기준 문장은 위 성취기준 자료(`data/std-elem.js`)에서 가져왔다.

## 참고한 기준

- 교육부, 「2026학년도 학교생활기록부 기재요령」(초·중·고): 영역 구성, 글자 수, 기재 유의 사항.
