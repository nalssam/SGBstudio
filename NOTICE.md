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

## 글꼴

Noto Sans KR(SIL Open Font License 1.1)을 Google Fonts에서 불러온다. 글꼴 파일은 저장소에 넣지 않았다. 불러오지 못하면 기기에 있는 글꼴로 보인다.

## 시험용 파일

- `tests/fixtures/table.hwp`, `tests/fixtures/merged-cells.hwp`: [neolord0/hwplib](https://github.com/neolord0/hwplib)의 시험용 문서(Apache-2.0).
- `tests/fixtures/plan-*.hwpx`, `tests/fixtures/plan-table.pdf`, `tests/fixtures/plan-multipage-*.pdf`: `tests/make-fixtures.cjs`로 만든 예시이다. 실제 학교의 문서가 아니다. 여러 쪽짜리 PDF에 든 성취기준 문장은 위 성취기준 자료(`data/std-elem.js`)에서 가져왔다.

## 참고한 기준

- 교육부, 「2026학년도 학교생활기록부 기재요령」(초·중·고): 영역 구성, 글자 수, 기재 유의 사항.
